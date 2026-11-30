/**
 * SERVER ONLY. Historical Search Console backfill.
 *
 * ADDITIVE ONLY. Every row lands in `gsc_api_facts` with
 * source_system = 'google_api'. Manual imports (`gsc_*_facts`), WelcomeHome,
 * Further, occupancy data, mappings and dashboard metrics are never read for
 * writing, never modified and never deleted by this module.
 *
 * The backfill is planned as one chunk per (grain, calendar month) so it can be
 * resumed safely: each chunk is idempotently upserted and marked complete only
 * once its pagination finished.
 */

import { fetchSearchAnalytics, toScFact, type ScGrain } from "./sync.server";
import {
  GSC_GRAIN_CLASS,
  GSC_SLICE_BUDGET_MS,
  nextChunkDecision,
  type GscStopReason,
} from "./gsc-slice-policy";

export const BACKFILL_GRAINS: ScGrain[] = [
  "date",
  "query",
  "page",
  "query_page",
  "device",
  "country",
  "search_appearance",
];

const iso = (d: Date) => d.toISOString().slice(0, 10);

function monthRanges(start: string, end: string): Array<{ start: string; end: string }> {
  const out: Array<{ start: string; end: string }> = [];
  const cur = new Date(`${start.slice(0, 7)}-01T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  while (cur <= last) {
    const monthStart = new Date(cur);
    const monthEnd = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth() + 1, 0));
    out.push({
      start: iso(monthStart < new Date(`${start}T00:00:00Z`) ? new Date(`${start}T00:00:00Z`) : monthStart),
      end: iso(monthEnd > last ? last : monthEnd),
    });
    cur.setUTCMonth(cur.getUTCMonth() + 1);
  }
  return out;
}

/**
 * Probes how far back Google will serve finalized rows, then creates one
 * pending chunk per grain and month. Existing chunk rows are left untouched.
 */
export async function planSearchConsoleBackfill(
  admin: any,
  args: { organizationId: string; connectionId: string; propertyId: string; accessToken: string },
): Promise<{ earliest: string; latest: string; months: number; chunksCreated: number }> {
  const today = new Date();
  const probeStart = new Date(today);
  probeStart.setUTCMonth(probeStart.getUTCMonth() - 26);

  const probe = await fetchSearchAnalytics({
    accessToken: args.accessToken,
    property: args.propertyId,
    startDate: iso(probeStart),
    endDate: iso(today),
    grain: "date",
  });
  const dates = probe.rows
    .map((r) => r.keys[0] as string)
    .filter(Boolean)
    .sort();
  if (dates.length === 0) throw new Error("Google returned no finalized rows for the probe window.");

  const earliest = dates[0]!;
  const latest = dates[dates.length - 1]!;
  const months = monthRanges(earliest, latest);

  const rows = months.flatMap((m) =>
    BACKFILL_GRAINS.map((grain) => ({
      organization_id: args.organizationId,
      connection_id: args.connectionId,
      service: "search_console",
      property_id: args.propertyId,
      grain,
      period_start: m.start,
      period_end: m.end,
      status: "pending",
    })),
  );

  const { error } = await admin
    .from("google_backfill_chunks")
    .upsert(rows, {
      onConflict: "organization_id,property_id,grain,period_start",
      ignoreDuplicates: true,
    });
  if (error) throw new Error(error.message);

  return { earliest, latest, months: months.length, chunksCreated: rows.length };
}

async function writeRange(
  admin: any,
  chunk: any,
  accessToken: string,
  startDate: string,
  endDate: string,
): Promise<{ rows: number; pages: number; truncated: boolean }> {
  const res = await fetchSearchAnalytics({
    accessToken,
    property: chunk.property_id,
    startDate,
    endDate,
    grain: chunk.grain as ScGrain,
    maxRows: 400000,
  });

  const payload = res.rows.map((r) => ({
    organization_id: chunk.organization_id,
    connection_id: chunk.connection_id,
    source_system: "google_api",
    property_id: chunk.property_id,
    ...toScFact(chunk.grain as ScGrain, r.keys),
    clicks: Math.round(r.clicks ?? 0),
    impressions: Math.round(r.impressions ?? 0),
    ctr: r.ctr ?? null,
    position: r.position ?? null,
    fetched_at: new Date().toISOString(),
  }));

  for (let i = 0; i < payload.length; i += 500) {
    const { error } = await admin
      .from("gsc_api_facts")
      .upsert(payload.slice(i, i + 500), {
        onConflict: "organization_id,property_id,grain,date,dim_key",
      });
    if (error) throw new Error(error.message);
  }
  return { rows: payload.length, pages: res.pages, truncated: res.truncated };
}

/**
 * Writes one weekly chunk. Heavy grains (query, query_page) are fetched and
 * upserted one day at a time inside the same chunk, so memory and CPU stay
 * bounded; rows are keyed by date, so the stored result is identical and the
 * chunk is still marked complete only after every day succeeded.
 */
async function writeChunk(
  admin: any,
  chunk: any,
  accessToken: string,
): Promise<{ rows: number; pages: number; truncated: boolean }> {
  if (GSC_GRAIN_CLASS[chunk.grain] !== "heavy") {
    return writeRange(admin, chunk, accessToken, chunk.period_start, chunk.period_end);
  }
  const total = { rows: 0, pages: 0, truncated: false };
  const cur = new Date(`${chunk.period_start}T00:00:00Z`);
  const last = new Date(`${chunk.period_end}T00:00:00Z`);
  while (cur <= last) {
    const day = iso(cur);
    const r = await writeRange(admin, chunk, accessToken, day, day);
    total.rows += r.rows;
    total.pages += r.pages;
    total.truncated = total.truncated || r.truncated;
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return total;
}

/**
 * Processes pending chunks with adaptive, grain-aware time budgeting (see
 * gsc-slice-policy.ts). Safe to call repeatedly: each chunk is claimed
 * atomically, its rows are idempotently upserted, and it is marked complete
 * immediately, so a later timeout never loses earlier chunks. Interrupted
 * chunks are returned to pending by the stalled-chunk recovery job.
 */
export async function runSearchConsoleBackfillSlice(
  admin: any,
  args: { organizationId: string; propertyId: string; accessToken: string; budgetMs?: number },
): Promise<{
  processed: Array<{ grain: string; period: string; rows: number; pages: number; truncated: boolean; durationMs: number; error?: string }>;
  remaining: number;
  stopReason: GscStopReason;
  durationMs: number;
}> {
  const startedAt = Date.now();
  const deadline = startedAt + Math.min(args.budgetMs ?? GSC_SLICE_BUDGET_MS, GSC_SLICE_BUDGET_MS);
  const processed: any[] = [];
  let heavyProcessed = 0;
  let stopReason: GscStopReason = "backlog_empty";

  for (;;) {
    const { data: pending } = await admin
      .from("google_backfill_chunks")
      .select("*")
      .eq("organization_id", args.organizationId)
      .eq("property_id", args.propertyId)
      .eq("service", "search_console")
      .in("status", ["pending", "failed"])
      .lt("attempts", 4)
      .order("period_start", { ascending: false })
      .limit(1);

    const chunk = (pending ?? [])[0];
    if (!chunk) {
      stopReason = "backlog_empty";
      break;
    }

    const decision = nextChunkDecision({
      grain: chunk.grain,
      remainingMs: deadline - Date.now(),
      processedCount: processed.length,
      heavyProcessed,
    });
    if (!decision.start) {
      stopReason = decision.reason;
      break;
    }

    // Atomic claim: only succeeds if no overlapping run took this chunk first.
    const { data: claimed } = await admin
      .from("google_backfill_chunks")
      .update({ status: "running", attempts: (chunk.attempts ?? 0) + 1, started_at: new Date().toISOString() })
      .eq("id", chunk.id)
      .eq("status", chunk.status)
      .eq("attempts", chunk.attempts ?? 0)
      .select("id");
    if (!claimed || claimed.length === 0) continue;

    if (GSC_GRAIN_CLASS[chunk.grain] !== "light" && GSC_GRAIN_CLASS[chunk.grain] !== "medium") heavyProcessed += 1;
    const chunkStart = Date.now();
    try {
      const result = await writeChunk(admin, chunk, args.accessToken);
      await admin
        .from("google_backfill_chunks")
        .update({
          status: "complete",
          rows_written: result.rows,
          pages: result.pages,
          truncated: result.truncated,
          last_error: null,
          finished_at: new Date().toISOString(),
        })
        .eq("id", chunk.id);
      processed.push({ grain: chunk.grain, period: chunk.period_start, ...result, durationMs: Date.now() - chunkStart });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (message.includes("[429]")) {
        // Google load quota: give the chunk back untouched and stop this run.
        await admin
          .from("google_backfill_chunks")
          .update({ status: chunk.status, attempts: chunk.attempts ?? 0, last_error: message.slice(0, 1000) })
          .eq("id", chunk.id);
        processed.push({ grain: chunk.grain, period: chunk.period_start, rows: 0, pages: 0, truncated: false, durationMs: Date.now() - chunkStart, error: message.slice(0, 300) });
        stopReason = "google_quota_backoff";
        break;
      }
      await admin
        .from("google_backfill_chunks")
        .update({ status: "failed", last_error: message.slice(0, 1000), finished_at: new Date().toISOString() })
        .eq("id", chunk.id);
      processed.push({ grain: chunk.grain, period: chunk.period_start, rows: 0, pages: 0, truncated: false, durationMs: Date.now() - chunkStart, error: message.slice(0, 300) });
    }
  }

  const { count } = await admin
    .from("google_backfill_chunks")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", args.organizationId)
    .eq("property_id", args.propertyId)
    .eq("service", "search_console")
    .in("status", ["pending", "failed", "running"]);

  const durationMs = Date.now() - startedAt;
  console.log(
    JSON.stringify({
      event: "gsc_backfill_slice",
      stopReason,
      durationMs,
      chunks: processed.length,
      rows: processed.reduce((s, p) => s + (p.rows ?? 0), 0),
      remaining: count ?? 0,
      perChunk: processed.map((p) => ({ grain: p.grain, period: p.period, rows: p.rows, ms: p.durationMs, error: p.error })),
    }),
  );
  return { processed, remaining: count ?? 0, stopReason, durationMs };
}

// ------------------------------------------------------------
// GA4 historical backfill
// ------------------------------------------------------------

/**
 * ADDITIVE ONLY. GA4 history lands in `ga4_api_facts` with
 * source_system = 'google_api'. Search Console data, WelcomeHome, Further,
 * occupancy and every KPI definition are untouched by this code path.
 */

import { fetchGa4Report, toGa4Fact, type Ga4Report } from "./sync.server";

export const GA4_BACKFILL_REPORTS: Ga4Report[] = [
  "daily_totals",
  "source_medium",
  "channel_group",
  "landing_page",
  "device",
  "source_medium_campaign",
];

/** Today's calendar date in the GA4 property's reporting timezone. */
function todayInZone(timeZone: string | null): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone ?? "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return iso(new Date());
  }
}

/**
 * Probes the earliest date GA4 will serve, then creates one pending chunk per
 * report and calendar month. Existing chunks are left untouched so the backfill
 * is resumable.
 */
export async function planGa4Backfill(
  admin: any,
  args: { organizationId: string; connectionId: string; propertyId: string; accessToken: string },
): Promise<{ earliest: string; latest: string; months: number; chunksCreated: number; timeZone: string | null }> {
  const probe = await fetchGa4Report({
    accessToken: args.accessToken,
    propertyId: args.propertyId,
    startDate: "2015-08-14",
    endDate: iso(new Date()),
    report: "daily_totals",
    limit: 100000,
  });
  const dates = probe.rows
    .map((r: any) => (r.dimensionValues?.[0]?.value as string) ?? "")
    .filter(Boolean)
    .map((d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`)
    .sort();
  if (dates.length === 0) throw new Error("GA4 returned no rows for the probe window.");

  const earliest = dates[0]!;
  const latest = dates[dates.length - 1]!;
  const months = monthRanges(earliest, latest);

  const rows = months.flatMap((m) =>
    GA4_BACKFILL_REPORTS.map((report) => ({
      organization_id: args.organizationId,
      connection_id: args.connectionId,
      service: "ga4",
      property_id: args.propertyId,
      grain: report,
      period_start: m.start,
      period_end: m.end,
      status: "pending",
    })),
  );

  const { error } = await admin
    .from("google_backfill_chunks")
    .upsert(rows, {
      onConflict: "organization_id,property_id,grain,period_start",
      ignoreDuplicates: true,
    });
  if (error) throw new Error(error.message);

  return { earliest, latest, months: months.length, chunksCreated: rows.length, timeZone: probe.timeZone };
}

