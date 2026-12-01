import { canonicalCommunityIds, reportingReadOptions, reportingEnabled } from "@/lib/reporting-query-policy";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * Canonical GA4 read layer.
 *
 * GA4 is canonical for website traffic only — sessions, users, engagement,
 * views, source/medium, campaign, channel group, landing pages and device.
 * It never redefines WelcomeHome inquiries/tours/deposits/move-ins, occupancy,
 * Further conversations or Search Console visibility.
 *
 * Every read hits `ga4_api_facts` through security-definer RPCs that carry the
 * real calendar date, so results follow the global date filter, comparison
 * period and custom ranges exactly. Partial current-day rows are excluded by
 * default so a partial day is never compared against a completed one.
 *
 * Grains stay separate: totals come from `daily_totals`, breakdowns come from
 * their own grain, and community scope only ever comes from landing pages that
 * a deterministic URL rule mapped. Property-wide totals are never split across
 * communities.
 */

export const GA4_SOURCE_LABEL = "Source: Google Analytics 4 API";

export type Ga4Period = { start: string; end: string };

export type Ga4Totals = {
  sessions: number;
  active_users: number;
  new_users: number;
  engaged_sessions: number;
  screen_page_views: number;
  engagement_rate: number | null;
  days: number;
  partial_days: number;
  first_date: string | null;
  last_date: string | null;
};

export type Ga4SeriesPoint = {
  date: string;
  sessions: number;
  active_users: number;
  new_users: number;
  engaged_sessions: number;
  screen_page_views: number;
  engagement_rate: number | null;
  is_partial_day: boolean;
};

export type Ga4CoverageRow = {
  report: string;
  first_date: string | null;
  last_date: string | null;
  row_count: number;
  partial_rows: number;
  mapped_rows: number;
};

export type Ga4Health = {
  first_date: string | null;
  last_date: string | null;
  last_complete_date: string | null;
  partial_date: string | null;
  total_rows: number;
  landing_rows: number;
  mapped_landing_rows: number;
  missing_days: number;
};

export type Ga4DimensionRow = {
  dimension_value: string;
  secondary_value: string | null;
  sessions: number;
  active_users: number;
  new_users: number;
  engaged_sessions: number;
  screen_page_views: number;
  engagement_rate: number | null;
};

export type Ga4LandingRow = {
  landing_path: string;
  mapped_community_id: string | null;
  sessions: number;
  active_users: number;
  new_users: number;
  engaged_sessions: number;
  screen_page_views: number;
  engagement_rate: number | null;
};

/** GA4 dimension grains. Each is stored and reported separately. */
export type Ga4Dimension = "source_medium" | "source_medium_campaign" | "channel_group" | "device";

export const GA4_DIMENSION_LABELS: Record<Ga4Dimension, string> = {
  source_medium: "Source / medium",
  source_medium_campaign: "Source / medium / campaign",
  channel_group: "Default channel group",
  device: "Device",
};

/** null = portfolio (property-wide totals); a list = mapped landing pages only. */
function scope(communityIds: string[] | null | undefined): string[] | null {
  return communityIds && communityIds.length ? canonicalCommunityIds(communityIds) : null;
}

export function useGa4Coverage(organizationId: string | null) {
  return useQuery({
    queryKey: ["ga4_coverage", organizationId],
    enabled: reportingEnabled(!!organizationId),
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }): Promise<Ga4CoverageRow[]> => {
      const { data, error } = await supabase.rpc("ga4_coverage", { _org_id: organizationId! }).abortSignal(signal);
      if (error) throw error;
      return (data ?? []) as Ga4CoverageRow[];
    },
  });
}

export function useGa4Health(organizationId: string | null) {
  return useQuery({
    queryKey: ["ga4_health", organizationId],
    enabled: reportingEnabled(!!organizationId),
    staleTime: 60_000,
    queryFn: async ({ signal }): Promise<Ga4Health | null> => {
      const { data, error } = await supabase.rpc("ga4_health", { _org_id: organizationId! }).abortSignal(signal);
      if (error) throw error;
      return ((data ?? [])[0] as Ga4Health | undefined) ?? null;
    },
  });
}

export function useGa4Totals(
  organizationId: string | null,
  period: Ga4Period | null,
  communityIds?: string[] | null,
  /** Only turn on for explicit "today so far" views, never for comparisons. */
  includePartial = false,
) {
  const ids = scope(communityIds);
  const start = period?.start.slice(0, 10);
  const end = period?.end.slice(0, 10);
  return useQuery({
    ...reportingReadOptions,
    queryKey: ["ga4_daily_totals", organizationId, start, end, ids, includePartial],
    enabled: reportingEnabled(!!organizationId && !!period),
    queryFn: async ({ signal }): Promise<Ga4Totals | null> => {
      if (!organizationId || !start || !end) return null;
      const { data, error } = await supabase.rpc("ga4_daily_totals", {
        _org_id: organizationId,
        _start: start,
        _end: end,
        ...(ids ? { _community_ids: ids } : {}),
        _include_partial: includePartial,
      }).abortSignal(signal);
      if (error) throw error;
      const row = (data ?? [])[0] as Ga4Totals | undefined;
      return row ?? null;
    },
  });
}

