"use client";

import { Heart, TriangleAlert } from "lucide-react";
import { overText, seatsText, type GuestTable, type Occupancy } from "@/domain/guests";
import { cn } from "@/lib/utils";
import { SHAPE_LABELS } from "./field-labels";

/**
 * One table: name, shape ("Rotondo") or "Sposi", seats in text ("7 / 8 posti", infants counted),
 * "Oltre la capienza di 8" with an icon (never only colour). The bar is decoration (`aria-hidden`).
 * The card is a button that opens the table; its name is its visible text (WCAG 2.5.3). `current`:
 * the table of the right column.
 */
export function TableCard({
  table,
  occupancy,
  current = false,
  onOpen,
}: {
  table: GuestTable;
  occupancy: Occupancy;
  current?: boolean;
  onOpen: () => void;
}) {
  const over = overText(occupancy);
  const percent =
    occupancy.capacity === null
      ? 0
      : Math.min(100, Math.round((occupancy.seated / occupancy.capacity) * 100));
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="table-card"
      data-table-card={table.id}
      aria-current={current ? "true" : undefined}
      className={cn(
        "bg-card shadow-card hover:border-input focus-visible:ring-ring flex h-full min-h-11 w-full flex-col justify-start gap-2 rounded-lg border-2 border-transparent p-4 text-left focus-visible:ring-2 focus-visible:outline-none",
        current && "border-primary hover:border-primary",
      )}
    >
      <span className="flex w-full items-start justify-between gap-2">
        <span className="min-w-0 font-semibold break-words">{table.name}</span>{" "}
        {table.spouses ? (
          <span className="bg-muted flex shrink-0 items-center gap-1 rounded-full px-2.5 text-sm font-semibold">
            <Heart aria-hidden className="size-3.5 shrink-0" />
            Sposi
          </span>
        ) : table.shape ? (
          <span className="bg-muted shrink-0 rounded-full px-2.5 text-sm font-semibold">
            {SHAPE_LABELS[table.shape]}
          </span>
        ) : null}
      </span>{" "}
      {table.spouses && table.shape ? (
        <span className="text-muted-foreground text-sm">{SHAPE_LABELS[table.shape]}</span>
      ) : null}{" "}
      <span className="flex w-full flex-wrap items-center justify-between gap-x-2">
        <span className="tabular">{seatsText(occupancy)}</span>{" "}
        {over ? (
          <span className="text-destructive flex items-center gap-1.5 text-sm font-semibold">
            <TriangleAlert aria-hidden className="size-4 shrink-0" />
            {over}
          </span>
        ) : null}
      </span>
      {occupancy.capacity !== null ? (
        <span
          aria-hidden
          className="bg-muted mt-auto block h-2 w-full overflow-hidden rounded-full"
        >
          <span
            className={`block h-full ${over ? "bg-destructive" : "bg-primary"}`}
            style={{ width: `${percent}%` }}
          />
        </span>
      ) : null}
    </button>
  );
}
