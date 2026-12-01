DROP INDEX IF EXISTS public.ix_wh_activities_scope_period_cover;
CREATE INDEX IF NOT EXISTS ix_wh_activities_scope_period_cover2
  ON public.wh_activities (organization_id, community_id, completed_local_date)
  INCLUDE (activity_type_id, result_id, result_label, user_id_source,
           prospect_source_id, first_completed_of_type, completed_at, discarded_at, id)
  WHERE discarded_at IS NULL AND completed_at IS NOT NULL;
ANALYZE public.wh_activities;