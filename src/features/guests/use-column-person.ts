"use client";

import { useCallback, useEffect, useState } from "react";
import type { GuestFilters } from "@/domain/guests";
import type { GuestView } from "./data";

/** For how long the card of who took a removed person's place ignores clicks. */
const SETTLE_MS = 800;

export interface ColumnPerson {
  current: GuestView | null;
  /** `current` has just taken the place of a removed person: the same pointer must not act on it. */
  settling: boolean;
  /** The user picks a person (a row, or one they add or bring back). */
  choose: (id: string) => void;
  /** The user acts on the shown person: they stay, even out of the filter. */
  pin: (id: string) => void;
}

/**
 * Who the right column shows. It changes only when the user picks someone, when the user's own
 * filter leaves the person out (unless pinned), or when the person no longer exists (then the next
 * in the list). New data alone never changes it. Held by the screen, so it outlives the tab.
 */
export function useColumnPerson({
  filters,
  live,
  order,
  active,
}: {
  filters: GuestFilters;
  live: readonly GuestView[];
  /** The people of the list as drawn. */
  order: readonly GuestView[];
  /** "Persone" is the tab shown: leaving it drops the pin. */
  active: boolean;
}): ColumnPerson {
  const [personId, setPersonId] = useState<string | null>(null);
  const [keptId, setKeptId] = useState<string | null>(null);
  const [shownId, setShownId] = useState<string | null>(null);
  const [seenFilters, setSeenFilters] = useState(filters);
  const [at, setAt] = useState(0);
  const [successor, setSuccessor] = useState<string | null>(null);

  const choose = useCallback((id: string) => {
    setPersonId(id);
    setKeptId(null);
    setSuccessor(null);
  }, []);
  const pin = useCallback((id: string) => {
    setPersonId(id);
    setKeptId(id);
  }, []);

  const filtered = filters !== seenFilters;
  if (filtered) setSeenFilters(filters);
  if (!active && keptId !== null) setKeptId(null);

  const find = (id: string | null) => (id === null ? undefined : live.find((g) => g.id === id));
  const chosen = find(personId);
  // a person just added or brought back may not have arrived yet: the one shown stays meanwhile
  const awaited = !chosen && personId !== null && personId !== shownId;
  const person = chosen ?? (awaited ? find(shownId) : undefined);
  const removed = !person && shownId !== null && !find(shownId);
  const stays =
    person &&
    (person.id === keptId ||
      (order.length > 0 && (!filtered || order.some((g) => g.id === person.id))));
  const current = stays ? person : (order[removed ? Math.min(at, order.length - 1) : 0] ?? null);

  if (current) {
    const index = order.findIndex((g) => g.id === current.id);
    if (index >= 0 && index !== at) setAt(index);
    if (current.id !== shownId) setShownId(current.id);
    if (removed && current.id !== successor) setSuccessor(current.id);
    if (!awaited && current.id !== personId) setPersonId(current.id);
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
