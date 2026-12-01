import { useMemo } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, Clock } from "lucide-react";
import { PageHeader } from "@/components/clarity/page-header";
import { EmptyState } from "@/components/clarity/empty-state";
import { DataTable, type Column } from "@/components/clarity/data-table";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { useWhContext } from "@/lib/wh/use-wh";
import {
  effectiveBudget,
  resolveBudget,
  useOccupancyWithBudget,
  type CommunityOccupancy,
} from "@/lib/wh/occupancy";
import { useOccupancyTrend, useSnapshotHealth } from "@/lib/wh/snapshots";
import { useWhSalesHeadlines } from "@/lib/wh/summary";
import { useFlashReport, useFlashReportsByCommunity } from "@/lib/flash/queries";
import { currentFlashWeek, monthStart, formatMonth, todayISO } from "@/lib/flash/period";
import {
  useDailyTotals,
  useGrainImports,
  selectImportForPeriod,
  usePageReport,
  useQueryReport,
  useActiveGrainCoverage,
} from "@/lib/gsc/queries";
import {
  PRIORITY_LABELS,
  ctrOpportunities,
  isComparablePeriod,
  nearPageOne,
  pageOpportunities,
  sortByPriority,
  type PageRow,
  type QueryRow,
} from "@/lib/gsc/insights";
import {
  comparisonModeLabel,
  formatDateOnly,
  formatPeriodLabel,
  formatRangeLabel,
} from "@/lib/date-ranges";
import {
  GA4_SOURCE_LABEL,
  ga4Coverage,
  useGa4Totals,
} from "@/lib/google/ga4-queries";
import { useAppState } from "@/state/app-state";
import { reportingErrorMessage } from "@/lib/reporting-query-policy";
import { useSearchDailyTotals, useGscApiCoverage } from "@/lib/gsc/api-queries";
import { cn } from "@/lib/utils";


