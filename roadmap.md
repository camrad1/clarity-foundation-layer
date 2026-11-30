# ClarityIQ roadmap

## WelcomeHome weighted occupancy correction
- [x] Confirm live definitions and trace all downstream occupancy consumers.
- [x] Stage a centralized numeric correction and client-reader changes without applying them to the shared production database.
- [x] Validate all 12 communities, six benchmarks, zero/fractional/multi-space cases, care types and portfolio totals in an isolated database.
- [x] Document snapshot version transition, regression/security checks, discrepancies and remaining acceptance gates.
- [ ] Activate and verify corrected dashboards only after Cam reviews results (blocked by explicit no-production-change instruction).

## Done
- [ ] Occupancy Capacity Basis (community-level canonical setting)
  - [x] Diagnose Sonnet Hill 52 vs 78 (rooms vs occupancy points)
  - [x] Validate occupied numerator rule against WelcomeHome source data (59 = qualifying contracts, capped at unit points)
  - [x] `communities.occupancy_capacity_basis` = rooms | occupancy_points | configured_capacity (default rooms; Sonnet Hill = occupancy_points)
  - [x] Canonical census layer exposes rooms, occupancy-point capacity, configured capacity, canonical capacity + basis, occupied rooms, occupied capacity
  - [x] Snapshot metadata: capacity_basis, metric_version, census_rooms, census_capacity, occupied_rooms, occupied_capacity; mark room-basis Sonnet snapshots noncanonical
  - [x] Data Health: Configured | Rooms | Occupancy points | Canonical basis + mismatch flags
  - [x] Downstream parity: Flash, Occupancy Intelligence, Sales Intelligence, nightly snapshots, projections, history, CSV/PDF

## Not started
- [ ] Reconcile capacity basis individually for Belmare, The Esther, The Rawlin, Vineyard Henderson
- [ ] Optimize `wh_sales_summary` / `wh_sales_trend` (statement timeouts on Sales Intelligence)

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
- [ ] Publish frontend before ~07:00 UTC Dec 1 (Cam).
- [ ] Verify first natural v3.0 snapshot on Dec 1; restricted-community user check; exports.
