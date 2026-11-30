# Clarity IQ — WelcomeHome occupancy correction review

**Status: implemented as a staged candidate and tested in an isolated database; not activated or published.**

Reviewed November 30, 2026. Preview and production share Lovable Cloud's database: applying this correction there would change production immediately, even without publishing. Consequently, no Cloud migration, source-data write, history repair, integration reset or synchronization change was performed.

## Confirmed root cause and correction

The active production `wh_unit_census_rows` counts qualifying financial `current`/`notice` housing contracts and uses that count as occupied capacity. It does not apply the imported contract `occupancy_point_factor`. It also coerces floor-plan points to integers and a minimum of one. `wh_community_capacity` passes these counts into the canonical current and Flash readers.

The staged canonical numerator is:

```sql
SUM(housing_contract.occupancy_point_factor * unit.floor_plan_occupancy_points)
```

Both inputs stay numeric. Valid zero remains zero; fractional values remain fractional through community, portfolio, care-type, Flash projection and snapshot/history calculations. Missing, negative or nonfinite factors/points are flagged, not defaulted to one. Unmatched occupied contracts are flagged. A materially unknown current numerator or denominator raises a data-quality error rather than displaying zero or a partial portfolio total. Snapshot creation also rejects unresolved source-quality warnings.

The imported floor-plan points, contract factors and unit care-type labels drive the calculation; no care-type assumptions, name heuristics, caps or community-specific adjustments were introduced. Existing financial-status eligibility, financial-date fallbacks, future reservations, cancellations/discards, inventory exclusions and mappings are preserved. Public WelcomeHome reporting documentation supports occupancy-point and shared-accommodation distinctions, but does not independently settle every organization's source configuration or Board date settings.

## All 12 communities: before and after

These are results from a read-only copy of November 30 production inputs, not newly published figures. Capacity is the existing applicable census denominator; its configured basis is unchanged.

| Community | Capacity | Previous occupied | Corrected occupied | Corrected occupancy |
|---|---:|---:|---:|---:|
| Battle Creek | 68 | 66 | 66 | 97.06% |
| Belmare | 120 | 111 | 105 | 87.50% |
| Middlefield Oaks | 98 | 80 | 75 | 76.53% |
| Shadow Mountain | 72 | 68 | 67 | 93.06% |
| Sonnet Hill | 78 | 72 | 72 | 92.31% |
| The Esther | 103 | 104 | 92 | 89.32% |
| The Laurel | 70 | 59 | 59 | 84.29% |
| The Rawlin | 72 | 69 | 69 | 95.83% |
| The Reserve | 64 | 33 | 33 | 51.56% |
| The Woodlake | 137 | 137 | 133 | 97.08% |
| Vineyard Henderson | 64 | 62 | 62 | 96.88% |
| Waterhouse Ridge | 68 | 61 | 61 | 89.71% |
| **Portfolio** | **1,014** | **922** | **894** | **88.17%** |

Previous portfolio occupancy was 90.93%. Corrected portfolio occupancy is **894 / 1,014**, not an average of community percentages. Source-reported financial resident census is separately **911**, versus **922 qualifying contracts**; neither is substituted for occupied capacity. Zero resident counts and multi-resident contracts explain why these measures can differ. This is not an independently verified physical resident census.

## Six WelcomeHome Board benchmarks

| Community | Your Nov 30 original CIQ | Current copied original CIQ | Corrected | Your Board value | Difference |
|---|---:|---:|---:|---:|---:|
| Belmare | 111 | 111 | 105 | 104 | +1 |
| The Esther | 104 | 104 | 92 | 92 | 0 |
| Sonnet Hill | 73 | 72 | 72 | 71 | +1 |
| The Woodlake | 137 | 137 | 133 | 132 | +1 |
| Vineyard Henderson | 62 | 62 | 62 | 62 | 0 |
| Middlefield Oaks | 81 | 80 | 75 | 75 | 0 |
| **Total** | **568** | **566** | **539** | **536** | **+3** |

The corrected figures reproduce all six weighted diagnostics. Your original six-community discrepancy was 32 spaces; the staged discrepancy is three, the 90.6% reduction you documented. Current original Sonnet/Middlefield figures differ from your earlier readings by one each; they were not forced back to earlier values. The precise changes between those readings require the original audit extracts.

### Evidence behind the remaining three spaces

Each unmatched community has exactly one eligible financial `notice` contract with physical status `prior`, contributing one weighted space:

| Community | Physical move-out | Financial move-out | Weighted contribution |
|---|---|---|---:|
| Belmare | Nov 29 | Nov 30 | 1 |
| Sonnet Hill | Nov 29 | Nov 30 | 1 |
| The Woodlake | Nov 4 | Dec 1 | 1 |

