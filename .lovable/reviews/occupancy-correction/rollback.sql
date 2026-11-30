-- ROLLBACK for metric v3 occupancy activation. Review-only; do NOT place in migration folders until needed.

-- Restores the six replaced functions byte-for-byte from the captured live definitions (CREATE OR REPLACE keeps grants),

-- then removes v3-only functions. Additive *_v3 snapshot columns and any v3 snapshot rows are intentionally KEPT.

-- Frontend rollback: git restore --source=<pre-activation commit> the files listed in frontend.patch, then publish.

CREATE OR REPLACE FUNCTION public.wh_current_occupancy(_org_id uuid, _community_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE scope uuid[]; today date := current_date; res jsonb;
BEGIN
  IF NOT public.has_org_access(_org_id) THEN
    RAISE EXCEPTION 'Not authorized for this organization';
  END IF;

  SELECT array_agg(c.id) INTO scope
    FROM public.communities c
   WHERE c.organization_id = _org_id
     AND public.has_community_access(c.id)
     AND (_community_ids IS NULL
          OR COALESCE(array_length(_community_ids, 1), 0) = 0
          OR c.id = ANY(_community_ids));
  scope := COALESCE(scope, ARRAY[]::uuid[]);

  WITH cap AS (SELECT * FROM public.wh_community_capacity(_org_id, scope)),
  r AS (SELECT * FROM public.wh_unit_census_rows(_org_id, scope)),
  pending AS (
    SELECT hc.community_id, count(*)::int AS n
      FROM public.wh_housing_contracts hc
     WHERE hc.organization_id = _org_id AND hc.community_id = ANY(scope)
       AND hc.discarded_at IS NULL
       AND lower(COALESCE(hc.financial_status, hc.status, '')) = 'future'
       AND COALESCE(hc.financial_move_in_date, hc.move_in_date) > today
     GROUP BY 1
  ),
  per AS (
    SELECT c.community_id AS id, c.name, c.capacity_basis,
           c.configured_capacity AS configured_units,
           c.total_unit_records, c.excluded_units, c.off_census_units,
           c.pseudo_units, c.inactive_units,
           c.census_rooms, c.census_capacity, c.configured_capacity,
           c.occupied_rooms, c.occupied_capacity,
           c.canonical_census AS census_units,
           c.canonical_occupied AS occupied_units,
           c.notice_capacity AS notice_units,
           c.reserved_capacity AS reserved_units,
           COALESCE((SELECT n FROM pending p WHERE p.community_id = c.community_id), 0) AS pending_move_ins,
           COALESCE((SELECT jsonb_agg(jsonb_build_object(
                       'careType', q.care_type, 'units', q.units, 'occupied', q.occupied,
                       'rooms', q.rooms, 'capacity', q.capacity) ORDER BY q.care_type)
                     FROM (SELECT r.care_type,
                                  SUM(CASE WHEN c.capacity_basis = 'rooms' THEN 1 ELSE r.points END)::int AS units,
                                  SUM(r.occupied_capacity)::int AS occupied,
                                  count(*)::int AS rooms, SUM(r.points)::int AS capacity
                             FROM r WHERE r.community_id = c.community_id AND r.exclusion_reason IS NULL
                            GROUP BY r.care_type) q), '[]'::jsonb) AS by_care_type
      FROM cap c
  ),
  per2 AS (
    SELECT per.*,
           CASE WHEN census_units = 0 THEN NULL
                ELSE round(occupied_units::numeric / census_units::numeric, 6) END AS occupancy_pct,
           (census_units - occupied_units) AS vacant_units,
           (configured_units IS NOT NULL AND census_units > 0 AND configured_units <> census_units) AS unit_count_discrepancy
      FROM per
  )
  SELECT jsonb_build_object(
    'asOf', today,
    'basis', 'contract_financial_status',
    'communities', COALESCE((SELECT jsonb_agg(to_jsonb(per2) ORDER BY per2.name) FROM per2), '[]'::jsonb),
    'totals', (SELECT jsonb_build_object(
        'totalUnitRecords', COALESCE(sum(total_unit_records), 0)::int,
        'excludedUnits', COALESCE(sum(excluded_units), 0)::int,
        'offCensusUnits', COALESCE(sum(off_census_units), 0)::int,
        'pseudoUnits', COALESCE(sum(pseudo_units), 0)::int,
        'inactiveUnits', COALESCE(sum(inactive_units), 0)::int,
        'censusRooms', COALESCE(sum(census_rooms), 0)::int,
        'censusCapacity', COALESCE(sum(census_capacity), 0)::int,
        'occupiedRooms', COALESCE(sum(occupied_rooms), 0)::int,
        'occupiedCapacity', COALESCE(sum(occupied_capacity), 0)::int,
        'censusUnits', COALESCE(sum(census_units), 0)::int,
        'occupiedUnits', COALESCE(sum(occupied_units), 0)::int,
        'vacantUnits', COALESCE(sum(vacant_units), 0)::int,
        'noticeUnits', COALESCE(sum(notice_units), 0)::int,
        'reservedUnits', COALESCE(sum(reserved_units), 0)::int,
        'pendingMoveIns', COALESCE(sum(pending_move_ins), 0)::int,
        'configuredUnits', sum(configured_units)::int,
        'occupancyPct', CASE WHEN COALESCE(sum(census_units), 0) = 0 THEN NULL
             ELSE round(sum(occupied_units)::numeric / sum(census_units)::numeric, 6) END
      ) FROM per2)
  ) INTO res;

  RETURN res;
END; $function$;

CREATE OR REPLACE FUNCTION public.wh_flash_occupancy(_org_id uuid, _scope uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE today date := current_date; res jsonb;
BEGIN
  WITH cap AS (SELECT * FROM public.wh_community_capacity(_org_id, _scope)),
  r AS (SELECT * FROM public.wh_unit_census_rows(_org_id, _scope)),
  ctq AS (
    SELECT r.care_type,
           SUM(CASE WHEN c.capacity_basis = 'rooms' THEN 1 ELSE r.points END)::int AS units,
           SUM(r.occupied_capacity)::int AS occupied,
           SUM(1)::int AS rooms,
           SUM(r.points)::int AS capacity,
           SUM(r.occupied_room)::int AS occupied_rooms,
           SUM(r.occupied_capacity)::int AS occupied_capacity
      FROM r JOIN cap c ON c.community_id = r.community_id
     WHERE r.exclusion_reason IS NULL
     GROUP BY r.care_type
  )
  SELECT jsonb_build_object(
    'asOf', today,
    'basis', 'contract_financial_status',
    'capacityBasis', CASE WHEN (SELECT count(DISTINCT capacity_basis) FROM cap) = 1
                          THEN (SELECT min(capacity_basis) FROM cap) ELSE 'mixed' END,
    'totalUnits', (SELECT COALESCE(sum(total_unit_records),0)::int FROM cap),
    'excludedUnits', (SELECT COALESCE(sum(excluded_units),0)::int FROM cap),
    'pseudoUnits', (SELECT COALESCE(sum(pseudo_units),0)::int FROM cap),
    'offCensusUnits', (SELECT COALESCE(sum(off_census_units),0)::int FROM cap),
    'inactiveUnits', (SELECT COALESCE(sum(inactive_units),0)::int FROM cap),
    'censusRooms', (SELECT COALESCE(sum(census_rooms),0)::int FROM cap),
    'censusCapacity', (SELECT COALESCE(sum(census_capacity),0)::int FROM cap),
    'configuredCapacity', (SELECT sum(configured_capacity)::int FROM cap),
    'occupiedRooms', (SELECT COALESCE(sum(occupied_rooms),0)::int FROM cap),
    'occupiedCapacity', (SELECT COALESCE(sum(occupied_capacity),0)::int FROM cap),
    'censusUnits', (SELECT COALESCE(sum(canonical_census),0)::int FROM cap),
    'occupiedUnits', (SELECT COALESCE(sum(canonical_occupied),0)::int FROM cap),
    'vacantUnits', (SELECT COALESCE(sum(canonical_census) - sum(canonical_occupied),0)::int FROM cap),
    'reservedUnits', (SELECT COALESCE(sum(reserved_capacity),0)::int FROM cap),
    'noticeCount', (SELECT COALESCE(sum(notice_capacity),0)::int FROM cap),
    'byCareType', COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'careType', care_type, 'units', units, 'occupied', occupied,
          'rooms', rooms, 'capacity', capacity,
          'occupiedRooms', occupied_rooms, 'occupiedCapacity', occupied_capacity)
          ORDER BY care_type) FROM ctq), '[]'::jsonb)
  ) INTO res;
  RETURN res;
