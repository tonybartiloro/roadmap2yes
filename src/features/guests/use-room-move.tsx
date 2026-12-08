"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  canDrop,
  drawnPosition,
  ROOM,
  step,
  type Direction,
  type Footprint,
  type Position,
  type Rect,
} from "@/domain/guests";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";
import { SPOT_TAKEN, STALE_CODES } from "./data";
import type { RoomItem } from "./MapTable";
import { moveTableAction, undoMoveTableAction } from "./tables-actions";

/** A pointer must travel this far (px) before a press becomes a drag; less is a click (AC5). */
export const DRAG_THRESHOLD = 4;
/** The position written is shown at once and dropped when the snapshot has had time to catch up. */
const OPTIMISTIC_MS = 4000;

/** "Tavolo 3 preso: colonna 5, riga 2" (1-based, as people count). */
export const cellText = (p: Position) => `colonna ${p.x + 1}, riga ${p.y + 1}`;

/** A table taken for moving, by keyboard (Spazio) or with the bar ("Sposta"). */
export interface Moving {
  id: string;
  mode: "key" | "bar";
  origin: Position;
  at: Position;
  /** "Posa" was refused because another table is there: the message stays until the next step. */
  refused: boolean;
}

const xy = (r: Rect | null): Position | null => (r ? { x: r.x, y: r.y } : null);

/** Positions just written (or undone) that the snapshot may not show yet; `null` = "Da posizionare". */
export function usePositionOverrides() {
  const [overrides, setOverrides] = useState<ReadonlyMap<string, Position | null>>(new Map());
  // One timer per table: a newer write replaces the earlier one (REV-37).
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const open = timers.current;
    return () => open.forEach(clearTimeout);
  }, []);
  const set = useCallback((id: string, position: Position | null) => {
    clearTimeout(timers.current.get(id));
    setOverrides((current) => new Map(current).set(id, position));
  }, []);
  const clear = useCallback((id: string) => {
    setOverrides((current) => {
      if (!current.has(id)) return current;
      const next = new Map(current);
      next.delete(id);
      return next;
    });
  }, []);
  const settle = useCallback(
    (id: string) => {
      clearTimeout(timers.current.get(id));
      timers.current.set(
        id,
        setTimeout(() => {
          timers.current.delete(id);
          clear(id);
        }, OPTIMISTIC_MS),
      );
    },
    [clear],
  );
  return { overrides, set, clear, settle };
}

type Overrides = ReturnType<typeof usePositionOverrides>;

/**
 * Moving a table: keyboard, "Sposta" bar and the save with its Annulla (AC5, AC6, AC8). One
 * message at a time goes to `announce`, the text of the single live region. The table is drawn at
 * `moving.at` while it is taken; nothing is written until "posa" / "Fatto" / drop, and then once.
 */