Excluding those contracts would numerically match the Board, but would switch eligibility toward physical occupancy or alter financial boundaries. **No such exclusion was introduced.** This is a concrete lead, not proof of the Board's methodology: its financial/physical mode, as-of cutoff and source configuration still need reconciliation. The latest recorded HousingContracts and Units synchronization succeeded for all 12 communities around 22:06–22:07 UTC, without recorded errors; stale row `ingested_at` alone is not proof that a synchronization failed.

## Testing and downstream validation

**41 automated tests passed, zero failed**, against PostgreSQL in a disposable local database. Production was used only for read-only inspection and copied inputs. Tests cover:

- Private couples, valid zero factors, 0.5/0.25 fractions, shared suites and one resident occupying two spaces.
- Financial current/notice/prior versus physical status, future financial dates, existing canceled/discarded eligibility and inventory exclusions.
- All 12 community figures, all six diagnostics, summed portfolio ratios and matching care-type totals.
- Resident census independent from occupied spaces and rooms; occupancy above 100% remains uncapped.
- Missing/invalid factors and missing source units fail safely; invalid snapshots are not marked successful.
- Unchanged Sales inquiry, tour, deposit, move-in and move-out results on populated event fixtures, with conflicting financial/physical dates to verify the financial settings remain in force.
- Flash, Sales and canonical current occupancy parity; fractional Flash projections.
- Numeric daily/monthly/community history, mixed legacy/v3 snapshots and untouched official historical imports.
- Existing successful snapshots remain unchanged on repeated writes; failed snapshots are retained, not silently replaced.
- Organization/community filtering and restricted helper grants in the isolated fixture.

The authorization tests use controlled local access-helper fixtures: they do **not** constitute full production RLS or per-role browser certification. The unchanged authorization predicates and scope helpers are retained in the candidate.

| Consumer | Result before activation |
|---|---|
| Executive Overview | Traced to current occupancy and per-community Flash; shared calculations tested. |
| Flash Report | Current/care-type totals and fractional projection arithmetic tested; Sunday–Saturday periods and event rules retained. |
| Occupancy Intelligence | Current and numeric historical readers tested. |
| Sales Intelligence | Occupancy parity and nonoccupancy event regression tested. |
| Community Trends | Numeric v3 history tested; nonoccupancy source predicates unchanged. |
| Performance Journey | Traced to canonical sales/journey event functions; unchanged events, not a substitute occupancy calculator. |
| Forecast | `forecast_eom_actuals` remains an unchanged move-in/out event reader; no forecast records changed. |
| Data Health | Reader and warning display prepared in a staged frontend patch; not active. |
| Nightly snapshots | v3 numeric writer and historical protection tested; scheduler unchanged. |

**Authenticated end-to-end dashboard/browser verification has not been completed against the correction.** The active preview still uses the original database functions. Merely opening it would not verify the staged correction. Client activation and those final checks remain gated on review; strict pre-production browser verification needs an isolated data environment, because this project's preview shares production data.

## Historical transition

No existing snapshots or validated historical imports are recalculated, overwritten or deleted. The inspected history contains eight v1 snapshots and 1,056 v2 snapshots, with no v3 snapshots.

The staged writer stores future weighted snapshots as **metric version 3.0**, using additive nullable numeric columns on the existing snapshot and care-type tables; legacy integer columns remain unchanged. Existing successful same-day snapshots are retained, so the first v3 capture will be a subsequent eligible community-local day, not a replacement of today's v2 row. Writing a past date from current state is rejected.

Version-aware readers return legacy values for legacy rows and numeric v3 values for v3 rows. Official history retains its existing precedence. Trends crossing activation will therefore contain a methodology transition, not a retrospective correction; an apparent drop at that boundary is not automatically a move-out. Snapshot JSON exposes the captured metric version(s). Existing failed snapshots are preserved and explicitly block same-date replacement pending separate review; the nightly process records that failure instead of silently reporting a successful replacement.

## Functions and files

**No production database function has been modified.** The staged package proposes:

- New `wh_unit_census_rows_v3` and `wh_community_capacity_v3` canonical numeric helpers.
- Updating JSON readers `wh_current_occupancy`, `wh_flash_occupancy`, `wh_sales_summary`, `wh_flash_report`, `wh_snapshot_asof` and the `wh_write_daily_snapshot` writer.
- New numeric readers `wh_occupancy_history_daily_v3`, `wh_occupancy_trend_v3`, `wh_occupancy_monthly_history_v3` and `community_trend_series_v3`, preserving existing integer-returning functions.
- Additive numeric snapshot columns; no column type changes, historical data updates or changes to existing policies.

