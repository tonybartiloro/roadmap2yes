"use client";

import { Heart } from "lucide-react";
import { ROOM, canShowNames, nameSeats, type Footprint, type Rect } from "@/domain/guests";
import { cn } from "@/lib/utils";
import { SPOT_TAKEN, type GuestView, type TableView } from "./data";
import { AROUND, AROUND_MARK, SeatMarks } from "./SeatMarks";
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

/** The seat ring takes this many cells from every edge; the text lives inside it (DESV-5). */
const RING_CELLS = 1.3;
/** The table top is this many cells inside its box: the chairs stand around it. */
const BODY_CELLS = 0.75;
/** Text size 11 px with a 13 px line. */
const LINE_PX = 13;
/** Width of one character of the count (11 px tabular, with a little room). */
const CHAR_PX = 6.2;

/** What fits inside the ring of a table: nothing is drawn over the seat marks. */
export function bodyFit(fp: Footprint, cellPx: number, spouses: boolean, countChars = 3) {
  const innerW = (fp.w - 2 * RING_CELLS) * cellPx;
  const innerH = (fp.h - 2 * RING_CELLS) * cellPx;
  const lines = Math.max(0, Math.floor(innerH / LINE_PX));
  return {
    insetX: (RING_CELLS / fp.w) * 100,
    insetY: (RING_CELLS / fp.h) * 100,
    // the count is drawn whole or not at all: a clipped "1…" says nothing (DESV-13)
    count: lines >= 1 && innerW >= countChars * CHAR_PX,
    label: lines >= 2 && innerW >= 40,
    sposi: spouses && lines >= 3 && innerW >= 50,
  };
}

/**
 * What tells a small table from the others when its name does not fit: its number, or the first two letters of its own
 * name ("Tavolo degli amici" → "am"). It is part of the name, so a voice command by what one sees still works.
 */