export function useRoomMove({
  items,
  canWrite,
  pos,
  focusTable,
}: {
  items: readonly RoomItem[];
  canWrite: boolean;
  pos: Overrides;
  focusTable: (id: string) => void;
}) {
  const router = useRouter();
  const [moving, setMoving] = useState<Moving | null>(null);
  const [announce, setAnnounce] = useState("");
  const say = useCallback(
    (text: string) => setAnnounce((prev) => (prev === text ? `${text} ` : text)),
    [],
  );

  const itemOf = (id: string) => items.find((i) => i.table.id === id);
  const othersOf = (id: string): Rect[] =>
    items.flatMap((i) => (i.table.id !== id && i.rect ? [i.rect] : []));
  const active = moving && itemOf(moving.id)?.rect ? moving : null;

  function stale(code: string) {
    if (STALE_CODES.has(code) || code === "gone") router.refresh();
  }

  /** The one write of a move; "Annulla" (>= 8 s) puts the table back where it was. */
  async function commit(item: RoomItem, to: Position) {
    const id = item.table.id;
    pos.set(id, to);
    const result = await moveTableAction({ tableId: id, x: to.x, y: to.y });
    if (!result.ok) {
      pos.clear(id);
      toast.error(result.message);
      stale(result.code);
      return;
    }
    pos.settle(id);
    const previous = result.data.previous;
    toast(`${item.label} spostato`, {
      duration: UNDO_TOAST_MS,
      action: { label: "Annulla", onClick: () => void undo(item, previous) },
    });
  }

  async function undo(item: RoomItem, back: Position | null) {
    const id = item.table.id;
    pos.set(id, back);
    const result = await undoMoveTableAction({ tableId: id, position: back });
    if (!result.ok) {
      // P10: the spot is taken now. The table stays where it is; the text says why.
      pos.clear(id);
      toast.error(result.message);
      stale(result.code);
      return;
    }
    pos.settle(id);
  }

  function take(id: string, mode: Moving["mode"]) {
    const item = itemOf(id);
    const origin = xy(item?.rect ?? null);
    if (!canWrite || !item || !origin) return;
    setMoving({ id, mode, origin, at: origin, refused: false });
    say(`${item.label} preso: ${cellText(origin)}`);
  }

  function nudge(direction: Direction, amount = 1) {
    const item = active ? itemOf(active.id) : undefined;
    if (!active || !item) return;
    const at = step(active.at, item.fp, direction, amount);
    setMoving({ ...active, at, refused: false });
    const taken = !canDrop(item.fp, at, othersOf(active.id));
    say(`${item.label}: ${cellText(at)}${taken ? ", occupato" : ""}`);
  }

  /** `refocus: false` when the focus already left on purpose (blur): it is not taken back. */
  function cancel(refocus = true) {
    if (!active) return;
    say("Spostamento annullato");
    if (refocus) focusTable(active.id);
    setMoving(null);
  }

  function confirm() {
    const item = active ? itemOf(active.id) : undefined;
    if (!active || !item) return;
    if (!canDrop(item.fp, active.at, othersOf(active.id))) {
      setMoving({ ...active, refused: true });
      say(SPOT_TAKEN);
      return;
    }
    const unchanged = active.at.x === active.origin.x && active.at.y === active.origin.y;
    focusTable(active.id);
    setMoving(null);
    if (!unchanged) void commit(item, active.at);
  }

  // Esc anywhere ends a move, bar or keyboard (REV-33); a table's own Esc has handled it already.
  const taken = active !== null;
  useEffect(() => {
    if (!taken) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) cancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  return {
    moving: active,
    announce,
    say,
    take,
    nudge,
    confirm,
    cancel,
    commit,
    blocked: active ? !canDrop(itemOf(active.id)!.fp, active.at, othersOf(active.id)) : false,
  };
}

interface Session {
  pointer: number;
  x: number;
  y: number;
  cell: number;
  origin: Position;
  last: Position;
  started: boolean;
  blocked: boolean;
}

/**
 * Drag of one table with pointer events (mouse, pen, finger; no dependency). The table follows the
 * pointer through `style.transform` (no React render per move: only the start, the end and a
 * free/taken change), snaps to the grid and stops at the room edge. Esc, a cancelled pointer and a
 * drop outside the map put it back. A press that does not move 4 px stays a click.
 */
export function useTableDrag({
  enabled,
  rect,
  fp,
  others,
  onDrop,
  onRefuse,
}: {
  enabled: boolean;
  rect: Rect;
  fp: Footprint;
  others: readonly Rect[];
  onDrop: (to: Position) => void;
  onRefuse: () => void;
}) {
  const session = useRef<Session | null>(null);
  const node = useRef<HTMLElement | null>(null);
  const suppress = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [blocked, setBlocked] = useState(false);

  const finish = useCallback(() => {
    if (node.current) node.current.style.transform = "";
    session.current = null;
    setDragging(false);
    setBlocked(false);
  }, []);

  useEffect(() => {
    if (!dragging) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dragging, finish]);

  const mapOf = (el: HTMLElement) => el.closest<HTMLElement>("[data-room-map]");

  return {
    dragging,
    blocked,
    /** True once after a drag: the click that follows the release must not open the panel. */
    consumeClick: () => {
      const was = suppress.current;
      suppress.current = false;
      return was;
    },
    handlers: {
      onPointerDown(event: React.PointerEvent<HTMLElement>) {
        const map = mapOf(event.currentTarget);
        if (!enabled || !map || (event.pointerType === "mouse" && event.button !== 0)) return;
        suppress.current = false;
        // The button sits in a box with its marks and badges: the whole box moves.
        node.current = event.currentTarget.parentElement;
        const origin = { x: rect.x, y: rect.y };
        session.current = {
          pointer: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          cell: map.getBoundingClientRect().width / ROOM.cols,
          origin,
          last: origin,
          started: false,
          blocked: false,
        };
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // no capture (old engine): moves outside the table are lost, the drop still works
        }
      },
      onPointerMove(event: React.PointerEvent<HTMLElement>) {
        const s = session.current;
        if (!s || event.pointerId !== s.pointer) return;
        const dx = event.clientX - s.x;
        const dy = event.clientY - s.y;
        if (!s.started) {
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
          s.started = true;
          suppress.current = true;
          setDragging(true);
        }
        const cell = s.cell || 1;
        const to = drawnPosition(
          { x: s.origin.x + Math.round(dx / cell), y: s.origin.y + Math.round(dy / cell) },
          fp,
        );
        if (to.x === s.last.x && to.y === s.last.y) return;
        s.last = to;
        if (node.current)
          node.current.style.transform = `translate(${((to.x - s.origin.x) / fp.w) * 100}%, ${((to.y - s.origin.y) / fp.h) * 100}%)`;
        const taken = !canDrop(fp, to, others);
        if (taken !== s.blocked) {
          s.blocked = taken;
          setBlocked(taken);
        }
      },
      onPointerUp(event: React.PointerEvent<HTMLElement>) {
        const s = session.current;
        if (!s || event.pointerId !== s.pointer) return;
        if (!s.started) {
          session.current = null;
          return;
        }
        const map = mapOf(event.currentTarget)?.getBoundingClientRect();
        const inside =
          !!map &&
          event.clientX >= map.left &&
          event.clientX <= map.right &&
          event.clientY >= map.top &&
          event.clientY <= map.bottom;
        const moved = s.last.x !== s.origin.x || s.last.y !== s.origin.y;
        if (inside && moved) {
          if (s.blocked) onRefuse();
          else onDrop(s.last);
        }
        finish();
      },
      onPointerCancel() {
        if (session.current?.started) finish();
        else session.current = null;
      },
    },
  };
}
