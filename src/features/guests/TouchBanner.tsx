"use client";

import { TriangleAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { RoomItem } from "./MapTable";

/**
 * Tables that share a cell (AC11, D26): nothing moves by itself. One line per pair, with one
 * "Sposta il Tavolo N" for each of the two (none without the write permission).
 */
export function TouchBanner({
  pairs,
  canWrite,
  onMove,
}: {
  pairs: readonly [RoomItem, RoomItem][];
  canWrite: boolean;
  onMove: (item: RoomItem) => void;
}) {
  if (pairs.length === 0) return null;
  return (
    <Alert
      variant="warning"
      data-testid="touch-banner"
      className="flex flex-col gap-2 print:hidden"
    >
      <TriangleAlert aria-hidden className="size-5" />
      {pairs.map(([a, b]) => (
        <div key={`${a.table.id}:${b.table.id}`} className="flex flex-wrap items-center gap-2">
          <p className="min-w-0">{`Il ${a.label} tocca il ${b.label}: spostane uno.`}</p>
          {canWrite
            ? [a, b].map((item) => (
                <Button
                  key={item.table.id}
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => onMove(item)}
                >
                  {`Sposta il ${item.label}`}
                </Button>
              ))
            : null}
        </div>
      ))}
    </Alert>
  );
}