export function shortMark(label: string): string {
  const own = label
    .replace(/^tavolo\s+/i, "")
    .replace(/^(?:(?:degli|delle|della|dello|dei|del|di|gli|le|la|il|lo|i)\s+|(?:dell|l)['’]\s*)/i, "")
    .trim();
  return /(\d{1,3})$/.exec(own)?.[1] ?? [...own].slice(0, 2).join("");
}

/** The count as drawn: "7/8" on small tables, "7 / 8 posti" where it fits, "7" with no capacity. */
export function countText(item: RoomItem, roomy: boolean): string {
  if (item.capacity === null) return String(item.seated);
  return roomy ? `${item.seated} / ${item.capacity} posti` : `${item.seated}/${item.capacity}`;
}

/** Which lines of the table are drawn as text (what `bodyFit` says fits). */
export type VisibleParts = { label: boolean; count: boolean; sposi: boolean };

/**
 * Accessible name. It begins with the visible text, character for character and joined by single
 * spaces as the lines are read ("Tavolo 6 3 / 20 posti"), so it contains it (2.5.3, axe
 * `label-content-name-mismatch`); then come the rest of the facts. With nothing drawn the name
 * is the full sentence.
 */
export function accessibleName(
  item: RoomItem,
  roomy = false,
  visible: VisibleParts = { label: false, count: false, sposi: false },
): string {
  const count = countText(item, roomy && visible.count);
  const unit =
    item.capacity === null
      ? item.seated === 1
        ? " persona"
        : " persone"
      : roomy && visible.count
        ? ""
        : " posti";
  const shown = [
    visible.label ? item.label : null,
    visible.count ? count : null,
    visible.sposi ? "Sposi" : null,
  ].filter((part): part is string => part !== null);
  const head =
    shown.length === 0
      ? `${item.label}, ${count}${unit}`
      : visible.label
        ? // the visible words first, exactly; the unit of a short count follows only if no line comes after it
          `${shown.join(" ")}${visible.sposi ? "" : unit}`
        : `${item.label}, ${shown.join(" ")}${visible.sposi ? "" : unit}`;
  return [
    head,
    item.spouses && !visible.sposi ? "Sposi" : null,
    item.noSeat > 0 ? `${item.noSeat} senza posto` : null,
    item.over > 0 ? "Oltre la capienza" : null,
    ...item.touching.map((name) => `tocca il ${name}`),
  ]
    .filter(Boolean)
    .join(", ");
}

const pct = (value: number, of: number) => `${(value / of) * 100}%`;

/** Text on the tables from 1024 px: one size for the whole map, smaller on a small map. */
const mapFontPx = (cellPx: number) => (cellPx < 14 ? 10 : 11);
/** Width of a semibold text, a little generous. */
const textPx = (text: string, fontPx: number) => text.length * fontPx * 0.48;

/** What the map writes on a table from 1024 px: the couple's own says "Sposi". */
export const mapName = (item: RoomItem): string =>
  item.spouses && /\bsposi$/i.test(item.label) ? "Sposi" : item.label;

const mapCount = (item: RoomItem): string =>
  item.capacity === null ? String(item.seated) : `${item.seated} / ${item.capacity}`;

/** Which of name and count fit inside the table top. */
export function insideFit(item: RoomItem, cellPx: number) {
  const fontPx = mapFontPx(cellPx);
  // what the chairs leave free: they rest a little on the rim of the table
  const clear = 2 * (AROUND + AROUND_MARK / 2);
  const w = (item.fp.w - clear) * cellPx;
  const h = (item.fp.h - clear) * cellPx;
  const round = (item.table.shape ?? "round") === "round";
  // on a round table the chairs at the sides only reach the upper line with their curve
  const seat = (AROUND_MARK / 2) * cellPx;
  const room = round
    ? 2 * ((item.fp.w / 2 - AROUND) * cellPx - Math.sqrt(Math.max(0, seat ** 2 - 25))) - 1
    : w - 2;
  const marks = (item.over > 0 ? 8 : 0) + (item.touching.length > 0 ? 12 : 0);
  return {
    name: h >= 2 * LINE_PX && textPx(mapName(item), fontPx) <= room,
    count: h >= LINE_PX && textPx(mapCount(item), fontPx) + marks <= w,
  };
}

/**
 * Below 1024 px one map has one kind of label: the names when every table has room for its own,
 * the short sign on all otherwise.
 */
export function namesInside(items: readonly RoomItem[], cellPx: number): boolean {
  return items.every((item) => {
    if (!item.rect) return true;
    const fit = bodyFit(item.fp, cellPx, item.spouses, countText(item, false).length);
    // the name may be shortened a little by its box, never to a few letters
    return fit.label && item.label.length * 4 <= (item.fp.w - 2 * RING_CELLS) * cellPx;
  });
}

/**
 * Where a name that does not fit goes, whole: under the table, else above, at its right or at its
 * left, the first that is inside the room and on no other table. In cells.
 */
export function outsidePlace(
  at: Rect,
  size: { w: number; h: number },
  others: readonly Rect[],
): { x: number; y: number } {
  const x = Math.min(Math.max(at.x + at.w / 2 - size.w / 2, 0), ROOM.cols - size.w);
  const y = at.y + at.h / 2 - size.h / 2;
  const below = { x, y: at.y + at.h };
  const places = [
    below,
    { x, y: at.y - size.h },
    { x: at.x + at.w, y },
    { x: at.x - size.w, y },
  ];
  return (
    places.find(
      (p) =>
        p.x >= 0 &&
        p.y >= 0 &&
        p.x + size.w <= ROOM.cols &&
        p.y + size.h <= ROOM.rows &&
        !others.some(
          (o) => p.x < o.x + o.w && o.x < p.x + size.w && p.y < o.y + o.h && o.y < p.y + size.h,
        ),
    ) ?? below
  );
}

export function MapTable({
  item,
  at,
  cellPx,
  showNames,
  selected = false,
  labels = "sign",
  moving,
  blocked: wouldOverlap,
  tabIndex,
  canDrag,
  others,
  onOpen,
  onKeyDown,
  onKeyUp,
  onFocus,
  onBlur,
  onDrop,
  onRefuse,
}: {
  item: RoomItem;
  /** Where it is drawn now (the position while it is taken, else its own). */
  at: Rect;
  cellPx: number;
  showNames: boolean;
  /** The table of the right column. */
  selected?: boolean;
  /** "full" from 1024 px (name and count), below it "name" or "sign", the same on the whole map. */
  labels?: "full" | "name" | "sign";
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
  onBlur: (event: React.FocusEvent<HTMLButtonElement>) => void;
  onDrop: (to: { x: number; y: number }) => void;
  onRefuse: () => void;
}) {
  const drag = useTableDrag({ enabled: canDrag, rect: at, fp: item.fp, others, onDrop, onRefuse });
  const sidePx = Math.min(item.fp.w, item.fp.h) * cellPx;
  const shownNames = nameSeats(sidePx, item.seats);
  // The long count ("7 / 8 posti") only where it fits whole; else the short one, else none (DESV-13).
  const roomy =
    canShowNames(sidePx) &&
    bodyFit(item.fp, cellPx, item.spouses, countText(item, true).length).count;
  const taken = moving !== null;
  const refused = moving?.refused === true;
  const clash = drag.blocked || (taken && wouldOverlap);
  const touches = item.touching.length > 0;
  const shape = item.table.shape ?? "round";
  const full = labels === "full";
  const ring = bodyFit(item.fp, cellPx, item.spouses, countText(item, roomy).length);
  const fit = labels === "name" ? ring : { ...ring, label: false };
  // On a phone the round tables have no room for a name: a short mark, or they are all the same dot (FEAT-2026-027)
  const mark = shortMark(item.label);
  const lines = Math.floor(((item.fp.h - 2 * RING_CELLS) * cellPx) / LINE_PX);
  // the glyphs are lower than their line, and the ring of a table for two is nearly empty: a little less room will do
  const inner = (side: number) => (side - 2 * RING_CELLS) * cellPx;
  const showMark =
    !fit.label && inner(item.fp.h) >= 7.5 && inner(item.fp.w) + 4 >= (item.spouses ? 10 : mark.length * CHAR_PX);
  const showCount = fit.count && (!showMark || lines >= 2); // one line only: which table it is comes first
  // From 1024 px: name and count, inside the table top or, when they do not fit, whole outside it.
  const inside = insideFit(item, cellPx);
  const name = mapName(item);
  const fontPx = mapFontPx(cellPx);
  const countOutside = full && !inside.name && !inside.count;
  const count = (
    <>
      {mapCount(item)}
      {item.over > 0 ? (
        <span aria-hidden data-badge="over" className="text-destructive font-bold">
          {" !"}
        </span>
      ) : null}
      {touches ? (
        <span aria-hidden data-badge="touch" className="font-bold">
          {" ⇄"}
        </span>
      ) : null}
    </>
  );
  let outside: { style: React.CSSProperties } | null = null;
  if (full && !inside.name && cellPx > 0) {
    const maxPx = Math.max(item.fp.w * cellPx + 32, 112);
    const textWidth = textPx(name, fontPx);
    const widthPx = Math.min(textWidth * 1.1 + 8, maxPx);
    const heightPx = LINE_PX * (Math.ceil(textWidth / maxPx) + (countOutside ? 1 : 0));
    const size = { w: widthPx / cellPx, h: heightPx / cellPx };
    const p = outsidePlace(at, size, others);
    outside = {
      style: {
        left: pct(p.x - at.x, at.w),
        top: pct(p.y - at.y, at.h),
        width: widthPx,
        fontSize: fontPx,
      },
    };
  }
  const status = refused
    ? SPOT_TAKEN
    : clash
      ? "Occupato"
      : taken || drag.dragging
        ? "In spostamento"
        : null;

  // The box moves as one (the drag sets its transform); only the button is interactive. The marks,
  // badges and status are siblings of the button, so its visible text is just what its name holds.
  return (
    <div
      data-table-box={item.table.id}
      style={{
        left: pct(at.x, ROOM.cols),
        top: pct(at.y, ROOM.rows),
        width: pct(item.fp.w, ROOM.cols),
        height: pct(item.fp.h, ROOM.rows),
      }}
      className={cn("absolute", (taken || drag.dragging) && "z-10")}
    >
      <button
        type="button"
        data-table-id={item.table.id}
        aria-label={
          full
            ? accessibleName(item, true, { label: true, count: true, sposi: false })
            : accessibleName(item, roomy, { ...fit, count: showCount })
        }
        aria-current={selected ? "true" : undefined}
        tabIndex={tabIndex}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onFocus={onFocus}
        onBlur={onBlur}
        onClick={() => {
          if (!drag.consumeClick()) onOpen();
        }}
        {...drag.handlers}
        className={cn(
          "absolute inset-0 block p-0 select-none",
          canDrag && "cursor-grab touch-none",
        )}
      >
        <span
          data-table-top
          style={{
            left: pct(BODY_CELLS, item.fp.w),
            right: pct(BODY_CELLS, item.fp.w),
            top: pct(BODY_CELLS, item.fp.h),
            bottom: pct(BODY_CELLS, item.fp.h),
          }}
          className={cn(
            "bg-card text-card-foreground absolute border",
            shape === "round" ? "rounded-full" : "rounded-md",
            taken || drag.dragging
              ? "border-primary border-[3px]"
              : selected
                ? "border-primary border-[3px]"
                : item.over > 0
                  ? "border-destructive border-2"
                  : "border-input",
            (clash || touches) && "border-dashed",
          )}
        />
        {full ? (
          <span
            style={{ fontSize: fontPx }}
            className="tabular text-card-foreground absolute inset-0 flex flex-col items-center justify-center leading-[13px] whitespace-nowrap"
          >
            {inside.name ? (
              <span data-table-name className="font-semibold">
                {name}{" "}
              </span>
            ) : null}
            {countOutside ? null : <span data-table-count>{count}</span>}
          </span>
        ) : showCount ? (
          <span
            style={{
              left: `${fit.insetX}%`,
              right: `${fit.insetX}%`,
              top: `${fit.insetY}%`,
              bottom: `${fit.insetY}%`,
            }}
            className="text-card-foreground absolute flex flex-col items-center justify-center overflow-hidden text-[11px] leading-[13px]"
          >
            {fit.label ? (
              <span className="max-w-full truncate font-medium">{item.label} </span>
            ) : null}
            {showMark ? <span className="h-[13px] shrink-0" /> : null /* the mark's line, drawn below */}
            {showCount ? (
              <span className="tabular max-w-full truncate">
                {countText(item, roomy)}
                {fit.sposi ? " " : null}
              </span>
            ) : null}
            {fit.sposi ? (
              <span className="flex items-center gap-0.5 font-medium">
                <Heart aria-hidden className="size-2.5" />
                Sposi
              </span>
            ) : null}
          </span>
        ) : null}
      </button>
      {outside ? (
        <span
          aria-hidden
          data-table-name
          style={outside.style}
          className="text-foreground pointer-events-none absolute z-10 text-center leading-[13px] font-semibold [overflow-wrap:anywhere]"
        >
          {name}
          {countOutside ? <span className="tabular block font-normal">{count}</span> : null}
        </span>
      ) : null}
      {showMark && !full ? (
        <span
          aria-hidden
          data-table-mark
          className="text-card-foreground pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-[11px] leading-[13px] font-bold"
        >
          {item.spouses ? <Heart className="size-2.5" /> : mark}
          {showCount ? <span className="h-[13px] shrink-0" /> : null}
        </span>
      ) : null}
      <SeatMarks
        shape={shape}
        fp={item.fp}
        seats={item.seats}
        taken={item.takenSeats}
        pair={item.capacity === null && item.seats === 2}
        cellPx={cellPx}
        {...(showNames
          ? { names: new Map([...item.shortNames].filter(([seat]) => shownNames.has(seat))) }
          : {})}
      />
      {!full && (item.over > 0 || touches) ? (
        <span
          aria-hidden
          className="bg-card border-input pointer-events-none absolute top-0 right-0 z-10 flex translate-x-1/3 -translate-y-1/3 gap-0.5 rounded border px-0.5 text-[11px] leading-[13px] font-bold"
        >
          {item.over > 0 ? <span data-badge="over">!</span> : null}
          {touches ? <span data-badge="touch">⇄</span> : null}
        </span>
      ) : null}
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
    </div>
  );
}
