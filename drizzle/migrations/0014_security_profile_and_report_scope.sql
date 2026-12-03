DO $$
DECLARE d text;
BEGIN
  d := pg_get_functiondef('public.ga4_dimension_report(uuid,date,date,text,integer,boolean)'::regprocedure);
  d := replace(d, 'public.has_org_access(_org_id)', 'public.has_org_wide_scope(_org_id)');
  EXECUTE d;
  d := pg_get_functiondef('public.gsc_api_query_report(uuid,date,date,date,date,integer)'::regprocedure);
  d := replace(d, 'public.has_org_access(_org_id)', 'public.has_org_wide_scope(_org_id)');
  EXECUTE d;
END $$;

CREATE OR REPLACE FUNCTION public.can_admin_manage_profile(_profile_id uuid, _user_id uuid DEFAULT auth.uid())
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT public.is_user_active(_user_id) AND (public.is_platform_admin(_user_id)
      OR EXISTS (
        SELECT 1 FROM public.organization_memberships target
          JOIN public.organization_memberships admin ON admin.organization_id = target.organization_id
         WHERE target.user_id = _profile_id AND admin.user_id = _user_id
           AND admin.role = 'organization_admin'::public.app_role
           AND target.role NOT IN ('platform_admin'::public.app_role, 'organization_admin'::public.app_role)));
$function$;

CREATE OR REPLACE FUNCTION public.can_admin_view_profile(_profile_id uuid, _user_id uuid DEFAULT auth.uid())
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT public.is_user_active(_user_id) AND (public.is_platform_admin(_user_id)
      OR EXISTS (
        SELECT 1 FROM public.organization_memberships target
          JOIN public.organization_memberships admin ON admin.organization_id = target.organization_id
         WHERE target.user_id = _profile_id AND admin.user_id = _user_id
           AND admin.role = 'organization_admin'::public.app_role));
$function$;

CREATE OR REPLACE FUNCTION public.guard_profile_deactivation()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW; -- service role / migrations
  END IF;
  IF NOT OLD.is_active AND NEW.is_active AND NOT public.can_admin_manage_profile(NEW.id) THEN
    RAISE EXCEPTION 'Only an administrator can reactivate this account';
  END IF;
  IF OLD.is_active AND NOT NEW.is_active THEN
    IF NEW.id = auth.uid() THEN
      RAISE EXCEPTION 'You cannot deactivate your own account';
    END IF;
    IF EXISTS (SELECT 1 FROM public.organization_memberships m
                WHERE m.user_id = NEW.id AND m.role = 'platform_admin')
       AND NOT EXISTS (
         SELECT 1 FROM public.organization_memberships m
           JOIN public.profiles p ON p.id = m.user_id
          WHERE m.role = 'platform_admin' AND p.is_active AND p.id <> NEW.id) THEN
      RAISE EXCEPTION 'At least one active super administrator must remain';
    END IF;
  END IF;
  RETURN NEW;
END; $function$;