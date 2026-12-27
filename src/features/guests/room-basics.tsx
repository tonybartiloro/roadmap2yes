"use client";

/** What the screen needs of the room even when the Tavoli tab is not open (its view is a chunk of its own). */
import { useCallback, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import {
  drawnRect,
  footprint,
  seatCount,
  touchingPairs,
  withoutSeat,
  type Position,
} from "@/domain/guests";
import type { GuestView, TableView } from "./data";
import type { RoomItem } from "./MapTable";
import { tableLabel } from "./view";

export type Vista = "lista" | "sala";
const urlListeners = new Set<() => void>();
const readVista = (): Vista =>
  new URLSearchParams(window.location.search).get("vista") === "sala" ? "sala" : "lista";

/**
 * "Vista: Elenco · Sala" lives in the URL (AC1): `?vista=sala`, any other value is the list.
 * Switching pushes a history entry (Back works); leaving by a tab replaces it. The server render
 * and the first client render read "lista", then the URL (no hydration mismatch).
 */
export function useVista(
  initial: Vista = "lista",
): [Vista, (next: Vista, mode?: "push" | "replace") => void] {
  const vista = useSyncExternalStore(
    (notify) => {
      urlListeners.add(notify);
      window.addEventListener("popstate", notify);
      return () => {
        urlListeners.delete(notify);
        window.removeEventListener("popstate", notify);
      };
    },
    readVista,
    () => initial,
  );
  const set = useCallback((next: Vista, mode: "push" | "replace" = "push") => {
    const params = new URLSearchParams(window.location.search);
    if (next === "sala") params.set("vista", "sala");
    else params.delete("vista");
    const query = params.toString();
    const url = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    if (mode === "replace") window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
    urlListeners.forEach((notify) => notify());
  }, []);
  return [vista, set];
}

const shortName = (g: GuestView): string => {
  const base = g.lastName ? `${g.firstName} ${g.lastName.charAt(0)}.` : g.firstName;
  return base.length > 9 ? `${base.slice(0, 8)}…` : base;
};

/** Every live table as the room draws it. `overrides` are positions written but not yet in `tables`. */
export function buildItems(
  tables: readonly TableView[],
  guests: readonly GuestView[],
  overrides: ReadonlyMap<string, Position | null> = new Map(),
): RoomItem[] {
  const byTable = new Map<string, GuestView[]>();
  for (const g of guests) {
    if (g.deletedAt || !g.tableId) continue;
    byTable.set(g.tableId, [...(byTable.get(g.tableId) ?? []), g]);
  }
  const base = tables
    .filter((t) => !t.deletedAt)
    .map((table): RoomItem => {
      const people = byTable.get(table.id) ?? [];
      const seats = seatCount(
        table,
        people.map((p) => ({ id: p.id, seat: p.seat ?? null })),
      );
      const fp = footprint(table.shape ?? "round", seats);
      const stored =
        table.posX != null && table.posY != null ? { x: table.posX, y: table.posY } : null;
      const position = overrides.has(table.id) ? overrides.get(table.id)! : stored;
      const inRange = people.filter((p) => p.seat != null && p.seat >= 1 && p.seat <= seats);
      return {
        table,
        label: tableLabel(table.name),
        fp,
        rect: drawnRect(position, fp),
        seats,
        seated: people.length,
        capacity: table.capacity,
        over: table.capacity !== null ? Math.max(0, people.length - table.capacity) : 0,
        noSeat: withoutSeat(
          people.map((p) => ({ id: p.id, seat: p.seat ?? null })),
          seats,
        ).length,
        spouses: table.spouses === true,
        people,
        takenSeats: new Set(inRange.map((p) => p.seat!)),
        shortNames: new Map(inRange.map((p) => [p.seat!, shortName(p)])),
        touching: [],
      };
    });
  const pairs = touchingPairsOf(base);
  return base.map((item) => ({
    ...item,
    touching: pairs.flatMap(([a, b]) => (a === item ? [b.label] : b === item ? [a.label] : [])),
  }));
}

/** Pairs of tables that share a cell (AC11), in room order. */
export function touchingPairsOf(items: readonly RoomItem[]): [RoomItem, RoomItem][] {
  const placed = items.filter((i) => i.rect);
  const byId = new Map(placed.map((i) => [i.table.id, i]));
  return touchingPairs(placed.map((i) => ({ id: i.table.id, rect: i.rect! }))).map(([a, b]) => [
    byId.get(a)!,
    byId.get(b)!,
  ]);
}

/** "Vista: Elenco · Sala": native radios drawn as two segments (a group, not nested tabs). */
export function VistaSwitch({ vista, onChange }: { vista: Vista; onChange: (v: Vista) => void }) {
  const options: [Vista, string][] = [
    ["lista", "Elenco"],
    ["sala", "Sala"],
  ];
  return (
    <fieldset className="min-w-0 print:hidden">
      <legend className="sr-only">Vista</legend>
      <div className="tint flex h-12 w-full items-center gap-1 rounded-full p-0.5 md:w-fit">
        {options.map(([value, text]) => (
          <label
            key={value}
            className={cn(
              "has-[:focus-visible]:outline-ring flex h-11 min-w-20 flex-1 cursor-pointer items-center justify-center rounded-full px-4 text-base font-semibold has-[:focus-visible]:outline-2 md:flex-none",
              "text-foreground",
              vista === value && "bg-pill",
            )}
          >
            <input
              ref={(node) => {
                // Seen on `?vista=sala` when the server answers in pieces: the page arrives with the tick, the browser
                // drops it, and React does not know. It is put back (FEAT-2026-027).
                if (node && node.checked !== (vista === value)) node.checked = vista === value;
              }}
              type="radio"
              name="vista"
              value={value}
              checked={vista === value}
              onChange={() => onChange(value)}
              className="sr-only"
            />
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export interface MoveRequest {
  id: string;
  n: number;
}

// ---------------------------------------------------------------------------------------------
// D26: "Il Tavolo 3 ora tocca il Tavolo 5" after saving a table
// ---------------------------------------------------------------------------------------------

export type TouchPair = {
  a: { id: string; label: string };
  b: { id: string; label: string };
};
export type TouchHit = {
  mine: { id: string; label: string };
  other: { id: string; label: string };
};

/** A snapshot that arrived this soon before the "saved" callback is the one of that save. */
const SAVE_WINDOW_MS = 1500;
/** A "saved" waiting for its data is dropped after this long. */
const PENDING_MS = 5000;

/**
 * Tells when a saved table now touches a table it did not touch in the snapshot before. It keeps
 * the last two snapshots, so the order of the save result and the new data does not matter:
 * data first (the callback sees a snapshot that has just arrived) or callback first (the next
 * snapshot answers). A snapshot that arrived long before the save is not the save's (a plain
 * name edit must not toast for a pair a partner created earlier). Only the saved table's pairs count.
 */
export function createTouchTracker(clock: () => number = Date.now) {
  let before = new Map<string, TouchPair>();
  let current = new Map<string, TouchPair>();
  let changedAt = Number.NEGATIVE_INFINITY;
  let first = true;
  let pending: { id: string; at: number } | null = null;

  const key = (p: TouchPair) => `${p.a.id}:${p.b.id}`;
  function check(): TouchHit | null {
    if (!pending || clock() - pending.at > PENDING_MS) return null;
    for (const [k, p] of current) {
      if (before.has(k)) continue;
      if (p.a.id !== pending.id && p.b.id !== pending.id) continue;
      const [mine, other] = p.a.id === pending.id ? [p.a, p.b] : [p.b, p.a];
      pending = null;
      return { mine, other };
    }
    return null;
  }

  return {
    /** The room's pairs after new data arrived. */
    snapshot(pairs: readonly TouchPair[]): TouchHit | null {
      const next = new Map(pairs.map((p) => [key(p), p]));
      before = first ? next : current;
      current = next;
      first = false;
      changedAt = clock();
      return check();
    },
    /** The save of table `id` came back. */
    saved(id: string): TouchHit | null {
      const at = clock();
      pending = { id, at };
      if (at - changedAt > SAVE_WINDOW_MS) return null;
      return check();
    },
  };
}
