CREATE TABLE public.forecast_meeting_dates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  forecast_month date NOT NULL,
  meeting_date date NOT NULL,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, meeting_date)
);
GRANT SELECT ON public.forecast_meeting_dates TO authenticated;
GRANT ALL ON public.forecast_meeting_dates TO service_role;
ALTER TABLE public.forecast_meeting_dates ENABLE ROW LEVEL SECURITY;
CREATE POLICY forecast_meeting_dates_read ON public.forecast_meeting_dates
  FOR SELECT TO authenticated USING (public.has_org_access(organization_id));

-- Allow the date-move action (and only it) to change forecast_date.
CREATE OR REPLACE FUNCTION public.forecast_guard_history()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE week_end date;
BEGIN
  week_end := OLD.forecast_date + 6;
  IF week_end < current_date AND NOT public.is_org_admin(OLD.organization_id) THEN
    RAISE EXCEPTION 'Past weekly forecasts can only be corrected by an organization admin';
  END IF;

  IF NEW.projected_move_ins IS DISTINCT FROM OLD.projected_move_ins
     OR NEW.projected_move_outs IS DISTINCT FROM OLD.projected_move_outs
     OR NEW.stretch_goal IS DISTINCT FROM OLD.stretch_goal
     OR NEW.notes IS DISTINCT FROM OLD.notes THEN
    INSERT INTO public.forecast_entry_revisions
      (entry_id, organization_id, community_id, forecast_date, previous_move_ins,
       previous_move_outs, previous_stretch_goal, previous_notes, changed_by)
    VALUES (OLD.id, OLD.organization_id, OLD.community_id, OLD.forecast_date,
            OLD.projected_move_ins, OLD.projected_move_outs, OLD.stretch_goal, OLD.notes, auth.uid());
  END IF;

  NEW.updated_at := now();
  NEW.organization_id := OLD.organization_id;
  NEW.community_id := OLD.community_id;
  IF current_setting('forecast.moving_meeting_date', true) IS DISTINCT FROM 'on' THEN
    NEW.forecast_date := OLD.forecast_date;
  END IF;
  RETURN NEW;
END; $function$;

-- _current_dates: the column dates the tracker shows for the month right now.
CREATE OR REPLACE FUNCTION public.forecast_move_meeting_date(
  _org_id uuid, _month date, _current_dates date[], _old_date date, _new_date date)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE m date := date_trunc('month', _month)::date;
BEGIN
  IF NOT public.is_org_admin(_org_id) THEN
    RAISE EXCEPTION 'Only organization admins can change meeting dates';
  END IF;
  IF _new_date IS NULL OR date_trunc('month', _new_date)::date <> m THEN
    RAISE EXCEPTION 'The meeting date must fall within the selected month';
  END IF;
  IF NOT (_old_date = ANY(_current_dates)) THEN
    RAISE EXCEPTION 'Unknown forecast column';
  END IF;
  IF _new_date = _old_date THEN RETURN; END IF;
  IF _new_date = ANY(_current_dates) OR EXISTS (
       SELECT 1 FROM public.forecast_weekly_entries
        WHERE organization_id = _org_id AND forecast_date = _new_date) THEN
    RAISE EXCEPTION 'Another forecast meeting already uses that date';
  END IF;

  -- Persist the month's full column list (materialising defaults on first edit).
  DELETE FROM public.forecast_meeting_dates WHERE organization_id = _org_id AND forecast_month = m;
  INSERT INTO public.forecast_meeting_dates (organization_id, forecast_month, meeting_date, updated_by)
  SELECT _org_id, m, CASE WHEN d = _old_date THEN _new_date ELSE d END, auth.uid()
    FROM unnest(_current_dates) d;

  -- Carry the column's existing values to the new date.
  PERFORM set_config('forecast.moving_meeting_date', 'on', true);
  UPDATE public.forecast_weekly_entries SET forecast_date = _new_date
   WHERE organization_id = _org_id AND forecast_date = _old_date;
  PERFORM set_config('forecast.moving_meeting_date', 'off', true);
END; $function$;
REVOKE ALL ON FUNCTION public.forecast_move_meeting_date(uuid, date, date[], date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.forecast_move_meeting_date(uuid, date, date[], date, date) TO authenticated;