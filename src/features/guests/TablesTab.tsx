"use client";

import { Plus, Table2 } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import type { Occupancy } from "@/domain/guests";
import type { TableView } from "./data";
import { TableCard } from "./TableCard";

/**
 * The "Elenco" of the tables (AC14, AC16). With no table it is a calm empty state with "Crea
 * tavolo"; with tables, a grid of cards (the wedding-party table first, then by name), the same
 * button on top and, below, "Ti servono altri tavoli? Creali quando vuoi.". Read only: no button.
 */
export function TablesTab({
  tables,
  occupancies,
  onCreate,
  onOpen,
  readOnly = false,
}: {
  tables: readonly TableView[];
  occupancies: ReadonlyMap<string, Occupancy>;
  onCreate: () => void;
  onOpen: (table: TableView) => void;
  readOnly?: boolean;
}) {
  const live = tables
    .filter((t) => !t.deletedAt)
    .toSorted(
      (a, b) =>
        Number(b.spouses === true) - Number(a.spouses === true) ||
        a.name.localeCompare(b.name, "it"),
    );

  if (live.length === 0) {
    return (
      <EmptyState
        icon={<Table2 className="size-8" />}
        title="Ti servono i tavoli? Creali quando vuoi."
        description="Sono facoltativi: la lista funziona benissimo anche senza."
        action={
          readOnly ? undefined : (
            <Button type="button" onClick={onCreate}>
              Crea tavolo
            </Button>
          )
        }
      />
    );
  }
  return (
    <div className="flex flex-col gap-4" data-testid="tables-tab">
      {readOnly ? null : (
        <div>
          <Button type="button" variant="outline" onClick={onCreate}>
            <Plus aria-hidden />
            Crea tavolo
          </Button>
        </div>
      )}
      <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {live.map((table) => {
          const occupancy = occupancies.get(table.id);
          return (
            <li key={table.id}>
              {occupancy ? (
                <TableCard table={table} occupancy={occupancy} onOpen={() => onOpen(table)} />
              ) : null}
            </li>
          );
        })}
      </ul>
      {readOnly ? null : (
        <p className="text-muted-foreground">Ti servono altri tavoli? Creali quando vuoi.</p>
      )}
    </div>
  );
}
