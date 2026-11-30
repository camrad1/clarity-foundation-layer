CREATE OR REPLACE FUNCTION public.has_community_access(_community_id uuid, _user_id uuid DEFAULT auth.uid())
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT public.is_user_active(_user_id)
     AND EXISTS (
    SELECT 1 FROM public.communities c
    WHERE c.id = _community_id
      AND public.has_org_access(c.organization_id, _user_id)
      AND (
        public.has_org_wide_scope(c.organization_id, _user_id)
        OR EXISTS (SELECT 1 FROM public.user_community_access a
                   WHERE a.user_id = _user_id AND a.community_id = c.id)
        OR (c.region_id IS NOT NULL AND EXISTS (
              SELECT 1 FROM public.user_region_access r
              WHERE r.user_id = _user_id AND r.region_id = c.region_id))
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.ga4_community_report(_org_id uuid, _start date, _end date, _community_ids uuid[] DEFAULT NULL::uuid[], _include_partial boolean DEFAULT false)
 RETURNS TABLE(community_id uuid, community_name text, sessions bigint, active_users bigint, new_users bigint, engaged_sessions bigint, screen_page_views bigint, engagement_rate numeric, landing_pages integer)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH acc AS (
    SELECT c.id FROM public.communities c
     WHERE c.organization_id = _org_id AND public.has_community_access(c.id)
  )
  SELECT f.mapped_community_id, c.name,
         COALESCE(SUM(f.sessions), 0)::bigint, COALESCE(SUM(f.active_users), 0)::bigint,
         COALESCE(SUM(f.new_users), 0)::bigint, COALESCE(SUM(f.engaged_sessions), 0)::bigint,
         COALESCE(SUM(f.screen_page_views), 0)::bigint,
         CASE WHEN COALESCE(SUM(f.sessions), 0) > 0
              THEN SUM(f.engaged_sessions)::numeric / SUM(f.sessions)::numeric END,
         COUNT(DISTINCT split_part(f.landing_page_path, '?', 1))::integer
    FROM public.ga4_api_facts f
    JOIN public.communities c ON c.id = f.mapped_community_id
   WHERE public.has_org_access(_org_id)
     AND f.organization_id = _org_id
     AND f.report = 'landing_page'
     AND f.mapped_community_id IN (SELECT id FROM acc)
     AND f.date BETWEEN _start AND _end
     AND (_include_partial OR NOT COALESCE(f.is_partial_day, false))
     AND (_community_ids IS NULL OR f.mapped_community_id = ANY(_community_ids))
   GROUP BY 1, 2
   ORDER BY 3 DESC;
$function$;

CREATE OR REPLACE FUNCTION public.ga4_daily_totals(_org_id uuid, _start date, _end date, _community_ids uuid[] DEFAULT NULL::uuid[], _include_partial boolean DEFAULT false)
 RETURNS TABLE(sessions bigint, active_users bigint, new_users bigint, engaged_sessions bigint, screen_page_views bigint, engagement_rate numeric, days integer, partial_days integer, first_date date, last_date date)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH wide AS (SELECT public.has_org_wide_scope(_org_id) AS ok),
  acc AS (
    SELECT c.id FROM public.communities c
     WHERE c.organization_id = _org_id AND public.has_community_access(c.id)
  ),
  scoped AS (
    SELECT f.* FROM public.ga4_api_facts f, wide
     WHERE public.has_org_access(_org_id)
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

CREATE OR REPLACE FUNCTION public.ga4_health(_org_id uuid)
 RETURNS TABLE(first_date date, last_date date, last_complete_date date, partial_date date, total_rows bigint, landing_rows bigint, mapped_landing_rows bigint, missing_days integer)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH f AS (
    SELECT * FROM public.ga4_api_facts
     WHERE public.has_org_wide_scope(_org_id) AND organization_id = _org_id
  ), d AS (
    SELECT DISTINCT date FROM f WHERE report = 'daily_totals'
  )
  SELECT (SELECT MIN(date) FROM d),
         (SELECT MAX(date) FROM d),
         (SELECT MAX(date) FROM f WHERE report = 'daily_totals' AND NOT COALESCE(is_partial_day, false)),
         (SELECT MAX(date) FROM f WHERE report = 'daily_totals' AND COALESCE(is_partial_day, false)),
         (SELECT COUNT(*)::bigint FROM f),
         (SELECT COUNT(*)::bigint FROM f WHERE report = 'landing_page'),
         (SELECT COUNT(*)::bigint FROM f WHERE report = 'landing_page' AND mapped_community_id IS NOT NULL),
         (SELECT (((SELECT MAX(date) FROM d) - (SELECT MIN(date) FROM d) + 1) - (SELECT COUNT(*) FROM d))::integer);
$function$;

CREATE OR REPLACE FUNCTION public.ga4_landing_page_report(_org_id uuid, _start date, _end date, _community_ids uuid[] DEFAULT NULL::uuid[], _limit integer DEFAULT 200, _include_partial boolean DEFAULT false)
 RETURNS TABLE(landing_path text, mapped_community_id uuid, sessions bigint, active_users bigint, new_users bigint, engaged_sessions bigint, screen_page_views bigint, engagement_rate numeric)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH wide AS (SELECT public.has_org_wide_scope(_org_id) AS ok),
  acc AS (
    SELECT c.id FROM public.communities c
     WHERE c.organization_id = _org_id AND public.has_community_access(c.id)
  )
  SELECT split_part(f.landing_page_path, '?', 1) AS landing_path, f.mapped_community_id,
         COALESCE(SUM(f.sessions), 0)::bigint, COALESCE(SUM(f.active_users), 0)::bigint,
         COALESCE(SUM(f.new_users), 0)::bigint, COALESCE(SUM(f.engaged_sessions), 0)::bigint,
         COALESCE(SUM(f.screen_page_views), 0)::bigint,
         CASE WHEN COALESCE(SUM(f.sessions), 0) > 0
              THEN SUM(f.engaged_sessions)::numeric / SUM(f.sessions)::numeric END
    FROM public.ga4_api_facts f, wide
   WHERE public.has_org_access(_org_id)
     AND f.organization_id = _org_id
     AND f.report = 'landing_page'
     AND (wide.ok OR f.mapped_community_id IN (SELECT id FROM acc))
     AND f.date BETWEEN _start AND _end
     AND (_include_partial OR NOT COALESCE(f.is_partial_day, false))
     AND (_community_ids IS NULL OR f.mapped_community_id = ANY(_community_ids))
   GROUP BY 1, 2
   ORDER BY 3 DESC
   LIMIT _limit;
$function$;

ALTER FUNCTION public.google_ads_paid_report(uuid, date, date, uuid[]) RENAME TO google_ads_paid_report_base;
REVOKE ALL ON FUNCTION public.google_ads_paid_report_base(uuid, date, date, uuid[]) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.google_ads_paid_report(_org_id uuid, _start date, _end date, _community_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' SET statement_timeout TO '55s'
AS $function$
declare res jsonb;
begin
  res := public.google_ads_paid_report_base(_org_id, _start, _end, _community_ids);
  -- Limited-scope members must not see organization-wide account facts.
  if not public.has_org_wide_scope(_org_id) then
    res := res || jsonb_build_object(
      'unmapped', jsonb_build_object('spend', 0, 'clicks', 0, 'campaigns', '[]'::jsonb),
      'totalAccountSpend', 0, 'devices', '[]'::jsonb, 'conversionActions', '[]'::jsonb,
      'mappingCoverage', jsonb_build_object('campaigns', 0, 'mapped', 0));
  end if;
  return res;
end;
$function$;
REVOKE ALL ON FUNCTION public.google_ads_paid_report(uuid, date, date, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.google_ads_paid_report(uuid, date, date, uuid[]) TO authenticated, service_role;

DROP POLICY IF EXISTS flash_entries_update ON public.flash_manual_entries;
CREATE POLICY flash_entries_update ON public.flash_manual_entries FOR UPDATE TO authenticated
  USING (public.is_org_admin(organization_id) OR (created_by = auth.uid() AND public.has_org_access(organization_id) AND public.has_community_access(community_id)))
  WITH CHECK (public.is_org_admin(organization_id) OR (created_by = auth.uid() AND public.has_org_access(organization_id) AND public.has_community_access(community_id)));
DROP POLICY IF EXISTS flash_entries_delete ON public.flash_manual_entries;
CREATE POLICY flash_entries_delete ON public.flash_manual_entries FOR DELETE TO authenticated
  USING (public.is_org_admin(organization_id) OR (created_by = auth.uid() AND public.has_org_access(organization_id) AND public.has_community_access(community_id)));
DROP POLICY IF EXISTS flash_notes_update ON public.flash_notes;
CREATE POLICY flash_notes_update ON public.flash_notes FOR UPDATE TO authenticated
  USING (public.is_org_admin(organization_id) OR (created_by = auth.uid() AND public.has_org_access(organization_id) AND public.has_community_access(community_id)))
  WITH CHECK (public.is_org_admin(organization_id) OR (created_by = auth.uid() AND public.has_org_access(organization_id) AND public.has_community_access(community_id)));
DROP POLICY IF EXISTS flash_notes_delete ON public.flash_notes;
CREATE POLICY flash_notes_delete ON public.flash_notes FOR DELETE TO authenticated
  USING (public.is_org_admin(organization_id) OR (created_by = auth.uid() AND public.has_org_access(organization_id) AND public.has_community_access(community_id)));