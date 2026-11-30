import { describe, it as test } from "node:test";
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";

// Integration tests run ONLY against the disposable localhost fixture database.
// No managed database credentials, application sessions or production writes.
const enabled = process.env["OCCUPANCY_LOCAL_TESTS"] === "1";
const org = "e05827c3-cecc-4a37-8e90-bb309461d81a";
const scratch = "00000000-0000-4000-8000-000000000003";

function query(sql: string): any {
  const output = execFileSync("psql", ["-h", "/tmp/occupancy-pg", "-p", "55439", "-U", "lovable",
    "-d", "postgres", "-qAt", "-v", "ON_ERROR_STOP=1"], {
    input: `BEGIN; SET test.org='${org}'; SET test.community='all'; ${sql}; ROLLBACK;`,
    encoding: "utf8",
  }).trim();
  return JSON.parse(output.split("\n").at(-1) ?? "null");
}

type Scenario = { points?: number | null; factors: (number | null)[]; financial?: string; physical?: string; exclusion?: string; discarded?: boolean; canceled?: boolean; moveIn?: string };
function scenario(options: Scenario, select = "SELECT to_jsonb(r) FROM wh_unit_census_rows_v3('${org}',ARRAY['${scratch}'::uuid]) r"): any {
  const factors = options.factors.map((f, i) => `('${org}','${scratch}','c${i}','u',${f ?? "NULL"},1,
    '${options.financial ?? "current"}','${options.physical ?? "current"}',
    ${options.discarded ? "now()" : "NULL"},${options.canceled ? "current_date" : "NULL"},
    ${options.moveIn ?? "current_date-1"},current_date+100)`).join(",");
  const points = options.points === undefined ? 1 : options.points;
  const sql = `INSERT INTO communities(id,organization_id,name,timezone,unit_count,occupancy_capacity_basis)
    VALUES ('${scratch}','${org}','Test community','UTC',1,'occupancy_points');
    INSERT INTO wh_units(organization_id,community_id,source_id,floor_plan_occupancy_points,care_type_label,off_census,status,unit_name)
    VALUES ('${org}','${scratch}','u',${points ?? "NULL"},'Assisted Living',${options.exclusion === "off_census"},
      '${options.exclusion === "inactive" ? "inactive" : "active"}',${options.exclusion === "pseudo_unit" ? "'WAITLIST'" : "NULL"});
    INSERT INTO wh_housing_contracts(organization_id,community_id,source_id,unit_source_id,occupancy_point_factor,resident_count,
      financial_status,status,discarded_at,lease_canceled_on,financial_move_in_date,move_in_date) VALUES ${factors};
    ${select.replaceAll("${org}", org).replaceAll("${scratch}", scratch)}`;
  return query(sql);
}

