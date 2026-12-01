/** Reporting reads must not multiply an already expensive failed statement. */
export const reportingReadOptions = {
  retry: false,
  retryOnMount: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  staleTime: 60_000,
} as const;

/** Re-enabling a tab must not implicitly rerun an already failed statement. */
export function reportingEnabled(requested: boolean) {
  return (query: { state: { status: string } }) => requested && query.state.status !== 'error';
}

export function canonicalCommunityIds(ids: readonly string[]): string[] {
  return [...new Set(ids)].sort();
}

export function reportingKey(
  name: string,
  organizationId: string | null,
  ids: readonly string[],
  ...parameters: (string | number | boolean)[]
) {
  return [name, organizationId, canonicalCommunityIds(ids).join(','),
    ...parameters.map((value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)
      ? value.slice(0, 10) : value)];
}

export function isReportingTimeout(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: string; name?: string; message?: string };
  return e.code === '57014' || e.name === 'AbortError' ||
    /statement timeout|canceling statement|timed? ?out|timeout/i.test(e.message ?? '');
}

export function reportingErrorMessage(error: unknown): string {
  return isReportingTimeout(error)
    ? 'This report timed out. Stored data is unchanged; the failed request is not automatically retried.'
    : 'This report could not be loaded. This is a reporting error, not evidence of missing source data.';
}