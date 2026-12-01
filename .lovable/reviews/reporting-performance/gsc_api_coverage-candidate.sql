-- REVIEW ONLY: retain authorization; evaluate invariant scope gates once per invocation. No timeout/index change.
CREATE OR REPLACE FUNCTION public.gsc_api_coverage(_org_id uuid)
 RETURNS TABLE(grain text, first_date date, last_date date, row_count bigint)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT f.grain, MIN(f.date), MAX(f.date), COUNT(*)::bigint
    FROM public.gsc_api_facts f
   WHERE (SELECT public.has_org_access(_org_id))
     AND f.organization_id = _org_id
   GROUP BY f.grain;
$function$;
