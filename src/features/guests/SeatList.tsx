"use client";

import { useEffect, useId, useRef, useState } from "react";
import { GripVertical, Plus, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  SPOUSE_SEAT,
  isSpouse,
  seatCount,
  seatList,
  withoutSeat,
  type GuestTable,
} from "@/domain/guests";
import { cn } from "@/lib/utils";
import { STALE_CODES, type GuestView } from "./data";
import { restoreSeatsAction, setSeatAction } from "./seats-actions";
import { SeatMenu } from "./SeatMenu";
import { toastOverModal, undoToastOverModal } from "./toast-over-modal";
import { compareNames, fullName } from "./view";

/**
 * The name of a seat row (DESV-1). The row wraps (`flex-wrap`): with a zero flex-basis the name
 * shrank to one letter per line beside the buttons in a 448 px panel. A basis of 10 rem makes the
 * buttons drop to their own line first; the name then wraps by words.
 */
export const NAME_CLASS = "min-w-[10rem] flex-1 basis-40 break-words";

/** Pointer movement before a press becomes a drag (px). */
const DRAG_THRESHOLD = 4;

type Seated = GuestView & { seat: number | null };
const seated = (g: GuestView): Seated => ({ ...g, seat: g.seat ?? null });

/** Seats drawn for the table, counting the people there (AC20). */
export function seatsOf(table: GuestTable, members: readonly GuestView[]): number {
  return seatCount(
    { capacity: table.capacity, ...(table.spouses ? { spouses: true } : {}) },
    members.map(seated),
  );
}

/** Where the swap partner ends up: the seat the mover left ("Anna Bianchi al posto 2"). */
function movedText(
  who: GuestView,
  to: { table_id: string | null; seat: number | null } | undefined,
  here: string,
  tables: readonly GuestTable[],
): string {
  if (!to || to.seat === null) return `${fullName(who)} senza posto`;
  const name = tables.find((t) => t.id === to.table_id)?.name;
  const where = to.table_id !== here && name ? ` del tavolo ${name}` : "";
  return `${fullName(who)} al posto ${to.seat}${where}`;
}

export type SeatMove = { ok: true } | { ok: false; message: string; code: string; stale: boolean };

/**
 * Seats `guest` at `seat` of `table` (a free seat, or a swap with `occupant`) and says so with the
 * Annulla toast (>= 8 s): "Mario Rossi al posto 4, Anna Bianchi al posto 2". Shared by the drag in
 * the panel and by "Cambia posto". Fixed texts from the server action; never throws.
 */
export async function moveToSeat(input: {
  guest: GuestView;
  table: GuestTable;
  seat: number;
  occupant: GuestView | null;
  tables: readonly GuestTable[];
}): Promise<SeatMove> {
  const { guest, table, seat, occupant, tables } = input;
  const result = await setSeatAction({
    guestId: guest.id,
    tableId: table.id,
    seat,
    expected: occupant?.id ?? null,
  });
  if (!result.ok) {
    return {
      ok: false,
      message: result.message,
      code: result.code,
      stale: STALE_CODES.has(result.code),
    };
  }
  const { previous } = result.data;
  const mover = previous.find((p) => p.id === guest.id);
  const mine = `${fullName(guest)} al posto ${seat}${
    guest.tableId !== table.id ? ` del tavolo ${table.name}` : ""
  }`;
  const text = occupant ? `${mine}, ${movedText(occupant, mover, table.id, tables)}` : mine;
  toast(`${text}.`, {
    ...undoToastOverModal,
    action: {
      label: "Annulla",
      onClick: () =>
        void restoreSeatsAction({ previous }).then((back) => {
          if (back.ok) toast("Posti rimessi com'erano.", toastOverModal);
          else toast.error(back.message, toastOverModal);
        }),
    },
  });
  return { ok: true };
}

/**
 * "Posti" of a table: one row per seat, `1 · Mario Rossi [Cambia posto] [Rimuovi dal tavolo]` or
 * `4 · libero [Aggiungi]`, then "Senza posto (N)". Infants take a seat like everyone. At the
 * wedding-party table seats 1 and 2 are marked as the spouses' (anyone can still pick them).
 * Drag: the handle (decorative, 44 px) moves a person to another seat of THIS table with pointer
 * events and no library; the target row says "Libero" or "Scambia con Anna". The keyboard and
 * screen-reader equivalent is always "Cambia posto" (WCAG 2.5.7). Without `numbered` (database
 * without seats) it is the plain list of people. `compact` (the right column): the number in a
 * circle is the handle, and the two commands of a person are under "⋯".
 */