async function writeGa4Chunk(
  admin: any,
  chunk: any,
  accessToken: string,
): Promise<{ rows: number; pages: number; truncated: boolean; retries: number; quotaHits: number; sampled: boolean }> {
  const res = await fetchGa4Report({
    accessToken,
    propertyId: chunk.property_id,
    startDate: chunk.period_start,
    endDate: chunk.period_end,
    report: chunk.grain as Ga4Report,
  });

  const today = todayInZone(res.timeZone);
  const fetchedAt = new Date().toISOString();
  const payload = res.rows.map((row: any) => {
    const fact = toGa4Fact(chunk.grain as Ga4Report, row);
    return {
      organization_id: chunk.organization_id,
      connection_id: chunk.connection_id,
      source_system: "google_api",
      property_id: chunk.property_id,
      ...fact,
      // The property's current day is still accumulating; flag it explicitly
      // instead of presenting it as a complete day.
      is_partial_day: fact.date >= today,
      fetched_at: fetchedAt,
    };
  });

  // GA4 can repeat an identical (date, dimension) row across pages; keep one.
  const deduped = Array.from(
    new Map(payload.map((r) => [`${r.date}\u0002${r.dim_key}`, r])).values(),
  );

  for (let i = 0; i < deduped.length; i += 500) {
    const { error } = await admin
      .from("ga4_api_facts")
      .upsert(deduped.slice(i, i + 500), {
        onConflict: "organization_id,property_id,report,date,dim_key",
      });
    if (error) throw new Error(error.message);
  }

  return {
    rows: deduped.length,
    pages: res.pages,
    truncated: res.truncated,
    retries: res.retries,
    quotaHits: res.quotaHits,
    sampled: res.sampled,
  };
}

