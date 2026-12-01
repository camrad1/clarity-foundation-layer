# Production smoke test — December 1, 2026

## Result

The updated application is being served at **https://clarityiq.life**. This was a brief, read-only smoke test, not a repeated performance benchmark or full regression test.

- Homepage, sign-in, Privacy and Terms returned HTTP 200 with correct Clarity IQ titles. `/about` redirected to the homepage.
- Using the requesting user's existing session, Overview, Sales Intelligence and Forecast Tracker opened successfully without an authentication bounce.
- Production JavaScript contains `wh_sales_summary_lite`, `gsc_api_coverage_dates`, `forecast_meeting_dates` and `forecast_move_meeting_date`, confirming the updated reporting and forecast code is served.
- December Forecast Tracker displays **Dec 2, Dec 9, Dec 16, Dec 23 and Dec 30**, all 12 community rows, and EOM Actual. No forecast values or meeting dates were edited.
- Overview and Sales both displayed current occupancy **896 / 1,014** (Overview 88.4%). Sales figures and charts populated. No observed reporting RPC returned an HTTP error during this check.
- December Google cards explicitly show no coverage rather than zero activity; November/YTD parity was already validated in the preceding report and was not repeated here.

## Remaining issues — documented, not changed

1. **Current occupancy cost:** prior live database measurements were about **7.2 seconds for the portfolio** and **0.8 seconds for Belmare**; Overview November previously settled in about **8.3 seconds**. Shared occupancy avoids duplicate calculation in Sales, but the calculation itself remains expensive. Future consideration: profile the authorized occupancy calculation and repeated watchlist work without altering weighted v3, financial/hotel eligibility, snapshots or history. Do not treat longer timeouts as optimization.
2. **Performance Journey:** still calls the full `wh_sales_summary` for current and prior periods. The preceding portfolio YTD full-summary measurement was **8.7 seconds**, versus **2.3 seconds** for lite; this is reader timing, not a measured Journey page load. Future consideration: inspect current/prior overlap and required fields before selectively reusing lightweight/shared readers, preserving full-history metric eligibility. Journey was not opened in this brief smoke test.
3. **WelcomeHome synchronization:** the preceding investigation found no incremental-enabled tables; selected tables, including Units and HousingContracts, refresh fully. Source-ID upserts rewrite returned rows without checking payload changes, and no usable returned update watermark was available. Future consideration: measure fetch/write cost and investigate reliable change detection with integrity checks before changing sync behavior. No jobs were triggered or schedules modified.
4. **Existing rendering warnings:** three React #418 hydration/text mismatch errors were captured across the signed-in page visits. The pages recovered and rendered; this is a qualification, not a clean-console pass. No fix was attempted.
5. **Overview display limitation:** December projected EOM and move-in/out snapshot cards remained dashes after the observation window, although Sales displayed move-in/out figures. No reporting RPC HTTP failure was observed. This discrepancy is recorded for future investigation, not classified as a timeout or corrected here.

Screenshots were inspected for sign-in, Overview and Forecast Tracker. Fixed observation waits were used, so elapsed script times are **not** page-load performance measurements. Password login/email delivery, administrative date editing, additional scopes and exports were outside this smoke test.

## Scope preserved

Documentation only: no application code, database records, permissions, financial settings, hotel rules, historical imports, snapshots, synchronization jobs or schedules were changed. No new publication was initiated; the existing production deployment was checked.