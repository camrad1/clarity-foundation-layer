CREATE OR REPLACE FUNCTION public.gsc_api_coverage_dates(_org_id uuid)
 RETURNS TABLE(grain text, first_date date, last_date date, day_count integer, missing_dates date[])
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE g text; d date; f date; l date; days date[];
BEGIN
  IF NOT public.has_org_access(_org_id) THEN RETURN; END IF;
  FOREACH g IN ARRAY ARRAY['date','query','page','query_page','device','country','search_appearance'] LOOP
    SELECT x.date INTO f FROM public.gsc_api_facts x WHERE x.organization_id=_org_id AND x.grain=g ORDER BY x.date ASC LIMIT 1;
    IF f IS NULL THEN CONTINUE; END IF;
    SELECT x.date INTO l FROM public.gsc_api_facts x WHERE x.organization_id=_org_id AND x.grain=g ORDER BY x.date DESC LIMIT 1;
    -- index skip-scan: one probe per present date, no row counting
    days := ARRAY[f]; d := f;
    LOOP
      SELECT x.date INTO d FROM public.gsc_api_facts x
       WHERE x.organization_id=_org_id AND x.grain=g AND x.date > d ORDER BY x.date LIMIT 1;
      EXIT WHEN NOT FOUND OR d IS NULL;
      days := days || d;
    END LOOP;
    grain := g; first_date := f; last_date := l; day_count := cardinality(days);
    SELECT coalesce(array_agg(s::date ORDER BY s), '{}') INTO missing_dates
      FROM generate_series(f, l, interval '1 day') s WHERE NOT (s::date = ANY(days));
    RETURN NEXT;
  END LOOP;
END;
$function$;
REVOKE ALL ON FUNCTION public.gsc_api_coverage_dates(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gsc_api_coverage_dates(uuid) TO authenticated, service_role;