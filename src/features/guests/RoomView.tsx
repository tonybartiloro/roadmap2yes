"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SideColumn, useWide } from "@/components/SideColumn";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import {
  namesFit,
  drawnRect,
  footprint,
  seatCount,
  touchingPairs,
  withoutSeat,
  ROOM,
  type Position,
} from "@/domain/guests";
import { useMediaQuery } from "@/features/timeline/use-media-query";
import { SPOT_TAKEN, STALE_CODES, type GuestView, type TableView } from "./data";
import { placeLabels, type MapLabel } from "./map-labels";
import { namesInside, type RoomItem } from "./MapTable";
import { MoveBar } from "./MoveBar";
import { RoomMap, roomOrder } from "./RoomMap";
import { RoomPrint } from "./RoomPrint";
import { placeTablesAction } from "./tables-actions";
import { TouchBanner } from "./TouchBanner";
import { UnplacedList } from "./UnplacedList";
import { usePositionOverrides, useRoomMove } from "./use-room-move";
import { tableLabel } from "./view";

// ---------------------------------------------------------------------------------------------
// Small stores: the URL (`?vista=sala`), the width of the screen and the "Mostra nomi" choice.
// ---------------------------------------------------------------------------------------------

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

const DRAGGABLE = "(min-width: 768px)";
/** From here "I tavoli" is beside the map. */
const LIST_ASIDE = "(min-width: 105rem)";
const NO_LABELS: ReadonlyMap<string, MapLabel> = new Map();

const NAMES_KEY = "sala-mostra-nomi";
const namesListeners = new Set<() => void>();
function useShowNames(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(
    (notify) => {
      namesListeners.add(notify);
      window.addEventListener("storage", notify);
      return () => {
        namesListeners.delete(notify);
        window.removeEventListener("storage", notify);
      };
    },
    () => {
      try {
        return window.localStorage.getItem(NAMES_KEY) === "1";
      } catch {
        return false;
      }
    },
    () => false,
  );
  const set = useCallback((next: boolean) => {
    try {
      window.localStorage.setItem(NAMES_KEY, next ? "1" : "0");
    } catch {
      // storage refused (private mode): the choice lasts until the page closes
    }
    namesListeners.forEach((notify) => notify());
  }, []);
  return [on, set];
}

