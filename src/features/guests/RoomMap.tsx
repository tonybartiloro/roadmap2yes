"use client";

import { useState } from "react";
import type { Direction, Rect } from "@/domain/guests";
import type { MapLabel } from "./map-labels";
import { MapTable, type RoomItem } from "./MapTable";
import type { useRoomMove } from "./use-room-move";

const ARROWS: Record<string, Direction> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

/** Room order: top to bottom, then left to right. Tables with no position are not in the map. */
export function roomOrder(items: readonly RoomItem[]): (RoomItem & { rect: Rect })[] {
  return items
    .filter((i): i is RoomItem & { rect: Rect } => i.rect !== null)
    .toSorted((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x);
}

/**
 * The room: a fixed 8:5 surface with no padding of its own (a 320 px phone must keep 24 px for the
 * smallest table, DES-30), tables placed in percent of the 48 × 30 grid. One tab stop (roving),
 * arrows move the focus in room order, Enter opens the panel, Space takes the table (AC6).
 */
export function RoomMap({
  mapRef,
  items,
  move,
  cellPx,
  showNames,
  canWrite,
  canDrag,
  selectedId = null,
  labels,
  placed,
  onOpen,
  onDrop,
  onRefuse,
  children,
}: {
  mapRef: React.Ref<HTMLDivElement>;
  items: readonly RoomItem[];
  move: ReturnType<typeof useRoomMove>;
  cellPx: number;
  showNames: boolean;
  canWrite: boolean;
  canDrag: boolean;
  /** The table of the right column. */
  selectedId?: string | null;
  labels: "full" | "name" | "sign";
  /** From 1024 px: the name of every table, placed in one pass. */
  placed: ReadonlyMap<string, MapLabel>;
  onOpen: (item: RoomItem) => void;
  onDrop: (item: RoomItem, to: { x: number; y: number }) => void;
  onRefuse: () => void;
  /** Shown over the empty map. */
  children?: React.ReactNode;
}) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const ordered = roomOrder(items);
  const tabbable = ordered.some((i) => i.table.id === focusId) ? focusId : ordered[0]?.table.id;
  const { moving } = move;

  function focusAt(from: RoomItem, delta: 1 | -1, host: HTMLElement) {
    const index = ordered.findIndex((i) => i.table.id === from.table.id) + delta;
    const next = ordered[index];
    if (!next) return;
    setFocusId(next.table.id);
    host.querySelector<HTMLElement>(`[data-table-id="${next.table.id}"]`)?.focus();
  }

  function keyDown(event: React.KeyboardEvent<HTMLButtonElement>, item: RoomItem) {
    const arrow = ARROWS[event.key];
    if (moving?.mode === "key" && moving.id === item.table.id) {
      if (arrow) move.nudge(arrow, event.shiftKey ? 5 : 1);
      else if (event.key === " " || event.key === "Enter") move.confirm();
      else if (event.key === "Escape") move.cancel();
      else return;
      event.preventDefault();
      return;
    }
    if (moving) return;
    if (arrow) {
      const host = event.currentTarget.closest<HTMLElement>("[data-room-map]");
      if (!host) return;
      event.preventDefault();
      focusAt(item, arrow === "right" || arrow === "down" ? 1 : -1, host);
    } else if (event.key === " " && canWrite) {
      event.preventDefault();
      move.take(item.table.id, "key");
    }
  }

  return (
    <div
      ref={mapRef}
      data-room-map=""
      data-testid="room-map"
      // The outline is a ring (no layout): a border would take 2 px of the width and a 288 px
      // container would give cells of 5.96 px, a smallest table of 23.8 px (DESV-8).
      className="bg-muted ring-input lg:bg-background lg:ring-border relative aspect-[8/5] w-full rounded-md ring-1 lg:bg-[radial-gradient(var(--border)_1px,transparent_1px)] lg:bg-[length:16px_16px] print:hidden"
    >
      {ordered.map((item) => {
        const taken = moving?.id === item.table.id;
        const at: Rect = taken ? { ...item.fp, ...moving.at } : item.rect;
        return (
          <MapTable
            key={item.table.id}
            item={item}
            at={at}
            cellPx={cellPx}
            showNames={showNames}
            selected={item.table.id === selectedId}
            labels={labels}
            label={placed.get(item.table.id)}
            moving={taken ? moving : null}
            blocked={taken && move.blocked}
            tabIndex={item.table.id === tabbable ? 0 : -1}
            canDrag={canDrag && !moving}
            others={ordered.filter((o) => o !== item).map((o) => o.rect)}
            onOpen={() => onOpen(item)}
            onKeyDown={(event) => keyDown(event, item)}
            onKeyUp={(event) => {
              // Space only takes and drops here; it must not also "click" the table.
              if (event.key === " " && canWrite) event.preventDefault();
            }}
            onFocus={() => setFocusId(item.table.id)}
            onBlur={() => {
              // Focus left a table taken with Space: the move ends, the focus is not taken back.
              if (moving?.mode === "key" && moving.id === item.table.id) move.cancel(false);
            }}
            onDrop={(to) => onDrop(item, to)}
            onRefuse={onRefuse}
          />
        );
      })}
      {children}
    </div>
  );
}
