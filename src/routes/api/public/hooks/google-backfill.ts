/**
 * GOOGLE SEARCH CONSOLE BACKFILL ENTRY POINT.
 *
 * Called with the private `google_backfill` scheduler token. Performs a bounded
 * slice of the historical Search Console pull and returns; call again to
 * continue. Read-only against Google, additive-only in the database.
 */

import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/hooks/google-backfill")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const json = (body: unknown, status = 200) =>
          new Response(JSON.stringify(body), {
            status,
            headers: { "Content-Type": "application/json" },
          });

        const token =
          request.headers.get("x-cron-token") ??
          request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
          "";
        if (!token) return json({ error: "Missing scheduler token" }, 401);

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const admin = supabaseAdmin as any;
        const { data: ok } = await admin.rpc("verify_cron_token", {
          _name: "google_backfill",
          _token: token,
        });
        if (ok !== true) return json({ error: "Invalid scheduler token" }, 401);

        let mode: "plan" | "run" = "run";
        let service: "search_console" | "ga4" | "google_ads" = "search_console";
        let budgetMs = 40_000;
        try {
          const body = (await request.json()) as { mode?: string; service?: string; budgetMs?: number } | null;
          if (body?.mode === "plan") mode = "plan";
          if (body?.service === "ga4") service = "ga4";
          if (body?.service === "google_ads") service = "google_ads";
          if (typeof body?.budgetMs === "number") budgetMs = Math.min(300_000, Math.max(5_000, body.budgetMs));
        } catch {
          /* empty body means: run a Search Console slice */
        }

        const { data: connections } = await admin
          .from("google_connections")
          .select(
            "id, organization_id, selected_property_id, ads_customer_id, ads_manager_customer_id, ads_currency_code, ads_time_zone",
          )
          .eq("service", service)
          .eq("status", "connected");

        const { getAccessToken } = await import("@/lib/google/oauth.server");
        const backfill = await import("@/lib/google/backfill.server");

        const results: unknown[] = [];
        for (const conn of (connections ?? []) as any[]) {
          if (service === "google_ads" && !conn.ads_customer_id) {
            results.push({ organizationId: conn.organization_id, skipped: "no_ads_account" });
            continue;
          }
          if (service !== "google_ads" && !conn.selected_property_id) {
            results.push({ organizationId: conn.organization_id, skipped: "no_property" });
            continue;
          }
          try {
            const accessToken = await getAccessToken(admin, conn.id);
            if (service === "google_ads") {
              results.push({
                organizationId: conn.organization_id,
                ...(mode === "plan"
                  ? {
                      plan: await backfill.planGoogleAdsBackfill(admin, {
                        organizationId: conn.organization_id,
                        connectionId: conn.id,
                        customerId: conn.ads_customer_id,
                        loginCustomerId: conn.ads_manager_customer_id ?? null,
                        accessToken,
                      }),
                    }
                  : {
                      slice: await backfill.runGoogleAdsBackfillSlice(admin, {
                        organizationId: conn.organization_id,
                        customerId: conn.ads_customer_id,
                        loginCustomerId: conn.ads_manager_customer_id ?? null,
                        accessToken,
                        currencyCode: conn.ads_currency_code ?? null,
                        timeZone: conn.ads_time_zone ?? null,
                        budgetMs,
                      }),
                    }),
              });
            } else if (mode === "plan" && service === "ga4") {
              results.push({
                organizationId: conn.organization_id,
                plan: await backfill.planGa4Backfill(admin, {
                  organizationId: conn.organization_id,
                  connectionId: conn.id,
                  propertyId: conn.selected_property_id,
                  accessToken,
                }),
              });
            } else if (service === "ga4") {
              results.push({
                organizationId: conn.organization_id,
                slice: await backfill.runGa4BackfillSlice(admin, {
                  organizationId: conn.organization_id,
                  propertyId: conn.selected_property_id,
                  accessToken,
                  budgetMs,
                }),
              });
            } else if (mode === "plan") {
              results.push({
                organizationId: conn.organization_id,
                plan: await backfill.planSearchConsoleBackfill(admin, {
                  organizationId: conn.organization_id,
                  connectionId: conn.id,
                  propertyId: conn.selected_property_id,
                  accessToken,
                }),
              });
            } else {
              results.push({
                organizationId: conn.organization_id,
                slice: await backfill.runSearchConsoleBackfillSlice(admin, {
                  organizationId: conn.organization_id,
                  propertyId: conn.selected_property_id,
                  accessToken,
                  budgetMs,
                }),
              });
            }
            // A slice returns normally even when individual chunks failed
            // against Google, so freshness may only advance when no chunk in
            // this slice reported an error. Otherwise the run is recorded as
            // attempted-and-failed, keeping the outage visible on Data Health.
            if (mode === "run") {
              const now = new Date().toISOString();
              const slice = (results[results.length - 1] as { slice?: { processed?: Array<{ error?: string }> } })
                ?.slice;
              const chunkErrors = (slice?.processed ?? [])
                .map((p) => p?.error)
                .filter((m): m is string => Boolean(m));

              // Latest stored data date comes from the fact layer itself, so the
              // connection page reflects what the scheduled catch-up wrote.
              const factTable =
                service === "ga4" ? "ga4_api_facts" : service === "google_ads" ? "google_ads_api_facts" : "gsc_api_facts";
              const factProperty = service === "google_ads" ? conn.ads_customer_id : conn.selected_property_id;
              const propertyColumn = service === "google_ads" ? "customer_id" : "property_id";
              const { data: latestRow } = await admin
                .from(factTable)
                .select("date")
                .eq("organization_id", conn.organization_id)
                .eq(propertyColumn, factProperty)
                .order("date", { ascending: false })
                .limit(1)
                .maybeSingle();
              const latest = latestRow?.date ? { latest_data_date: latestRow.date } : {};
              await admin
                .from("google_connections")
                .update(
                  chunkErrors.length
                    ? { last_attempted_sync_at: now, last_error: chunkErrors[0]!.slice(0, 400), ...latest }
                    : { last_attempted_sync_at: now, last_successful_sync_at: now, last_error: null, ...latest },
                )
                .eq("id", conn.id);
            }
          } catch (e) {
            const message = e instanceof Error ? e.message.slice(0, 400) : String(e);
            if (mode === "run") {
              await admin
                .from("google_connections")
                .update({ last_attempted_sync_at: new Date().toISOString(), last_error: message })
                .eq("id", conn.id);
            }
            results.push({
              organizationId: conn.organization_id,
              error: message,
            });
          }
        }

        return json({ ok: true, mode, service, ranAt: new Date().toISOString(), results });
      },
    },
  },
});