/** Processes pending GA4 chunks inside a time budget. Safe to call repeatedly. */
export async function runGa4BackfillSlice(
  admin: any,
  args: { organizationId: string; propertyId: string; accessToken: string; budgetMs?: number },
): Promise<{
  processed: Array<Record<string, unknown>>;
  remaining: number;
}> {
  const deadline = Date.now() + (args.budgetMs ?? 40_000);
  const processed: Array<Record<string, unknown>> = [];

  for (;;) {
    if (Date.now() > deadline) break;
    const { data: pending } = await admin
      .from("google_backfill_chunks")
      .select("*")
      .eq("organization_id", args.organizationId)
      .eq("property_id", args.propertyId)
      .eq("service", "ga4")
      .in("status", ["pending", "failed"])
      .lt("attempts", 4)
      .order("period_start", { ascending: false })
      .limit(1);

    const chunk = (pending ?? [])[0];
    if (!chunk) break;

    await admin
      .from("google_backfill_chunks")
      .update({ status: "running", attempts: (chunk.attempts ?? 0) + 1, started_at: new Date().toISOString() })
      .eq("id", chunk.id);

    try {
      const result = await writeGa4Chunk(admin, chunk, args.accessToken);
      await admin
        .from("google_backfill_chunks")
        .update({
          status: "complete",
          rows_written: result.rows,
          pages: result.pages,
          truncated: result.truncated,
          last_error: null,
          finished_at: new Date().toISOString(),
        })
        .eq("id", chunk.id);
      processed.push({ report: chunk.grain, period: chunk.period_start, ...result });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      await admin
        .from("google_backfill_chunks")
        .update({ status: "failed", last_error: message.slice(0, 1000), finished_at: new Date().toISOString() })
        .eq("id", chunk.id);
      processed.push({ report: chunk.grain, period: chunk.period_start, rows: 0, error: message.slice(0, 300) });
    }
  }

  const { count } = await admin
    .from("google_backfill_chunks")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", args.organizationId)
    .eq("property_id", args.propertyId)
    .eq("service", "ga4")
    .in("status", ["pending", "failed", "running"]);

  return { processed, remaining: count ?? 0 };
}

