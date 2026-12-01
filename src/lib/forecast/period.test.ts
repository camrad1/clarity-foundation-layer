import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import { forecastDatesForMonth, resolveForecastDates } from "./period";

describe("forecast meeting dates", () => {
  it("uses Wednesdays from December 2026", () => {
    assert.deepEqual(forecastDatesForMonth("2026-12-01"), [
      "2026-12-02", "2026-12-09", "2026-12-16", "2026-12-23", "2026-12-30",
    ]);
  });
  it("supports four-Wednesday months", () => {
    assert.equal(forecastDatesForMonth("2027-02-01").length, 4);
  });
  it("keeps Mondays before December 2026", () => {
    assert.equal(forecastDatesForMonth("2026-11-01")[0], "2026-11-02");
  });
  it("prefers saved adjustments, sorted", () => {
    assert.deepEqual(resolveForecastDates("2026-12-01", ["2026-12-10", "2026-12-02"]), ["2026-12-02", "2026-12-10"]);
  });
});