END; $function$;

CREATE OR REPLACE FUNCTION public.wh_sales_summary(_org_id uuid, _start date, _end date, _community_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '55s'
AS $function$
DECLARE
  s record;
  scope uuid[];
  tour_ids text[];
  retour_ids text[];
  hot_ids text[];
  ok_ids text[];
  ok_labels text[];
  now_ts timestamptz := now();
  today date := current_date;
  res jsonb;
  pseudo_patterns text[];
  v_occ jsonb;
BEGIN
  IF NOT public.has_org_access(_org_id) THEN
    RAISE EXCEPTION 'Not authorized for this organization';
  END IF;

  -- Heavy executive report: allow up to 60s for this request (default role limit is 8s).
  PERFORM set_config('statement_timeout', '60s', true);

  SELECT array_agg(c.id) INTO scope
    FROM public.communities c
   WHERE c.organization_id = _org_id
     AND public.has_community_access(c.id)
     AND (_community_ids IS NULL
          OR COALESCE(array_length(_community_ids, 1), 0) = 0
          OR c.id = ANY(_community_ids));
  scope := COALESCE(scope, ARRAY[]::uuid[]);
  v_occ := public.wh_flash_occupancy(_org_id, scope);

  SELECT COALESCE(x.inquiry_date_field, 'created_at_source') AS inquiry_date_field,
         COALESCE(x.move_in_date_field, 'move_in_date') AS move_in_date_field,
         COALESCE(x.move_out_date_field, 'move_out_date') AS move_out_date_field,
         COALESCE(x.deposit_source, 'deposit_transactions') AS deposit_source,
         COALESCE(x.stalled_threshold_days, 14) AS stalled_threshold_days,
         COALESCE(x.hot_no_activity_mode, 'none_scheduled') AS hot_no_activity_mode,
         COALESCE(x.exclude_merged_prospects, true) AS exclude_merged_prospects,
         COALESCE(x.exclude_discarded_prospects, true) AS exclude_discarded_prospects
    INTO s
    FROM (SELECT 1) d
    LEFT JOIN public.wh_settings x ON x.organization_id = _org_id;

  SELECT array_agg(activity_type_id) INTO tour_ids
    FROM public.wh_activity_type_mappings
   WHERE organization_id = _org_id AND category = 'tour';
  SELECT array_agg(activity_type_id) INTO retour_ids
    FROM public.wh_activity_type_mappings
   WHERE organization_id = _org_id AND category = 're_tour';
  SELECT array_agg(sm.score_id) INTO hot_ids
    FROM public.wh_score_mappings sm
   WHERE sm.organization_id = _org_id AND sm.level = 'hot';
  ok_ids := public.wh_successful_result_ids(_org_id);
  ok_labels := public.wh_successful_result_labels(_org_id);
  SELECT COALESCE(x.pseudo_unit_patterns, ARRAY['WAITLIST']::text[]) INTO pseudo_patterns
    FROM (SELECT 1) dd LEFT JOIN public.wh_settings x ON x.organization_id = _org_id;
  pseudo_patterns := COALESCE(pseudo_patterns, ARRAY['WAITLIST']::text[]);

  WITH p AS (
    SELECT pr.id, pr.source_id, pr.community_id, pr.status, pr.stage_id, pr.score_id, pr.score_label,
           pr.lead_source_id, pr.current_sales_counselor_id, pr.merged_into_prospect_id,
           pr.discarded_at, pr.last_contact_at, pr.created_at_source,
           pr.next_activity_scheduled_at, pr.metadata,
           (CASE s.inquiry_date_field
              WHEN 'initial_contact_at' THEN pr.initial_contact_at
              WHEN 'active_at' THEN pr.active_at
              ELSE pr.created_at_source END
              AT TIME ZONE COALESCE(c.timezone, 'UTC'))::date AS inq_local_date
      FROM public.wh_prospects pr
      LEFT JOIN public.communities c ON c.id = pr.community_id
     WHERE pr.organization_id = _org_id
       AND pr.community_id = ANY(scope)
  ),
  pc AS (
    SELECT * FROM p
     WHERE (NOT s.exclude_merged_prospects OR merged_into_prospect_id IS NULL)
       AND (NOT s.exclude_discarded_prospects OR discarded_at IS NULL)
  ),
  open_p AS (
    SELECT * FROM pc
     WHERE discarded_at IS NULL AND merged_into_prospect_id IS NULL
       AND lower(COALESCE(status, '')) NOT IN ('closed', 'lost', 'inactive')
  ),
  a AS (
    SELECT ac.id, ac.activity_type_id, ac.user_id_source, ac.prospect_source_id,
           ac.completed_at, ac.completed_local_date, ac.discarded_at,
           ac.result_label, ac.first_completed_of_type,
           (ac.result_id IS NOT NULL AND ac.result_id = ANY(ok_ids)) AS ok
      FROM public.wh_activities ac
     WHERE ac.organization_id = _org_id
       AND ac.community_id = ANY(scope)
  ),
  ap AS (
    SELECT * FROM a
     WHERE discarded_at IS NULL AND completed_at IS NOT NULL
       AND completed_local_date BETWEEN _start AND _end
  ),
  tours_all AS (
    SELECT * FROM ap WHERE tour_ids IS NOT NULL AND activity_type_id = ANY(tour_ids)
  ),
  tours_ok AS (SELECT * FROM tours_all WHERE ok),
  k AS (
    SELECT hc.id, hc.prospect_source_id, hc.unit_source_id, hc.notice_date,
           hc.count_move_in, hc.count_move_out, hc.sales_counselor_id,
           hc.deposit_amount, hc.deposit_received_date,
           (hc.lease_canceled_on IS NOT NULL) AS canceled,
           (CASE WHEN s.move_in_date_field = 'financial_move_in_date'
                 THEN hc.financial_move_in_date ELSE hc.move_in_date END) AS mi_date,
           (CASE WHEN s.move_out_date_field = 'financial_move_out_date'
                 THEN hc.financial_move_out_date ELSE hc.move_out_date END) AS mo_date
      FROM public.wh_housing_contracts hc
     WHERE hc.organization_id = _org_id
       AND hc.community_id = ANY(scope)
  ),
  kc AS (SELECT * FROM k WHERE NOT canceled),
  dall AS (
    SELECT dt.id, dt.prospect_source_id, dt.occurred_local_date, dt.amount,
           dt.transaction_type, dt.deposit_type,
           COALESCE(dt.prospect_source_id, dt.resident_source_id, dt.source_id) AS depositor_key,
           dt.community_id
      FROM public.wh_deposit_transactions dt
     WHERE dt.organization_id = _org_id
       AND dt.community_id = ANY(scope)
       AND dt.discarded_at IS NULL
  ),
  dp AS (
    SELECT * FROM dall
     WHERE transaction_type = 'Deposit' AND deposit_type = 'Deposit'
  ),
  dp_period AS (
    SELECT * FROM dp WHERE occurred_local_date BETWEEN _start AND _end
  ),
  depositors AS (
    SELECT DISTINCT community_id, depositor_key
      FROM dp_period WHERE COALESCE(amount, 0) > 0
  ),
  u AS (
    SELECT un.off_census, un.source_id,
           public.wh_unit_census_exclusion(un.unit_number, un.unit_name, un.floor_plan_label,
                                           un.off_census, un.discarded_at, un.status,
                                           pseudo_patterns) AS exclusion_reason
      FROM public.wh_units un
     WHERE un.organization_id = _org_id
       AND un.community_id = ANY(scope)
  ),
  cohort AS (SELECT * FROM pc WHERE inq_local_date BETWEEN _start AND _end),
  counselor_rows AS (
    SELECT user_id_source AS cid, count(*)::int AS acts,
           count(*) FILTER (WHERE ok AND tour_ids IS NOT NULL AND activity_type_id = ANY(tour_ids))::int AS tours,
           0 AS move_ins, 0 AS pipeline
      FROM ap WHERE user_id_source IS NOT NULL GROUP BY 1
    UNION ALL
    SELECT sales_counselor_id, 0, 0, count(*)::int, 0
      FROM kc WHERE sales_counselor_id IS NOT NULL AND count_move_in IS TRUE
       AND mi_date BETWEEN _start AND _end GROUP BY 1
    UNION ALL
    SELECT current_sales_counselor_id, 0, 0, 0, count(*)::int
      FROM open_p WHERE current_sales_counselor_id IS NOT NULL GROUP BY 1
  ),
  source_rows AS (
    SELECT COALESCE(lead_source_id, 'unknown') AS sid, count(*)::int AS inquiries, 0 AS tours, 0 AS move_ins
      FROM cohort GROUP BY 1
    UNION ALL
    -- Tours attributed through the touring prospect's recorded WelcomeHome lead
    -- source. Same tours_ok set as the headline tour metric (mapped tour type,
    -- successful result, completed in period); re-tours stay included exactly as
    -- in the headline count.
    SELECT COALESCE(pp.lead_source_id, 'unknown'), 0, count(*)::int, 0
      FROM tours_ok t JOIN p pp ON pp.source_id = t.prospect_source_id GROUP BY 1
    UNION ALL
    SELECT COALESCE(pp.lead_source_id, 'unknown'), 0, 0, count(*)::int
      FROM kc JOIN p pp ON pp.source_id = kc.prospect_source_id
     WHERE kc.count_move_in IS TRUE AND kc.mi_date BETWEEN _start AND _end GROUP BY 1
  )
  SELECT jsonb_build_object(
    'settings', to_jsonb(s),
    'mappings', jsonb_build_object(
      'tour', COALESCE(array_length(tour_ids, 1), 0) > 0,
      're_tour', COALESCE(array_length(retour_ids, 1), 0) > 0,
      'hot', COALESCE(array_length(hot_ids, 1), 0) > 0
    ),
    'exclusions', (SELECT jsonb_build_object(
        'total', count(*)::int,
        'merged', count(*) FILTER (WHERE merged_into_prospect_id IS NOT NULL)::int,
        'discarded', count(*) FILTER (WHERE discarded_at IS NOT NULL AND merged_into_prospect_id IS NULL)::int,
        'countable', (SELECT count(*)::int FROM pc)
      ) FROM p),
    'inquiries', (SELECT count(*)::int FROM cohort),
    'tours', (SELECT count(*)::int FROM tours_ok),
    'reTours', (SELECT count(*)::int FROM tours_ok WHERE first_completed_of_type IS FALSE),
    'tourRecon', jsonb_build_object(
      'totalTourActivities', (SELECT count(*)::int FROM tours_all),
      'successfulTours', (SELECT count(*)::int FROM tours_ok),
      'initialTours', (SELECT count(*)::int FROM tours_ok WHERE first_completed_of_type IS TRUE),
      'repeatTours', (SELECT count(*)::int FROM tours_ok WHERE first_completed_of_type IS FALSE),
      'unsuccessfulTours', (SELECT count(*)::int FROM tours_all WHERE NOT ok),
      'successfulResultLabels', to_jsonb(ok_labels),
      'sourceAttributed', (SELECT count(*)::int FROM tours_ok t JOIN p pp ON pp.source_id = t.prospect_source_id),
      'byResult', COALESCE((SELECT jsonb_agg(x ORDER BY x->>'n' DESC) FROM (
          SELECT jsonb_build_object('result', COALESCE(result_label, 'unknown'),
                                    'successful', bool_or(ok),
                                    'n', count(*)::int) AS x
            FROM tours_all GROUP BY COALESCE(result_label, 'unknown')) q), '[]'::jsonb)
    ),
    'deposits', (SELECT count(*)::int FROM depositors),
    'depositRecon', jsonb_build_object(
      'depositors', (SELECT count(*)::int FROM depositors),
      'fromTransactions', (SELECT count(*)::int FROM dp_period),
      'zeroAmountRows', (SELECT count(*)::int FROM dp_period WHERE COALESCE(amount, 0) = 0),
      'fromContracts', (SELECT count(*)::int FROM k WHERE deposit_amount IS NOT NULL AND deposit_received_date BETWEEN _start AND _end),
      'refunds', (SELECT count(*)::int FROM dall WHERE transaction_type = 'Refund' AND occurred_local_date BETWEEN _start AND _end),
      'waitlist', (SELECT count(*)::int FROM dall WHERE transaction_type = 'Deposit' AND deposit_type = 'Waitlist Deposit' AND occurred_local_date BETWEEN _start AND _end),
      'otherTypes', (SELECT count(*)::int FROM dall WHERE transaction_type = 'Deposit' AND COALESCE(deposit_type, '') NOT IN ('Deposit', 'Waitlist Deposit') AND occurred_local_date BETWEEN _start AND _end)
    ),
    'moveIns', (SELECT count(*)::int FROM kc WHERE count_move_in IS TRUE AND mi_date BETWEEN _start AND _end),
    'moveOuts', (SELECT count(*)::int FROM kc WHERE count_move_out IS TRUE AND mo_date BETWEEN _start AND _end),
    'moveRecon', jsonb_build_object(
      'moveIns', (SELECT count(*)::int FROM kc WHERE count_move_in IS TRUE AND mi_date BETWEEN _start AND _end),
      'transferIns', (SELECT count(*)::int FROM kc WHERE COALESCE(count_move_in, false) = false AND mi_date BETWEEN _start AND _end),
      'canceledMoveIns', (SELECT count(*)::int FROM k WHERE canceled AND count_move_in IS TRUE AND mi_date BETWEEN _start AND _end),
      'moveOuts', (SELECT count(*)::int FROM kc WHERE count_move_out IS TRUE AND mo_date BETWEEN _start AND _end),
      'transferOuts', (SELECT count(*)::int FROM kc WHERE COALESCE(count_move_out, false) = false AND mo_date BETWEEN _start AND _end),
      'canceledMoveOuts', (SELECT count(*)::int FROM k WHERE canceled AND count_move_out IS TRUE AND mo_date BETWEEN _start AND _end)
    ),
    'pending', jsonb_build_object(
      'pendingIn', (SELECT count(*)::int FROM kc WHERE count_move_in IS TRUE AND mi_date > today),
      'pendingOut', (SELECT count(*)::int FROM kc WHERE count_move_out IS TRUE AND mo_date > today)
    ),
    'pipeline', (SELECT count(*)::int FROM open_p),
    'hot', (SELECT count(*)::int FROM open_p WHERE lower(COALESCE(status, '')) = 'open' AND public.wh_is_hot_score(_org_id, score_id, score_label)),
    'hotNoActivity', (SELECT count(*)::int FROM open_p
        WHERE lower(COALESCE(status, '')) = 'open' AND public.wh_is_hot_score(_org_id, score_id, score_label)
          AND (next_activity_scheduled_at IS NULL
               OR (s.hot_no_activity_mode = 'none_or_overdue' AND next_activity_scheduled_at < now_ts))),
    'stalled', (SELECT count(*)::int FROM open_p
        WHERE COALESCE(last_contact_at, created_at_source) IS NULL
           OR COALESCE(last_contact_at, created_at_source) < now_ts - make_interval(days => s.stalled_threshold_days)),
    'overdue', (SELECT count(*)::int FROM open_p
        WHERE next_activity_scheduled_at IS NOT NULL AND next_activity_scheduled_at < now_ts),
    'cohort', jsonb_build_object(
      'cohortSize', (SELECT count(*)::int FROM cohort),
      'toured', CASE WHEN COALESCE(array_length(tour_ids, 1), 0) = 0 THEN NULL ELSE
        (SELECT count(DISTINCT a.prospect_source_id)::int FROM a
          JOIN cohort ch ON ch.source_id = a.prospect_source_id
         WHERE a.discarded_at IS NULL AND a.completed_at IS NOT NULL
           AND a.ok AND a.activity_type_id = ANY(tour_ids)) END,
      'deposited', (SELECT count(DISTINCT dp.prospect_source_id)::int FROM dp
          JOIN cohort ch ON ch.source_id = dp.prospect_source_id),
      'movedIn', (SELECT count(DISTINCT kc.prospect_source_id)::int FROM kc
          JOIN cohort ch ON ch.source_id = kc.prospect_source_id
         WHERE kc.count_move_in IS TRUE),
      'linkageCoverage', (SELECT CASE WHEN count(*) = 0 THEN NULL
            ELSE count(*) FILTER (WHERE prospect_source_id IS NOT NULL)::numeric / count(*)::numeric END
          FROM ap)
    ),
    'counselors', COALESCE((SELECT jsonb_agg(x ORDER BY x->>'activities' DESC) FROM (
        SELECT jsonb_build_object('id', cid, 'activities', sum(acts)::int, 'tours', sum(tours)::int,
                                  'moveIns', sum(move_ins)::int, 'pipeline', sum(pipeline)::int) AS x
          FROM counselor_rows GROUP BY cid) q), '[]'::jsonb),
    'leadSources', COALESCE((SELECT jsonb_agg(x) FROM (
        SELECT jsonb_build_object('id', sid, 'inquiries', sum(inquiries)::int, 'tours', sum(tours)::int,
                                  'moveIns', sum(move_ins)::int) AS x
          FROM source_rows GROUP BY sid ORDER BY sum(inquiries) DESC) q), '[]'::jsonb),
    'utm', (SELECT jsonb_build_object(
        'total', count(*)::int,
        'counts', jsonb_build_object(
          'utm_source', count(*) FILTER (WHERE metadata->>'utm_source' IS NOT NULL)::int,
          'utm_medium', count(*) FILTER (WHERE metadata->>'utm_medium' IS NOT NULL)::int,
          'utm_campaign', count(*) FILTER (WHERE metadata->>'utm_campaign' IS NOT NULL)::int,
          'utm_term', count(*) FILTER (WHERE metadata->>'utm_term' IS NOT NULL)::int,
          'utm_content', count(*) FILTER (WHERE metadata->>'utm_content' IS NOT NULL)::int
        )) FROM pc),
    'occupancy', v_occ
      || jsonb_build_object(
           'occupiedUnitsCandidate', (v_occ->>'occupiedUnits')::int,
           'pendingMoveIns', (SELECT count(*)::int FROM k WHERE count_move_in IS TRUE AND mi_date > today)),
    'stageDistribution', COALESCE((SELECT jsonb_agg(x ORDER BY x->>'n' DESC) FROM (
        SELECT jsonb_build_object('id', COALESCE(stage_id, 'unknown'), 'n', count(*)::int) AS x
          FROM open_p GROUP BY COALESCE(stage_id, 'unknown')) q), '[]'::jsonb),
    'generatedAt', now_ts
  ) INTO res;

  RETURN res;
END; $function$;

CREATE OR REPLACE FUNCTION public.wh_flash_report(_org_id uuid, _start date, _end date, _month date, _community_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  scope uuid[];
  today date := current_date;
  m_start date := date_trunc('month', _month)::date;
  m_end date := (date_trunc('month', _month) + interval '1 month - 1 day')::date;
  nm_start date := (date_trunc('month', _month) + interval '1 month')::date;
  nm_end date := (date_trunc('month', _month) + interval '2 month - 1 day')::date;
  ws date; we date; cs date; ce date; idx int := 0;
  weeks jsonb := '[]'::jsonb;
  occ jsonb; week_occ jsonb; row_json jsonb;
  cur_occupied int; census int;
  month_json jsonb; week_json jsonb;
  month_closed boolean; month_active boolean;
  month_metrics jsonb; wk_metrics jsonb; week_proj jsonb;
  m_pend_in int; m_pend_out int; proj_occ int;
  wk_in int; wk_out int; running int;
  proj_json jsonb; null_proj jsonb; null_events jsonb;
BEGIN
  scope := public.wh_flash_scope(_org_id, _community_ids);
  occ := public.wh_flash_occupancy(_org_id, scope);
  cur_occupied := COALESCE((occ->>'occupiedUnits')::int, 0);
  census := COALESCE((occ->>'censusUnits')::int, 0);
  month_closed := today > m_end;
  month_active := today BETWEEN m_start AND m_end;

  -- Month rollup: ALL remaining pending activity for the rest of the selected
  -- month as of today. Used by the Current Summary and the month row.
  month_metrics := public.wh_flash_period_metrics(_org_id, scope, m_start, m_end);
  m_pend_in := COALESCE((month_metrics->>'pendingIn')::int, 0);
  m_pend_out := COALESCE((month_metrics->>'pendingOut')::int, 0);
  proj_occ := cur_occupied + m_pend_in - m_pend_out;

  IF month_active AND census > 0 THEN
    proj_json := jsonb_build_object(
      'pendingIn', m_pend_in,
      'pendingOut', m_pend_out,
      'pendingNet', m_pend_in - m_pend_out,
      'projectedOccupiedUnits', proj_occ,
      'projectedCensusUnits', census,
      'projectedOccupancyPct', round((proj_occ::numeric / census) * 100, 4),
      'projectedOverCapacity', proj_occ > census,
      'projectedBasis', 'current_occupancy_plus_pending');
  ELSE
    proj_json := jsonb_build_object(
      'pendingIn', NULL, 'pendingOut', NULL, 'pendingNet', NULL,
      'projectedOccupiedUnits', NULL, 'projectedOccupancyPct', NULL,
      'projectedOverCapacity', false,
      'projectedBasis', 'unavailable_no_historical_pending_state');
  END IF;

  null_proj := jsonb_build_object(
    'pendingIn', NULL, 'pendingOut', NULL, 'pendingNet', NULL,
    'projectedOccupiedUnits', NULL, 'projectedOccupancyPct', NULL,
    'projectedOverCapacity', false,
    'projectedBasis', 'unavailable_no_historical_pending_state');

  -- Actual weekly event metrics do not exist before the period occurs.
  null_events := jsonb_build_object(
    'inquiries', NULL, 'outreach', NULL, 'tours', NULL, 'reTours', NULL,
    'moveIns', NULL, 'moveOuts', NULL, 'net', NULL);

  running := cur_occupied;
  ws := public.flash_week_start(m_start);
  LOOP
    we := ws + 6;
    EXIT WHEN ws > m_end;
    cs := GREATEST(ws, m_start);
    ce := LEAST(we, m_end);
    idx := idx + 1;
    IF today BETWEEN cs AND ce THEN
      week_occ := occ || jsonb_build_object('source', 'current');
    ELSIF cs > today THEN
      week_occ := NULL;
    ELSE
      week_occ := public.wh_snapshot_asof(_org_id, scope, ce, 1);
    END IF;

    -- Pending MIMO bucketed by the week containing the expected move date.
    wk_metrics := public.wh_flash_period_metrics(_org_id, scope, cs, ce);
    wk_in := COALESCE((wk_metrics->>'pendingIn')::int, 0);
    wk_out := COALESCE((wk_metrics->>'pendingOut')::int, 0);

    IF month_active AND census > 0 AND ce >= today THEN
      running := running + wk_in - wk_out;
      week_proj := jsonb_build_object(
        'pendingIn', wk_in,
        'pendingOut', wk_out,
        'pendingNet', wk_in - wk_out,
        'projectedOccupiedUnits', running,
        'projectedCensusUnits', census,
        'projectedOccupancyPct', round((running::numeric / census) * 100, 4),
        'projectedOverCapacity', running > census,
        'projectedBasis', 'cumulative_pending_by_week');
    ELSE
      -- Completed weeks have no preserved point-in-time pending checkpoint.
      week_proj := null_proj;
    END IF;

    IF cs > today THEN
      -- Future week: no completed activity yet, but pending MIMO may be known.
      row_json := jsonb_build_object('start', cs, 'end', ce, 'outreachMapped', true)
        || null_events || week_proj;
    ELSE
      row_json := wk_metrics || week_proj;
    END IF;

    row_json := row_json || jsonb_build_object(
      'label', 'WK ' || idx,
      'isCurrent', (today BETWEEN cs AND ce),
      'budget', CASE WHEN cs > today THEN NULL
                     ELSE public.flash_budget_units(_org_id, scope, ce) END,
      'occupancy', week_occ);

    weeks := weeks || jsonb_build_array(row_json);
    ws := ws + 7;
  END LOOP;

  month_json := month_metrics
    || jsonb_build_object('label', CASE WHEN month_closed THEN 'MONTH END' ELSE 'MONTH TO DATE' END,
                          'isMonthClosed', month_closed,
                          'budget', CASE WHEN month_closed
                                         THEN public.flash_budget_units(_org_id, scope, m_end)
                                         ELSE NULL END,
                          'occupancy', CASE WHEN month_closed
                                            THEN public.wh_snapshot_asof(_org_id, scope, m_end, 1)
                                            ELSE NULL END)
    || proj_json;

  IF _start > today THEN
    week_json := jsonb_build_object('start', _start, 'end', _end, 'outreachMapped', true)
      || null_events || null_proj
      || jsonb_build_object('label', 'Selected Flash week', 'isCurrent', false,
                            'budget', NULL, 'occupancy', NULL);
  ELSE
    week_json := public.wh_flash_period_metrics(_org_id, scope, _start, _end)
      || (CASE WHEN today BETWEEN _start AND _end THEN proj_json ELSE null_proj END)
      || jsonb_build_object('label', 'Selected Flash week',
                            'isCurrent', (today BETWEEN _start AND _end),
                            'budget', public.flash_budget_units(_org_id, scope, _end),
                            'occupancy', CASE WHEN today BETWEEN _start AND _end
                                              THEN occ || jsonb_build_object('source','current')
                                              ELSE public.wh_snapshot_asof(_org_id, scope, _end, 1) END);
  END IF;

  RETURN jsonb_build_object(
    'week', week_json,
    'month', month_json,
    'nextMonth', public.wh_flash_period_metrics(_org_id, scope, nm_start, nm_end)
              || jsonb_build_object('label', 'Next month'),
    'starting', jsonb_build_object(
        'label', 'Starting #',
        'asOfDate', m_start - 1,
        'occupancy', public.wh_snapshot_asof(_org_id, scope, m_start - 1, 7),
        'budget', public.flash_budget_units(_org_id, scope, m_start - 1)),
    'weeks', weeks,
    'occupancy', occ || jsonb_build_object('source','current'),
    'budget', public.flash_budget_units(_org_id, scope, today),
    'monthStart', m_start,
    'monthEnd', m_end,
    'communities', COALESCE(array_length(scope, 1), 0),
    'generatedAt', now()
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.wh_write_daily_snapshot(_org_id uuid, _community_id uuid, _snapshot_date date DEFAULT NULL::date, _sync_run_id uuid DEFAULT NULL::uuid, _connection_id uuid DEFAULT NULL::uuid, _source_through timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  tz text; cfg int; sdate date; occ jsonb; bud jsonb;
  b_units int; b_pct numeric; occ_pct numeric; snap_id uuid;
  p_in int; p_out int; ct jsonb; basis text;
BEGIN
  SELECT c.timezone, c.unit_count, c.occupancy_capacity_basis INTO tz, cfg, basis
    FROM public.communities c
   WHERE c.id = _community_id AND c.organization_id = _org_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Community not found in organization'; END IF;

  sdate := COALESCE(_snapshot_date, (now() AT TIME ZONE COALESCE(tz, 'UTC'))::date);

  IF EXISTS (SELECT 1 FROM public.community_daily_snapshots s
              WHERE s.organization_id = _org_id AND s.community_id = _community_id
                AND s.snapshot_date = sdate AND s.status = 'success') THEN
    RETURN jsonb_build_object('created', false, 'reason', 'exists', 'snapshotDate', sdate);
  END IF;

  occ := public.wh_flash_occupancy(_org_id, ARRAY[_community_id]);
  bud := public.flash_budget_units(_org_id, ARRAY[_community_id], sdate);
  b_units := NULLIF(bud->>'units','')::int;
  b_pct := NULLIF(bud->>'pct','')::numeric;

  occ_pct := CASE WHEN COALESCE((occ->>'censusUnits')::int, 0) = 0 THEN NULL
                  ELSE round((occ->>'occupiedUnits')::numeric / (occ->>'censusUnits')::numeric, 6) END;

  SELECT
    count(*) FILTER (WHERE hc.count_move_in IS TRUE
                       AND COALESCE(hc.financial_move_in_date, hc.move_in_date) > sdate)::int,
    count(*) FILTER (WHERE hc.count_move_out IS TRUE
                       AND COALESCE(hc.financial_move_out_date, hc.move_out_date) > sdate)::int
    INTO p_in, p_out
    FROM public.wh_housing_contracts hc
   WHERE hc.organization_id = _org_id AND hc.community_id = _community_id
     AND hc.lease_canceled_on IS NULL AND hc.discarded_at IS NULL;

  DELETE FROM public.community_daily_snapshots s
   WHERE s.organization_id = _org_id AND s.community_id = _community_id
     AND s.snapshot_date = sdate AND s.status = 'failed';

  INSERT INTO public.community_daily_snapshots (
    organization_id, community_id, snapshot_date, snapshot_at, local_timezone, status,
    source_connection_id, sync_run_id, metric_version, source_data_through_at,
    total_unit_records, configured_operational_units, census_units, occupied_units,
    vacant_units, occupancy_pct, notice_count, reserved_count, off_census_units,
    pseudo_units, inactive_units, pending_move_ins, pending_move_outs,
    budget_units, budget_pct, occupancy_variance_units, occupancy_variance_pct,
    capacity_basis, census_rooms, census_capacity, occupied_rooms, occupied_capacity
  ) VALUES (
    _org_id, _community_id, sdate, now(), tz, 'success',
    _connection_id, _sync_run_id, '2.0', _source_through,
    (occ->>'totalUnits')::int, cfg, (occ->>'censusUnits')::int, (occ->>'occupiedUnits')::int,
    (occ->>'vacantUnits')::int, occ_pct, (occ->>'noticeCount')::int, (occ->>'reservedUnits')::int,
    (occ->>'offCensusUnits')::int, (occ->>'pseudoUnits')::int, (occ->>'inactiveUnits')::int,
    p_in, p_out,
    b_units, b_pct,
    CASE WHEN b_units IS NULL THEN NULL ELSE (occ->>'occupiedUnits')::int - b_units END,
    CASE WHEN b_pct IS NULL OR occ_pct IS NULL THEN NULL
         ELSE round(occ_pct * 100 - b_pct, 2) END,
    basis, (occ->>'censusRooms')::int, (occ->>'censusCapacity')::int,
    (occ->>'occupiedRooms')::int, (occ->>'occupiedCapacity')::int
  ) RETURNING id INTO snap_id;

  FOR ct IN SELECT * FROM jsonb_array_elements(COALESCE(occ->'byCareType', '[]'::jsonb)) LOOP
    INSERT INTO public.community_daily_snapshot_care_types (
      snapshot_id, organization_id, community_id, snapshot_date,
      care_type_label, census_units, occupied_units, occupancy_pct)
    VALUES (
      snap_id, _org_id, _community_id, sdate,
      COALESCE(ct->>'careType','Unspecified'),
      COALESCE((ct->>'units')::int, 0),
      COALESCE((ct->>'occupied')::int, 0),
      CASE WHEN COALESCE((ct->>'units')::int,0) = 0 THEN NULL
           ELSE round((ct->>'occupied')::numeric / (ct->>'units')::numeric, 6) END);
  END LOOP;

  RETURN jsonb_build_object('created', true, 'snapshotId', snap_id, 'snapshotDate', sdate,
                            'capacityBasis', basis,
                            'censusUnits', (occ->>'censusUnits')::int,
                            'occupiedUnits', (occ->>'occupiedUnits')::int,
                            'occupancyPct', occ_pct);
END; $function$;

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
           s.total_unit_records::numeric AS total_unit_records, s.census_units::numeric AS census_units,
           s.occupied_units::numeric AS occupied_units, s.vacant_units::numeric AS vacant_units,
           s.notice_count::numeric AS notice_count, s.reserved_count::numeric AS reserved_count,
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
           SUM(t.census_units)::int AS units,
           SUM(t.occupied_units)::int AS occupied
      FROM public.community_daily_snapshot_care_types t
      JOIN latest l ON l.id = t.snapshot_id
     GROUP BY t.care_type_label
  )
  SELECT CASE WHEN (SELECT count(*) FROM latest) = 0 THEN NULL ELSE jsonb_build_object(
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
    'censusUnits', (SELECT COALESCE(sum(census_units),0)::int FROM latest),
    'occupiedUnits', (SELECT round(COALESCE(sum(occupied_units),0))::int FROM latest),
    'vacantUnits', (SELECT round(COALESCE(sum(vacant_units),0))::int FROM latest),
    'noticeCount', (SELECT COALESCE(sum(notice_count),0)::int FROM latest),
    'reservedUnits', (SELECT COALESCE(sum(reserved_count),0)::int FROM latest),
    'offCensusUnits', (SELECT COALESCE(sum(off_census_units),0)::int FROM latest),
    'pseudoUnits', (SELECT COALESCE(sum(pseudo_units),0)::int FROM latest),
    'inactiveUnits', (SELECT COALESCE(sum(inactive_units),0)::int FROM latest),
    'excludedUnits', (SELECT COALESCE(sum(COALESCE(off_census_units,0) + COALESCE(pseudo_units,0) + COALESCE(inactive_units,0)),0)::int FROM latest),
    'budgetUnits', (SELECT NULLIF(round(COALESCE(sum(budget_units),0)),0)::int FROM latest),
    'occupancyPct', (SELECT CASE WHEN COALESCE(sum(census_units),0) = 0 THEN NULL
                          ELSE round(sum(occupied_units)::numeric / sum(census_units)::numeric, 6) END FROM latest),
    'byCareType', COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'careType', care_type_label, 'units', units, 'occupied', occupied) ORDER BY care_type_label) FROM ct), '[]'::jsonb)
  ) END INTO res;

  RETURN res;
END; $function$;

DROP FUNCTION IF EXISTS public.community_trend_series_v3(uuid,date,date,text,uuid[]);

DROP FUNCTION IF EXISTS public.wh_occupancy_monthly_history_v3(uuid,date,date,uuid[]);

DROP FUNCTION IF EXISTS public.wh_occupancy_trend_v3(uuid,uuid[],date,date,text);

DROP FUNCTION IF EXISTS public.wh_occupancy_history_daily_v3(uuid,uuid[],date,date);

DROP FUNCTION IF EXISTS public.wh_community_capacity_v3(uuid,uuid[]);

DROP FUNCTION IF EXISTS public.wh_unit_census_rows_v3(uuid,uuid[]);
