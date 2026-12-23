import { linkState, type Recipient, type RsvpSnapshot } from "./view";

/**
 * Pure rules of the "Invia i link" queue (design §2, BR10). The list and M are fixed when step 1
 * ends and are never re-derived from the refreshed snapshot (DES-86): after a mark the recipient
 * leaves "Da condividere", but here it stays in its place, so "Ne restano N su M", the skipped set
 * and the "Annulla" target do not shift. The server state is read for the current recipient only.
 */

// ---------------------------------------------------------------- step 1

export interface QueueInput {
  /** Recipients with no working link ("Da rimandare" included, D11): step 1 offers to create them. */
  missing: Recipient[];
  /** Which of `missing` had a link that no longer works ("Da rimandare"). */
  resendIds: string[];
  /** Recipients "Da condividere", in the order of `recipients` (the list's order). */
  ready: Recipient[];
  /** After the expiry nothing is created or sent (R-04 AC12). */
  expired: boolean;
}

/** Splits `recipients` (already in list order) into what step 1 and the queue work on. */
export function queueInput(
  recipients: readonly Recipient[],
  snapshot: RsvpSnapshot,
  now: Date,
): QueueInput {
  const out: QueueInput = { missing: [], resendIds: [], ready: [], expired: false };
  for (const recipient of recipients) {
    const state = linkState(recipient, snapshot, now);
    if (state.kind === "expired") out.expired = true;
    else if (state.kind === "to_share") out.ready.push(recipient);
    else if (state.kind === "none" || state.kind === "resend") {
      out.missing.push(recipient);
      if (state.kind === "resend") out.resendIds.push(recipient.id);
    }
  }
  return out;
}

// ---------------------------------------------------------------- reducer

export type QueueStatus = "pending" | "skipped" | "marked" | "dropped";

export interface QueueState<U = unknown> {
  order: readonly string[];
  status: Readonly<Record<string, QueueStatus>>;
  /** Who is shown; null when the list is over (step 3). */
  current: string | null;
  /** M: fixed at `start`. */
  total: number;
  /** The "Appena segnato" strip: no timer (D12), it stays until the next mark or the close. */
  last: { id: string; undo: U } | null;
  /** Who the queue moved by itself last: a `drop` (BR10) or an `unsent`. The view says why. */
  dropped: string | null;
  /** Counts every transition: lets the view announce and move the focus even if nothing else changed. */
  seq: number;
}

export type QueueAction<U = unknown> =
  | { type: "start"; ids: readonly string[] }
  | { type: "mark"; id: string; undo: U }
  | { type: "undo"; id: string }
  /** The phone says late that nothing left: it waits with the skipped ones, whoever is on screen stays. */
  | { type: "unsent"; id: string }
  | { type: "skip" }
  | { type: "restart" }
  | { type: "drop"; id: string };

export function initialQueue<U = unknown>(ids: readonly string[] = []): QueueState<U> {
  return reduceQueue<U>(
    { order: [], status: {}, current: null, total: 0, last: null, dropped: null, seq: 0 },
    { type: "start", ids },
  );
}

/** First pending recipient strictly after position `from` (-1 = from the top); skipped ones wait. */
function pendingAfter(
  order: readonly string[],
  status: Readonly<Record<string, QueueStatus>>,
  from: number,
): string | null {
  for (let i = from + 1; i < order.length; i += 1) {
    if (status[order[i]!] === "pending") return order[i]!;
  }
  return null;
}

export function reduceQueue<U = unknown>(
  state: QueueState<U>,
  action: QueueAction<U>,
): QueueState<U> {
  const seq = state.seq + 1;
  const { order, status } = state;
  switch (action.type) {
    case "start": {
      const ids = [...new Set(action.ids)];
      const fresh = Object.fromEntries(ids.map((id) => [id, "pending" as const]));
      return {
        order: ids,
        status: fresh,
        current: pendingAfter(ids, fresh, -1),
        total: ids.length,
        last: null,
        dropped: null,
        seq,
      };
    }
    case "mark": {
      const st = status[action.id];
      if (st !== "pending" && st !== "skipped") return state;
      const next = { ...status, [action.id]: "marked" as const };
      const current =
        action.id === state.current
          ? pendingAfter(order, next, order.indexOf(action.id))
          : state.current;
      return {
        ...state,
        status: next,
        current,
        last: { id: action.id, undo: action.undo },
        dropped: null,
        seq,
      };
    }
    case "undo": {
      if (status[action.id] !== "marked") return state;
      return {
        ...state,
        status: { ...status, [action.id]: "pending" },
        current: action.id, // back to the one that was undone (design §2)
        last: state.last?.id === action.id ? null : state.last,
        dropped: null,
        seq,
      };
    }
    case "unsent": {
      if (status[action.id] !== "marked") return state;
      return {
        ...state,
        status: { ...status, [action.id]: "skipped" },
        last: state.last?.id === action.id ? null : state.last,
        dropped: action.id, // no `seq`: the focus stays where it is
      };
    }
    case "skip": {
      if (state.current === null) return state;
      const next = { ...status, [state.current]: "skipped" as const };
      return {
        ...state,
        status: next,
        current: pendingAfter(order, next, order.indexOf(state.current)),
        dropped: null,
        seq,
      };
    }
    case "restart": {
      const next = Object.fromEntries(
        order.map((id) => [id, status[id] === "skipped" ? "pending" : status[id]!]),
      ) as Record<string, QueueStatus>;
      return { ...state, status: next, current: pendingAfter(order, next, -1), dropped: null, seq };
    }
    case "drop": {
      const st = status[action.id];
      if (st !== "pending" && st !== "skipped") return state;
      const next = { ...status, [action.id]: "dropped" as const };
      const current =
        action.id === state.current
          ? pendingAfter(order, next, order.indexOf(action.id))
          : state.current;
      return { ...state, status: next, current, dropped: action.id, seq };
    }
  }
}

const count = (state: QueueState, wanted: readonly QueueStatus[]): number =>
  state.order.filter((id) => wanted.includes(state.status[id]!)).length;

/** Nobody has been dealt with yet: the choices of the whole queue are made here ("Con il video"). */
export const atStart = (state: QueueState): boolean =>
  state.total > 0 && count(state, ["pending"]) === state.total;

/** N of "Ne restano N su M": not yet sent, the skipped ones included. */
export const remaining = (state: QueueState): number => count(state, ["pending", "skipped"]);
export const skippedCount = (state: QueueState): number => count(state, ["skipped"]);

/** The recipient after the current one: the one whose URL is preloaded (ARC-9). */
export function upcoming(state: QueueState): string | null {
  return state.current === null
    ? null
    : pendingAfter(state.order, state.status, state.order.indexOf(state.current));
}