Review package: `.lovable/reviews/occupancy-correction/` contains canonical SQL, a generated candidate, captured live definitions/helpers, isolated test schema, a generator, a read-only definition check and `frontend.patch`. The patch switches three historical readers/cache keys to v3 and adds occupancy metadata, source resident census and Data Health error/warning display; it has not been applied to live application files. Tests are in `src/lib/wh/occupancy-correction.test.ts`; `AGENTS.md` records staging/versioning safeguards and `roadmap.md` records the acceptance gate.

## Recommendation and remaining gates

The weighted canonical calculation is supported by the copied source inputs, supplied diagnostics and automated tests. Keep it staged until you review these findings, particularly the financial/physical Board differences and methodology transition. Do not use community exceptions to eliminate the remaining three spaces.

Before activation, refresh the read-only comparison if source inputs changed, recheck live definitions, and coordinate client-reader changes with database activation. Then verify signed-in portfolio and restricted-community dashboards, exports, care types, Data Health warnings and the first newly generated v3 snapshot. Publishing remains a separate action requiring your instruction. No Google integrations, recovery jobs, mappings, permissions or unrelated reporting rules were changed.

References: [WelcomeHome Occupancy Report](https://welcomehomesoftware.zendesk.com/hc/en-us/articles/4401916509844-Occupancy-Report), [Rent Roll Report](https://welcomehomesoftware.zendesk.com/hc/en-us/articles/4401923883412-Rent-Roll-Report), [Privacy Levels](https://welcomehomesoftware.zendesk.com/hc/en-us/articles/360061125632-Privacy-Levels-explained).
## Pre-activation checks (Nov 30, 2026 ~23:00 UTC)

- **Live definitions unchanged:** all 17 captured functions match their recorded fingerprints. Snapshots still 8 × v1.0 and 1,056 × v2.0; no v3.
- **Source inputs current:** latest HousingContracts/Units sync writes were 22:06–22:07 UTC, before the comparison inputs were copied, so the 12-community figures above (894 / 1,014) reflect the latest available records.
- **Rollback prepared:** `rollback.sql` restores the six replaced functions exactly as captured (grants are kept by replace) and removes the v3-only functions; additive v3 columns and any v3 snapshot rows are kept. Tested in the isolated database. Frontend rollback = restore the files in `frontend.patch` from the pre-activation commit and publish.
- **Security:** candidate keeps existing policies, scope predicates and restricted grants; new internal helpers are service-role only.

### Compatibility window (blocking until a publish time is agreed)

1. Applying the database change switches current occupancy in Executive Overview, Flash, Occupancy and Sales immediately in the published app; the published screens remain compatible (same data shape; values can now be fractional).
2. The published app's historical charts (Occupancy trend, monthly history, Community Trends) read the legacy whole-number snapshot columns. Version 3.0 snapshots leave those columns empty, so from the first v3 snapshot (next community-local overnight run, roughly 07:00–09:00 UTC) until the new frontend is published, those charts would show a gap for new days. Publishing the frontend before then avoids it.
3. A source data-quality problem (missing/invalid factor or points) now produces an error instead of a number on current-occupancy screens. This is intended, but would be visible in production.

Remaining reconciliation items: Belmare, Sonnet Hill and The Woodlake each include one financial-notice contract (physically moved out) the Board omits; kept by design.

## Activation (Nov 30, 2026 ~23:10 UTC)

- Database change applied as migration 0003 (byte-identical to the tested candidate) plus 0004 (55s time allowance on Flash Report and current occupancy; Flash took ~14s and timed out at the default 8s). Rollback: `rollback.sql`, then `ALTER FUNCTION ... RESET statement_timeout` for the two functions, and restore the frontend files.
- Frontend patch applied (v3 history readers, occupancy metadata, Data Health warnings) plus methodology-transition notes on Flash and Occupancy Intelligence. **Must be published before ~07:00 UTC Dec 1.**
- Live signed-in check: version 3.0; portfolio 894 / 1,014 = 88.17%; all 12 communities and care-type totals match the staged table; residents 911; no data-quality warnings. Overview, Flash, Occupancy, Sales, Community Trends, Data Health load without errors in preview. Nov sales metrics: 348 inquiries, 138 tours, 27 deposits, 46 move-ins, 36 move-outs.
- History readers still show legacy v2 values for Nov 30 and earlier (e.g. 928 on Nov 30), by design.
- Pending: first v3 snapshot (Dec 1), restricted-community role check, exports, GSC recovery check.