export const Route = createFileRoute("/_authenticated/overview")({
  head: () => ({
    meta: [
      { title: "Overview — ONELIFE Marketing Performance Hub" },
      {
        name: "description",
        content:
          "Executive command center: current occupancy, month-to-date move-ins, funnel pulse, the communities that need attention and what changed.",
      },
      { property: "og:title", content: "Overview — ONELIFE Marketing Performance Hub" },
      {
        property: "og:description",
        content: "Where are we now, what changed, and what needs attention.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Overview,
});

const JOURNEY = [
  { label: "Visibility", note: "Search Console" },
  { label: "Traffic", note: "Website" },
  { label: "Conversations", note: "Further" },
  { label: "Leads", note: "WelcomeHome" },
  { label: "Tours", note: "WelcomeHome" },
  { label: "Deposits", note: "WelcomeHome" },
  { label: "Move-Ins", note: "WelcomeHome" },
  { label: "Occupancy", note: "Snapshots" },
];

const na = "—";

function pct1(v: number | null | undefined) {
  return v == null ? na : `${(Number(v) * 100).toFixed(1)}%`;
}
function pts1(v: number | null | undefined) {
  if (v == null) return na;
  const n = Number(v);
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)} pts`;
}
function num(v: number | null | undefined) {
  return v == null ? na : Number(v).toLocaleString();
}
function signed(v: number | null | undefined) {
  if (v == null) return na;
  const n = Number(v);
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toLocaleString()}`;
}
function deltaPct(current: number | null | undefined, prior: number | null | undefined) {
  if (current == null || prior == null) return null;
  if (prior === 0) return current === 0 ? 0 : null;
  return ((current - prior) / prior) * 100;
}

// ---------------------------------------------------------------------------
// Presentation primitives
// ---------------------------------------------------------------------------

function SectionHeading({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      {action}
    </div>
  );
}

function KpiCard({
  label,
  value,
  context,
  tone = "neutral",
  to,
  badge,
}: {
  label: string;
  value: string;
  context?: string | undefined;
  tone?: "neutral" | "up" | "down" | undefined;
  to?: string | undefined;
  badge?: string | undefined;
}) {
  const body = (
    <div className="kpi-card h-full space-y-1.5 p-5 transition-colors hover:border-brand/40">
      <div className="flex items-center justify-between gap-2">
        <p className="eyebrow">{label}</p>
        {badge ? (
          <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            {badge}
          </span>
        ) : null}
      </div>
      <p
        className={cn(
          "font-display text-2xl font-semibold tracking-tight",
          tone === "up" && "text-success",
          tone === "down" && "text-destructive",
          tone === "neutral" && "text-brand",
        )}
      >
        {value}
      </p>
      {context ? <p className="text-xs leading-snug text-muted-foreground">{context}</p> : null}
      {to ? (
        <p className="inline-flex items-center gap-1 pt-0.5 text-[11px] font-medium text-brand">
          View detail <ArrowUpRight className="size-3" />
        </p>
      ) : null}
    </div>
  );
  return to ? (
    <Link to={to} className="block">
      {body}
    </Link>
  ) : (
    body
  );
}

// ---------------------------------------------------------------------------

function Overview() {
  const ctx = useWhContext();
  const { comparisonMode, comparisonRange, communityScope, dateRange, setCommunityScope } =
    useAppState();

  const navigate = useNavigate();

  const start = ctx.dateRange.start.slice(0, 10);
  const end = ctx.dateRange.end.slice(0, 10);
  const today = todayISO();
  const week = currentFlashWeek(today);
  const month = monthStart(today);

  // Canonical sources — identical to Occupancy Intelligence, Flash Report,
  // Sales Intelligence and Marketing Intelligence. No KPI is redefined here.
  const scopedOrganizationId = ctx.loading ? null : ctx.organizationId;
  const { occupancy, budgetRows } = useOccupancyWithBudget(scopedOrganizationId, ctx.communityIds);
  // Flash still waits for current occupancy; independent sales and marketing
  // metrics do not wait for Flash. Lightweight replacement readers are staged.
  const flash = useFlashReport(
    scopedOrganizationId,
    ctx.communityIds,
    week.start,
    week.end,
    month,
    !!occupancy.data,
  );
  const sales = useWhSalesHeadlines(ctx.organizationId, ctx.communityIds, start, end, !ctx.loading);
  const priorSales = useWhSalesHeadlines(
    ctx.organizationId,
    ctx.communityIds,
    comparisonRange?.start ?? start,
    comparisonRange?.end ?? end,
    !!comparisonRange && sales.isSuccess,
  );
  const trend = useOccupancyTrend(scopedOrganizationId, ctx.communityIds, start, end, "daily");
  const snapshotHealth = useSnapshotHealth(scopedOrganizationId, ctx.communityIds);

  const gsc = useSearchDailyTotals(scopedOrganizationId, { start, end });
  const priorGsc = useSearchDailyTotals(scopedOrganizationId, comparisonRange);

  const rows = occupancy.data?.communities ?? [];
  const totals = occupancy.data?.totals;
  const monthPeriod = flash.data?.month ?? null;

  // Portfolio budget: the same per-community resolution Occupancy Intelligence
  // uses, summed over the selection.
  const perCommunity = useMemo(
    () =>
      rows.map((r) => {
        const budget = resolveBudget(effectiveBudget(budgetRows, r.id), r.census_units, r.occupied_units);
        return { row: r, budget };
      }),
    [rows, budgetRows],
  );

  const budgetUnits = perCommunity.reduce<number | null>(
    (acc, c) => (c.budget.units == null ? acc : (acc ?? 0) + c.budget.units),
    null,
  );
  const actualPct = totals?.occupancyPct == null ? null : Number(totals.occupancyPct);
  const budgetPct = budgetUnits != null && totals?.censusUnits ? budgetUnits / totals.censusUnits : null;
  const variancePoints = actualPct != null && budgetPct != null ? (actualPct - budgetPct) * 100 : null;

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="ONELIFE Marketing Performance Hub"
        title="Performance intelligence, end to end"
        description="Marketing, CRM, sales and occupancy in one place — so you can see where the portfolio stands right now, what changed, and where leadership should pay attention."
      />

      <DataThrough
        organizationId={ctx.organizationId}
        welcomeHomeDate={
          ctx.connection?.data_through_date ??
          (ctx.connection?.last_successful_sync_at
            ? ctx.connection.last_successful_sync_at.slice(0, 10)
            : null)
        }
        snapshotDate={latestSnapshotDate(snapshotHealth.data ?? [])}
      />


      <section className="space-y-3">
        <SectionHeading title="The performance journey" />
        <div className="panel overflow-x-auto p-6">
          <ol className="flex min-w-max items-stretch gap-2">
            {JOURNEY.map((step, i) => (
              <li key={step.label} className="flex items-center gap-2">
                <div className="min-w-[9.5rem] rounded-md border border-border bg-background px-4 py-3">
                  <p className="text-sm font-medium text-foreground">{step.label}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{step.note}</p>
                </div>
                {i < JOURNEY.length - 1 ? (
                  <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 3 — Portfolio Snapshot ------------------------------------------- */}
      <section className="space-y-3">
        <SectionHeading
          title="Portfolio snapshot"
          hint={`Occupancy and move activity are current state as of ${occupancy.data?.asOf ?? "today"} — not affected by the selected date range.`}
        />
        {occupancy.isError ? (
          <p role="alert" className="text-sm text-destructive">{reportingErrorMessage(occupancy.error)}</p>
        ) : occupancy.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="kpi-card h-32 animate-pulse" />
            ))}
          </div>
        ) : !totals || totals.censusUnits === 0 ? (
          <EmptyState
            title="No occupancy data for this selection"
            description="Sync the WelcomeHome unit and housing-contract datasets for the selected communities. Nothing is estimated to fill the gap."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <KpiCard
              label="Current occupancy"
              value={pct1(actualPct)}
              context={`${num(totals.occupiedUnits)} of ${num(totals.censusUnits)} census-eligible units`}
              to="/occupancy"
            />
            <KpiCard
              label="Occupancy vs budget"
              value={pts1(variancePoints)}
              tone={variancePoints == null ? "neutral" : variancePoints >= 0 ? "up" : "down"}
              context={
                budgetPct == null
                  ? "No occupancy budget configured for this selection"
                  : `Budget ${pct1(budgetPct)} · ${signed(totals.occupiedUnits - (budgetUnits ?? 0))} units`
              }
              to="/occupancy"
            />
            <KpiCard
              label="Projected month-end occupancy"
              value={
                monthPeriod?.projectedOccupancyPct == null
                  ? na
                  : `${Number(monthPeriod.projectedOccupancyPct).toFixed(1)}%`
              }
              badge={formatMonth(month)}
              context={
                monthPeriod?.projectedOccupiedUnits == null
                  ? "Projection needs current occupancy plus scheduled moves"
                  : `${num(monthPeriod.projectedOccupiedUnits)} of ${num(monthPeriod.projectedCensusUnits)} units after scheduled move-ins and move-outs`
              }
              to="/flash"
            />
            <KpiCard
              label="Move-ins month to date"
              value={num(monthPeriod?.moveIns ?? null)}
              context={`${formatMonth(month)} completed move-ins`}
              to="/flash"
            />
            <KpiCard
              label="Move-outs month to date"
              value={num(monthPeriod?.moveOuts ?? null)}
              context={`${formatMonth(month)} completed move-outs`}
              to="/flash"
            />
            <KpiCard
              label="Net move-ins month to date"
              value={signed(monthPeriod?.net ?? null)}
              tone={
                monthPeriod?.net == null || monthPeriod.net === 0
                  ? "neutral"
                  : monthPeriod.net > 0
                    ? "up"
                    : "down"
              }
              context={
                monthPeriod?.pendingNet == null
                  ? "Move-ins less move-outs"
                  : `${signed(monthPeriod.pendingNet)} more scheduled for the rest of the month`
              }
              to="/flash"
            />
          </div>
        )}
      </section>

      {flash.isError ? <p role="alert" className="text-sm text-destructive">Move activity and projections: {reportingErrorMessage(flash.error)}</p> : null}

      {/* 4 — Marketing & Sales Pulse -------------------------------------- */}
      <MarketingSalesPulse
        loading={sales.isLoading}
        failed={sales.isError}
        summary={sales.data ?? null}
        gsc={(gsc.data as GscTotals | null | undefined) ?? null}
        gscLoading={gsc.isLoading}
        gscError={gsc.error}
        gscSource={gsc.source}
        rangeLabel={formatRangeLabel(dateRange)}
        period={{ start, end }}
        organizationId={ctx.organizationId}
        communityIds={ctx.communityIds}
        communityFiltered={ctx.communityIds.length > 0 && communityScope.mode !== "all"}
      />

      {/* 5 — Community Watchlist ------------------------------------------ */}
      <CommunityWatchlist
        organizationId={ctx.organizationId}
        communities={perCommunity}
        loading={occupancy.isLoading}
        month={month}
        week={week}
        ready={sales.isFetched && !priorSales.isFetching}
        onOpen={(id) => {
          setCommunityScope({ mode: "communities", communityIds: [id] });
          void navigate({ to: "/occupancy" });
        }}
      />

      {/* 6 — What Changed --------------------------------------------------*/}
      <WhatChanged
        comparisonLabel={
          comparisonMode === "none" ? null : `${comparisonModeLabel(comparisonMode)} · ${formatPeriodLabel(comparisonRange)}`
        }
        current={sales.data ?? null}
        prior={comparisonRange ? (priorSales.data ?? null) : null}
        gsc={(gsc.data as GscTotals | null | undefined) ?? null}
        priorGsc={comparisonRange ? ((priorGsc.data as GscTotals | null | undefined) ?? null) : null}
        occupancyChangePoints={occupancyChangePoints(trend.data ?? [])}
      />

      {/* 7 — Opportunities & Attention ------------------------------------ */}
      <Opportunities
        organizationId={ctx.organizationId}
        period={{ start, end }}
        communities={perCommunity}
        communityIds={ctx.communityIds}
        communityFiltered={ctx.communityIds.length > 0 && communityScope.mode !== "all"}
        occupancyChangePoints={occupancyChangePoints(trend.data ?? [])}
        snapshotIssues={(snapshotHealth.data ?? []).filter((r) => r.snapshot_missing || r.source_stale)}
      />
    </div>
  );
}

type GscTotals = {
  clicks: number;
  impressions: number;
  ctr: number | null;
  avg_position: number | null;
  days: number;
  first_date: string | null;
  last_date: string | null;
};

/** Occupancy movement across the selected range, from stored snapshots only. */
function occupancyChangePoints(points: { occupancy_pct: number | null }[]): number | null {
  const withValue = points.filter((p) => p.occupancy_pct != null);
  if (withValue.length < 2) return null;
  const first = Number(withValue[0]!.occupancy_pct);
  const last = Number(withValue[withValue.length - 1]!.occupancy_pct);
  return (last - first) * 100;
}

// ---------------------------------------------------------------------------
// Data freshness
// ---------------------------------------------------------------------------

/** Freshest stored daily snapshot across the selected communities. */
function latestSnapshotDate(rows: { last_snapshot_date: string | null }[]): string | null {
  let latest: string | null = null;
  for (const r of rows) {
    if (r.last_snapshot_date && (!latest || r.last_snapshot_date > latest)) latest = r.last_snapshot_date;
  }
  return latest;
}

/**
 * Compact freshness indicator. Every date comes from metadata Data Health
 * already reports — the connection's data-through date, stored snapshots and
 * active Search Console export coverage. Nothing is recomputed here, and the
 * headline date reflects operational data only, so an older Search Console
 * import can never make the portfolio look more current than it is.
 */
function DataThrough({
  organizationId,
  welcomeHomeDate,
  snapshotDate,
}: {
  organizationId: string | null;
  welcomeHomeDate: string | null;
  snapshotDate: string | null;
}) {
  const coverage = useActiveGrainCoverage(organizationId);
  const apiCoverage = useGscApiCoverage(organizationId);
  const searchDate = useMemo(() => {
    const apiDate = apiCoverage.data?.find(r => r.grain === "date")?.last_date;
    if (apiDate) return apiDate;
    let latest: string | null = null;
    for (const g of coverage.data ?? []) {
      if (g.period_end && (!latest || g.period_end > latest)) latest = g.period_end;
    }
    return latest;
  }, [coverage.data, apiCoverage.data]);

  const operational = [welcomeHomeDate, snapshotDate].filter(Boolean) as string[];
  const headline = operational.length ? operational.sort().slice(-1)[0]! : null;

  const sources = [
    { label: "WelcomeHome", value: welcomeHomeDate },
    { label: "Occupancy snapshot", value: snapshotDate },
    { label: "Search Console", value: searchDate },
  ].filter((s) => s.value);

  if (!headline && !sources.length) return null;

  const distinct = new Set(sources.map((s) => s.value)).size > 1;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-brand/40 hover:text-foreground"
        >
          <Clock className="size-3.5" />
          Data through {headline ? formatDateOnly(headline) : "—"}
          {distinct ? <span className="text-muted-foreground/70">· by source</span> : null}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-2">
        <p className="text-xs font-medium text-foreground">Freshness by source</p>
        <ul className="space-y-1">
          {sources.map((s) => (
            <li key={s.label} className="flex items-center justify-between gap-3 text-xs">
              <span className="text-muted-foreground">{s.label}</span>
              <span className="font-medium text-foreground">{formatDateOnly(s.value)}</span>
            </li>
          ))}
        </ul>
        <p className="text-[11px] leading-snug text-muted-foreground/80">
          Search Console reflects the latest imported export period and may be older than
          operational data.
        </p>
        <Link to="/data-health" className="block text-xs font-medium text-brand hover:underline">
          Data Health
        </Link>
      </PopoverContent>
    </Popover>
  );
}


