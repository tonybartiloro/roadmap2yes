"use client";

import { Heart } from "lucide-react";
import { ROOM, canShowNames, type Footprint, type Rect } from "@/domain/guests";
import { cn } from "@/lib/utils";
import { SPOT_TAKEN, type GuestView, type TableView } from "./data";
import { SeatMarks } from "./SeatMarks";
import { useTableDrag, type Moving } from "./use-room-move";

/** One live table as the room sees it: footprint, seats, who sits where (built once in `RoomView`). */
export interface RoomItem {
  table: TableView;
  /** "Tavolo 3": the name, with "Tavolo" in front unless it already starts with it. */
  label: string;
  fp: Footprint;
  /** Drawn box, `null` = "Da posizionare". */
  rect: Rect | null;
  seats: number;
  seated: number;
  capacity: number | null;
  /** People over the capacity. */
  over: number;
  /** Seated people with no seat in 1..seats. */
  noSeat: number;
  spouses: boolean;
  /** Live people at the table (the print lists them). */
  people: readonly GuestView[];
  takenSeats: ReadonlySet<number>;
  /** "Mario R." by seat, for the tables that may show names. */
  shortNames: ReadonlyMap<number, string>;
  /** Labels of the tables this one touches (AC11). */
  touching: readonly string[];
}

/** Accessible name, always whole and containing the visible text (2.5.3): "Tavolo 3, 7 di 8 posti". */
export function accessibleName(item: RoomItem): string {
  const count =
    item.capacity === null
      ? item.seated === 1
        ? "1 persona"
        : `${item.seated} persone`
      : `${item.seated} di ${item.capacity} posti`;
  return [
    item.label,
    count,
    item.noSeat > 0 ? `${item.noSeat} senza posto` : null,
    item.over > 0 ? "Oltre la capienza" : null,
    ...item.touching.map((name) => `tocca il ${name}`),
    item.spouses ? "Sposi" : null,
  ]
    .filter(Boolean)
    .join(", ");
}

const pct = (value: number, of: number) => `${(value / of) * 100}%`;

export function MapTable({
  item,
  at,
  cellPx,
  showNames,
  moving,
  blocked: wouldOverlap,
  tabIndex,
  canDrag,
  others,
  onOpen,
  onKeyDown,
  onKeyUp,
  onFocus,
  onDrop,
  onRefuse,
}: {
  item: RoomItem;
  /** Where it is drawn now (the position while it is taken, else its own). */
  at: Rect;
  cellPx: number;
  showNames: boolean;
  /** Set on the table that is taken. */
  moving: Moving | null;
  blocked: boolean;
  tabIndex: 0 | -1;
  canDrag: boolean;
  others: readonly Rect[];
  onOpen: () => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => void;
  onKeyUp: (event: React.KeyboardEvent<HTMLButtonElement>) => void;
  onFocus: () => void;
  onDrop: (to: { x: number; y: number }) => void;
  onRefuse: () => void;
}) {
  const drag = useTableDrag({ enabled: canDrag, rect: at, fp: item.fp, others, onDrop, onRefuse });
  const sidePx = Math.min(item.fp.w, item.fp.h) * cellPx;
  const roomy = canShowNames(sidePx);
  const taken = moving !== null;
  const refused = moving?.refused === true;
  const clash = drag.blocked || (taken && wouldOverlap);
  const warn = item.over > 0 || item.touching.length > 0;
  const shape = item.table.shape ?? "round";
  const count =
    item.capacity === null
      ? String(item.seated)
      : roomy
        ? `${item.seated} / ${item.capacity} posti`
        : `${item.seated}/${item.capacity}`;
  const status = refused
    ? SPOT_TAKEN
    : clash
      ? "Occupato"
      : taken || drag.dragging
        ? "In spostamento"
        : null;

  return (
    <button
      type="button"
      data-table-id={item.table.id}
      aria-label={accessibleName(item)}
      tabIndex={tabIndex}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onFocus={onFocus}
      onClick={() => {
        if (!drag.consumeClick()) onOpen();
      }}
      {...drag.handlers}
      style={{
        left: pct(at.x, ROOM.cols),
        top: pct(at.y, ROOM.rows),
        width: pct(item.fp.w, ROOM.cols),
        height: pct(item.fp.h, ROOM.rows),
      }}
      className={cn(
        "absolute block p-0 select-none",
        canDrag && "cursor-grab touch-none",
        (taken || drag.dragging) && "z-10",
      )}
    >
      <span
        className={cn(
          "bg-card text-card-foreground absolute inset-px flex flex-col items-center justify-center overflow-hidden border text-[10px] leading-3",
          shape === "round" ? "rounded-full" : "rounded-md",
          taken || drag.dragging ? "border-primary border-[3px]" : "border-input",
          (clash || item.touching.length > 0) && "border-dashed",
        )}
      >
        {sidePx >= 56 ? (
          <span className="max-w-[80%] truncate font-medium">{item.label}</span>
        ) : null}
        <span className="tabular">
          {count}
          {warn ? <span className="font-bold"> !</span> : null}
        </span>
        {item.spouses && sidePx >= 56 ? (
          <span className="flex items-center gap-0.5 font-medium">
            <Heart aria-hidden className="size-2.5" />
            Sposi
          </span>
        ) : null}
      </span>
      <SeatMarks
        shape={shape}
        fp={item.fp}
        seats={item.seats}
        taken={item.takenSeats}
        {...(showNames && roomy ? { names: item.shortNames } : {})}
      />
      {status ? (
        <span
          className={cn(
            "bg-card border-input absolute left-0 z-20 rounded border px-1 text-xs leading-5 whitespace-nowrap",
            at.y < 3 ? "top-full" : "bottom-full",
            clash || refused ? "border-dashed" : "",
          )}
        >
          {status}
        </span>
      ) : null}
    </button>
  );
}
