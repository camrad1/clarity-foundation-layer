-- REVIEW ONLY. Not in the migration queue; do not apply before Cam's review.
-- Keep v2 table-returning helpers intact: PostgreSQL cannot replace their
-- integer return types with numeric in place. JSON consumers switch to v3.
CREATE OR REPLACE FUNCTION public.wh_unit_census_rows_v3(_org_id uuid, _scope uuid[])
RETURNS TABLE(community_id uuid, source_id text, care_type text, exclusion_reason text,
  points numeric, occupied_capacity numeric, occupied_room integer,
  notice_capacity numeric, notice_room integer, reserved_capacity numeric,
  reserved_room integer, resident_census numeric, resident_contracts integer,
  data_quality jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
WITH pats AS (
  SELECT COALESCE((SELECT x.pseudo_unit_patterns FROM public.wh_settings x
    WHERE x.organization_id = _org_id), ARRAY['WAITLIST']::text[]) AS p
), u AS (
  SELECT un.community_id, un.source_id,
    COALESCE(NULLIF(btrim(un.care_type_label), ''), 'Unspecified') AS care_type,
    CASE WHEN un.floor_plan_occupancy_points >= 0
      AND un.floor_plan_occupancy_points::text NOT IN ('NaN','Infinity','-Infinity')
      THEN un.floor_plan_occupancy_points END AS points,
    public.wh_unit_census_exclusion(un.unit_number, un.unit_name, un.floor_plan_label,
      un.off_census, un.discarded_at, un.status, (SELECT p FROM pats)) AS exclusion_reason
  FROM public.wh_units un
  WHERE un.organization_id = _org_id AND un.community_id = ANY(_scope)
), k AS (
  SELECT hc.community_id, hc.unit_source_id,
    lower(COALESCE(hc.financial_status, hc.status, '')) AS occ_status,
    COALESCE(hc.financial_move_in_date, hc.move_in_date) AS mi_date,
    CASE WHEN hc.occupancy_point_factor >= 0
      AND hc.occupancy_point_factor::text NOT IN ('NaN','Infinity','-Infinity')
      THEN hc.occupancy_point_factor END AS factor,
    hc.resident_count
  FROM public.wh_housing_contracts hc
  WHERE hc.organization_id = _org_id AND hc.community_id = ANY(_scope)
    AND hc.discarded_at IS NULL
  -- Eligibility is intentionally identical to v2: no new date boundaries,
  -- physical-status predicates, cancellation reinterpretation or hotel rules.
), a AS (
  SELECT k.community_id, k.unit_source_id,
    count(*) FILTER(WHERE occ_status IN ('current','notice'))::int AS occ_n,
    count(*) FILTER(WHERE occ_status = 'notice')::int AS notice_n,
    count(*) FILTER(WHERE occ_status = 'future' AND mi_date > current_date)::int AS reserved_n,
    sum(factor) FILTER(WHERE occ_status IN ('current','notice')) AS occ_factor,
    sum(factor) FILTER(WHERE occ_status = 'notice') AS notice_factor,
    sum(factor) FILTER(WHERE occ_status = 'future' AND mi_date > current_date) AS reserved_factor,
    count(*) FILTER(WHERE occ_status IN ('current','notice') AND factor IS NULL)::int AS invalid_occ,
    count(*) FILTER(WHERE occ_status = 'notice' AND factor IS NULL)::int AS invalid_notice,
    count(*) FILTER(WHERE occ_status = 'future' AND mi_date > current_date AND factor IS NULL)::int AS invalid_reserved,
    sum(resident_count) FILTER(WHERE occ_status IN ('current','notice')) AS residents,
    count(*) FILTER(WHERE occ_status IN ('current','notice') AND
      (resident_count IS NULL OR resident_count < 0))::int AS invalid_residents
  FROM k GROUP BY 1,2
)
SELECT u.community_id, u.source_id, u.care_type, u.exclusion_reason, u.points,
  CASE WHEN u.exclusion_reason IS NOT NULL OR COALESCE(a.occ_n,0) = 0 THEN 0
    WHEN u.points IS NULL OR a.invalid_occ > 0 THEN NULL
    ELSE a.occ_factor * u.points END,
  CASE WHEN u.exclusion_reason IS NULL AND COALESCE(a.occ_n,0) > 0 THEN 1 ELSE 0 END,
  CASE WHEN u.exclusion_reason IS NOT NULL OR COALESCE(a.notice_n,0) = 0 THEN 0
    WHEN u.points IS NULL OR a.invalid_notice > 0 THEN NULL
    ELSE a.notice_factor * u.points END,
  CASE WHEN u.exclusion_reason IS NULL AND COALESCE(a.notice_n,0) > 0 THEN 1 ELSE 0 END,
  CASE WHEN u.exclusion_reason IS NOT NULL OR COALESCE(a.reserved_n,0) = 0 THEN 0
    WHEN u.points IS NULL OR a.invalid_reserved > 0 THEN NULL
    ELSE a.reserved_factor * u.points END,
  CASE WHEN u.exclusion_reason IS NULL AND COALESCE(a.reserved_n,0) > 0 THEN 1 ELSE 0 END,
  CASE WHEN u.exclusion_reason IS NOT NULL OR COALESCE(a.occ_n,0) = 0 THEN 0
    WHEN a.invalid_residents > 0 THEN NULL ELSE a.residents END,
  CASE WHEN u.exclusion_reason IS NULL THEN COALESCE(a.occ_n,0) ELSE 0 END,
  jsonb_build_object(
    'invalidFloorPlanPoints', CASE WHEN u.exclusion_reason IS NULL AND u.points IS NULL THEN 1 ELSE 0 END,
    'invalidOccupiedFactors', CASE WHEN u.exclusion_reason IS NULL THEN COALESCE(a.invalid_occ,0) ELSE 0 END,
    'invalidNoticeFactors', CASE WHEN u.exclusion_reason IS NULL THEN COALESCE(a.invalid_notice,0) ELSE 0 END,
    'invalidReservedFactors', CASE WHEN u.exclusion_reason IS NULL THEN COALESCE(a.invalid_reserved,0) ELSE 0 END,
    'invalidResidentCounts', CASE WHEN u.exclusion_reason IS NULL THEN COALESCE(a.invalid_residents,0) ELSE 0 END)
FROM u LEFT JOIN a ON a.community_id = u.community_id AND a.unit_source_id = u.source_id;
$function$;
REVOKE ALL ON FUNCTION public.wh_unit_census_rows_v3(uuid,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.wh_unit_census_rows_v3(uuid,uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION public.wh_community_capacity_v3(_org_id uuid, _scope uuid[])
RETURNS TABLE(community_id uuid, name text, capacity_basis text,
  total_unit_records integer, excluded_units integer, off_census_units integer,
  pseudo_units integer, inactive_units integer, census_rooms integer,
  census_capacity numeric, configured_capacity integer, canonical_census numeric,
  occupied_rooms integer, occupied_capacity numeric, canonical_occupied numeric,
  notice_rooms integer, notice_capacity numeric, reserved_rooms integer,
  reserved_capacity numeric, resident_census numeric, resident_contracts integer,
  data_quality jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
WITH r AS (SELECT * FROM public.wh_unit_census_rows_v3(_org_id,_scope)), a AS (
  SELECT c.id AS community_id,c.name,c.occupancy_capacity_basis AS basis,c.unit_count AS configured_capacity,
    count(r.source_id)::int AS total_unit_records,
    count(*) FILTER(WHERE r.exclusion_reason IS NOT NULL)::int AS excluded_units,
    count(*) FILTER(WHERE r.exclusion_reason='off_census')::int AS off_census_units,
    count(*) FILTER(WHERE r.exclusion_reason='pseudo_unit')::int AS pseudo_units,
    count(*) FILTER(WHERE r.exclusion_reason='inactive')::int AS inactive_units,
    count(r.source_id) FILTER(WHERE r.exclusion_reason IS NULL)::int AS census_rooms,
    CASE WHEN count(r.source_id) FILTER(WHERE r.exclusion_reason IS NULL AND r.points IS NULL)>0
      THEN NULL ELSE COALESCE(sum(r.points) FILTER(WHERE r.exclusion_reason IS NULL),0) END AS census_capacity,
    COALESCE(sum(r.occupied_room),0)::int AS occupied_rooms,
    CASE WHEN count(r.source_id) FILTER(WHERE r.occupied_capacity IS NULL)>0
      THEN NULL ELSE COALESCE(sum(r.occupied_capacity),0) END AS occupied_capacity,
    COALESCE(sum(r.notice_room),0)::int AS notice_rooms,
    CASE WHEN count(r.source_id) FILTER(WHERE r.notice_capacity IS NULL)>0
      THEN NULL ELSE COALESCE(sum(r.notice_capacity),0) END AS notice_capacity,
    COALESCE(sum(r.reserved_room),0)::int AS reserved_rooms,
    CASE WHEN count(r.source_id) FILTER(WHERE r.reserved_capacity IS NULL)>0
      THEN NULL ELSE COALESCE(sum(r.reserved_capacity),0) END AS reserved_capacity,
    CASE WHEN count(r.source_id) FILTER(WHERE r.resident_census IS NULL)>0
      THEN NULL ELSE COALESCE(sum(r.resident_census),0) END AS resident_census,
    COALESCE(sum(r.resident_contracts),0)::int AS resident_contracts,
    jsonb_build_object(
      'invalidFloorPlanPoints',COALESCE(sum((r.data_quality->>'invalidFloorPlanPoints')::int),0),
      'invalidOccupiedFactors',COALESCE(sum((r.data_quality->>'invalidOccupiedFactors')::int),0),
      'invalidNoticeFactors',COALESCE(sum((r.data_quality->>'invalidNoticeFactors')::int),0),
      'invalidReservedFactors',COALESCE(sum((r.data_quality->>'invalidReservedFactors')::int),0),
      'invalidResidentCounts',COALESCE(sum((r.data_quality->>'invalidResidentCounts')::int),0),
      'unmatchedOccupiedContracts',(SELECT count(*) FROM public.wh_housing_contracts h
        WHERE h.organization_id=_org_id AND h.community_id=c.id AND h.discarded_at IS NULL
          AND lower(COALESCE(h.financial_status,h.status,'')) IN ('current','notice')
          AND NOT EXISTS(SELECT 1 FROM public.wh_units un WHERE un.organization_id=_org_id
            AND un.community_id=c.id AND un.source_id=h.unit_source_id))) AS data_quality
  FROM public.communities c LEFT JOIN r ON r.community_id=c.id
  WHERE c.organization_id=_org_id AND c.id=ANY(_scope)
  GROUP BY c.id,c.name,c.occupancy_capacity_basis,c.unit_count
)
SELECT a.community_id,a.name,a.basis,a.total_unit_records,a.excluded_units,
  a.off_census_units,a.pseudo_units,a.inactive_units,a.census_rooms,a.census_capacity,
  a.configured_capacity,CASE a.basis WHEN 'occupancy_points' THEN a.census_capacity
    WHEN 'configured_capacity' THEN COALESCE(a.configured_capacity,a.census_capacity)
    ELSE a.census_rooms END,
  a.occupied_rooms,a.occupied_capacity,
  CASE WHEN (a.data_quality->>'unmatchedOccupiedContracts')::int>0 THEN NULL ELSE a.occupied_capacity END,
  a.notice_rooms,a.notice_capacity,a.reserved_rooms,a.reserved_capacity,
  a.resident_census,a.resident_contracts,a.data_quality FROM a;
$function$;
REVOKE ALL ON FUNCTION public.wh_community_capacity_v3(uuid,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.wh_community_capacity_v3(uuid,uuid[]) TO service_role;