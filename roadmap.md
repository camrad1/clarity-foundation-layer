# ClarityIQ roadmap

## WelcomeHome weighted occupancy correction
- [x] Confirm live definitions and trace all downstream occupancy consumers.
- [x] Stage a centralized numeric correction and client-reader changes without applying them to the shared production database.
- [x] Validate all 12 communities, six benchmarks, zero/fractional/multi-space cases, care types and portfolio totals in an isolated database.
- [x] Document snapshot version transition, regression/security checks, discrepancies and remaining acceptance gates.
- [x] Activate and verify corrected dashboards after Cam's approval.

## Done
- [ ] Occupancy Capacity Basis (community-level canonical setting)
  - [x] Diagnose Sonnet Hill 52 vs 78 (rooms vs occupancy points)
  - [x] Validate occupied numerator rule against WelcomeHome source data (59 = qualifying contracts, capped at unit points)
  - [x] `communities.occupancy_capacity_basis` = rooms | occupancy_points | configured_capacity (default rooms; Sonnet Hill = occupancy_points)
  - [x] Canonical census layer exposes rooms, occupancy-point capacity, configured capacity, canonical capacity + basis, occupied rooms, occupied capacity
  - [x] Snapshot metadata: capacity_basis, metric_version, census_rooms, census_capacity, occupied_rooms, occupied_capacity; mark room-basis Sonnet snapshots noncanonical
  - [x] Data Health: Configured | Rooms | Occupancy points | Canonical basis + mismatch flags
  - [x] Downstream parity: Flash, Occupancy Intelligence, Sales Intelligence, nightly snapshots, projections, history, CSV/PDF

## Reporting performance and data reliability (current task)
- [x] Prioritize Sales Summary/Trend timeouts: bounded retries, canonical request keys, cancellation, comparison overlap and independent error states.
- [x] Stage and test Sales/Trend and Google scope-gate query optimizations; 17 isolated/request tests pass.
- [x] Correct Google source selection and Data Health error/coverage messages; document remaining live timeouts.
- [x] Validate simulated timeout behavior and isolated November/YTD portfolio/community parity; document timings, sync inefficiencies and rollback.
- [x] Activate staged readers and finish lightweight Overview wiring — approved and completed Dec 1.
- [x] Approved readers activated; Overview uses lightweight headlines (live: headlines 2.4s, trend 2.8s, GA4 0.1s).
- [x] Approved remaining optimizations: GSC date coverage ~0.13s; Sales lite ~0.7s November / ~2.3s YTD portfolio.
- [x] Confirm updated reporting frontend is served in production (Dec 1 read-only smoke test).
- [x] Document deferred current-occupancy cost, Journey full-summary cost and WelcomeHome full-refresh/write inefficiencies; no further development in this task. See .lovable/reviews/reporting-performance/production-smoke-2026-12-01.md, including rendering warnings and Overview display limitations.

## Not started
- [ ] Reconcile capacity basis individually for Belmare, The Esther, The Rawlin, Vineyard Henderson

## Further integration
- [x] Read-only Further source layer (communities, visitors, leads, lead details, conversations, WH match evidence)
- [x] Admin → Further Connection UI, hourly + nightly server-side sync, Data Health section
- [ ] Enter Further Organization API Key, confirm community mappings, validate external_lead_id ↔ WelcomeHome join on live data

## OAuth branding verification
- [x] Align public sign-in and legal branding, metadata, and direct homepage access; verify signed-out desktop/mobile views.

## Public homepage and sign-in
- [x] Make the platform presentation the public homepage; redirect the former About URL.
- [x] Align sign-in design and public navigation; preserve session and email-link routing.
- [x] Verify public desktop/mobile pages, recovery controls, and protected routing.

## Final Google integration validation
- [x] Inspect daily-update priority and document current monitoring limitations.
- [ ] Confirm published bounded Search Console catch-up and complete recovery (blocked by publication and 85 pending batches).
- [ ] After recovery, validate all grains, duplicates, scheduled refresh, connection/Data Health displays, portfolio/community reports and preserved mappings; deliver final health report.

- [x] Weighted occupancy v3 activated in the database and preview (Nov 30).
- [x] Pre-publish checks: restricted-community access, CSV/PDF exports, methodology notes, security scan.
- [x] Publish frontend before ~07:00 UTC Dec 1.

## Occupancy follow-ups (separate investigation; not in the v3 release)
- [ ] Flash Report performance: ~14s load; 55s timeout is temporary. Profile and optimize the underlying calculation.
- [ ] Three financially eligible notice contracts (Belmare, Sonnet Hill, The Woodlake) vs Board reconciliation.
- [ ] Remaining WelcomeHome reconciliation differences for tours, move-ins and move-outs.
- [x] Historical occupancy correction via official WelcomeHome imports (Sep 2 – Nov 30, 2026): activated Nov 30 (batch 7c1e0d2a-…00aa, 1,080 community-days + 819 care-type rows; Sep 1 kept). See .lovable/reviews/historical-occupancy-import/activation.md
  - [x] Official imports take precedence over v1/v2 snapshots in historical readers (Flash WK 4 now 888).
  - [x] Methodology notes updated (Flash, Occupancy, Sales, Community Trends, CSVs).
- [ ] Decide whether to correct Sep 1 and the Dec 2025–Aug 2026 month-end differences (46 of 108) in older official history.
- [ ] Verify the first naturally generated v3.0 daily snapshots (Dec 1 overnight run).

- Sep 1, 2026 care-type rows (new import) differ by 1 space from preserved Sep 1 community rows at Middlefield Oaks, Sonnet Hill and The Woodlake; awaiting Cam decision after his Sep 1 reconciliation.
- [x] Reporting performance: GSC coverage without row counts, Sales lite summary + shared occupancy, activity covering index (Dec 1). See .lovable/reviews/reporting-performance/report.md
- [x] Updated reporting production deployment verified Dec 1; December forecast Wednesday headers also confirmed.
