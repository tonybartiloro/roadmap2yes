"use client";

import { useEffect, useRef } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";
import type { Direction } from "@/domain/guests";
import { Button } from "@/components/ui/button";
import { SPOT_TAKEN } from "./data";
import type { Moving } from "./use-room-move";

const ARROWS: { direction: Direction; label: string; icon: typeof ArrowUp }[] = [
  { direction: "up", label: "Su", icon: ArrowUp },
  { direction: "down", label: "Giù", icon: ArrowDown },
  { direction: "left", label: "Sinistra", icon: ArrowLeft },
  { direction: "right", label: "Destra", icon: ArrowRight },
];

/**
 * "Sposta" (AC8): a bar in the flow under the map, sticky at the bottom of the screen while the
 * table stays in view above. Four arrows (44 px) and "Fatto"; every step brings the table into
 * view with a margin as tall as the bar, so the bar never covers it. The message of a refused
 * drop is plain text here (the live region says it too).
 */
export function MoveBar({
  label,
  moving,
  onStep,
  onDone,
  onCancel,
}: {
  label: string;
  moving: Moving;
  onStep: (direction: Direction) => void;
  onDone: () => void;
  onCancel: () => void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const { x, y } = moving.at;
  const { id } = moving;
  useEffect(() => {
    const table = document.querySelector<HTMLElement>(`[data-table-id="${id}"]`);
    if (!table) return;
    table.style.scrollMarginBottom = `${bar.current?.offsetHeight ?? 0}px`;
    table.scrollIntoView?.({ block: "nearest" });
  }, [x, y, id]);

  return (
    <div
      ref={bar}
      role="group"
      aria-label={`Sposta ${label}`}
      data-testid="move-bar"
      className="bg-card border-input sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 flex flex-wrap items-center gap-2 rounded-md border p-2 md:bottom-4 print:hidden"
    >
      <p className="mr-auto min-w-0 text-base font-medium">
        {moving.refused ? SPOT_TAKEN : `Sposta ${label}`}
      </p>
      <div className="flex gap-1">
        {ARROWS.map(({ direction, label: name, icon: Icon }) => (
          <Button
            key={direction}
            type="button"
            variant="outline"
            aria-label={name}
            className="size-11"
            onClick={() => onStep(direction)}
          >
            <Icon aria-hidden />
          </Button>
        ))}
      </div>
      <Button type="button" className="min-h-11" onClick={onDone}>
        Fatto
      </Button>
      <Button type="button" variant="outline" className="min-h-11" onClick={onCancel}>
        Annulla
      </Button>
    </div>
  );
}
