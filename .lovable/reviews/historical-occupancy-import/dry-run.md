# Historical occupancy import — read-only dry run (Nov 30, 2026)
Nothing written to the database. Activation waits for Cam's review.

## Mapping
- Daily: 12 communities × 91 days (Sep 1–Nov 30) = 1,092 rows + 91 "Total" rows (validation only). All 12 map; "The Woodlake" → The Woodlake Senior Living (alias).
- Care-type: 819 rows = 9 combinations × 91 days (Belmare AL/IL/MC, Middlefield AL/MC, Sonnet Hill AL/MC, Woodlake AL/MC); names match existing snapshot care-type labels.
- Monthly: 12 × 12 months + 12 Total rows.

## Validation
- Duplicates: none in any file.
- Community rows sum exactly to Total on all 91 days (occupied and capacity).
- Care-type sums equal community totals on all 364 mixed-community days.
- Percentages = occupied ÷ capacity on every row (within rounding).
- Day continuity: beginning(t) = ending(t−1) on every day.
- Monthly Sep–Nov month-ends and move totals agree exactly with the daily file.
- Benchmarks: Sep 30 866/1,014 (85.40%), Oct 31 880 (86.79%), Nov 30 892 (87.97%) — match. Aug 31 856/1,014 is in the monthly file; existing history holds 855/1,015 for Aug 31.
- Daily capacity is 1,014 every day Sep 1–Nov 30, with no community capacity changes. The 1,016 → 1,015 → 1,014 change is in the monthly file (Dec–Feb 1,016, Mar 1,015, Apr onward 1,014).
- Daily file values are whole numbers; monthly file has halves (e.g. Belmare Jan 103.5). Numeric storage keeps decimals.
- Note: on 37 community-days (9 communities) ending ≠ beginning + move-ins − move-outs. Occupancy values are still continuous; movement counts are not used.

## Sep 1 vs existing official import
9 of 12 communities differ by ±1 (ending, beginning or capacity): Battle Creek 59 vs 58, Esther 92 vs 91, Sonnet Hill 59 vs 60, Woodlake 127/137 vs 128/138, Middlefield capacity 98 vs 97, and beginning-value differences at Laurel, Rawlin, Reserve, Shadow Mountain. Proposal: keep the existing Sep 1 rows unchanged; decision needed.

## Monthly Dec 2025–Aug 2026 vs existing history
46 of 108 community month-ends differ (usually ±1, some capacity). Not a date offset (checked ±1 day). Not replaced. Full list: historical-occupancy-dry-run-monthly-differences.csv.

## Previous vs proposed (Sep 2–Nov 30)
Existing values come from internal snapshots: v1.0 on Sep 2–3 (8 rows), v2.0 on Sep 4–Nov 30 (1,056). 621 of 1,064 community-days differ.
Flash week-ends, portfolio previous → official: Sep 5 840/1,006 → 852/1,014; Sep 12 883 → 852; Sep 19 888 → 856; Sep 26 892 → 861; Sep 30 905 → 866; Oct 3 904 → 868; Oct 10 900 → 865; Oct 17 906 → 871; Oct 24 907 → 870; Oct 31 914 → 880; Nov 7 909 → 876; Nov 14 915 → 884; Nov 21 920 → 888; Nov 28 919 → 888; Nov 30 928 → 892.
WK 4 (Nov 28): 919 is the v2.0 snapshot. Largest gaps: Esther 104 → 92 (snapshot was over its 103 capacity), Belmare 111 → 104, Middlefield 80 → 75, Woodlake 136 → 131.

## Proposed database changes (not applied)
1. Insert 1,080 community-day rows (Sep 2–Nov 30) into community_daily_occupancy_history under one new import batch with file provenance. Sep 1 and earlier untouched. Idempotent on (community, date, source).
2. New additive table for official care-type daily history (819 rows), because the existing table has no care-type key. Single-care communities use their community row.
3. New versions of wh_snapshot_asof and the daily history readers: for dates before Dec 1, 2026, official imports take precedence over v1.0/v2.0 snapshots. v3.0 snapshots are never overridden, and current occupancy is unchanged. Snapshot rows are not edited or relabelled.
4. Flash's current week and today keep the live v3.0 figure (894). Nov 30 history shows the official 892. The difference (Belmare, Woodlake) stays documented, with no exceptions.
## Rollback
Delete the rows for the one batch ID (and its care-type rows), then restore the previous reader definitions (captured before activation). Snapshots are unaffected.
## Downstream
Flash weeks/months, Occupancy Intelligence history, Sales occupancy history, Community Trends, Overview history, care-type breakdowns and CSV/PDF exports all read through the changed readers. Methodology notes get updated after validation.
