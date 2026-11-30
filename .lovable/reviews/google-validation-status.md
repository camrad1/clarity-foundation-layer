# Google integration validation status

Checked November 30, 2026, around 20:22 UTC. Read-only investigation; no integration, schedule, dashboard, credential, mapping or database changes.

## Daily synchronization versus catch-up

Daily roll-forward runs at 08:15 UTC. It creates or reopens recent reporting windows; existing hourly source workers select the newest pending/failed eligible window first. Therefore historical recovery is not a prerequisite for current-day processing. Search Console uses the same queue for both, not a separate daily worker. The latest deployed behavior still needs verification after publication of the bounded Search Console fix.

Search Console processes at most two chunks per invocation within a 20-second budget. With seven reporting grains and hourly execution, completing all current windows can require multiple hourly runs. Older history uses remaining processing capacity. A failing newest window can consume retries before older windows progress; chunks at four attempts are no longer automatically selected. The hourly stalled-run recovery resets running chunks older than 30 minutes to pending but does not reset attempts. These constraints prevent an unconditional freshness or completion-time guarantee.

## Current evidence

- All three connections are connected with selected property/customer configuration and a stored refresh token.
- Search Console: 123 completed chunks, 85 pending; no pending chunks have attempts, and none are retry-exhausted. The backlog spans September–November 2026 across date, page, query, query_page, device, country and search_appearance.
- GA4: 168 completed chunks, no pending chunks; six planned grains each have 28 completed windows. Latest stored date November 28. Last recorded successful scheduled attempt November 30 at 19:50 UTC.
- Google Ads: 108 completed chunks, no pending chunks; four planned grains each have 27 completed windows. Latest stored date November 29. Last recorded successful scheduled attempt November 30 at 19:55 UTC.
- Search Console latest stored date is November 28, but its connection's last attempted/successful sync is still October 14. Latest stored date is not proof that all grains or intervening dates are complete.
- All five Google schedules are active: Search Console hourly :45, GA4 hourly :50, Ads hourly :55, daily roll-forward 08:15, stalled recovery hourly :25. These are existing unmanaged schedules; no schedule authentication or target was changed.
- Access-token expiry timestamps are around 20:15–20:16 UTC today. This is normal for short-lived access tokens, not proof of lost authorization. Existing getAccessToken refreshes on demand when expired; a subsequent scheduled run and token update must establish live automatic-refresh success. No live refresh was forced during this inspection.

## Monitoring and error-handling limitations

- No automatic administrator notifications or proactive integration-health alerts are implemented; those remain deferred to the separately requested Data Health enhancement.
- Connection status records configuration, not a live Google authorization probe.
- Catchable chunk failures are saved, but an abrupt runtime termination can leave the run with no fresh connection error/attempt timestamp.
- The scheduled handler records success even when a slice processes no chunks. It returns HTTP 200 with ok=true even when individual results contain errors; an HTTP-only monitor therefore cannot establish successful data processing.
- A successful historical slice updates the same connection success timestamp as current synchronization. Success timestamps alone do not prove current data or complete history.
- Latest-data date is a maximum across stored facts, not a per-grain completeness check. It can hide missing dates, missing reporting grains, or stale mappings.
- The Search Console/GA4 connection page still says “Nightly — starts after backfill approval” although the current schedules run hourly. This is documented, not changed in this no-feature task.
- Stalled recovery and retry limits provide bounded recovery, not guaranteed eventual completion. A pending count of zero alone is insufficient: failed/running/exhausted/truncated windows and actual fact coverage must also be checked.

## Final validation gate and checklist

Final validation remains blocked by publication and the unfinished Search Console backlog. At the next requested check, confirm the published fix is active and read the backlog before proceeding. No agent task continues autonomously after this conversation turn.

Once recovery is complete:

1. Check every supported reporting grain against its own available historical range, not just planner counts; explicitly inspect Ads ad-group history, which is outside the four-grain catch-up plan.
2. Identify missing dates and compare with live source evidence before assigning normal reporting delay, zero activity, privacy filtering, API limitations, or unresolved gap explanations.
3. Count duplicate natural keys and inspect database uniqueness/upsert behavior; compare source aggregates rather than assuming upserts prove zero duplicates.
4. Verify actual scheduled execution, token refresh and post-refresh connected status, not schedule presence alone.
5. Open Data Health and all connection pages signed in; reconcile displayed attempts, successes, errors, dates and coverage to stored evidence.
6. Exercise downstream reporting with real portfolio and community selections, validating mappings, attribution, date boundaries and scope restrictions against recovered facts and existing trusted metrics.
7. Compare saved mappings/configuration with the baseline and document remaining discrepancies without silently remapping or changing canonical calculations.
8. Deliver the final health report with verified checks, limitations and remaining issues; do not add features, integrations, dimensions or dashboard redesigns.
