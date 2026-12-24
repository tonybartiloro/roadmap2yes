"use client";

import { TriangleAlert } from "lucide-react";
import { plural } from "@/components/format";
import type { Occupancy } from "@/domain/guests";
import type { TableView } from "./data";
import { tableLabel } from "./view";

/** "Il Tavolo 3 ha una persona in più." with "Apri il Tavolo 3": absent when every table fits. */
export function TableOverStrip({
  tables,
  occupancies,
  onOpen,
}: {
  /** Live tables, in the listed order. */
  tables: readonly TableView[];
  occupancies: ReadonlyMap<string, Occupancy>;
  onOpen: (table: TableView) => void;
}) {
  const over = tables.filter((t) => (occupancies.get(t.id)?.over ?? 0) > 0);
  const first = over[0];
  if (!first) return null;
  const o = occupancies.get(first.id)!;
  const label = tableLabel(first.name);
  return (
    <div
      data-testid="over-strip"
      className="bg-gold-soft flex flex-col gap-1 rounded-lg p-4 md:flex-row md:items-center md:justify-between md:gap-4 md:py-2 print:hidden"
    >
      <div className="flex items-start gap-3">
        <TriangleAlert aria-hidden className="text-gold-text mt-0.5 size-5 shrink-0" />
        <p className="min-w-0 break-words">
          {over.length === 1 ? (
            <>
              <strong className="block font-semibold md:inline">
                {`Il ${label} ha ${o.over === 1 ? "una persona" : `${o.over} persone`} in più.`}
              </strong>{" "}
              <span className="text-sm">
                {`${plural(o.seated, "persona", "persone")} per ${plural(o.capacity ?? 0, "posto", "posti")}.`}
              </span>
            </>
          ) : (
            <strong className="font-semibold">
              {over.length} tavoli hanno più persone che posti.
            </strong>
          )}
        </p>
      </div>
      <button
        type="button"
        onClick={() => onOpen(first)}
        className="text-primary focus-visible:ring-ring min-h-11 shrink-0 self-start rounded-full pl-8 text-left font-semibold focus-visible:ring-2 focus-visible:outline-none md:-mr-3 md:self-center md:px-3"
      >
        Apri il {label}
      </button>
    </div>
  );
}