// ---------------------------------------------------------------------------
// Marketing & Sales Pulse
// ---------------------------------------------------------------------------

function MarketingSalesPulse({
  loading,
  failed,
  summary,
  gsc,
  gscLoading,
  gscError,
  gscSource,
  rangeLabel,
  period,
  organizationId,
  communityIds,
  communityFiltered,
}: {
  loading: boolean;
  /** The sales aggregate did not return; values render as "—" rather than 0. */
  failed: boolean;
  summary: { inquiries: number; tours: number; reTours: number; deposits: number } | null;
  gsc: GscTotals | null;
  gscLoading: boolean;
  gscError: unknown;
  gscSource: string;
  rangeLabel: string;
  period: { start: string; end: string };
  organizationId: string | null;
  communityIds: string[];
  communityFiltered: boolean;
}) {
  // Search Console coverage is stated honestly: daily facts either cover the
  // selected range or they do not. Nothing is prorated or estimated.
  const hasSearch = !!gsc && gsc.days > 0;
  const partial =
    hasSearch && ((gsc!.last_date ?? "") < period.end || (gsc!.first_date ?? period.start) > period.start);

  return (
    <section className="space-y-3">
      <SectionHeading title="Marketing & sales pulse" hint={`Period events for ${rangeLabel}.`} />
      {failed ? (
        <p className="panel px-4 py-3 text-xs text-muted-foreground">
          The sales aggregate did not return in time for this selection. Narrow the community or
          date filter, or open Sales Intelligence directly. No values are estimated.
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <KpiCard label="New inquiries" value={loading ? "Loading…" : num(summary?.inquiries ?? null)} to="/sales" />
          <KpiCard label="Completed tours" value={loading ? "Loading…" : num(summary?.tours ?? null)} to="/sales" />
          <KpiCard
            label="Re-tours"
            value={loading ? "Loading…" : num(summary?.reTours ?? null)}
            context="Repeat completed tours"
            to="/sales"
          />
          <KpiCard
            label="Deposits"
            value={loading ? "Loading…" : num(summary?.deposits ?? null)}
            badge="Provisional"
            context="Distinct depositors with a standard deposit in the period"
            to="/sales"
          />
          {gscLoading ? (
            <div className="kpi-card h-28 animate-pulse" />
          ) : hasSearch ? (
            <KpiCard
              label="Organic search clicks"
              value={num(gsc!.clicks)}
              badge={partial ? "Partial" : undefined}
              context={
                partial
                  ? `${gscSource === "api" ? "API data" : "Imports"} cover ${gsc!.first_date} – ${gsc!.last_date} of this range`
                  : `${gsc!.days} days of ${gscSource === "api" ? "API" : "imported"} daily data`
              }
              to="/marketing"
            />
          ) : (
            <UnavailableCard label="Organic search clicks" error={gscError} />
          )}
          {gscLoading ? (
            <div className="kpi-card h-28 animate-pulse" />
          ) : hasSearch ? (
            <KpiCard
              label="Organic search impressions"
              value={num(gsc!.impressions)}
              badge={partial ? "Partial" : undefined}
              context={
                gsc!.ctr == null ? undefined : `${(Number(gsc!.ctr) * 100).toFixed(1)}% click-through rate`
              }
              to="/marketing"
            />
          ) : (
            <UnavailableCard label="Organic search impressions" error={gscError} />
          )}
          <Ga4PulseCards
            organizationId={organizationId}
            period={period}
            communityIds={communityFiltered ? communityIds : null}
            communityFiltered={communityFiltered}
          />
      </div>
    </section>
  );
}

/**
 * Website traffic from the canonical GA4 API layer. Sessions and engaged
 * sessions only — GA4 never redefines inquiries, tours, deposits, move-ins or
 * occupancy. Partial current-day rows are excluded, and community scope uses
 * only landing pages a deterministic URL rule mapped, never a split of
 * property-wide totals.
 */
function Ga4PulseCards({
  organizationId,
  period,
  communityIds,
  communityFiltered,
}: {
  organizationId: string | null;
  period: { start: string; end: string };
  communityIds: string[] | null;
  communityFiltered: boolean;
}) {
  const totals = useGa4Totals(organizationId, period, communityIds);
  const scopeNote = communityFiltered
    ? "Mapped landing pages for the selected communities"
    : "Property-wide website traffic";

  if (totals.isLoading) {
    return (
      <>
        <div className="kpi-card h-28 animate-pulse" />
        <div className="kpi-card h-28 animate-pulse" />
      </>
    );
  }

  if (totals.isError) return <p role="alert" className="text-sm text-destructive">Website traffic: {reportingErrorMessage(totals.error)}</p>;
  const data = totals.data;
  if (!data || !data.days) {
    return (
      <div className="kpi-card h-full space-y-1.5 p-5">
        <p className="eyebrow">Website sessions</p>
        <p className="font-display text-2xl font-semibold tracking-tight text-muted-foreground">
          {na}
        </p>
        <p className="text-xs leading-snug text-muted-foreground">
          {communityFiltered
            ? "No mapped landing-page traffic for these communities in this range."
            : "No GA4 data covers this date range."}{" "}
          {GA4_SOURCE_LABEL}.
        </p>
      </div>
    );
  }

  const coverage = ga4Coverage(data, period);
  const partialNote =
    coverage.extent === "partial"
      ? `GA4 covers ${data.first_date} – ${data.last_date} of this range`
      : `${data.days} complete days · ${GA4_SOURCE_LABEL}`;

  return (
    <>
      <KpiCard
        label="Website sessions"
        value={num(data.sessions)}
        badge={coverage.extent === "partial" ? "Partial" : "GA4"}
        context={`${partialNote} · ${scopeNote}`}
        to="/marketing"
      />
      <KpiCard
        label="Engaged sessions"
        value={num(data.engaged_sessions)}
        badge="GA4"
        context={
          data.engagement_rate == null
            ? `${num(data.active_users)} active users`
            : `${(Number(data.engagement_rate) * 100).toFixed(1)}% engagement rate · ${num(
                data.active_users,
              )} active users`
        }
        to="/marketing"
      />
    </>
  );
}

function UnavailableCard({ label, error }: { label: string; error: unknown }) {
  return (
    <div className="kpi-card h-full space-y-1.5 p-5">
      <p className="eyebrow">{label}</p>
      <p className="font-display text-2xl font-semibold tracking-tight text-muted-foreground">{na}</p>
      <p className="text-xs leading-snug text-muted-foreground">
        {error ? reportingErrorMessage(error) : "No applicable Search Console daily data covers this range. Missing dates are not treated as zero activity."}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Community Watchlist
// ---------------------------------------------------------------------------

type CommunityEntry = {
  row: CommunityOccupancy;
  budget: { units: number | null; pct: number | null; variancePoints: number | null };
};

function CommunityWatchlist({
  organizationId,
  communities,
  loading,
  month,
  week,
  ready,
  onOpen,
}: {
  organizationId: string | null;
  communities: CommunityEntry[];
  loading: boolean;
  month: string;
  week: { start: string; end: string };
  /** Per-community projections wait for the portfolio reads so the shared
   * database aggregates are not run all at once (they time out under load). */
  ready: boolean;
  onOpen: (communityId: string) => void;
}) {
  // Deterministic ranking: worst budget variance first; communities with no
  // budget rank on raw occupancy after those with one. No AI, no heuristics.
  const ranked = useMemo(() => {
    const withBudget = communities
      .filter((c) => c.budget.variancePoints != null)
      .sort((a, b) => a.budget.variancePoints! - b.budget.variancePoints!);
    const withoutBudget = communities
      .filter((c) => c.budget.variancePoints == null)
      .sort((a, b) => (a.row.occupancy_pct ?? 1) - (b.row.occupancy_pct ?? 1));
    return [...withBudget, ...withoutBudget].slice(0, 5);
  }, [communities]);

  const ids = ranked.map((c) => c.row.id);
  const { byCommunity } = useFlashReportsByCommunity(organizationId, ids, week.start, week.end, month, ready);

  const columns: Column<CommunityEntry>[] = [
    {
      key: "community",
      header: "Community",
      render: (c) => (
        <button
          type="button"
          onClick={() => onOpen(c.row.id)}
          className="text-left text-sm font-medium text-brand hover:underline"
        >
          {c.row.name}
        </button>
      ),
    },
    {
      key: "current",
      header: "Current occupancy",
      align: "right",
      render: (c) => (
        <span>
          {pct1(c.row.occupancy_pct)}
          <span className="ml-1 text-xs text-muted-foreground">
            {c.row.occupied_units}/{c.row.census_units}
          </span>
        </span>
      ),
    },
    {
      key: "budget",
      header: "Budget",
      align: "right",
      render: (c) => pct1(c.budget.pct),
    },
    {
      key: "variance",
      header: "Variance",
      align: "right",
      render: (c) => (
        <span
          className={cn(
            "font-medium",
            c.budget.variancePoints == null
              ? "text-muted-foreground"
              : c.budget.variancePoints >= 0
                ? "text-success"
                : "text-destructive",
          )}
        >
          {pts1(c.budget.variancePoints)}
        </span>
      ),
    },
    {
      key: "eom",
      header: "Projected EOM",
      align: "right",
      render: (c) => {
        const p = byCommunity[c.row.id]?.month?.projectedOccupancyPct;
        return p == null ? na : `${Number(p).toFixed(1)}%`;
      },
    },
  ];

  return (
    <section className="space-y-3">
      <SectionHeading
        title="Community watchlist"
        hint="The five communities furthest below occupancy budget. Select one to open Occupancy Intelligence for it."
      />
      <DataTable
        columns={columns}
        rows={ranked}
        loading={loading}
        empty={
          <EmptyState
            title="No communities to rank"
            description="Occupancy data is needed before communities can be ranked against budget."
          />
        }
      />
    </section>
  );
}

// ---------------------------------------------------------------------------
// What Changed
// ---------------------------------------------------------------------------

function WhatChanged({
  comparisonLabel,
  current,
  prior,
  gsc,
  priorGsc,
  occupancyChangePoints: occChange,
}: {
  comparisonLabel: string | null;
  current: { inquiries: number; tours: number; moveIns: number; moveOuts: number } | null;
  prior: { inquiries: number; tours: number; moveIns: number; moveOuts: number } | null;
  gsc: GscTotals | null;
  priorGsc: GscTotals | null;
  occupancyChangePoints: number | null;
}) {
  if (!comparisonLabel) {
    return (
      <section className="space-y-3">
        <SectionHeading title="What changed" />
        <p className="panel px-4 py-3 text-xs text-muted-foreground">
          Choose a comparison period in the filter bar to see period-over-period movement. Nothing
          is compared until you pick a baseline.
        </p>
      </section>
    );
  }

  const items: { label: string; value: string; tone: "up" | "down" | "neutral"; note?: string }[] = [];

  const add = (label: string, cur: number | null | undefined, prev: number | null | undefined) => {
    if (cur == null || prev == null) return;
    const d = deltaPct(cur, prev);
    const diff = cur - prev;
    items.push({
      label,
      value: d == null ? signed(diff) : `${signed(diff)} (${d > 0 ? "+" : d < 0 ? "−" : ""}${Math.abs(d).toFixed(0)}%)`,
      tone: diff > 0 ? "up" : diff < 0 ? "down" : "neutral",
      note: `${num(prev)} → ${num(cur)}`,
    });
  };

  if (occChange != null) {
    items.push({
      label: "Occupancy across the selected range",
      value: pts1(occChange),
      tone: occChange > 0 ? "up" : occChange < 0 ? "down" : "neutral",
      note: "From stored daily snapshots",
    });
  }
  add("New inquiries", current?.inquiries, prior?.inquiries);
  add("Completed tours", current?.tours, prior?.tours);
  add("Move-ins", current?.moveIns, prior?.moveIns);
  add("Move-outs", current?.moveOuts, prior?.moveOuts);
  if (gsc && priorGsc && priorGsc.impressions + priorGsc.clicks > 0) {
    add("Organic clicks", gsc.clicks, priorGsc.clicks);
  }

  return (
    <section className="space-y-3">
      <SectionHeading title="What changed" hint={`Compared with ${comparisonLabel}.`} />
      {items.length === 0 ? (
        <p className="panel px-4 py-3 text-xs text-muted-foreground">
          No comparable data exists for the comparison period.
        </p>
      ) : (
        <ul className="panel divide-y divide-border">
          {items.map((i) => (
            <li key={i.label} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div>
                <p className="text-sm font-medium text-foreground">{i.label}</p>
                {i.note ? <p className="text-xs text-muted-foreground">{i.note}</p> : null}
              </div>
              <span
                className={cn(
                  "text-sm font-semibold",
                  i.tone === "up" && "text-success",
                  i.tone === "down" && "text-destructive",
                  i.tone === "neutral" && "text-muted-foreground",
                )}
              >
                {i.value}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Opportunities & Attention
// ---------------------------------------------------------------------------

function Opportunities({
  organizationId,
  period,
  communities,
  communityIds,
  communityFiltered,
  occupancyChangePoints: occChange,
  snapshotIssues,
}: {
  organizationId: string | null;
  period: { start: string; end: string };
  communities: CommunityEntry[];
  communityIds: string[];
  communityFiltered: boolean;
  occupancyChangePoints: number | null;
  snapshotIssues: { community_name: string }[];
}) {
  // The SEO signal is not recalculated here: it is the same ranked insight the
  // Marketing Intelligence → Insights engine produces, from the same exports
  // and the same priority rules. Aggregate exports are only used when their
  // exported period equals the selected range.
  const pageGrains = useGrainImports(organizationId, "page");
  const queryGrains = useGrainImports(organizationId, "query");
  const pageSelection = selectImportForPeriod(pageGrains.data ?? [], period);
  const querySelection = selectImportForPeriod(queryGrains.data ?? [], period);

  const periodOf = (g: { period_start: string | null; period_end: string | null } | null) =>
    g?.period_start && g.period_end ? { start: g.period_start, end: g.period_end } : null;

  const pageImportId = pageSelection.coverage === "exact" ? (pageSelection.current?.import_id ?? null) : null;
  const queryImportId =
    querySelection.coverage === "exact" ? (querySelection.current?.import_id ?? null) : null;

  const pageComparable = isComparablePeriod(
    periodOf(pageSelection.current),
    periodOf(pageSelection.comparison),
  );
  const queryComparable = isComparablePeriod(
    periodOf(querySelection.current),
    periodOf(querySelection.comparison),
  );

  const pages = usePageReport(
    organizationId,
    pageImportId,
    pageComparable ? (pageSelection.comparison?.import_id ?? null) : null,
  );
  const queries = useQueryReport(
    organizationId,
    communityFiltered ? null : queryImportId,
    queryComparable ? (querySelection.comparison?.import_id ?? null) : null,
  );

  const allPages = (pages.data ?? []) as PageRow[];
  const allQueries = (queries.data ?? []) as QueryRow[];

  // With a community filter active only mapped pages qualify; query exports
  // carry no URL and can never be attributed to a community.
  const scopedPages = useMemo(() => {
    if (!communityFiltered) return allPages;
    const ids = new Set(communityIds);
    return allPages.filter((r) => r.mapped_community_id && ids.has(r.mapped_community_id));
  }, [allPages, communityFiltered, communityIds]);

  const topSeoInsight = useMemo(
    () =>
      sortByPriority([
        ...ctrOpportunities(communityFiltered ? [] : allQueries, scopedPages, 4),
        ...(communityFiltered ? [] : nearPageOne(allQueries, 3)),
        ...pageOpportunities(scopedPages, 3),
      ])[0] ?? null,
    [allQueries, scopedPages, communityFiltered],
  );



  const belowBudget = communities
    .filter((c) => c.budget.variancePoints != null && c.budget.variancePoints < -2)
    .sort((a, b) => a.budget.variancePoints! - b.budget.variancePoints!);

  type Item = {
    tone: "attention" | "positive" | "neutral";
    title: string;
    body: string;
    label?: string;
    priority?: string;
    evidence?: string;
    link?: { label: string; to: string; search?: Record<string, string> };
  };
  const items: Item[] = [];

  if (belowBudget.length) {
    items.push({
      tone: "attention",
      title: `${belowBudget.length} ${belowBudget.length === 1 ? "community" : "communities"} more than 2 points below occupancy budget`,
      body: belowBudget
        .slice(0, 4)
        .map((c) => `${c.row.name} ${pts1(c.budget.variancePoints)}`)
        .join(" · "),
    });
  }
  if (occChange != null && occChange >= 1) {
    items.push({
      tone: "positive",
      title: `Occupancy up ${pts1(occChange)} across the selected range`,
      body: "Measured from the first to the last stored daily snapshot in the range.",
    });
  }
  if (topSeoInsight) {
    items.push({
      tone: "neutral",
      title: "SEO opportunity",
      label: topSeoInsight.subject,
      body: topSeoInsight.signal,
      priority: PRIORITY_LABELS[topSeoInsight.priority],
      evidence: topSeoInsight.evidence.map((e) => `${e.label}: ${e.value}`).join(" · "),
      link: topSeoInsight.link
        ? {
            label: topSeoInsight.link.label,
            to: topSeoInsight.link.to,
            ...(topSeoInsight.link.search ? { search: topSeoInsight.link.search } : {}),
          }
        : { label: "Search Insights", to: "/marketing/insights" },
    });
  }
  if (snapshotIssues.length) {
    items.push({
      tone: "attention",
      title: `${snapshotIssues.length} ${snapshotIssues.length === 1 ? "community has" : "communities have"} a data freshness warning`,
      body: snapshotIssues
        .slice(0, 4)
        .map((s) => s.community_name)
        .join(" · "),
    });
  }

  return (
    <section className="space-y-3">
      <SectionHeading
        title="Opportunities & attention"
        hint="Deterministic signals from the data already in the platform."
        action={
          <Link to="/data-health" className="text-xs font-medium text-brand hover:underline">
            Data Health
          </Link>
        }
      />
      {items.length === 0 ? (
        <p className="panel px-4 py-3 text-xs text-muted-foreground">
          Nothing is flagged for this selection right now.
        </p>
      ) : (
        <ul className="panel divide-y divide-border">
          {items.map((i, idx) => (
            <li key={idx} className="flex items-start gap-3 px-4 py-3">
              <span
                className={cn(
                  "mt-1.5 size-2 shrink-0 rounded-full",
                  i.tone === "attention" && "bg-destructive",
                  i.tone === "positive" && "bg-success",
                  i.tone === "neutral" && "bg-brand",
                )}
              />
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium text-foreground">{i.title}</p>
                  {i.priority ? (
                    <Badge variant="outline" className="text-[10px]">
                      {i.priority} priority
                    </Badge>
                  ) : null}
                </div>
                {i.label ? (
                  <p className="break-all text-xs font-medium text-foreground/90">{i.label}</p>
                ) : null}
                <p className="text-xs leading-snug text-muted-foreground">{i.body}</p>
                {i.evidence ? (
                  <p className="text-[11px] leading-snug text-muted-foreground/80">{i.evidence}</p>
                ) : null}
                {i.link ? (
                  <Link
                    to={i.link.to}
                    search={i.link.search ?? {}}
                    className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
                  >
                    {i.link.label} <ArrowUpRight className="size-3" />
                  </Link>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

    </section>
  );
}
