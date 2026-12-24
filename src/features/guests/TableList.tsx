"use client";

import { ChevronRight, Heart } from "lucide-react";
import type { Occupancy } from "@/domain/guests";
import { cn } from "@/lib/utils";
import type { TableView } from "./data";
import { shortMark } from "./MapTable";
import { tableLabel } from "./view";

/**
 * "I tavoli" of the Sala: the short sign drawn on the map, the whole name and the seats. Under the
 * map below 1024 px (a name does not fit inside a small table), at its left from 1680 px.
 */
export function TableList({
  tables,
  occupancies,
  chosenId,
  onOpen,
  className,
}: {
  /** Live tables, in the listed order. */
  tables: readonly TableView[];
  occupancies: ReadonlyMap<string, Occupancy>;
  chosenId: string | null;
  onOpen: (table: TableView) => void;
  className?: string;
}) {
  if (tables.length === 0) return null;
  return (
    <section
      aria-labelledby="table-list-title"
      data-testid="table-list"
      className={cn(
        "bg-card shadow-card rounded-lg p-4 print:hidden",
        className,
        // shown also from 1024 px when the map could not write every name (`RoomView`)
        "in-data-[names-missing]:not-print:block!",
      )}
    >
      <h2 id="table-list-title" className="mb-2 text-base">
        I tavoli
      </h2>
      <ul className="flex flex-col">
        {tables.map((table) => {
          const o = occupancies.get(table.id);
          const label = tableLabel(table.name);
          const current = table.id === chosenId;
          return (
            <li key={table.id} className="border-border border-b last:border-b-0">
              <button
                type="button"
                data-table-row={table.id}
                aria-current={current ? "true" : undefined}
                onClick={() => onOpen(table)}
                className={cn(
                  // every row has the same box, so the chosen one does not move its number or arrow
                  "focus-visible:ring-ring -mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-3 rounded-sm border-l-4 border-transparent py-2 pr-2 pl-1 text-left focus-visible:ring-2 focus-visible:outline-none",
                  current && "bg-muted border-primary",
                )}
              >
                <span
                  aria-hidden
                  className="border-input flex size-7 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold"
                >
                  {table.spouses ? <Heart className="size-3.5" /> : shortMark(label)}
                </span>
                <span className="min-w-0 flex-1 font-semibold break-words">{label}</span>{" "}
                {o && o.over > 0 ? (
                  <span className="text-destructive text-sm font-semibold">Oltre</span>
                ) : null}{" "}
                {o ? (
                  <span className="tabular shrink-0">
                    {o.capacity === null ? o.seated : `${o.seated} / ${o.capacity}`}
                  </span>
                ) : null}
                <ChevronRight aria-hidden className="text-muted-foreground size-4 shrink-0" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
