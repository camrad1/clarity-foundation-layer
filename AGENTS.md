<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Render the public platform presentation at `/`, sign-in at `/auth`, and permanently redirect `/about` home; share entry session/email-link routing so existing authenticated destinations and recovery links remain intact.
- Reuse the data-network graphic and public theme tokens across homepage and sign-in to keep public branding cohesive without changing private dashboards.

- Google OAuth reauthorization keeps status "connected" only when the connection was connected/authorized and already has a property/customer selected; scheduled syncs require status "connected" plus that config. Why: reauth must not silently stop nightly syncs, and disconnected records must never auto-sync.
- Search Console backfill chunks are weekly, not monthly. Why: monthly query_page pulls exceed the server CPU limit.
- Search Console backfill slices are adaptive and grain-aware (src/lib/google/gsc-slice-policy.ts): 40s budget with a 6s reserve, one heavy (query/query_page) chunk per run, heavy chunks fetched day-by-day, a heavy chunk at the queue head always gets a fresh run. Why: fixed counts wasted budget on light chunks while heavy weekly chunks risk the server CPU/memory limit.
- Stage unapproved occupancy SQL outside migration directories and test it on an isolated local database; preview and production share Cloud, so applying a migration activates it immediately.
- Version weighted occupancy table-returning helpers and add nullable numeric snapshot columns instead of changing integer columns or rewriting history; this preserves fractional source values and immutable legacy snapshots.
- Historical occupancy readers (wh_snapshot_asof, wh_occupancy_history_daily[_v3]) prefer official_daily_backfill rows over v1/v2 snapshots for the same community/date; v3.0 snapshots are never overridden. Why: validated official WelcomeHome imports are the source of truth for history before the v3 method.
- Reporting query hooks share canonical scope/date keys, consume Query abort signals and disable automatic retries for expensive reads, including re-enabling errored queries; this prevents duplicate, obsolete or tab-return requests from amplifying database timeouts while allowing explicit retry.
- Stage reporting SQL outside migration directories until approved; shared preview/production storage makes an applied migration immediately live.

- Search Console reporting coverage uses gsc_api_coverage_dates (first/last/missing dates, no row counts); a period is full only with no missing days. Why: exact counts over ~3M rows exceeded the browser timeout and first..last does not prove continuity.
- Sales Intelligence reads wh_sales_summary_lite plus the shared wh_current_occupancy result. Why: avoids recalculating occupancy per sales request; metric definitions stay those of wh_sales_summary.
- Forecast Tracker meeting columns default to Mondays before Dec 2026 and Wednesdays from Dec 2026; admin adjustments live in forecast_meeting_dates and move entries only via forecast_move_meeting_date. Why: preserves history and keeps values attached to their column.