// ------------------------------------------------------------
// Google Ads historical backfill
// ------------------------------------------------------------

/**
 * ADDITIVE ONLY. Google Ads history lands exclusively in `google_ads_api_facts`
 * with source_system = 'google_ads_api'. Search Console, GA4, WelcomeHome,
 * Further, occupancy, Sales Intelligence, Performance Journey and every KPI
 * definition are neither read for writing nor modified here. Grains stay
 * separate; no cross-grain join is created.
 *
 * Dates are the Google Ads account's own calendar dates (America/Los_Angeles
 * for this account) and are stored as date-only strings with no timezone shift.
 */

export const ADS_BACKFILL_GRAINS = [
  "account_day",
  "campaign_day",
  "conversion_action_day",
  "device_day",
] as const;

export async function planGoogleAdsBackfill(
  admin: any,
  args: {
    organizationId: string;
    connectionId: string;
    customerId: string;
    loginCustomerId: string | null;
    accessToken: string;
  },
): Promise<{ earliest: string; latest: string; months: number; chunksCreated: number; timeZone: string | null; currencyCode: string | null }> {
  const ads = await import("./ads.server");
  const customer = await ads.fetchCustomer({
    accessToken: args.accessToken,
    customerId: args.customerId,
    loginCustomerId: args.loginCustomerId,
  });
  const yesterday = ads.shiftDate(ads.todayInTimeZone(customer.timeZone), -1);

  // Probe: account-level days with any activity, as far back as Google serves.
  const probe = await ads.gaql({
    accessToken: args.accessToken,
    customerId: args.customerId,
    loginCustomerId: args.loginCustomerId,
    query: ads.ADS_QUERIES.account_day("2015-01-01", yesterday),
    maxRows: 20000,
  });
  const dates = probe
    .map((r: any) => r.segments?.date as string)
    .filter(Boolean)
    .sort();
  if (dates.length === 0) throw new Error("Google Ads returned no historical days for this account.");

  const earliest = dates[0]!;
  const latest = dates[dates.length - 1]!;
  const months = monthRanges(earliest, latest);

  const rows = months.flatMap((m) =>
    ADS_BACKFILL_GRAINS.map((grain) => ({
      organization_id: args.organizationId,
      connection_id: args.connectionId,
      service: "google_ads",
      property_id: ads.digitsOnly(args.customerId),
      grain,
      period_start: m.start,
      period_end: m.end,
      status: "pending",
    })),
  );

  const { error } = await admin
    .from("google_backfill_chunks")
    .upsert(rows, {
      onConflict: "organization_id,property_id,grain,period_start",
      ignoreDuplicates: true,
    });
  if (error) throw new Error(error.message);

  return {
    earliest,
    latest,
    months: months.length,
    chunksCreated: rows.length,
    timeZone: customer.timeZone,
    currencyCode: customer.currencyCode,
  };
}

