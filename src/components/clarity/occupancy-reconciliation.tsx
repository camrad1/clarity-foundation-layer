import { AlertTriangle } from "lucide-react";
import { DataTable } from "@/components/clarity/data-table";
import { useWhContext } from "@/lib/wh/use-wh";
import { useCurrentOccupancy, CAPACITY_BASIS_LABELS, type CommunityOccupancy } from "@/lib/wh/occupancy";

/**
 * Occupancy reconciliation diagnostic.
 *
 * Compares the admin-configured operational unit count against the WelcomeHome
 * source unit records and the census-eligible denominator, per community. The
 * configured value never silently replaces the source denominator — a
 * difference is surfaced here instead.
 */
export function OccupancyReconciliationPanel() {
  const ctx = useWhContext();
  const occ = useCurrentOccupancy(ctx.organizationId, ctx.communityIds);
  const rows = occ.data?.communities ?? [];
  const hasWarnings = (r: CommunityOccupancy) => Object.values(r.data_quality ?? {}).some((n) => n > 0);
  const flagged = rows.filter((r) => r.unit_count_discrepancy || r.census_units === 0 || hasWarnings(r));

  if (!ctx.connection) return null;
  if (occ.isError) return (
    <section role="alert" className="space-y-2 text-warning">
      <h2 className="text-sm font-semibold">Occupancy unavailable — source data needs review</h2>
      <p className="text-xs">{occ.error instanceof Error ? occ.error.message : "The current occupancy calculation could not be verified."}</p>
    </section>
  );

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold">Occupancy reconciliation</h2>
        <p className="text-xs text-muted-foreground">
          Current-state occupancy per community, with the configured operational unit count checked
          against the WelcomeHome census denominator.{" "}
          {occ.isLoading
            ? "Checking…"
            : flagged.length === 0
              ? "Every community reconciles."
              : `${flagged.length} community/communities need attention.`}
        </p>
      </div>
      <DataTable
        loading={occ.isLoading}
        rows={rows}
        empty={
          <p className="p-6 text-sm text-muted-foreground">
            No WelcomeHome unit records for this selection yet.
          </p>
        }
        columns={[
          { key: "name", header: "Community", render: (r: CommunityOccupancy) => r.name },
          { key: "residents", header: "Resident census (source)", align: "right", render: (r: CommunityOccupancy) => r.resident_census ?? "—" },
          {
            key: "cfg",
            header: "Configured",
            align: "right",
            render: (r: CommunityOccupancy) => r.configured_capacity ?? r.configured_units ?? "—",
          },
          {
            key: "rooms",
            header: "Rooms",
            align: "right",
            render: (r: CommunityOccupancy) => r.census_rooms,
          },
          {
            key: "points",
            header: "Occupancy points",
            align: "right",
            render: (r: CommunityOccupancy) => r.census_capacity,
          },
          {
            key: "basis",
            header: "Canonical basis",
            render: (r: CommunityOccupancy) => (
              <span className="text-xs">{CAPACITY_BASIS_LABELS[r.capacity_basis] ?? r.capacity_basis}</span>
            ),
          },
          {
            key: "src",
            header: "Source unit records",
            align: "right",
            render: (r: CommunityOccupancy) => r.total_unit_records,
          },
          {
            key: "census",
            header: "Canonical capacity",
            align: "right",
            render: (r: CommunityOccupancy) => r.census_units,
          },
          {
            key: "occ",
            header: "Occupied (canonical)",
            align: "right",
            render: (r: CommunityOccupancy) => (
              <span>
                {r.occupied_units}
                <span className="ml-1 text-xs text-muted-foreground">
                  ({r.occupied_rooms}/{r.census_rooms} rooms)
                </span>
              </span>
            ),
          },
          {
            key: "pct",
            header: "Occupancy",
            align: "right",
            render: (r: CommunityOccupancy) =>
              r.occupancy_pct == null ? "—" : `${(Number(r.occupancy_pct) * 100).toFixed(1)}%`,
          },
          {
            key: "flag",
            header: "Status",
            render: (r: CommunityOccupancy) =>
              r.census_units === 0 ? (
                <span className="inline-flex items-center gap-1 text-xs text-warning">
                  <AlertTriangle className="size-3.5" /> No unit records — occupancy withheld
                </span>
              ) : hasWarnings(r) ? (
                <span className="inline-flex items-center gap-1 text-xs text-warning">
                  <AlertTriangle className="size-3.5" /> Source data needs review
                </span>
              ) : r.unit_count_discrepancy ? (
                <span className="inline-flex items-center gap-1 text-xs text-warning">
                  <AlertTriangle className="size-3.5" /> Configured {r.configured_units} ≠ canonical{" "}
                  {r.census_units} — review capacity basis
                </span>
              ) : r.census_rooms !== r.census_capacity ? (
                <span className="text-xs text-muted-foreground">
                  Reconciled · shared suites ({r.census_rooms} rooms / {r.census_capacity} points)
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">Reconciled</span>
              ),
          },
        ]}

      />
    </section>
  );
}
