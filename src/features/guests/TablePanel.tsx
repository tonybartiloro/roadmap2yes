"use client";

import { seatsText, type Occupancy } from "@/domain/guests";
import type { TableView } from "./data";
import { SHAPE_LABELS } from "./field-labels";
import { TableSeats, type TableSeatsProps } from "./TableSeats";
import { WitnessesSwitch } from "./WitnessesSwitch";

/**
 * One table in the right column: name, shape, seats in text and the body of the table sheet
 * (`TableSeats`). Name, capacity and shape are edited in the sheet (`onEdit`). Mount with `key`.
 */
export function TablePanel({
  titleId,
  table,
  occupancy,
  ...seats
}: Omit<TableSeatsProps, "table" | "occupancy" | "witnesses" | "compact" | "onDone"> & {
  titleId: string;
  table: TableView;
  occupancy: Occupancy | null;
}) {
  const chip = table.spouses ? "Sposi" : table.shape ? SHAPE_LABELS[table.shape] : null;
  return (
    <div className="flex flex-col gap-3" data-testid="table-panel">
      <div>
        <div className="flex items-start justify-between gap-3">
          {/* focusable: where the focus lands when the row it was on is gone */}
          <h2
            id={titleId}
            tabIndex={-1}
            className="text-section min-w-0 [overflow-wrap:anywhere]"
          >
            {table.name}
          </h2>
          {chip ? (
            <span className="bg-muted mt-0.5 shrink-0 rounded-full px-2.5 text-sm font-semibold">
              {chip}
            </span>
          ) : null}
        </div>
        {occupancy ? <p className="tabular">{seatsText(occupancy)}</p> : null}
      </div>
      <TableSeats
        compact
        table={table}
        occupancy={occupancy}
        {...seats}
        // the column stays where it is: nothing to close
        onDone={() => {}}
        witnesses={
          <WitnessesSwitch
            table={table}
            guests={seats.guests}
            canEdit={seats.canWrite}
            onStale={seats.onStale}
          />
        }
      />
    </div>
  );
}
