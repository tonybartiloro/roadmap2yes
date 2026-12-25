"use client";

import { useCallback, useEffect, useState } from "react";

/** For how long the card of who took a removed item's place ignores clicks. */
const SETTLE_MS = 800;

export interface ColumnItem<T> {
  current: T | null;
  /** `current` has just taken the place of a removed item: the same pointer must not act on it. */
  settling: boolean;
  /** The user picks an item (a row, or one they add or bring back). */
  choose: (id: string) => void;
  /** The user acts on the shown item: it stays, even out of the filter. */
  pin: (id: string) => void;
}

/**
 * What the right column shows. It changes only when the user picks an item, when the user's own
 * filter leaves it out (unless pinned, or with `releaseHidden`), or when it no longer exists (then
 * the next in the list).
 * New data alone never changes it. Held by the screen, so it outlives a tab.
 */
export function useColumnItem<T extends { id: string }>({
  filter,
  live,
  order,
  active = true,
  releaseHidden = false,
}: {
  live: readonly T[];
  /** The items of the list as drawn, closed groups included. */
  order: readonly T[];
  /** Changes identity only when the user filters. */
  filter: unknown;
  /** `false` (another tab is shown) drops the pin. */
  active?: boolean;
  /** A filter of the user's that hides the pinned item drops the pin too (the Percorso). */
  releaseHidden?: boolean;
}): ColumnItem<T> {
  const [itemId, setItemId] = useState<string | null>(null);
  const [keptId, setKeptId] = useState<string | null>(null);
  const [shownId, setShownId] = useState<string | null>(null);
  const [seenFilter, setSeenFilter] = useState(() => filter);
  const [at, setAt] = useState(0);
  const [successor, setSuccessor] = useState<string | null>(null);

  const choose = useCallback((id: string) => {
    setItemId(id);
    setKeptId(null);
    setSuccessor(null);
  }, []);
  const pin = useCallback((id: string) => {
    setItemId(id);
    setKeptId(id);
  }, []);

  const filtered = filter !== seenFilter;
  if (filtered) setSeenFilter(() => filter);
  const release =
    releaseHidden && filtered && keptId !== null && !order.some((i) => i.id === keptId);
  if (keptId !== null && (!active || release)) setKeptId(null);

  const find = (id: string | null) => (id === null ? undefined : live.find((i) => i.id === id));
  const chosen = find(itemId);
  // an item just added or brought back may not have arrived yet: the one shown stays meanwhile
  const awaited = !chosen && itemId !== null && itemId !== shownId;
  const item = chosen ?? (awaited ? find(shownId) : undefined);
  const removed = !item && shownId !== null && !find(shownId);
  const stays =
    item &&
    ((item.id === keptId && !release) ||
      (order.length > 0 && (!filtered || order.some((i) => i.id === item.id))));
  const current = stays ? item : (order[removed ? Math.min(at, order.length - 1) : 0] ?? null);

  if (current) {
    const index = order.findIndex((i) => i.id === current.id);
    if (index >= 0 && index !== at) setAt(index);
    if (current.id !== shownId) setShownId(current.id);
    if (removed && current.id !== successor) setSuccessor(current.id);
    if (!awaited && current.id !== itemId) setItemId(current.id);
  }

  useEffect(() => {
    if (successor === null) return;
    const timer = setTimeout(() => setSuccessor(null), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [successor]);

  return {
    current,
    settling: current !== null && current.id === successor,
    choose,
    pin,
  };
}