async function writeAdsChunk(
  admin: any,
  chunk: any,
  args: { accessToken: string; loginCustomerId: string | null; currencyCode: string | null; timeZone: string | null },
): Promise<{ rows: number; pages: number; truncated: boolean }> {
  const ads = await import("./ads.server");
  const grain = chunk.grain as keyof typeof ads.ADS_QUERIES;
  const rows = await ads.gaql({
    accessToken: args.accessToken,
    customerId: chunk.property_id,
    loginCustomerId: args.loginCustomerId,
    query: ads.ADS_QUERIES[grain](chunk.period_start, chunk.period_end),
    maxRows: 200000,
  });

  const fetchedAt = new Date().toISOString();
  const payload = rows.map((r: any) => ({
    organization_id: chunk.organization_id,
    connection_id: chunk.connection_id,
    source_system: "google_ads_api",
    customer_id: chunk.property_id,
    login_customer_id: args.loginCustomerId,
    currency_code: args.currencyCode,
    time_zone: args.timeZone,
    fetched_at: fetchedAt,
    ...ads.toAdsFact(grain, r),
  }));

  for (let i = 0; i < payload.length; i += 500) {
    const { error } = await admin
      .from("google_ads_api_facts")
      .upsert(payload.slice(i, i + 500), {
        onConflict: "organization_id,customer_id,grain,date,dim_key",
      });
    if (error) throw new Error(error.message);
  }
  return { rows: payload.length, pages: Math.max(1, Math.ceil(rows.length / 10000)), truncated: false };
}

