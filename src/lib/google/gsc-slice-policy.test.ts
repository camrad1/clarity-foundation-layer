import { describe, it as test } from "node:test";
import { strict as assert } from "node:assert";
import { nextChunkDecision, GSC_SLICE_BUDGET_MS } from "./gsc-slice-policy";

describe("Search Console slice policy", () => {
  test("heavy chunk at the head of the queue always starts on a fresh invocation", () => {
    assert.deepEqual(nextChunkDecision({ grain: "query_page", remainingMs: GSC_SLICE_BUDGET_MS, processedCount: 0, heavyProcessed: 0 }), { start: true });
  });
  test("only one heavy chunk per invocation", () => {
    assert.deepEqual(nextChunkDecision({ grain: "query", remainingMs: 39_000, processedCount: 1, heavyProcessed: 1 }), { start: false, reason: "heavy_limit_reached" });
  });
  test("heavy chunk after lighter work waits for a fresh budget when time is short", () => {
    assert.deepEqual(nextChunkDecision({ grain: "query", remainingMs: 20_000, processedCount: 3, heavyProcessed: 0 }), { start: false, reason: "heavy_chunk_deferred_for_fresh_budget" });
  });
  test("several light chunks run while time remains", () => {
    assert.deepEqual(nextChunkDecision({ grain: "date", remainingMs: 30_000, processedCount: 5, heavyProcessed: 1 }), { start: true });
  });
  test("medium chunk stops when too little time is left", () => {
    assert.deepEqual(nextChunkDecision({ grain: "page", remainingMs: 15_000, processedCount: 2, heavyProcessed: 0 }), { start: false, reason: "insufficient_time_for_next_grain" });
  });
  test("the reserve is never spent on new work", () => {
    assert.deepEqual(nextChunkDecision({ grain: "date", remainingMs: 5_000, processedCount: 2, heavyProcessed: 0 }), { start: false, reason: "time_budget_reached" });
  });
});
