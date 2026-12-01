DO $mig$
DECLARE d text := pg_get_functiondef('public.wh_sales_summary(uuid,date,date,uuid[])'::regprocedure);
BEGIN
  d := replace(d, 'FUNCTION public.wh_sales_summary(', 'FUNCTION public.wh_sales_summary_lite(');
  d := replace(d, 'v_occ := public.wh_flash_occupancy(_org_id, scope);', 'v_occ := NULL; -- occupancy read separately via wh_current_occupancy');
  d := replace(d, $x$'occupancy', v_occ
      || jsonb_build_object(
           'occupiedUnitsCandidate', (v_occ->>'occupiedUnits')::numeric,
           'pendingMoveIns',$x$, $x$'occupancy', jsonb_build_object(
           'pendingMoveIns',$x$);
  IF position('wh_flash_occupancy' in d) > 0 OR position('wh_sales_summary_lite(' in d) = 0 THEN
    RAISE EXCEPTION 'lite derivation failed';
  END IF;
  EXECUTE d;
END $mig$;
REVOKE ALL ON FUNCTION public.wh_sales_summary_lite(uuid,date,date,uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wh_sales_summary_lite(uuid,date,date,uuid[]) TO authenticated, service_role;