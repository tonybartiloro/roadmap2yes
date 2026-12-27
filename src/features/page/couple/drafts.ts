"use client";

/**
 * What was typed in a form and not saved yet, kept by the page: the column of the computer is taken
 * away below 1024 px (a tablet turned), and no dialog is there to hold it (ADR-0016).
 */
import { createContext, useCallback, useContext, useRef, useState } from "react";
import type { PagePart } from "@/domain/page/contract";

export type Drafts = Map<PagePart, Map<string, unknown>>;

export const DraftContext = createContext<Drafts | null>(null);

/**
 * `useState` that comes back after the form is mounted again. `version` is the one on screen at the
 * first change: it is kept with the text, so a change of the partner is never overwritten in silence.
 */
export function useDraft<T>(
  part: PagePart,
  name: string,
  initial: T,
  version?: number,
): [T, (next: T | ((old: T) => T)) => void] {
  const drafts = useContext(DraftContext);
  const [value, setValue] = useState<T>(() => {
    const kept = drafts?.get(part);
    return kept?.has(name) ? (kept.get(name) as T) : initial;
  });
  const latest = useRef(value);

  const set = useCallback(
    (next: T | ((old: T) => T)) => {
      const made = typeof next === "function" ? (next as (old: T) => T)(latest.current) : next;
      latest.current = made;
      setValue(made);
      if (!drafts) return;
      const kept = drafts.get(part) ?? new Map<string, unknown>();
      drafts.set(part, kept);
      if (version !== undefined && !kept.has("version")) kept.set("version", version);
      kept.set(name, made);
    },
    [drafts, part, name, version],
  );

  return [value, set];
}
