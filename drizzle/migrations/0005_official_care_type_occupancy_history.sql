CREATE TABLE public.community_daily_occupancy_history_care_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  community_id uuid NOT NULL REFERENCES public.communities(id) ON DELETE CASCADE,
  occupancy_date date NOT NULL,
  care_type_label text NOT NULL,
  source_type text NOT NULL DEFAULT 'official_daily_backfill',
  beginning_occupied_units numeric(10,2),
  move_ins numeric(10,2),
  move_outs numeric(10,2),
  ending_occupied_units numeric(10,2),
  total_units numeric(10,2),
  raw_source_community_name text,
  source_file_name text,
  import_batch_id uuid REFERENCES public.occupancy_history_import_batches(id) ON DELETE SET NULL,
  imported_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, community_id, occupancy_date, care_type_label, source_type)
);
CREATE INDEX idx_cdohct_batch ON public.community_daily_occupancy_history_care_types(import_batch_id);
GRANT SELECT ON public.community_daily_occupancy_history_care_types TO authenticated;
GRANT ALL ON public.community_daily_occupancy_history_care_types TO service_role;
ALTER TABLE public.community_daily_occupancy_history_care_types ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Care-type history readable by community members" ON public.community_daily_occupancy_history_care_types
  FOR SELECT TO authenticated
  USING (public.has_org_access(organization_id) AND public.has_community_access(community_id));