describe("staged WelcomeHome weighted occupancy SQL", { skip: !enabled }, () => {
  test("a private-apartment couple contributes 1, not 2 occupied spaces", () => {
    const row = scenario({ factors: [1, 0] });
    assert.equal(row.occupied_capacity, 1);
    assert.equal(row.resident_census, 2);
    assert.equal(row.occupied_room, 1);
  });
  test("two half-point contracts in a two-point suite occupy 2 spaces", () => {
    assert.equal(scenario({ points: 2, factors: [0.5, 0.5] }).occupied_capacity, 2);
  });
  test("one full-factor resident may occupy an entire two-point suite", () => {
    const row = scenario({ points: 2, factors: [1] });
    assert.equal(row.occupied_capacity, 2);
    assert.equal(row.resident_census, 1);
  });
  test("a half-point contract in a one-point room retains 0.5", () => {
    assert.equal(scenario({ factors: [0.5] }).occupied_capacity, 0.5);
  });
  test("fractional floor plans and factors retain 0.25", () => {
    assert.equal(scenario({ points: 0.5, factors: [0.5] }).occupied_capacity, 0.25);
  });
  test("zero floor-plan points remain zero", () => {
    const row = scenario({ points: 0, factors: [1] });
    assert.equal(row.points, 0);
    assert.equal(row.occupied_capacity, 0);
  });
  test("missing factors return unknown occupancy and a warning", () => {
    const row = scenario({ factors: [1, null] });
    assert.equal(row.occupied_capacity, null);
    assert.equal(row.data_quality.invalidOccupiedFactors, 1);
  });
  test("negative factors are invalid rather than implicit one", () => {
    const row = scenario({ factors: [-0.5] });
    assert.equal(row.occupied_capacity, null);
    assert.equal(row.data_quality.invalidOccupiedFactors, 1);
  });
  test("missing floor-plan points are not converted to one", () => {
    const row = scenario({ points: null, factors: [1] });
    assert.equal(row.points, null);
    assert.equal(row.data_quality.invalidFloorPlanPoints, 1);
  });
  test("occupancy over 100% is exposed, never capped", () => {
    const row = scenario({ factors: [1.5] }, "SELECT to_jsonb(r) FROM wh_community_capacity_v3('${org}',ARRAY['${scratch}'::uuid]) r");
    assert.equal(row.canonical_occupied / row.canonical_census, 1.5);
  });
  test("financial current overrides a physical future status", () => {
    assert.equal(scenario({ factors: [1], financial: "current", physical: "future" }).occupied_capacity, 1);
  });
  test("financial prior is not occupied even when physical status is current", () => {
    assert.equal(scenario({ factors: [1], financial: "prior", physical: "current" }).occupied_capacity, 0);
  });
  test("financial notice remains occupied with its fractional weight", () => {
    const row = scenario({ points: 2, factors: [0.5], financial: "notice", physical: "prior" });
    assert.equal(row.occupied_capacity, 1);
    assert.equal(row.notice_capacity, 1);
  });
  test("future reservations use the existing financial move-in date", () => {
    const row = scenario({ points: 2, factors: [0.5], financial: "future", moveIn: "current_date+1" });
    assert.equal(row.occupied_capacity, 0);
    assert.equal(row.reserved_capacity, 1);
  });
  test("a future status with a past financial date is not reserved", () => {
    assert.equal(scenario({ factors: [1], financial: "future", moveIn: "current_date-1" }).reserved_capacity, 0);
  });
  test("discarded contracts remain excluded", () => {
    assert.equal(scenario({ factors: [1], discarded: true }).occupied_capacity, 0);
  });
  test("existing canceled-current eligibility is not silently redefined", () => {
    assert.equal(scenario({ factors: [1], canceled: true }).occupied_capacity, 1);
  });
  for (const exclusion of ["off_census", "inactive", "pseudo_unit"]) {
    test(`${exclusion} inventory remains excluded`, () => {
      const row = scenario({ factors: [1], exclusion });
      assert.equal(row.occupied_capacity, 0);
      assert.equal(row.exclusion_reason, exclusion);
    });
  }
  test("all 12 read-only live-fixture community results match independently calculated values", () => {
    const expected = [
      ["Battle Creek Memory Care", 68, 66], ["Belmare Senior Living", 120, 105],
      ["Middlefield Oaks Senior Living", 98, 75], ["Shadow Mountain Memory Care", 72, 67],
      ["Sonnet Hill Senior Living", 78, 72], ["The Esther at Riverbend Assisted Living", 103, 92],
      ["The Laurel at Vernon Hills Memory Care", 70, 59], ["The Rawlin at Riverbend Memory Care", 72, 69],
      ["The Reserve at Fountaingrove Memory Care", 64, 33], ["The Woodlake Senior Living", 137, 133],
      ["Vineyard Henderson Memory Care", 64, 62], ["Waterhouse Ridge Memory Care", 68, 61],
    ];
    const actual = query(`SELECT jsonb_agg(jsonb_build_array(name,canonical_census,canonical_occupied) ORDER BY name)
      FROM wh_community_capacity_v3('${org}',(SELECT array_agg(id) FROM communities))`);
    assert.deepEqual(actual, expected);
  });
  test("portfolio occupancy uses 894/1014, not average community percentages", () => {
    const totals = query(`SELECT wh_current_occupancy('${org}')->'totals'`);
    assert.equal(totals.occupiedUnits, 894);
    assert.equal(totals.censusUnits, 1014);
    assert.equal(totals.occupancyPct, 0.881657);
    assert.equal(totals.residentCensus, 911);
  });
  test("six-community diagnostic is 539/600 without forced board adjustments", () => {
    const totals = query(`SELECT wh_current_occupancy('${org}',(SELECT array_agg(id) FROM communities
      WHERE name IN ('Belmare Senior Living','The Esther at Riverbend Assisted Living','Sonnet Hill Senior Living',
      'The Woodlake Senior Living','Vineyard Henderson Memory Care','Middlefield Oaks Senior Living')))->'totals'`);
    assert.equal(totals.occupiedUnits, 539);
    assert.equal(totals.censusUnits, 600);
    assert.equal(totals.occupiedUnits - 536, 3);
  });
  test("Flash and Sales current occupancy both use the corrected canonical numerator", () => {
    const values = query(`SELECT jsonb_build_array(
      wh_flash_report('${org}',current_date-1,current_date+5,current_date)->'occupancy'->'occupiedUnits',
      wh_sales_summary('${org}',current_date-30,current_date)->'occupancy'->'occupiedUnitsCandidate')`);
    assert.deepEqual(values, [894, 894]);
  });
  test("care-type occupied sums equal the portfolio numerator", () => {
    const values = query(`SELECT jsonb_build_array(
      (SELECT sum((ct->>'occupied')::numeric) FROM jsonb_array_elements(wh_flash_occupancy('${org}',(SELECT array_agg(id) FROM communities))->'byCareType') ct),
      (SELECT sum((ct->>'units')::numeric) FROM jsonb_array_elements(wh_flash_occupancy('${org}',(SELECT array_agg(id) FROM communities))->'byCareType') ct))`);
    assert.deepEqual(values, [894, 1014]);
  });
  test("scoped access returns only the requested authorized community", () => {
    const result = query(`SET test.community='46e90ab0-d2ae-4b36-b86b-16f6ef8f9ffd'; SELECT wh_current_occupancy('${org}')`);
    assert.equal(result.communities.length, 1);
    assert.equal(result.totals.occupiedUnits, 105);
  });
  test("another organization cannot supply this organization's units", () => {
    const result = query(`SELECT COALESCE(jsonb_agg(r),'[]'::jsonb) FROM wh_unit_census_rows_v3(
      '00000000-0000-4000-8000-000000000099',(SELECT array_agg(id) FROM communities)) r`);
    assert.deepEqual(result, []);
  });
  test("new internal helpers are not callable by anonymous or authenticated browser roles", () => {
    const result = query(`SELECT jsonb_build_array(
      has_function_privilege('anon','wh_unit_census_rows_v3(uuid,uuid[])','EXECUTE'),
      has_function_privilege('authenticated','wh_community_capacity_v3(uuid,uuid[])','EXECUTE'),
      has_function_privilege('service_role','wh_unit_census_rows_v3(uuid,uuid[])','EXECUTE'))`);
    assert.deepEqual(result, [false, false, true]);
  });
  test("new snapshots preserve 0.25 numerically and identify metric version 3.0", () => {
    const row = scenario({ points: 0.5, factors: [0.5] }, `SELECT wh_write_daily_snapshot('${org}','${scratch}');
      SELECT to_jsonb(s) FROM community_daily_snapshots s WHERE community_id='${scratch}'`);
    assert.equal(row.metric_version, "3.0");
    assert.equal(row.occupied_units_v3, 0.25);
    assert.equal(row.occupied_units, null);
    assert.equal(row.residents_count, 1);
  });
  test("the historical trend and snapshot reader retain fractional precision", () => {
    const result = scenario({ points: 0.5, factors: [0.5] }, `SELECT wh_write_daily_snapshot('${org}','${scratch}');
      SELECT jsonb_build_array(
        (SELECT occupied_units FROM wh_occupancy_trend_v3('${org}',ARRAY['${scratch}'::uuid],current_date,current_date,'daily')),
        wh_snapshot_asof('${org}',ARRAY['${scratch}'::uuid],current_date)->'occupiedUnits')`);
    assert.deepEqual(result, [0.25, 0.25]);
  });
  test("an existing v2 snapshot remains byte-for-byte unchanged on a repeated write", () => {
    const result = query(`INSERT INTO community_daily_snapshots(organization_id,community_id,snapshot_date,status,metric_version,occupied_units)
      VALUES('${org}','46e90ab0-d2ae-4b36-b86b-16f6ef8f9ffd',current_date,'success','2.0',111);
      CREATE TEMP TABLE before_snapshot AS SELECT to_jsonb(s) AS value FROM community_daily_snapshots s;
      SELECT wh_write_daily_snapshot('${org}','46e90ab0-d2ae-4b36-b86b-16f6ef8f9ffd');
      SELECT jsonb_build_array((SELECT value FROM before_snapshot)=(SELECT to_jsonb(s) FROM community_daily_snapshots s),
        (SELECT count(*) FROM community_daily_snapshots))`);
    assert.deepEqual(result, [true, 1]);
  });
  test("monthly history and community trends retain 0.25", () => {
    const result = scenario({ points: 0.5, factors: [0.5] }, `SELECT wh_write_daily_snapshot('${org}','${scratch}');
      SELECT jsonb_build_array(
        (SELECT ending_occupied FROM wh_occupancy_monthly_history_v3('${org}',current_date,current_date,ARRAY['${scratch}'::uuid])),
        (SELECT occupied_units FROM community_trend_series_v3('${org}',current_date,current_date,'day',ARRAY['${scratch}'::uuid])))`);
    assert.deepEqual(result, [0.25, 0.25]);
  });
  test("invalid factors prevent successful snapshot generation", () => {
    assert.throws(() => scenario({ factors: [null] }, `SELECT wh_write_daily_snapshot('${org}','${scratch}')`), /unresolved source factors/);
  });
  test("new snapshots cannot be reconstructed on historical dates", () => {
    assert.throws(() => scenario({ factors: [1] }, `SELECT wh_write_daily_snapshot('${org}','${scratch}',current_date-1)`), /current community-local day/);
  });
  test("an unknown community numerator makes portfolio occupancy unknown", () => {
    assert.throws(() => scenario({ factors: [null] }, `SELECT wh_current_occupancy('${org}')->'totals'`), /Occupancy withheld/);
  });
  test("all nonoccupancy Sales summary values remain unchanged on populated event fixtures", () => {
    const result = scenario({ factors: [1, 0] }, `
      UPDATE wh_housing_contracts SET count_move_in=true,financial_move_in_date=current_date,move_in_date=current_date+100,
        count_move_out=true,financial_move_out_date=current_date,move_out_date=current_date+100
        WHERE community_id='${scratch}';
      INSERT INTO wh_prospects(organization_id,community_id,source_id,created_at_source)
        VALUES('${org}','${scratch}','audit-prospect',current_date);
      INSERT INTO wh_lookups(organization_id,source_id,lookup_type,label,payload)
        VALUES('${org}','audit-result','activity_result','Successful','{"successful":true}'::jsonb);
      INSERT INTO wh_activity_type_mappings(organization_id,activity_type_id,category)
        VALUES('${org}','audit-tour','tour');
      INSERT INTO wh_activities(organization_id,community_id,source_id,activity_type_id,result_id,completed_at,completed_local_date,first_completed_of_type,prospect_source_id)
        VALUES('${org}','${scratch}','audit-activity','audit-tour','audit-result',now(),current_date,true,'audit-prospect');
      INSERT INTO wh_deposit_transactions(organization_id,community_id,source_id,prospect_source_id,transaction_type,deposit_type,occurred_local_date,amount)
        VALUES('${org}','${scratch}','audit-deposit','audit-prospect','Deposit','Deposit',current_date,100);
      SELECT jsonb_build_array(
        wh_sales_summary_before('${org}',current_date,current_date,ARRAY['${scratch}'::uuid])-'occupancy'-'generatedAt',
        wh_sales_summary('${org}',current_date,current_date,ARRAY['${scratch}'::uuid])-'occupancy'-'generatedAt')`);
    assert.deepEqual(result[0], result[1]);
    assert.equal(result[1].moveIns, 2);
    assert.equal(result[1].moveOuts, 2);
    assert.equal(result[1].inquiries, 1);
    assert.equal(result[1].tours, 1);
    assert.equal(result[1].deposits, 1);
  });
  test("legacy and v3 historical values coexist without rewriting legacy snapshots", () => {
    const result = scenario({ points: 0.5, factors: [0.5] }, `
      INSERT INTO community_daily_snapshots(organization_id,community_id,snapshot_date,status,metric_version,census_units,occupied_units,canonical_for_trend)
        VALUES('${org}','${scratch}',current_date-1,'success','2.0',10,8,true);
      SELECT wh_write_daily_snapshot('${org}','${scratch}');
      SELECT jsonb_agg(jsonb_build_array(d,occupied) ORDER BY d) FROM wh_occupancy_history_daily_v3(
        '${org}',ARRAY['${scratch}'::uuid],current_date-1,current_date)`);
    assert.equal(result.length, 2);
    assert.equal(result[0][1], 8);
    assert.equal(result[1][1], 0.25);
  });
  test("official imported historical occupancy remains unchanged", () => {
    const result = scenario({ factors: [1] }, `
      INSERT INTO community_daily_occupancy_history(organization_id,community_id,occupancy_date,source_type,total_units,ending_occupied_units)
        VALUES('${org}','${scratch}',current_date-1,'official_daily_backfill',120,104);
      SELECT jsonb_build_array(
        (SELECT occupied FROM wh_occupancy_history_daily_v3('${org}',ARRAY['${scratch}'::uuid],current_date-1,current_date-1)),
        (SELECT ending_occupied_units FROM community_daily_occupancy_history WHERE community_id='${scratch}'))`);
    assert.deepEqual(result, [104, 104]);
  });
  test("existing failed snapshots are not deleted or silently reported successful", () => {
    assert.throws(() => scenario({ factors: [1] }, `
      INSERT INTO community_daily_snapshots(organization_id,community_id,snapshot_date,status,metric_version)
        VALUES('${org}','${scratch}',current_date,'failed','2.0');
      SELECT wh_write_daily_snapshot('${org}','${scratch}')`), /non-successful snapshot retained/);
  });
  test("an occupied contract without its source unit raises a data-quality error", () => {
    assert.throws(() => scenario({ factors: [1] }, `
      INSERT INTO wh_housing_contracts(organization_id,community_id,source_id,unit_source_id,financial_status,occupancy_point_factor,resident_count)
        VALUES('${org}','${scratch}','missing-unit-contract','missing-unit','current',1,1);
      SELECT wh_current_occupancy('${org}',ARRAY['${scratch}'::uuid])`), /Occupancy withheld/);
  });
  test("fractional current occupancy survives Flash projection arithmetic", () => {
    const result = scenario({ points: 0.5, factors: [0.5] }, `
      SELECT wh_flash_report('${org}',current_date,current_date,date_trunc('month',current_date)::date,ARRAY['${scratch}'::uuid])->'month'`);
    assert.equal(result.projectedOccupiedUnits, 0.25);
    assert.equal(result.projectedCensusUnits, 0.5);
    assert.equal(result.projectedOccupancyPct, 50);
  });
});