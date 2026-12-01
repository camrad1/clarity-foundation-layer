CREATE INDEX IF NOT EXISTS ix_wh_activities_period_cover
  ON public.wh_activities (organization_id, completed_local_date)
  INCLUDE (community_id, activity_type_id, result_id, result_label, user_id_source,
           prospect_source_id, first_completed_of_type, completed_at, id)
  WHERE discarded_at IS NULL AND completed_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_wh_activities_prospect_tour_cover
  ON public.wh_activities (organization_id, prospect_source_id)
  INCLUDE (community_id, activity_type_id, result_id, completed_at, id)
  WHERE discarded_at IS NULL AND completed_at IS NOT NULL;
ANALYZE public.wh_activities;