# Reporting performance review — approval required

## Status

Request safeguards are implemented in preview and **17 tests pass**. Production database functions and the published frontend are unchanged. The 2–3-second headline/filter and 5-second complex-report targets have **not** been demonstrated. This remains the existing performance task, not a new project.

## Confirmed bottlenecks

- Sales Summary reads full activity history for period metrics; Sales Trend repeatedly scans/correlates history by month. Current and comparison summaries previously overlapped, and global transient retries could issue two additional attempts after a failure.
- Overview used full Sales Summary and Flash, repeated occupancy-related work and blocked independent sections behind expensive reads. Five community Flash watchlist reads also remain substantial work.
- The date-filtered November activity plan already uses `ix_wh_activities_org_date`; its measured scan took **4.86s**, 11,441 rows and 8,149 shared blocks read. No indiscriminate index or timeout increases are proposed.
- GA4 totals and Search Console coverage contain organization-access checks inside fact-row filtering. Staged candidates evaluate request-invariant access gates once, retaining community-specific checks and property/grain selection. This is a targeted optimization hypothesis, not a measured production speedup.
- Cloud health: database up, memory 70%, connections 28/60, no recent resource-exhaustion alerts. The metrics scrape reported a warning. There is insufficient evidence to recommend resizing.

## Preview changes verified

- Expensive reporting reads have **no automatic retries**, including remount/focus/reconnection and tab re-enabling. Explicit user retry remains available.
- Sorted/deduplicated community IDs and normalized dates produce shared cache keys. Identical concurrent reads share one request; different scopes/periods remain distinct.
- Requests consume cancellation signals for Sales, occupancy, Flash and Google reporting. Changing filters cancels obsolete browser reads; cancellation does **not** guarantee already-running database work stops.
- Sales comparison starts only after current-period success, and trend waits for the summary/comparison phase to settle. Unneeded summary/trend work is deferred by tab. History and other independent tabs remain available after a summary failure.
- Overview sales and marketing sections no longer wait for Flash. Occupancy/history reads wait for authorized scope resolution instead of briefly loading a different scope.
- Search Console uses validated API daily totals when present, otherwise applicable manual daily imports—never both added together. A coverage-query failure is an error, not an instruction to fall back to stale imports. Missing coverage is not zero activity.
- Portfolio GA4 uses property `daily_totals`; community selection uses only authorized mapped landing pages and explicitly labels that scope. Loading, partial coverage, empty coverage and query failures are distinct.
- Data Health no longer describes failed WelcomeHome, Further or Search Console reads as missing source records. Historical occupancy wording respects official imports over v1/v2 and preserves v3.0 precedence. Stored source values and import cutoffs are unchanged.

## Timings and validation evidence

| Check | Evidence | Result |
|---|---|---|
| Production Sales Summary baseline | User audit: 15.82s average, 54.19s maximum; browser failures ~55.2s | Failing baseline |
| Production Sales Trend baseline | User capture: HTTP 500 after 8.33s | Failing baseline |
| Preview timeout behavior | Signed-in browser: one summary request, one independently loaded trend; explicit retry adds one summary call; returning from history does not restart the failed summary | Pass |
| Preview November/YTD Google reads | Real database, simulated Sales/Flash failures: GA4 totals and GSC coverage still returned timeout errors around 8.1s | Performance not passed; errors are now honest |
| Preview current occupancy | Real read completed in 14.66s | Still expensive |
| Preview one-community YTD traffic | Belmare displayed 199 sessions, partial mapped coverage—not portfolio sessions | Scope/source label verified; not full reconciliation |
| Candidate Sales and Trend parity | Isolated database, November/YTD, portfolio/one community, entire result comparison | Pass on controlled fixtures |
| Cohort/initial/repeat tours | Includes earlier-history tour outside requested period | Preserved on fixtures |
| Candidate Google parity/access | Property 148,078-session fixture excludes overlapping landing pages; restricted fixture sees 199; denied organization returns no records | Pass on fixtures, not proof of production total |

The isolated suite loads the actual staged SQL before testing. Local fixture timings are **not** production before/after benchmarks. Current live 148,078-session and 4,059-click/332,046-impression reconciliation remains blocked by real read timeouts; no fabricated successful totals are reported.

## Staged, not activated

This review folder contains captured rollback definitions and candidates for `wh_sales_summary`, `wh_sales_trend`, `ga4_daily_totals`, `gsc_api_coverage`, plus a new restricted `wh_sales_headlines` reader. Sales candidates filter period events early but retain full cohort history where required; Trend aggregates month buckets once. Headlines omit occupancy, cohort/audit payloads and unused joins. Existing timeout settings are retained.

**Approval is required before applying these to the shared database.** After approval, finish wiring lightweight Overview reads in preview, repeat equivalent November/YTD production-data parity and timing checks, verify restricted-user UI, and investigate any remaining cost. Publishing requires a separate reviewed approval. Overview is **not yet fully lightweight**: it still uses the existing full readers until activation and wiring are approved.

