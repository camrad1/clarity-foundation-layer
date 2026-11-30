"""Generate review-only SQL. This script never connects to any database.

Only apply candidate.sql through the migration tool AFTER review/approval.
Live definitions are captured separately; assert anchors to avoid silent drift.
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).parent
DEFS = json.loads((ROOT / "live-definitions.json").read_text())


def replace(sql, old, new):
    if old not in sql:
        raise ValueError(f"Missing reviewed anchor: {old}")
    return sql.replace(old, new)


def numeric_aggregates(sql):
    # Counts/rooms remain integer. Capacity/factor products never become int.
    names = ("points", "occupied_capacity", "notice_capacity", "reserved_capacity",
             "census_capacity", "census_units", "occupied_units", "vacant_units",
             "notice_units", "reserved_units", "canonical_census", "canonical_occupied")
    for name in names:
        sql = re.sub(rf"(COALESCE\(sum\({name}\),\s*0\))::int", r"\1", sql, flags=re.I)
        sql = re.sub(rf"(SUM\(r\.{name}\))::int", r"\1", sql, flags=re.I)
    sql = sql.replace("SUM(CASE WHEN c.capacity_basis = 'rooms' THEN 1 ELSE r.points END)::int",
                      "SUM(CASE WHEN c.capacity_basis = 'rooms' THEN 1 ELSE r.points END)")
    sql = sql.replace("SUM(CASE WHEN c.capacity_basis = 'rooms' THEN 1 ELSE r.points END)",
                      "CASE WHEN count(CASE WHEN c.capacity_basis = 'rooms' THEN 1 ELSE r.points END)<count(*) THEN NULL ELSE SUM(CASE WHEN c.capacity_basis = 'rooms' THEN 1 ELSE r.points END) END")
    # NULL means unknown, not zero or a partially-known portfolio.
    for name in names:
        sql = re.sub(rf"COALESCE\(sum\({name}\),\s*0\)",
                     f"CASE WHEN count({name}) < count(*) THEN NULL ELSE COALESCE(sum({name}),0) END",
                     sql, flags=re.I)
    for name in ("occupied_capacity", "points"):
        sql = sql.replace(f"SUM(r.{name})", f"CASE WHEN count(r.{name}) < count(*) THEN NULL ELSE SUM(r.{name}) END")
    return sql


def current(name):
    sql = DEFS[name].replace("public.wh_community_capacity(", "public.wh_community_capacity_v3(")
    sql = sql.replace("public.wh_unit_census_rows(", "public.wh_unit_census_rows_v3(")
    sql = numeric_aggregates(sql)
    sql = replace(sql, "'basis', 'contract_financial_status',",
                  "'basis', 'contract_financial_status', 'metricVersion', '3.0',")
    if name == "wh_current_occupancy":
        sql = replace(sql, "'occupancyPct', CASE WHEN", "'occupancyPct', CASE WHEN count(occupied_units)<count(*) OR count(census_units)<count(*) THEN NULL WHEN")
        sql = replace(sql, "c.occupied_rooms, c.occupied_capacity,",
                      "c.occupied_rooms, c.occupied_capacity, c.resident_census, c.resident_contracts, c.data_quality,")
        sql = replace(sql, "'totals', (SELECT jsonb_build_object(",
                      "'totals', (SELECT jsonb_build_object(\n"
                      " 'residentCensus', CASE WHEN count(resident_census)<count(*) THEN NULL ELSE COALESCE(sum(resident_census),0) END,\n"
                      " 'residentContracts', COALESCE(sum(resident_contracts),0),\n"
                      " 'dataQuality', COALESCE((SELECT jsonb_agg(jsonb_build_object('communityId',id,'warnings',data_quality)) FROM per2), '[]'::jsonb),")
    else:
        sql = replace(sql, "'totalUnits',", "'residentCensus', (SELECT CASE WHEN count(resident_census)<count(*) THEN NULL ELSE COALESCE(sum(resident_census),0) END FROM cap),\n"
                      " 'residentContracts', (SELECT COALESCE(sum(resident_contracts),0) FROM cap),\n"
                      " 'dataQuality', COALESCE((SELECT jsonb_agg(jsonb_build_object('communityId',community_id,'warnings',data_quality)) FROM cap),'[]'::jsonb),\n 'totalUnits',")
        sql = replace(sql, "COALESCE(sum(canonical_census) - sum(canonical_occupied),0)::int",
                      "CASE WHEN count(canonical_census)<count(*) OR count(canonical_occupied)<count(*) THEN NULL ELSE COALESCE(sum(canonical_census)-sum(canonical_occupied),0) END")
    # Existing dashboards expect numeric, not partially-known values. Fail
    # closed centrally, with counts only (no resident data) in the error.
    if name == "wh_current_occupancy":
        guard = """  IF EXISTS(SELECT 1 FROM jsonb_array_elements(res->'communities') c
      WHERE (c->>'occupied_units') IS NULL OR (c->>'census_units') IS NULL
        OR (c->>'notice_units') IS NULL OR (c->>'reserved_units') IS NULL) THEN
    RAISE EXCEPTION 'Occupancy withheld: unresolved source factors or inventory: %', res->'totals'->'dataQuality';
  END IF;
