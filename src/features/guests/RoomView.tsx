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
import { Switch } from "@/components/ui/switch";
import { namesFit, ROOM } from "@/domain/guests";
import { useMediaQuery } from "@/features/timeline/use-media-query";
import { SPOT_TAKEN, STALE_CODES, type GuestView, type TableView } from "./data";
import { placeLabels, type MapLabel } from "./map-labels";
import { namesInside } from "./MapTable";
import { MoveBar } from "./MoveBar";
import { RoomMap, roomOrder } from "./RoomMap";
import { RoomPrint } from "./RoomPrint";
import { placeTablesAction } from "./tables-actions";
import { TouchBanner } from "./TouchBanner";
import { UnplacedList } from "./UnplacedList";
import { usePositionOverrides, useRoomMove } from "./use-room-move";
import { buildItems, touchingPairsOf, type MoveRequest } from "./room-basics";

export * from "./room-basics";

// ---------------------------------------------------------------------------------------------
// Small stores: the URL (`?vista=sala`), the width of the screen and the "Mostra nomi" choice.
// ---------------------------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------------------------
// The view
// ---------------------------------------------------------------------------------------------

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