/** Bounded, resumable slice. Safe to call repeatedly until remaining === 0. */
export async function runGoogleAdsBackfillSlice(
  admin: any,
  args: {
    organizationId: string;
    customerId: string;
    loginCustomerId: string | null;
    accessToken: string;
    currencyCode: string | null;
    timeZone: string | null;
    budgetMs?: number;
  },
): Promise<{ processed: Array<Record<string, unknown>>; remaining: number }> {
  const deadline = Date.now() + (args.budgetMs ?? 40_000);
  const processed: Array<Record<string, unknown>> = [];

  for (;;) {
    if (Date.now() > deadline) break;
    const { data: pending } = await admin
      .from("google_backfill_chunks")
      .select("*")
      .eq("organization_id", args.organizationId)
      .eq("property_id", args.customerId)
      .eq("service", "google_ads")
      .in("status", ["pending", "failed"])
      .lt("attempts", 4)
      .order("period_start", { ascending: false })
      .limit(1);

    const chunk = (pending ?? [])[0];
    if (!chunk) break;

    await admin
      .from("google_backfill_chunks")
      .update({ status: "running", attempts: (chunk.attempts ?? 0) + 1, started_at: new Date().toISOString() })
      .eq("id", chunk.id);

    try {
      const result = await writeAdsChunk(admin, chunk, args);
      await admin
        .from("google_backfill_chunks")
        .update({
          status: "complete",
          rows_written: result.rows,
          pages: result.pages,
          truncated: result.truncated,
          last_error: null,
          finished_at: new Date().toISOString(),
        })
        .eq("id", chunk.id);
      processed.push({ grain: chunk.grain, period: chunk.period_start, ...result });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      await admin
        .from("google_backfill_chunks")
        .update({ status: "failed", last_error: message.slice(0, 1000), finished_at: new Date().toISOString() })
        .eq("id", chunk.id);
      processed.push({ grain: chunk.grain, period: chunk.period_start, rows: 0, error: message.slice(0, 300) });
    }
  }

  const { count } = await admin
    .from("google_backfill_chunks")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", args.organizationId)
    .eq("property_id", args.customerId)
    .eq("service", "google_ads")
    .in("status", ["pending", "failed", "running"]);

  return { processed, remaining: count ?? 0 };
}
