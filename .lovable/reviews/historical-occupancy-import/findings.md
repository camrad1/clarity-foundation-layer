# Historical occupancy import — pre-dry-run findings (Nov 30, 2026)

Status: waiting for the three official CSVs (daily staging, care-type, 12-month monthly). Nothing imported or activated.

## Existing architecture
- Official imports land in `community_daily_occupancy_history` (`source_type = 'official_daily_backfill'`), batches in `occupancy_history_import_batches`. Coverage: 2023-01-01 → 2026-09-01, 12 communities, 15,706 rows. Numeric columns preserve decimals.
- Readers combining official history with snapshots: `wh_snapshot_asof` (Flash weeks/months), `wh_occupancy_history_daily`, `wh_occupancy_history_daily_v3` (charts, monthly, Community Trends).
- Current precedence in `wh_snapshot_asof`: an internal snapshot wins; official history is used only when a community has no snapshot within tolerance. This is the reverse of the requested rule (validated official imports take precedence for historical dates).
- No care-type grain exists in the official history table (care types come only from snapshot care-type rows).

## Flash WK 4 = 919
WK 4 (Nov 22–28) reads `wh_snapshot_asof(Nov 28)`. No official record exists for Nov 28, so it uses the Nov 28 v2.0 internal snapshot (legacy contract-count method), summing to 919/1,014.
Notable legacy values on Nov 28 vs the live v3 figure today: Belmare 111 (v3 105), Middlefield Oaks 80 (75), The Esther 104 of 103 census units (over capacity), Sonnet Hill 70 (72).
Fix requires both: importing official daily values for Sep 2 – Nov 30, and making official imports take precedence over v1/v2 snapshots for historical dates in the three readers above. Snapshots themselves stay untouched.

## Planned approach (after files arrive; dry run first)
1. Reuse the existing table + batch audit for community-day rows (new batch, `source_type` kept distinct, e.g. `official_daily_backfill`, file provenance in batch report).
2. Care-type rows: additive table only if needed (existing table has no care-type key).
3. Precedence change in readers versioned additively; never applied to dates with v3.0 snapshots (Dec 1 onward), so tonight's snapshots are unaffected.
4. Monthly 12-month file: validation only, report differences, no automatic replacement.
5. Methodology notes updated only after validation: history = official WelcomeHome imports; current + snapshots from Dec 1 = v3.0 weighted.