export function useGa4Series(
  organizationId: string | null,
  period: Ga4Period | null,
  communityIds?: string[] | null,
) {
  const ids = scope(communityIds);
  return useQuery({
    queryKey: ["ga4_daily_series", organizationId, period?.start, period?.end, ids],
    enabled: reportingEnabled(!!organizationId && !!period),
    queryFn: async ({ signal }): Promise<Ga4SeriesPoint[]> => {
      const { data, error } = await supabase.rpc("ga4_daily_series", {
        _org_id: organizationId!,
        _start: period!.start,
        _end: period!.end,
        ...(ids ? { _community_ids: ids } : {}),
      }).abortSignal(signal);
      if (error) throw error;
      return (data ?? []) as Ga4SeriesPoint[];
    },
  });
}

export function useGa4Dimension(
  organizationId: string | null,
  period: Ga4Period | null,
  dimension: Ga4Dimension,
  limit = 100,
) {
  return useQuery({
    queryKey: ["ga4_dimension", organizationId, period?.start, period?.end, dimension, limit],
    enabled: reportingEnabled(!!organizationId && !!period),
    queryFn: async ({ signal }): Promise<Ga4DimensionRow[]> => {
      const { data, error } = await supabase.rpc("ga4_dimension_report", {
        _org_id: organizationId!,
        _start: period!.start,
        _end: period!.end,
        _dimension: dimension,
        _limit: limit,
        _include_partial: false,
      }).abortSignal(signal);
      if (error) throw error;
      return (data ?? []) as Ga4DimensionRow[];
    },
  });
}

export function useGa4LandingPages(
  organizationId: string | null,
  period: Ga4Period | null,
  communityIds?: string[] | null,
  limit = 200,
) {
  const ids = scope(communityIds);
  return useQuery({
    queryKey: ["ga4_landing", organizationId, period?.start, period?.end, ids, limit],
    enabled: reportingEnabled(!!organizationId && !!period),
    queryFn: async ({ signal }): Promise<Ga4LandingRow[]> => {
      const { data, error } = await supabase.rpc("ga4_landing_page_report", {
        _org_id: organizationId!,
        _start: period!.start,
        _end: period!.end,
        ...(ids ? { _community_ids: ids } : {}),
        _limit: limit,
        _include_partial: false,
      }).abortSignal(signal);
      if (error) throw error;
      return (data ?? []) as Ga4LandingRow[];
    },
  });
}

export type Ga4CommunityRow = {
  community_id: string;
  community_name: string;
  sessions: number;
  active_users: number;
  new_users: number;
  engaged_sessions: number;
  screen_page_views: number;
  engagement_rate: number | null;
  landing_pages: number;
};

/**
 * Traffic grouped by community. Sourced exclusively from landing-page rows a
 * deterministic URL rule already mapped — property-wide traffic is never split
 * across communities and unmapped landing pages are never claimed by one.
 */
export function useGa4CommunityTraffic(
  organizationId: string | null,
  period: Ga4Period | null,
  communityIds?: string[] | null,
) {
  const ids = scope(communityIds);
  return useQuery({
    queryKey: ["ga4_community", organizationId, period?.start, period?.end, ids],
    enabled: reportingEnabled(!!organizationId && !!period),
    queryFn: async ({ signal }): Promise<Ga4CommunityRow[]> => {
      const { data, error } = await supabase.rpc("ga4_community_report", {
        _org_id: organizationId!,
        _start: period!.start,
        _end: period!.end,
        ...(ids ? { _community_ids: ids } : {}),
        _include_partial: false,
      }).abortSignal(signal);
      if (error) throw error;
      return (data ?? []) as Ga4CommunityRow[];
    },
  });
}


/**
 * Honest coverage statement for a period: GA4 either covers the whole selected
 * range, part of it, or none of it. Nothing is prorated or estimated.
 */
export function ga4Coverage(totals: Ga4Totals | null | undefined, period: Ga4Period) {
  if (!totals || !totals.first_date || !totals.last_date || !totals.days)
    return { extent: "none" as const, partial: false };
  const full = totals.first_date <= period.start && totals.last_date >= period.end;
  return { extent: full ? ("full" as const) : ("partial" as const), partial: !full };
}
