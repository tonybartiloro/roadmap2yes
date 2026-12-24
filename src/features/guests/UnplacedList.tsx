"use client";

import { Button } from "@/components/ui/button";
import type { RoomItem } from "./MapTable";

/**
 * "Da posizionare (N)" (AC4): tables with no position, the wedding-party table first, then by
 * name. Absent with none. "Posiziona" puts one in the first free spot, "Posiziona tutti" all of
 * them; opening the room never places anything by itself (D12).
 */
export function UnplacedList({
  items,
  canWrite,
  busy,
  onPlace,
  onPlaceAll,
}: {
  items: readonly RoomItem[];
  canWrite: boolean;
  busy: boolean;
  onPlace: (item: RoomItem) => void;
  onPlaceAll: () => void;
}) {
  if (items.length === 0) return null;
  return (
    <section
      aria-labelledby="unplaced-title"
      data-testid="unplaced"
      className="bg-card shadow-card flex flex-col gap-2 rounded-lg p-4 lg:p-5 print:hidden"
    >
      <h2 id="unplaced-title" className="text-base">
        Da posizionare ({items.length})
      </h2>
      <p className="text-muted-foreground text-base">
        Questi tavoli non hanno ancora una posizione.
      </p>
      <ul className="flex flex-col">
        {items.map((item) => (
          <li
            key={item.table.id}
            className="border-border flex items-center justify-between gap-2 border-b py-1 last:border-b-0"
          >
            <span className="min-w-0 break-words">
              {item.label}
              {item.spouses ? <span className="text-muted-foreground"> · Sposi</span> : null}
            </span>
            {canWrite ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy}
                aria-label={`Posiziona ${item.label}`}
                data-unplaced-id={item.table.id}
                onClick={() => onPlace(item)}
              >
                Posiziona
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {canWrite ? (
        items.length > 1 ? (
          <div>
            <Button type="button" className="min-h-11" disabled={busy} onClick={onPlaceAll}>
              Posiziona tutti
            </Button>
          </div>
        ) : null
      ) : (
        <p className="text-muted-foreground text-base">Puoi guardare, non modificare.</p>
      )}
    </section>
  );
}