"""
    else:
        guard = """  IF (res->>'occupiedUnits') IS NULL OR (res->>'censusUnits') IS NULL
      OR (res->>'noticeCount') IS NULL OR (res->>'reservedUnits') IS NULL THEN
    RAISE EXCEPTION 'Occupancy withheld: unresolved source factors or inventory: %', res->'dataQuality';
  END IF;
"""
    sql = replace(sql, "  RETURN res;", guard + "  RETURN res;")
    return sql


def snapshot_writer():
    sql = DEFS["wh_write_daily_snapshot"]
    sql = replace(sql, "sdate := COALESCE(_snapshot_date, (now() AT TIME ZONE COALESCE(tz, 'UTC'))::date);",
                  "sdate := COALESCE(_snapshot_date, (now() AT TIME ZONE COALESCE(tz, 'UTC'))::date);\n"
                  " IF sdate <> (now() AT TIME ZONE COALESCE(tz,'UTC'))::date THEN\n"
                  "   RAISE EXCEPTION 'v3 snapshots may only capture the current community-local day';\n END IF;")
    sql = replace(sql, "  occ := public.wh_flash_occupancy", """  IF EXISTS(SELECT 1 FROM public.community_daily_snapshots s
    WHERE s.organization_id=_org_id AND s.community_id=_community_id AND s.snapshot_date=sdate) THEN
    RAISE EXCEPTION 'Existing non-successful snapshot retained; retry requires separate review';
  END IF;

  occ := public.wh_flash_occupancy""")
    sql = replace(sql, "  DELETE FROM public.community_daily_snapshots s\n   WHERE s.organization_id = _org_id AND s.community_id = _community_id\n     AND s.snapshot_date = sdate AND s.status = 'failed';", """  IF (occ->>'occupiedUnits') IS NULL OR (occ->>'censusUnits') IS NULL OR
    EXISTS(SELECT 1 FROM jsonb_array_elements(occ->'dataQuality') q,
      jsonb_each_text(q->'warnings') w WHERE w.value::numeric>0) THEN
    RAISE EXCEPTION 'Cannot create occupancy snapshot: unresolved source data quality: %', occ->'dataQuality';
  END IF;""")
    # New numeric columns only. Leave the deprecated integer fields NULL on v3.
    for col in SNAP_COLS:
        sql = re.sub(rf"(?<![\w>'\-]){col}(?![\w'])", col + "_v3", sql)
    sql = sql.replace("'2.0'", "'3.0'")
    for key in ("censusUnits", "occupiedUnits", "vacantUnits", "noticeCount", "reservedUnits",
                "censusCapacity", "occupiedCapacity"):
        sql = sql.replace(f"(occ->>'{key}')::int", f"(occ->>'{key}')::numeric")
    sql = replace(sql, "total_unit_records, configured_operational_units,", "residents_count, total_unit_records, configured_operational_units,")
    sql = replace(sql, "(occ->>'totalUnits')::int, cfg,", "(occ->>'residentCensus')::int, (occ->>'totalUnits')::int, cfg,")
    # Failed/existing snapshots are never deleted, updated, or replaced.
    sql = replace(sql, ") RETURNING id INTO snap_id;", ") ON CONFLICT DO NOTHING RETURNING id INTO snap_id;\n"
                  " IF snap_id IS NULL THEN RETURN jsonb_build_object('created',false,'reason','exists','snapshotDate',sdate); END IF;")
    sql = replace(sql, "care_type_label, census_units_v3, occupied_units_v3, occupancy_pct)",
                  "care_type_label, census_units_v3, occupied_units_v3, occupancy_pct, metric_version)")
    sql = sql.replace("(ct->>'units')::int", "(ct->>'units')::numeric").replace("(ct->>'occupied')::int", "(ct->>'occupied')::numeric")
    sql = replace(sql, "ELSE round((ct->>'occupied')::numeric / (ct->>'units')::numeric, 6) END);",
                  "ELSE round((ct->>'occupied')::numeric / (ct->>'units')::numeric, 6) END, '3.0');")
    return sql


def history(name):
    sql = DEFS[name]
    if name != "wh_snapshot_asof":
        sql = replace(sql, "public." + name + "(", "public." + name + "_v3(")
    sql = sql.replace("public.wh_occupancy_history_daily(", "public.wh_occupancy_history_daily_v3(")
    for alias in ("sn", "s"):
        for col in SNAP_COLS:
            sql = re.sub(rf"\b{alias}\.{col}\b(?!_v3)",
                         f"(CASE WHEN {alias}.metric_version='3.0' THEN {alias}.{col}_v3 ELSE {alias}.{col}::numeric END)", sql)
    for col in ("census_units", "occupied_units"):
        sql = re.sub(rf"\bt\.{col}\b", f"(CASE WHEN t.metric_version='3.0' THEN t.{col}_v3 ELSE t.{col}::numeric END)", sql)
    # Historical integer rows keep their original values. Only result precision changes.
    sql = re.sub(r"round\((COALESCE\(sum\((?:l\.)?(?:occupied|census|vacant|beginning_occupied|notice|reserved|occupied_units|vacant_units)\),0\)|sum\(f\.beginning_occupied\)|[be]\.occ)\)::int", r"\1", sql)
    sql = sql.replace("round(b.cen)::int", "b.cen").replace("round(e.cen)::int", "e.cen")
    sql = sql.replace("round(occ.occupied)::int", "occ.occupied").replace("round(occ.census)::int", "occ.census")
    sql = sql.replace("round(sum(l.occupied) - sum(l.budget))::int", "sum(l.occupied) - sum(l.budget)")
    for col in ("beginning_occupied", "beginning_census", "ending_occupied", "ending_census",
                "census_units", "occupied_units", "vacant_units", "notice_count", "reserved_count", "variance_units"):
        sql = sql.replace(col + " integer", col + " numeric")
    # Snapshot JSON outputs and care-type sums must remain numeric too.
    sql = re.sub(r"(SUM\(\(CASE WHEN t\.metric_version.*?END\)\))::int", r"\1", sql)
    for col in ("census_units", "notice_count", "reserved_count"):
        sql = sql.replace(f"COALESCE(sum({col}),0)::int", f"COALESCE(sum({col}),0)")
    if name == "wh_snapshot_asof":
        sql = replace(sql, "'source', CASE", "'metricVersions', (SELECT jsonb_agg(DISTINCT metric_version) FROM snap),\n 'source', CASE")
    return sql


SNAP_COLS = ("census_units", "occupied_units", "vacant_units", "notice_count", "reserved_count",
             "census_capacity", "occupied_capacity", "occupancy_variance_units")
parts = ["-- REVIEW ONLY: must not be executed before Cam approves.\n-- No historical UPDATE/DELETE/backfill; production stays unchanged until migration activation.\n",
         (ROOT / "core-v3.sql").read_text()]
for col in SNAP_COLS:
    parts.append(f"ALTER TABLE public.community_daily_snapshots ADD COLUMN IF NOT EXISTS {col}_v3 numeric;\n"
                 f"COMMENT ON COLUMN public.community_daily_snapshots.{col} IS 'DEPRECATED for metric v3; retained unchanged for historical versions. Use {col}_v3 for v3.';")
for col in ("census_units", "occupied_units"):
    parts.append(f"ALTER TABLE public.community_daily_snapshot_care_types ADD COLUMN IF NOT EXISTS {col}_v3 numeric;\n"
                 f"COMMENT ON COLUMN public.community_daily_snapshot_care_types.{col} IS 'DEPRECATED for v3; use {col}_v3 when metric_version=3.0.';")
parts.append("ALTER TABLE public.community_daily_snapshot_care_types ADD COLUMN IF NOT EXISTS metric_version text;")
for name in ("wh_current_occupancy", "wh_flash_occupancy"):
    parts.append(current(name))
summary = replace(DEFS["wh_sales_summary"], "(v_occ->>'occupiedUnits')::int", "(v_occ->>'occupiedUnits')::numeric")
parts.append(summary)
flash = DEFS["wh_flash_report"]
flash = flash.replace("cur_occupied int; census int;", "cur_occupied numeric; census numeric;")
flash = flash.replace("m_pend_out int; proj_occ int;", "m_pend_out int; proj_occ numeric;").replace("wk_out int; running int;", "wk_out int; running numeric;")
flash = flash.replace("COALESCE((occ->>'occupiedUnits')::int, 0)", "(occ->>'occupiedUnits')::numeric")
flash = flash.replace("COALESCE((occ->>'censusUnits')::int, 0)", "(occ->>'censusUnits')::numeric")
parts.append(flash)
parts.append(snapshot_writer())
for name in ("wh_snapshot_asof", "wh_occupancy_history_daily", "wh_occupancy_trend", "wh_occupancy_monthly_history", "community_trend_series"):
    parts.append(history(name))
    if name != "wh_snapshot_asof":
        args = {"wh_occupancy_history_daily":"uuid,uuid[],date,date",
                "wh_occupancy_trend":"uuid,uuid[],date,date,text",
                "wh_occupancy_monthly_history":"uuid,date,date,uuid[]",
                "community_trend_series":"uuid,date,date,text,uuid[]"}[name]
        parts.append(f"REVOKE ALL ON FUNCTION public.{name}_v3({args}) FROM PUBLIC,anon,authenticated;")
        roles = "service_role" if name == "wh_occupancy_history_daily" else "authenticated,service_role"
        parts.append(f"GRANT EXECUTE ON FUNCTION public.{name}_v3({args}) TO {roles};")
# Existing CREATE OR REPLACE functions preserve their live grants and security attributes.
(ROOT / "candidate.sql").write_text("\n\n".join(p.rstrip(';') + ';' for p in parts) + "\n")
print("Generated review-only candidate.sql; no database connection or migration performed.")

# Keep client activation staged too: pointing at nonexistent v3 RPCs would
# break the live preview, and applying the Cloud SQL affects production.
import difflib

project = ROOT.parents[2]
patches = []


def client_patch(path, edits):
    original = (project / path).read_text()
    changed = original
    for old, new in edits:
        changed = replace(changed, old, new)
    patches.extend(difflib.unified_diff(original.splitlines(True), changed.splitlines(True),
                                      fromfile="a/" + path, tofile="b/" + path))


for path, rpc in (
    ("src/lib/wh/snapshots.ts", "wh_occupancy_trend"),
    ("src/lib/wh/reports.ts", "wh_occupancy_monthly_history"),
    ("src/lib/community-trends/queries.ts", "community_trend_series"),
):
    client_patch(path, [(f'"{rpc}"', f'"{rpc}_v3"')])

client_patch("src/lib/wh/occupancy.ts", [
    (" *   numerator   = census-eligible units whose housing contract state is\n *                 `current` or `notice` (contract financial status), counted\n *                 once per unit — NOT per resident and NOT from move-in event\n *                 flags, which also count canceled contracts.",
     " *   numerator = SUM(contract occupancy_point_factor × floor_plan_occupancy_points)\n *               for census-eligible financial current/notice contracts.\n *   Resident census and physical-room counts are separate measures; preserve\n *   zero/fractional source factors, exclusions and financial hotel boundaries."),
    (" * snapshot system, which is deliberately not built yet.",
     " * snapshot system; v3 numeric readers preserve legacy records unchanged."),
    ("  occupied_capacity: number;", "  occupied_capacity: number;\n  resident_census?: number | null;\n  resident_contracts?: number;\n  data_quality?: Record<string, number>;"),
    ("  basis: string;", "  basis: string;\n  metricVersion?: string;"),
    ("    occupiedCapacity: number;", "    occupiedCapacity: number;\n    residentCensus?: number | null;\n    residentContracts?: number;"),
])
client_patch("src/lib/flash/queries.ts", [
    ("export type FlashOccupancy = {\n  asOf: string;", "export type FlashOccupancy = {\n  asOf: string;\n  metricVersion?: string;\n  metricVersions?: string[];\n  residentCensus?: number | null;\n  residentContracts?: number;"),
])
client_patch("src/components/clarity/occupancy-reconciliation.tsx", [
    ("  const flagged = rows.filter((r) => r.unit_count_discrepancy || r.census_units === 0);",
     "  const hasWarnings = (r: CommunityOccupancy) => Object.values(r.data_quality ?? {}).some((n) => n > 0);\n  const flagged = rows.filter((r) => r.unit_count_discrepancy || r.census_units === 0 || hasWarnings(r));"),
    ("  if (!ctx.connection) return null;", "  if (!ctx.connection) return null;\n  if (occ.isError) return (\n    <section role=\"alert\" className=\"space-y-2 text-warning\">\n      <h2 className=\"text-sm font-semibold\">Occupancy unavailable — source data needs review</h2>\n      <p className=\"text-xs\">{occ.error instanceof Error ? occ.error.message : \"The current occupancy calculation could not be verified.\"}</p>\n    </section>\n  );"),
    ("          { key: \"name\", header: \"Community\", render: (r: CommunityOccupancy) => r.name },",
     "          { key: \"name\", header: \"Community\", render: (r: CommunityOccupancy) => r.name },\n          { key: \"residents\", header: \"Resident census (source)\", align: \"right\", render: (r: CommunityOccupancy) => r.resident_census ?? \"—\" },"),
    ("              ) : r.unit_count_discrepancy ? (", "              ) : hasWarnings(r) ? (\n                <span className=\"inline-flex items-center gap-1 text-xs text-warning\">\n                  <AlertTriangle className=\"size-3.5\" /> Source data needs review\n                </span>\n              ) : r.unit_count_discrepancy ? ("),
])
(ROOT / "frontend.patch").write_text("".join(patches))
print("Generated frontend.patch; live application files remain unchanged.")