export function SeatList({
  table,
  members,
  tables,
  numbered,
  readOnly,
  compact = false,
  onAdd,
  onChangeSeat,
  onRemove,
  onStale,
}: {
  table: GuestTable;
  /** Live people at the table. */
  members: readonly GuestView[];
  tables: readonly GuestTable[];
  numbered: boolean;
  readOnly: boolean;
  compact?: boolean;
  onAdd: () => void;
  onChangeSeat: (guest: GuestView) => void;
  onRemove: (guest: GuestView) => void;
  onStale: () => void;
}) {
  const [drag, setDrag] = useState<{ id: string; from: number; over: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const seatlessId = useId();
  const origin = useRef<{ x: number; y: number } | null>(null);
  const active = useRef(false);
  // the person of the last "⋯" used, with the seat they had: their row is about to change
  const pending = useRef<{ id: string; seat: number | null } | null>(null);

  // Every render: the answer of the server may come long after the command, or before the dialog closes.
  useEffect(() => {
    const was = pending.current;
    if (!was) return;
    const now = members.find((g) => g.id === was.id);
    if (now && (now.seat ?? null) === was.seat) return;
    let timer: ReturnType<typeof setTimeout>;
    const settle = (tries: number) => {
      const held = document.activeElement;
      if (held?.closest('[role="dialog"], [role="menu"]')) {
        if (tries > 0) timer = setTimeout(() => settle(tries - 1), 100);
        return;
      }
      pending.current = null;
      if (held && held !== document.body) return;
      const panel = document.querySelector('[data-testid="table-panel"]');
      const target = now
        ? panel?.querySelector<HTMLElement>(`[data-seat-more="${was.id}"]`)
        : panel?.querySelector<HTMLElement>(`[data-seat-row="${was.seat}"] button`);
      (target ?? panel?.querySelector<HTMLElement>("h2"))?.focus();
    };
    timer = setTimeout(() => settle(10), 80);
    return () => clearTimeout(timer);
  });

  useEffect(() => {
    if (!drag) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrag(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drag]);

  const people = members.toSorted(compareNames);
  const count = seatsOf(table, members);
  const slots = seatList(people.map(seated), count);
  const without = withoutSeat(people.map(seated), count);
  const bySeat = new Map(slots.map((s) => [s.seat, s.person]));
  const draggedName = drag ? people.find((p) => p.id === drag.id) : undefined;

  function removable(g: GuestView) {
    return readOnly || isSpouse(g) ? null : (
      <Button
        type="button"
        variant="ghost"
        aria-label={`Rimuovi dal tavolo ${fullName(g)}`}
        onClick={() => onRemove(g)}
      >
        Rimuovi dal tavolo
      </Button>
    );
  }

  function menu(g: GuestView) {
    if (readOnly) return null;
    const follow = () => {
      pending.current = { id: g.id, seat: g.seat ?? null };
    };
    return (
      <SeatMenu
        id={g.id}
        name={fullName(g)}
        onChangeSeat={
          numbered
            ? () => {
                follow();
                onChangeSeat(g);
              }
            : undefined
        }
        onRemove={
          isSpouse(g)
            ? undefined
            : () => {
                follow();
                onRemove(g);
              }
        }
      />
    );
  }

  function actions(g: GuestView) {
    if (readOnly) return null;
    if (compact) return menu(g);
    return (
      <>
        <Button
          type="button"
          variant="ghost"
          aria-label={`Cambia posto ${fullName(g)}`}
          onClick={() => onChangeSeat(g)}
        >
          Cambia posto
        </Button>
        {removable(g)}
      </>
    );
  }

  function tags(g: GuestView) {
    return (
      <>
        {isSpouse(g) ? (
          <span className="bg-muted rounded px-1.5 py-0.5 text-sm font-medium">Sposi</span>
        ) : null}
        {g.category === "infant" ? (
          <span className="bg-muted rounded px-1.5 py-0.5 text-sm">Neonato</span>
        ) : null}
      </>
    );
  }

  if (!numbered) {
    return people.length === 0 ? (
      <p className="text-muted-foreground">Nessuno qui: aggiungi persone.</p>
    ) : (
      <ul className="flex flex-col">
        {people.map((g) => (
          <li
            key={g.id}
            className="border-border flex items-center justify-between gap-2 border-b py-1 last:border-b-0"
          >
            <span className="min-w-0 break-words">{fullName(g)}</span>
            {compact ? menu(g) : removable(g)}
          </li>
        ))}
      </ul>
    );
  }

  function overOf(event: React.PointerEvent): number | null {
    if (typeof document.elementFromPoint !== "function") return null;
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-seat-row]");
    const seat = Number(row?.getAttribute("data-seat-row"));
    return Number.isInteger(seat) && seat >= 1 ? seat : null;
  }

  function onMove(event: React.PointerEvent) {
    if (!drag || !origin.current) return;
    const far =
      Math.hypot(event.clientX - origin.current.x, event.clientY - origin.current.y) >=
      DRAG_THRESHOLD;
    if (far) active.current = true;
    if (active.current) setDrag({ ...drag, over: overOf(event) });
  }

  async function onUp(event: React.PointerEvent) {
    const current = drag;
    const moved = active.current;
    setDrag(null);
    origin.current = null;
    active.current = false;
    if (!current || !moved) return;
    const to = overOf(event) ?? current.over;
    const guest = people.find((p) => p.id === current.id);
    if (!guest || to === null || to === current.from) return;
    setBusy(true);
    const result = await moveToSeat({
      guest,
      table,
      seat: to,
      occupant: bySeat.get(to) ?? null,
      tables,
    });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.message, toastOverModal);
      if (result.stale) onStale();
    }
  }

  function overText(seat: number): string | null {
    if (!drag || drag.over !== seat || drag.from === seat) return null;
    const there = bySeat.get(seat);
    return there ? `Scambia con ${there.firstName}` : "Libero";
  }

  return (
    <div className="flex flex-col gap-3">
      {people.length === 0 ? (
        <p className="text-muted-foreground">Nessuno qui: aggiungi persone.</p>
      ) : null}
      <ol className="flex flex-col" aria-label="Posti">
        {slots.map(({ seat, person }) => {
          const target = overText(seat);
          const reserved = table.spouses && (seat === SPOUSE_SEAT.A || seat === SPOUSE_SEAT.B);
          const circle = compact ? (
            <span
              className={cn(
                "tabular flex size-7 items-center justify-center rounded-full text-sm font-semibold",
                person ? "bg-muted text-foreground" : "border-input text-foreground border",
              )}
            >
              {seat}
            </span>
          ) : null;
          return (
            <li
              key={seat}
              data-seat-row={seat}
              className={cn(
                "border-border flex items-center gap-x-2",
                compact ? "" : "flex-wrap border-b py-1 last:border-b-0",
                target && "ring-primary ring-2",
                drag && drag.id === person?.id && "opacity-60",
              )}
            >
              {person && !readOnly ? (
                <span
                  aria-hidden
                  data-testid={`seat-handle-${seat}`}
                  className={cn(
                    "text-muted-foreground flex size-11 shrink-0 cursor-grab touch-none items-center justify-center",
                    // the circle starts at the edge of the column, the target stays 44 px
                    compact && "-ml-2",
                  )}
                  onPointerDown={(event) => {
                    if (busy || (event.pointerType === "mouse" && event.button !== 0)) return;
                    event.currentTarget.setPointerCapture?.(event.pointerId);
                    origin.current = { x: event.clientX, y: event.clientY };
                    active.current = false;
                    setDrag({ id: person.id, from: seat, over: null });
                  }}
                  onPointerMove={onMove}
                  onPointerUp={(event) => void onUp(event)}
                  onPointerCancel={() => {
                    setDrag(null);
                    active.current = false;
                  }}
                >
                  {circle ?? <GripVertical className="size-5" />}
                </span>
              ) : (
                <span
                  aria-hidden
                  className={cn(
                    "flex size-11 shrink-0 items-center justify-center",
                    compact && "-ml-2",
                  )}
                >
                  {circle}
                </span>
              )}
              <span className={compact ? "min-w-0 flex-1 break-words" : NAME_CLASS}>
                <span className={compact ? "sr-only" : "tabular-nums"}>{seat}</span>
                <span className={compact ? "sr-only" : undefined}>{" · "}</span>
                {person ? (
                  fullName(person)
                ) : (
                  <span className="text-muted-foreground">
                    {compact ? "Posto libero" : "libero"}
                  </span>
                )}{" "}
                {person ? tags(person) : null}
                {reserved && !(person && isSpouse(person)) ? (
                  <span className="text-muted-foreground block text-sm">Posto degli sposi</span>
                ) : null}
                {target ? (
                  <span className="text-primary block text-sm font-semibold">{target}</span>
                ) : null}
              </span>
              {person ? (
                actions(person)
              ) : readOnly ? null : compact ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="text-foreground -mr-3 shrink-0"
                  aria-label={`Aggiungi al posto ${seat}`}
                  onClick={onAdd}
                >
                  <Plus aria-hidden />
                </Button>
              ) : (
                <Button type="button" variant="ghost" onClick={onAdd}>
                  Aggiungi
                </Button>
              )}
            </li>
          );
        })}
      </ol>
      {drag && draggedName ? (
        <p className="text-muted-foreground text-sm">
          {fullName(draggedName)}: rilascia su un posto. Esc annulla.
        </p>
      ) : null}
      {without.length > 0 ? (
        <section aria-labelledby={seatlessId} className="flex flex-col gap-1">
          <h3 id={seatlessId} className="text-lg font-semibold">
            Senza posto ({without.length})
          </h3>
          <p className="text-destructive flex items-center gap-1.5 text-base font-semibold">
            <TriangleAlert aria-hidden className="size-4 shrink-0" />
            Oltre la capienza
          </p>
          <ul className="flex flex-col">
            {without.map((g) => (
              <li
                key={g.id}
                className={cn(
                  "border-border flex flex-wrap items-center gap-x-2",
                  !compact && "border-b py-1 last:border-b-0",
                )}
              >
                {/* in the column the names start where those of the seats do */}
                <span className={compact ? "min-w-0 flex-1 pl-11 break-words" : NAME_CLASS}>
                  {fullName(g)} {tags(g)}
                </span>
                {actions(g)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
