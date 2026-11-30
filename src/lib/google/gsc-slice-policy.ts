/**
 * Pure scheduling rules for one Search Console catch-up invocation.
 *
 * Chunks are taken newest-first (daily sync priority). Before starting the next
 * chunk the worker asks this policy whether enough of the time budget is left
 * for that chunk's grain. Heavy grains run at most once per invocation, and a
 * heavy chunk at the head of the queue always gets a fresh invocation, so it can
 * never be skipped indefinitely.
 */

export type GscGrainClass = "light" | "medium" | "heavy";

export const GSC_GRAIN_CLASS: Record<string, GscGrainClass> = {
  date: "light",
  device: "light",
  search_appearance: "light",
  country: "medium",
  page: "medium",
  query: "heavy",
  query_page: "heavy",
};

/** Whole-invocation ceiling, including the reserve below. */
export const GSC_SLICE_BUDGET_MS = 40_000;
/** Kept free for marking chunks, refreshing connection freshness and responding. */
export const GSC_SLICE_RESERVE_MS = 6_000;
/** Time a chunk of each class needs before it may start (observed maxima + margin). */
export const GSC_MIN_START_MS: Record<GscGrainClass, number> = {
  light: 4_000,
  medium: 12_000,
  heavy: 30_000,
};
/** Upper bound on chunks per invocation, independent of time, to cap memory growth. */
export const GSC_MAX_CHUNKS_PER_SLICE = 12;

export type GscStopReason =
  | "backlog_empty"
  | "time_budget_reached"
  | "insufficient_time_for_next_grain"
  | "heavy_chunk_deferred_for_fresh_budget"
  | "heavy_limit_reached"
  | "max_chunks_reached"
  | "google_quota_backoff";

export function nextChunkDecision(args: {
  grain: string;
  remainingMs: number;
  processedCount: number;
  heavyProcessed: number;
}): { start: true } | { start: false; reason: GscStopReason } {
  const cls = GSC_GRAIN_CLASS[args.grain] ?? "heavy";
  const usable = args.remainingMs - GSC_SLICE_RESERVE_MS;
  if (args.processedCount >= GSC_MAX_CHUNKS_PER_SLICE) return { start: false, reason: "max_chunks_reached" };
  if (cls === "heavy" && args.heavyProcessed >= 1) return { start: false, reason: "heavy_limit_reached" };
  // A heavy chunk at the head of the queue always starts in a fresh invocation.
  if (cls === "heavy" && args.processedCount === 0) return { start: true };
  if (usable <= 0) return { start: false, reason: "time_budget_reached" };
  if (usable < GSC_MIN_START_MS[cls]) {
    return {
      start: false,
      reason: cls === "heavy" ? "heavy_chunk_deferred_for_fresh_budget" : "insufficient_time_for_next_grain",
    };
  }
  return { start: true };
}
