-- REVIEW ONLY: retain authorization; evaluate invariant scope gates once per invocation. No timeout/index change.
CREATE OR REPLACE FUNCTION public.ga4_daily_totals(_org_id uuid, _start date, _end date, _community_ids uuid[] DEFAULT NULL::uuid[], _include_partial boolean DEFAULT false)
 RETURNS TABLE(sessions bigint, active_users bigint, new_users bigint, engaged_sessions bigint, screen_page_views bigint, engagement_rate numeric, days integer, partial_days integer, first_date date, last_date date)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH wide AS MATERIALIZED (SELECT public.has_org_wide_scope(_org_id) AS ok),
  acc AS MATERIALIZED (
    SELECT c.id FROM public.communities c
     WHERE c.organization_id = _org_id AND public.has_community_access(c.id)
  ),
  scoped AS (
    SELECT f.* FROM public.ga4_api_facts f, wide
     WHERE (SELECT public.has_org_access(_org_id))
       AND f.organization_id = _org_id
       AND f.date BETWEEN _start AND _end
       AND (_include_partial OR NOT COALESCE(f.is_partial_day, false))
       AND ((_community_ids IS NULL AND wide.ok AND f.report = 'daily_totals')
         OR ((_community_ids IS NOT NULL OR NOT wide.ok) AND f.report = 'landing_page'
             AND f.mapped_community_id IN (SELECT id FROM acc)
             AND (_community_ids IS NULL OR f.mapped_community_id = ANY(_community_ids))))
  )
  SELECT COALESCE(SUM(sessions), 0)::bigint, COALESCE(SUM(active_users), 0)::bigint,
         COALESCE(SUM(new_users), 0)::bigint, COALESCE(SUM(engaged_sessions), 0)::bigint,
         COALESCE(SUM(screen_page_views), 0)::bigint,
         CASE WHEN COALESCE(SUM(sessions), 0) > 0
              THEN SUM(engaged_sessions)::numeric / SUM(sessions)::numeric END,
         COUNT(DISTINCT date)::integer,
         COUNT(DISTINCT date) FILTER (WHERE COALESCE(is_partial_day, false))::integer,
         MIN(date), MAX(date)
    FROM scoped;
$function$;
