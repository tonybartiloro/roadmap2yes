"use client";

import type { ReactNode } from "react";
import { Plus, Table2 } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { SideColumn, useWide } from "@/components/SideColumn";
import { Button } from "@/components/ui/button";
import type { Occupancy } from "@/domain/guests";
import type { TableView } from "./data";
import { TableCard } from "./TableCard";
import { orderTables } from "./TableOrder";

/**
 * The "Elenco" of the tables (AC14, AC16). With no table it is a calm empty state with "Crea
 * tavolo"; with tables, the button, the over-capacity strip and a grid of cards, with the chosen
 * table on the right from 1024 px. Read only: no button.
 */
export function TablesTab({
  tables,
  occupancies,
  onCreate,
  onOpen,
  readOnly = false,
  chosenId = null,
  strip,
  panel,
  panelTitleId = "",
  proposeButton = null,
}: {
  /** "Proponi i posti", beside "Crea tavolo"; absent for who cannot write. */
  proposeButton?: ReactNode;
  tables: readonly TableView[];
  occupancies: ReadonlyMap<string, Occupancy>;
  onCreate: () => void;
  onOpen: (table: TableView) => void;
  readOnly?: boolean;
  chosenId?: string | null;
  strip?: ReactNode;
  /** The chosen table, for the right column. */
  panel?: ReactNode;
  panelTitleId?: string;
}) {
  const wide = useWide();
  const live = orderTables(tables);

  if (live.length === 0) {
    return (
      <EmptyState
        icon={<Table2 className="size-8" />}
        title="Ti servono i tavoli? Creali quando vuoi."
        description="Sono facoltativi: la lista funziona benissimo anche senza."
        action={
          readOnly ? undefined : (
            <div className="flex flex-wrap justify-center gap-2">
              <Button type="button" data-create-table="" onClick={onCreate}>
                Crea tavolo
              </Button>
              {proposeButton}
            </div>
          )
        }
      />
    );
  }
  return (
    <div className="flex flex-col gap-4" data-testid="tables-tab">
      {readOnly ? null : (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            data-create-table=""
            variant={wide ? "default" : "outline"}
            onClick={onCreate}
          >
            <Plus aria-hidden />
            Crea tavolo
          </Button>
          {proposeButton}
        </div>
      )}
      {strip}
      <div className="lg:flex lg:items-start lg:gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <ul className="grid auto-rows-fr gap-3 md:grid-cols-2 lg:grid-cols-[repeat(auto-fill,minmax(190px,1fr))] lg:gap-4">
            {live.map((table) => {
              const occupancy = occupancies.get(table.id);
              return (
                <li key={table.id}>
                  {occupancy ? (
                    <TableCard
                      table={table}
                      occupancy={occupancy}
                      current={wide && table.id === chosenId}
                      onOpen={() => onOpen(table)}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
          {readOnly ? null : (
            <p className="text-muted-foreground">Ti servono altri tavoli? Creali quando vuoi.</p>
          )}
        </div>
        {panel ? (
          <SideColumn
            labelledBy={panelTitleId}
            className="bg-card shadow-card rounded-lg p-5 lg:w-80 lg:shrink-0 xl:w-[380px]"
          >
            {panel}
          </SideColumn>
        ) : null}
      </div>
    </div>
  );
}
