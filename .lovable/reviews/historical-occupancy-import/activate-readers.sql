CREATE OR REPLACE FUNCTION public.wh_occupancy_history_daily(_org_id uuid, _scope uuid[], _start date, _end date)
 RETURNS TABLE(community_id uuid, d date, src text, census numeric, occupied numeric, beginning_occupied numeric, vacant numeric, notice numeric, reserved numeric, budget numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH snaps AS (
    SELECT sn.community_id, sn.snapshot_date AS d, 'snapshot'::text AS src,
           sn.census_units::numeric, sn.occupied_units::numeric,
           sn.occupied_units::numeric AS beginning_occupied,
           sn.vacant_units::numeric, sn.notice_count::numeric,
           sn.reserved_count::numeric, sn.budget_units::numeric
      FROM public.community_daily_snapshots sn
     WHERE sn.organization_id = _org_id
       AND sn.community_id = ANY(_scope)
       AND COALESCE(sn.status,'success') = 'success'
       AND COALESCE(sn.canonical_for_trend, true)
       AND (_start IS NULL OR sn.snapshot_date >= _start)
       AND (_end IS NULL OR sn.snapshot_date <= _end)
       AND (sn.metric_version = '3.0' OR NOT EXISTS (
             SELECT 1 FROM public.community_daily_occupancy_history oh
              WHERE oh.organization_id = sn.organization_id AND oh.community_id = sn.community_id
                AND oh.occupancy_date = sn.snapshot_date AND oh.source_type = 'official_daily_backfill'
                AND oh.ending_occupied_units IS NOT NULL))
  )
  SELECT * FROM snaps
  UNION ALL
  SELECT h.community_id, h.occupancy_date, 'official_backfill'::text,
         h.total_units, h.ending_occupied_units,
         COALESCE(h.beginning_occupied_units, h.ending_occupied_units),
         CASE WHEN h.total_units IS NOT NULL
              THEN h.total_units - h.ending_occupied_units END,
         NULL::numeric, NULL::numeric,
         (SELECT fb.budget_occupied_units::numeric
            FROM public.flash_occupancy_budgets fb
           WHERE fb.organization_id = _org_id AND fb.community_id = h.community_id
             AND fb.effective_start <= h.occupancy_date
             AND (fb.effective_end IS NULL OR fb.effective_end >= h.occupancy_date)
           ORDER BY fb.effective_start DESC LIMIT 1)
    FROM public.community_daily_occupancy_history h
   WHERE h.organization_id = _org_id
     AND h.community_id = ANY(_scope)
     AND h.source_type = 'official_daily_backfill'
     AND h.ending_occupied_units IS NOT NULL
     AND (_start IS NULL OR h.occupancy_date >= _start)
     AND (_end IS NULL OR h.occupancy_date <= _end)
     AND NOT EXISTS (SELECT 1 FROM snaps s
                      WHERE s.community_id = h.community_id AND s.d = h.occupancy_date);
$function$;

CREATE OR REPLACE FUNCTION public.wh_occupancy_history_daily_v3(_org_id uuid, _scope uuid[], _start date, _end date)
 RETURNS TABLE(community_id uuid, d date, src text, census numeric, occupied numeric, beginning_occupied numeric, vacant numeric, notice numeric, reserved numeric, budget numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH snaps AS (
    SELECT sn.community_id, sn.snapshot_date AS d, 'snapshot'::text AS src,
           (CASE WHEN sn.metric_version='3.0' THEN sn.census_units_v3 ELSE sn.census_units::numeric END)::numeric, (CASE WHEN sn.metric_version='3.0' THEN sn.occupied_units_v3 ELSE sn.occupied_units::numeric END)::numeric,
           (CASE WHEN sn.metric_version='3.0' THEN sn.occupied_units_v3 ELSE sn.occupied_units::numeric END)::numeric AS beginning_occupied,
           (CASE WHEN sn.metric_version='3.0' THEN sn.vacant_units_v3 ELSE sn.vacant_units::numeric END)::numeric, (CASE WHEN sn.metric_version='3.0' THEN sn.notice_count_v3 ELSE sn.notice_count::numeric END)::numeric,
           (CASE WHEN sn.metric_version='3.0' THEN sn.reserved_count_v3 ELSE sn.reserved_count::numeric END)::numeric, sn.budget_units::numeric
      FROM public.community_daily_snapshots sn
     WHERE sn.organization_id = _org_id
       AND sn.community_id = ANY(_scope)
       AND COALESCE(sn.status,'success') = 'success'
       AND COALESCE(sn.canonical_for_trend, true)
       AND (_start IS NULL OR sn.snapshot_date >= _start)
       AND (_end IS NULL OR sn.snapshot_date <= _end)
       AND (sn.metric_version = '3.0' OR NOT EXISTS (
             SELECT 1 FROM public.community_daily_occupancy_history oh
              WHERE oh.organization_id = sn.organization_id AND oh.community_id = sn.community_id
                AND oh.occupancy_date = sn.snapshot_date AND oh.source_type = 'official_daily_backfill'
                AND oh.ending_occupied_units IS NOT NULL))
  )
  SELECT * FROM snaps
  UNION ALL
  SELECT h.community_id, h.occupancy_date, 'official_backfill'::text,
         h.total_units, h.ending_occupied_units,
         COALESCE(h.beginning_occupied_units, h.ending_occupied_units),
         CASE WHEN h.total_units IS NOT NULL
              THEN h.total_units - h.ending_occupied_units END,
         NULL::numeric, NULL::numeric,
         (SELECT fb.budget_occupied_units::numeric
            FROM public.flash_occupancy_budgets fb
           WHERE fb.organization_id = _org_id AND fb.community_id = h.community_id
             AND fb.effective_start <= h.occupancy_date
             AND (fb.effective_end IS NULL OR fb.effective_end >= h.occupancy_date)
           ORDER BY fb.effective_start DESC LIMIT 1)
    FROM public.community_daily_occupancy_history h
   WHERE h.organization_id = _org_id
     AND h.community_id = ANY(_scope)
     AND h.source_type = 'official_daily_backfill'
     AND h.ending_occupied_units IS NOT NULL
     AND (_start IS NULL OR h.occupancy_date >= _start)
     AND (_end IS NULL OR h.occupancy_date <= _end)
     AND NOT EXISTS (SELECT 1 FROM snaps s
                      WHERE s.community_id = h.community_id AND s.d = h.occupancy_date);
$function$;

CREATE OR REPLACE FUNCTION public.wh_snapshot_asof(_org_id uuid, _scope uuid[], _date date, _tolerance integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE res jsonb;
BEGIN
  IF _scope IS NULL OR COALESCE(array_length(_scope,1),0) = 0 THEN RETURN NULL; END IF;

  WITH snap AS (
    SELECT DISTINCT ON (s.community_id) s.*
      FROM public.community_daily_snapshots s
     WHERE s.organization_id = _org_id
       AND s.community_id = ANY(_scope)
       AND s.status = 'success'
       AND COALESCE(s.canonical_for_trend, true)
       AND s.snapshot_date <= _date
       AND s.snapshot_date >= _date - GREATEST(_tolerance, 0)
       AND (s.metric_version = '3.0' OR NOT EXISTS (
             SELECT 1 FROM public.community_daily_occupancy_history oh
              WHERE oh.organization_id = s.organization_id AND oh.community_id = s.community_id
                AND oh.source_type = 'official_daily_backfill'
                AND oh.occupancy_date >= s.snapshot_date AND oh.occupancy_date <= _date))
     ORDER BY s.community_id, s.snapshot_date DESC
  ),
  back AS (
    SELECT DISTINCT ON (h.community_id) h.*
      FROM public.community_daily_occupancy_history h
     WHERE h.organization_id = _org_id
       AND h.community_id = ANY(_scope)
       AND h.source_type = 'official_daily_backfill'
       AND h.occupancy_date <= _date
       AND h.occupancy_date >= _date - GREATEST(_tolerance, 0)
       AND NOT EXISTS (SELECT 1 FROM snap sp WHERE sp.community_id = h.community_id)
     ORDER BY h.community_id, h.occupancy_date DESC
  ),
  latest AS (
    SELECT s.id, s.community_id, s.snapshot_date AS as_of_date, 'snapshot'::text AS src,
           s.total_unit_records::numeric AS total_unit_records, (CASE WHEN s.metric_version='3.0' THEN s.census_units_v3 ELSE s.census_units::numeric END)::numeric AS census_units,
           (CASE WHEN s.metric_version='3.0' THEN s.occupied_units_v3 ELSE s.occupied_units::numeric END)::numeric AS occupied_units, (CASE WHEN s.metric_version='3.0' THEN s.vacant_units_v3 ELSE s.vacant_units::numeric END)::numeric AS vacant_units,
           (CASE WHEN s.metric_version='3.0' THEN s.notice_count_v3 ELSE s.notice_count::numeric END)::numeric AS notice_count, (CASE WHEN s.metric_version='3.0' THEN s.reserved_count_v3 ELSE s.reserved_count::numeric END)::numeric AS reserved_count,
           s.off_census_units::numeric AS off_census_units, s.pseudo_units::numeric AS pseudo_units,
           s.inactive_units::numeric AS inactive_units, s.budget_units::numeric AS budget_units
      FROM snap s
    UNION ALL
    SELECT NULL::uuid, b.community_id, b.occupancy_date, 'official_backfill'::text,
           b.total_units, b.total_units, b.ending_occupied_units,
           CASE WHEN b.total_units IS NOT NULL THEN b.total_units - b.ending_occupied_units END,
           NULL, NULL, NULL, NULL, NULL,
           (SELECT fb.budget_occupied_units::numeric
              FROM public.flash_occupancy_budgets fb
             WHERE fb.organization_id = _org_id AND fb.community_id = b.community_id
               AND fb.effective_start <= b.occupancy_date
               AND (fb.effective_end IS NULL OR fb.effective_end >= b.occupancy_date)
             ORDER BY fb.effective_start DESC LIMIT 1)
      FROM back b
  ),
  ct AS (
    SELECT t.care_type_label,
           SUM((CASE WHEN t.metric_version='3.0' THEN t.census_units_v3 ELSE t.census_units::numeric END)) AS units,
           SUM((CASE WHEN t.metric_version='3.0' THEN t.occupied_units_v3 ELSE t.occupied_units::numeric END)) AS occupied
      FROM public.community_daily_snapshot_care_types t
      JOIN latest l ON l.id = t.snapshot_id
     GROUP BY t.care_type_label
  ),
  ct_off AS (
    SELECT o.care_type_label, o.total_units AS units, o.ending_occupied_units AS occupied
      FROM latest l
      JOIN public.community_daily_occupancy_history_care_types o
        ON o.organization_id = _org_id AND o.community_id = l.community_id
       AND o.occupancy_date = l.as_of_date AND o.source_type = 'official_daily_backfill'
     WHERE l.src = 'official_backfill'
    UNION ALL
    SELECT lbl.care_type_label, l.census_units, l.occupied_units
      FROM latest l
      CROSS JOIN LATERAL (
        SELECT max(t.care_type_label) AS care_type_label
          FROM public.community_daily_snapshot_care_types t
          JOIN public.community_daily_snapshots s2 ON s2.id = t.snapshot_id
         WHERE s2.organization_id = _org_id AND s2.community_id = l.community_id
           AND s2.snapshot_date BETWEEN _date - 60 AND _date + 60
        HAVING count(DISTINCT t.care_type_label) = 1) lbl
     WHERE l.src = 'official_backfill'
       AND NOT EXISTS (SELECT 1 FROM public.community_daily_occupancy_history_care_types o
                        WHERE o.organization_id = _org_id AND o.community_id = l.community_id
                          AND o.occupancy_date = l.as_of_date)
  ),
  ct_all AS (
    SELECT care_type_label, sum(units) AS units, sum(occupied) AS occupied
      FROM (SELECT * FROM ct UNION ALL SELECT * FROM ct_off) z
     GROUP BY care_type_label
  )
  SELECT CASE WHEN (SELECT count(*) FROM latest) = 0 THEN NULL ELSE jsonb_build_object(
    'metricVersions', (SELECT jsonb_agg(DISTINCT metric_version) FROM snap),
 'source', CASE
      WHEN (SELECT count(*) FROM latest WHERE src = 'official_backfill') = 0 THEN 'snapshot'
      WHEN (SELECT count(*) FROM latest WHERE src = 'snapshot') = 0 THEN 'official_backfill'
      ELSE 'mixed' END,
    'snapshotCommunities', (SELECT count(*)::int FROM latest WHERE src = 'snapshot'),
    'backfillCommunities', (SELECT count(*)::int FROM latest WHERE src = 'official_backfill'),
    'asOf', _date,
    'snapshotDate', (SELECT max(as_of_date) FROM latest),
    'oldestSnapshotDate', (SELECT min(as_of_date) FROM latest),
    'communitiesCovered', (SELECT count(*)::int FROM latest),
    'communitiesRequested', COALESCE(array_length(_scope,1), 0),
    'complete', (SELECT count(*) FROM latest) = COALESCE(array_length(_scope,1), 0),
    'totalUnits', (SELECT COALESCE(sum(total_unit_records),0)::int FROM latest),
    'censusUnits', (SELECT COALESCE(sum(census_units),0) FROM latest),
    'occupiedUnits', (SELECT COALESCE(sum(occupied_units),0) FROM latest),
    'vacantUnits', (SELECT COALESCE(sum(vacant_units),0) FROM latest),
    'noticeCount', (SELECT COALESCE(sum(notice_count),0) FROM latest),
    'reservedUnits', (SELECT COALESCE(sum(reserved_count),0) FROM latest),
    'offCensusUnits', (SELECT COALESCE(sum(off_census_units),0)::int FROM latest),
    'pseudoUnits', (SELECT COALESCE(sum(pseudo_units),0)::int FROM latest),
    'inactiveUnits', (SELECT COALESCE(sum(inactive_units),0)::int FROM latest),
    'excludedUnits', (SELECT COALESCE(sum(COALESCE(off_census_units,0) + COALESCE(pseudo_units,0) + COALESCE(inactive_units,0)),0)::int FROM latest),
    'budgetUnits', (SELECT NULLIF(round(COALESCE(sum(budget_units),0)),0)::int FROM latest),
    'occupancyPct', (SELECT CASE WHEN COALESCE(sum(census_units),0) = 0 THEN NULL
                          ELSE round(sum(occupied_units)::numeric / sum(census_units)::numeric, 6) END FROM latest),
    'byCareType', COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'careType', care_type_label, 'units', units, 'occupied', occupied) ORDER BY care_type_label) FROM ct_all), '[]'::jsonb)
  ) END INTO res;

  RETURN res;
END; $function$;
