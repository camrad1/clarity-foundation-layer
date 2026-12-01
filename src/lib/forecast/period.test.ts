import { describe, expect, it } from "vitest";
import { forecastDatesForMonth, resolveForecastDates } from "./period";

describe("forecast meeting dates", () => {
  it("uses Wednesdays from December 2026", () => {
    expect(forecastDatesForMonth("2026-12-01")).toEqual([
      "2026-12-02", "2026-12-09", "2026-12-16", "2026-12-23", "2026-12-30",
    ]);
  });
  it("supports four-Wednesday months", () => {
    expect(forecastDatesForMonth("2027-02-01")).toHaveLength(4);
  });
  it("keeps Mondays before December 2026", () => {
    expect(forecastDatesForMonth("2026-11-01")[0]).toBe("2026-11-02");
  });
  it("prefers saved adjustments, sorted", () => {
    expect(resolveForecastDates("2026-12-01", ["2026-12-10", "2026-12-02"])).toEqual(["2026-12-02", "2026-12-10"]);
  });
});