## Synchronization findings—unchanged

- Reporting navigation reads stored facts; it does not initiate external historical API downloads.
- Completed old Google chunks are not normally requeued; intentional recent revision windows and interrupted/failed-chunk recovery are distinct. Daily priority and adaptive weekly GSC recovery remain unchanged.
- WelcomeHome currently has **no incremental-enabled tables**. Units/HousingContracts and other scheduled selected tables refresh fully; source-ID upserts rewrite supplied rows without comparing changed payloads. The API/exports lack a usable returned update watermark. This is a confirmed inefficiency, documented only—not redesigned or interrupted.
- No schedule, OAuth configuration, notification, snapshot, hotel/financial setting, source record, index, RLS policy or business metric was changed.

## Rollback

Before activation, recapture live definitions and verify they still match the `*-before.sql` files. Apply approved replacements transactionally and preserve existing function ownership/execute grants. If results or timings regress, restore those four captured functions; remove the new headline reader only after reverting its callers. Frontend-only safeguards can be restored from the preceding saved version. No data/history rollback is necessary because this work does not mutate source or snapshot records.

## Remaining gates

1. Cam's approval to activate staged SQL and finish lightweight Overview wiring.
2. Equivalent live-data parity, scope QA and before/after measurements after activation; the targets are not guaranteed by the fixture tests.
3. Review and explicit approval before publishing.
## Activation — 2026-12-01 (approved by Cam; not published)

Live definitions of the four replaced functions were rechecked against `*-before.sql` (Sales identical; GA4/GSC differ only in header formatting) and the approved candidates were applied with `wh_sales_headlines`. Overview now uses the headline reader. Live timings, administrator scope, real data:

| Read | Before | After | Values |
|---|---|---|---|
| Sales headlines, Nov 2026 (Overview) | used full summary ~15.8s avg | 2.4s (YTD 0.1s warm) | 356 inquiries, 142 tours, 32 re-tours, 27 deposits, 46 move-ins, 36 move-outs — identical to full summary |
| Sales summary, Nov 2026 (Sales page) | 15.8s avg / 55s failures | 15.9s | unchanged values |
| Sales trend, 12 months | HTTP 500 at 8.3s | 2.8s | Nov row matches summary |
| GA4 totals, Jan–Nov 2026 | ~8.1s timeout | 0.11s | 148,078 sessions (matches audit) |
| Search Console coverage | ~8.1s timeout | ~10s, still over the 8s browser limit | counts ~3.1M fact rows |

Remaining (not fixed, needs a separate decision): full Sales summary cost is dominated by current occupancy and full-prospect work; Search Console coverage counts every fact row although the app only needs first/last dates and "any rows".

## Remaining bottlenecks — 2026-12-01 (approved by Cam; not published)

Changes (shared database, migrations 0008–0012; no existing function, metric, schedule or data changed):
- `gsc_api_coverage_dates`: per-grain first/last date via index probes, plus `day_count` and explicit `missing_dates` (index skip-scan, no row counting). Reporting and Data Health now use it; coverage inside a period is "full" only with no missing days. Old `gsc_api_coverage` left in place, unused by the app.
- `wh_sales_summary_lite`: generated from the live `wh_sales_summary` with only the embedded occupancy call removed (keeps `pendingMoveIns`). Sales page pairs it with the shared, cached `wh_current_occupancy`, which loads independently.
- Covering partial index `ix_wh_activities_scope_period_cover2` (+ `ix_wh_activities_prospect_tour_cover`): period activity scan was reading ~32k heap pages (16s of 19s for Sep–Nov). VACUUM/ANALYZE run.

Timings (administrator, live data, database-side):
| Read | Before | After |
|---|---|---|
| GSC coverage | ~10s | 0.13s |
| Sales report, Nov, portfolio | full 7.9–8.8s | 0.7s (lite) |
| Sales report, YTD, portfolio | full >50s / timeouts | 2.3s lite (full now 8.7s) |
| Sales report, Nov / YTD, Belmare | full 0.9s | 0.07–0.08s |
| Headlines Nov / YTD portfolio | — | 0.11s / 1.2s |
| Current occupancy portfolio / Belmare | 7.2s / 0.8s | unchanged (shared, independent) |

Browser (signed in, portfolio): Overview Nov settled 8.3s (only current occupancy is slow), YTD 1.3s; Sales metrics visible Nov 3.9s / YTD 5.0s.
Parity: lite = full summary (all keys except occupancy) for Nov/YTD, portfolio and Belmare; headlines = full; occupancy 896/1,014, notice 6, pending 16 identical (Belmare 104/120). Overview Nov: 356/142/32/27, GSC 4,059 clicks / 332,046 impressions, GA4 15,115 sessions; YTD GA4 148,078.
Restricted (2-community test user, rolled back): lite/headlines 48 inquiries, outside community → 0, occupancy only its 2 communities, other org GSC → 0 rows. Inactive user is refused.
Remaining: portfolio current occupancy ~7s (cold); Journey still uses full summary.
