"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { overText, type GuestTable, type Occupancy } from "@/domain/guests";
import { assignGuestAction } from "./actions";
import { ChangeSeatDialog } from "./ChangeSeatDialog";
import type { GuestView, TableView } from "./data";
import type { TablesPaneProps } from "./screen-types";
import { SeatList } from "./SeatList";
import { TableAddPeople } from "./TableAddPeople";
import { fullName } from "./view";

export interface TableSeatsProps extends Pick<
  TablesPaneProps,
  "guests" | "groups" | "actions" | "canWrite" | "onDelete"
> {
  tables: readonly GuestTable[];
  table: TableView;
  occupancy: Occupancy | null;
  onMove?: ((id: string) => void) | undefined;
  /** After people were seated or moved: the sheet closes, the column stays. */
  onDone: () => void;
  onStale: () => void;
  /** `WitnessesSwitch`, drawn only for the table of the spouses. */
  witnesses?: ReactNode;
}

/**
 * "Posti" of one table: the numbered seats, "Senza posto", "Aggiungi persone" and "Aggiungi un
 * gruppo intero", "Sposta", "Elimina il tavolo". In the table sheet and in the right column.
 */
export function TableSeats({
  table,
  occupancy,
  tables,
  guests,
  groups,
  actions,
  canWrite,
  onDelete,
  onMove,
  onDone,
  onStale,
  witnesses,
}: TableSeatsProps) {
  const [adding, setAdding] = useState<"people" | "group" | null>(null);
  const [changing, setChanging] = useState<GuestView | null>(null);
  const spousesTable = table.spouses === true;
  const members = guests.filter((g) => g.tableId === table.id);
  const over = occupancy ? overText(occupancy) : null;

  async function remove(guest: GuestView) {
    const result = await assignGuestAction({ guestId: guest.id, tableId: null });
    if (!result.ok) toast.error(result.message);
    else toast(`${fullName(guest)} non è più al tavolo.`);
  }

  return (
    <>
      <section aria-labelledby="table-members" className="flex flex-col gap-2">
        <h3 id="table-members" className="text-lg font-semibold">
          Posti
        </h3>
        {over ? (
          <p className="text-destructive flex items-center gap-1.5 text-base font-semibold">
            <TriangleAlert aria-hidden className="size-4 shrink-0" />
            {over}
          </p>
        ) : null}
        <SeatList
          table={table}
          members={members}
          tables={tables}
          numbered={table.shape !== undefined}
          readOnly={!canWrite}
          onAdd={() => setAdding("people")}
          onChangeSeat={setChanging}
          onRemove={(g) => void remove(g)}
          onStale={onStale}
        />
        {spousesTable ? witnesses : null}
        {!canWrite ? (
          <p className="text-muted-foreground">Puoi guardare, non modificare.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setAdding("people")}>
                Aggiungi persone
              </Button>
              <Button type="button" variant="outline" onClick={() => setAdding("group")}>
                Aggiungi un gruppo intero
              </Button>
              {onMove ? (
                <Button type="button" variant="outline" onClick={() => onMove(table.id)}>
                  Sposta
                </Button>
              ) : null}
            </div>
            {spousesTable ? (
              <p className="text-muted-foreground text-sm">Il tavolo degli sposi non si elimina.</p>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="text-destructive justify-start"
                onClick={() => onDelete(table)}
              >
                <Trash2 aria-hidden />
                Elimina il tavolo
              </Button>
            )}
          </>
        )}
      </section>
      {adding ? (
        <TableAddPeople
          mode={adding}
          table={table}
          tables={tables}
          guests={guests}
          groups={groups}
          actions={actions}
          onClose={() => setAdding(null)}
          onDone={() => {
            setAdding(null);
            onDone();
          }}
        />
      ) : null}
      {changing ? (
        <ChangeSeatDialog
          key={changing.id}
          guest={changing}
          tables={tables}
          guests={guests}
          onClose={() => setChanging(null)}
          onDone={() => {
            setChanging(null);
            onDone();
          }}
          onStale={onStale}
        />
      ) : null}
    </>
  );
}
