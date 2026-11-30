# Historical occupancy import — activation (Nov 30, 2026)
Approved by Cam: import Sep 2–Nov 30, keep existing Sep 1 rows.
- Batch 7c1e0d2a-5b44-4e0b-9a51-2026113000aa: 1,080 rows in community_daily_occupancy_history, 819 rows in community_daily_occupancy_history_care_types (new table, migration 0005). Data: import-data.sql.
- Readers (migration 0006, activate-readers.sql): legacy v1/v2 snapshots yield to official rows; v3.0 untouched. Snapshots not edited.
- Validated in preview: Flash Nov WK1 876, WK2 884, WK3 888, WK4 888 (was 919), WK5/current 894 (live v3); Sales Nov ending 892, beginning 880; notes and CSV notes updated.
- Rollback: rollback-readers.sql, then delete that batch's rows.