function useElementWidth(ref: React.RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setWidth(Math.round(el.getBoundingClientRect().width));
    read();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

// ---------------------------------------------------------------------------------------------
// The model
// ---------------------------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------------------------
// The view
// ---------------------------------------------------------------------------------------------

/** "Vista: Elenco · Sala": native radios drawn as two segments (a group, not nested tabs). */
export function VistaSwitch({ vista, onChange }: { vista: Vista; onChange: (v: Vista) => void }) {
  const options: [Vista, string][] = [
    ["lista", "Elenco"],
    ["sala", "Sala"],
  ];
  return (
    <fieldset className="min-w-0 print:hidden">
      <legend className="sr-only">Vista</legend>
      <div className="bg-muted flex h-12 w-full items-center gap-1 rounded-md p-0.5 md:w-fit">
        {options.map(([value, text]) => (
          <label
            key={value}
            className={cn(
              "has-[:focus-visible]:outline-ring flex h-11 min-w-20 flex-1 cursor-pointer items-center justify-center rounded-[10px] px-4 text-base font-semibold has-[:focus-visible]:outline-2 md:flex-none",
              vista === value ? "bg-card text-foreground" : "text-muted-foreground",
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

/** The Sala (AC1-AC8, AC11, AC13): not ready below `m2`, otherwise the map with everything around it. */
export function RoomView(props: {
  tables: readonly TableView[];
  /** Live people. */
  guests: readonly GuestView[];
  canWrite: boolean;
  ready: boolean;
  onOpen: (table: TableView) => void;
  onCreate: () => void;
  /** "Proponi i posti", right after "Crea tavolo". */
  proposeButton?: ReactNode;
  moveRequest: MoveRequest | null;
  onMoveHandled: () => void;
  /** A table just created from the Sala: focus it (on the map, or in "Da posizionare"). */
  focusRequest?: MoveRequest | null;
  onFocusHandled?: () => void;
  /** The table of the right column, marked on the map. */
  chosenId?: string | null;
  /** The over-capacity strip, under the map. */
  strip?: ReactNode;
  /** "I tavoli": it places itself by width. */
  list?: ReactNode;
  /** The chosen table: under the map from 1024 px, at its right from 1280 px. */
  panel?: ReactNode;
  panelTitleId?: string;
}) {
  if (!props.ready) {
    return (
      <div role="status" data-testid="room-not-ready" className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">Sala non ancora pronta</h2>
        <p className="text-muted-foreground text-base">
          Questa funzione non è ancora pronta. Riprova tra qualche minuto.
        </p>
      </div>
    );
  }
  return <ReadyRoom {...props} />;
}

function placeMessage(placed: number, unplaced: number, firstName: string | null): string {
  if (placed === 0) {
    return unplaced === 1 ? "Il tavolo non entra nella sala." : "I tavoli non entrano nella sala.";
  }
  const done =
    firstName && placed === 1 ? `${firstName} posizionato` : `${placed} tavoli posizionati`;
  if (unplaced === 0) return done;
  return `${placed === 1 ? "1 tavolo posizionato" : done}, ${unplaced} ${unplaced === 1 ? "non entra" : "non entrano"} nella sala.`;
}

function ReadyRoom({
  tables,
  guests,
  canWrite,
  onOpen,
  onCreate,
  proposeButton = null,
  moveRequest,
  onMoveHandled,
  focusRequest = null,
  onFocusHandled,
  chosenId = null,
  strip,
  list,
  panel,
  panelTitleId = "",
}: Parameters<typeof RoomView>[0]) {
  const router = useRouter();
  const computer = useWide();
  const mapRef = useRef<HTMLDivElement>(null);
  const width = useElementWidth(mapRef);
  const wide = useMediaQuery(DRAGGABLE); // dragging and "Mostra nomi"; a phone first
  const [showNames, setShowNames] = useShowNames();
  const [busy, setBusy] = useState(false);
  const pos = usePositionOverrides();
  const items = useMemo(
    () => buildItems(tables, guests, pos.overrides),
    [tables, guests, pos.overrides],
  );
  const focusTable = useCallback((id: string) => {
    mapRef.current?.querySelector<HTMLElement>(`[data-table-id="${id}"]`)?.focus();
  }, []);
  const move = useRoomMove({ items, canWrite, pos, focusTable });
  const cellPx = width / ROOM.cols;
  const canName =
    wide && items.some((i) => i.rect && namesFit(Math.min(i.fp.w, i.fp.h) * cellPx, i.seats));
  const placed = items.filter((i) => i.rect);
  const unplaced = items
    .filter((i) => !i.rect)
    .toSorted(
      (a, b) =>
        Number(b.spouses) - Number(a.spouses) ||
        a.label.localeCompare(b.label, "it", { sensitivity: "base" }),
    );
  const pairs = touchingPairsOf(items);
  const spousesTable = unplaced.find((i) => i.spouses);

  // The names, where they are drawn now (a table taken is where the hand holds it).
  const aside = useMediaQuery(LIST_ASIDE);
  const labels = computer
    ? placeLabels(
        roomOrder(items).map((item) => ({
          item,
          at: move.moving?.id === item.table.id ? { ...item.fp, ...move.moving.at } : item.rect,
        })),
        cellPx,
      )
    : NO_LABELS;
  // a table that shows only its sign: "I tavoli" must be on the page, under the map if not beside it
  const namesMissing = !aside && [...labels.values()].some((l) => l.kind === "sign");

  // Under 1280 the chosen table is below the map: it is brought into view.
  function reveal() {
    if (!computer) return;
    setTimeout(
      () =>
        document
          .querySelector('[data-testid="table-panel"]')
          ?.scrollIntoView?.({ block: "nearest" }),
      50,
    );
  }

  // "Sposta" from the panel or from the banner: the bar opens on that table.
  const { take } = move;
  useEffect(() => {
    if (!moveRequest) return;
    take(moveRequest.id, "bar");
    onMoveHandled();
    // one request, handled once, when its number changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moveRequest?.n]);

  // A table created here: once the new data has it, focus it (after the panel gave the focus back).
  useEffect(() => {
    if (!focusRequest) return;
    const find = () =>
      document.querySelector<HTMLElement>(
        `[data-table-id="${focusRequest.id}"], [data-unplaced-id="${focusRequest.id}"]`,
      );
    if (!find()) return;
    const timer = setTimeout(() => {
      find()?.focus();
      onFocusHandled?.();
    }, 100);
    return () => clearTimeout(timer);
  }, [focusRequest, items, onFocusHandled]);

  async function place(ids?: string[]) {
    setBusy(true);
    const result = await placeTablesAction(ids ? { ids } : {});
    setBusy(false);
    if (!result.ok) {
      toast.error(result.message);
      if (STALE_CODES.has(result.code)) router.refresh();
      return;
    }
    const { placed: done, unplaced: left } = result.data;
    for (const p of done) {
      pos.set(p.id, p.position);
      pos.settle(p.id);
    }
    const only = done.length === 1 ? items.find((i) => i.table.id === done[0]!.id) : undefined;
    toast(placeMessage(done.length, left.length, only?.label ?? null));
  }

  // The toast announces it (Sonner is a live region): not written in ours as well (DESV-11).
  const refuse = () => void toast(SPOT_TAKEN);
  const movingItem = move.moving ? items.find((i) => i.table.id === move.moving!.id) : undefined;

  return (
    <div className="flex flex-col gap-4" data-testid="room-view">
      <TouchBanner
        pairs={pairs}
        canWrite={canWrite}
        onMove={(item) => move.take(item.table.id, "bar")}
      />

      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div
            data-testid="room-card"
            className="lg:bg-card lg:shadow-card flex flex-col gap-3 lg:rounded-lg lg:p-5 print:hidden"
          >
            {/* on a phone the buttons fill their row, so the edges line up */}
            <div className="flex flex-wrap items-center gap-2 print:hidden max-sm:[&>button]:grow">
              {canWrite ? (
                <Button
                  type="button"
                  variant="outline"
                  data-create-table=""
                  className="lg:bg-primary lg:text-primary-foreground lg:hover:bg-primary/90 lg:border-primary"
                  onClick={onCreate}
                >
                  <Plus aria-hidden />
                  Crea tavolo
                </Button>
              ) : null}
              {proposeButton}
              <Button type="button" variant="outline" onClick={() => window.print()}>
                <Printer aria-hidden />
                Stampa
              </Button>
              {canName ? (
                <div className="ml-auto flex min-h-11 items-center gap-2">
                  <Label htmlFor="room-names">Mostra nomi</Label>
                  <Switch id="room-names" checked={showNames} onCheckedChange={setShowNames} />
                </div>
              ) : null}
            </div>
            <RoomMap
              mapRef={mapRef}
              items={items}
              move={move}
              cellPx={cellPx}
              showNames={showNames}
              canWrite={canWrite}
              canDrag={canWrite && wide}
              selectedId={chosenId}
              labels={computer ? "full" : namesInside(items, cellPx) ? "name" : "sign"}
              placed={labels}
              onOpen={(item) => {
                onOpen(item.table);
                reveal();
              }}
              onDrop={(item, to) => void move.commit(item, to)}
              onRefuse={refuse}
            >
              {placed.length === 0 ? (
                <div
                  data-testid="room-empty"
                  className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center"
                >
                  {canWrite && spousesTable ? (
                    <>
                      <p className="text-base font-medium">
                        Metti il Tavolo degli sposi per cominciare
                      </p>
                      <Button
                        type="button"
                        className="min-h-11"
                        disabled={busy}
                        onClick={() => void place([spousesTable.table.id])}
                      >
                        Posiziona
                      </Button>
                    </>
                  ) : (
                    <p className="text-base font-medium">Nessun tavolo è ancora posizionato.</p>
                  )}
                </div>
              ) : null}
            </RoomMap>
            {movingItem && move.moving?.mode === "bar" ? (
              <MoveBar
                label={movingItem.label}
                moving={move.moving}
                onStep={(direction) => move.nudge(direction)}
                onDone={move.confirm}
                onCancel={() => move.cancel()}
              />
            ) : null}
            <p className="text-muted-foreground text-sm print:hidden">
              <span aria-hidden className="font-bold">
                !
              </span>{" "}
              Oltre la capienza · <span aria-hidden>○</span> Posto libero
              {pairs.length > 0 ? (
                <>
                  {" · "}
                  <span aria-hidden className="font-bold">
                    ⇄
                  </span>{" "}
                  Tocca un altro tavolo (contorno tratteggiato)
                </>
              ) : null}
              {canWrite ? (
                <span className="hidden lg:inline">
                  {" "}
                  · Trascinate un tavolo per spostarlo, apritelo per i posti
                </span>
              ) : null}
              {canWrite && !wide ? (
                <span className="block">Per spostare un tavolo aprilo e scegli Sposta.</span>
              ) : null}
            </p>
          </div>
          {strip ? (
            <div
              className="contents"
              onClick={(event) => {
                if ((event.target as Element).closest("button")) reveal();
              }}
            >
              {strip}
            </div>
          ) : null}
          {namesMissing ? <div data-names-missing="">{list}</div> : null}
        </div>
        {namesMissing ? null : list}
        {panel || unplaced.length > 0 ? (
          <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start xl:flex xl:w-[330px] xl:shrink-0">
            {panel ? (
              <SideColumn
                labelledBy={panelTitleId}
                // the page scrolls: "Da posizionare" follows the table
                className="bg-card shadow-card rounded-lg p-5 lg:static lg:max-h-none lg:overflow-visible"
              >
                {panel}
              </SideColumn>
            ) : null}
            <UnplacedList
              items={unplaced}
              canWrite={canWrite}
              busy={busy}
              onPlace={(item) => void place([item.table.id])}
              onPlaceAll={() => void place()}
            />
          </div>
        ) : null}
      </div>

      <div aria-live="polite" aria-atomic="true" className="sr-only" data-testid="room-live">
        {move.announce}
      </div>
      <RoomPrint items={items} />
    </div>
  );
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
