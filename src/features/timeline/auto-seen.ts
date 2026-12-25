"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

/**
 * Which tasks closed by the app the person has already read about, on this device (FEAT-2026-036).
 * Same shape as the Home's local flag: the server draws nothing, blocked storage falls back to
 * memory. Percorso and Home pass the same scope (the user id), so reading it once covers both.
 */
const listeners = new Set<() => void>();
const memory = new Map<string, string>();

function read(key: string): string {
  try {
    const stored = window.localStorage.getItem(key);
    if (stored !== null) return stored;
  } catch {
    // blocked storage: fall through to memory
  }
  return memory.get(key) ?? "[]";
}

function parse(stored: string): string[] {
  try {
    const value: unknown = JSON.parse(stored);
    return Array.isArray(value) ? value.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function write(key: string, ids: readonly string[]): void {
  const value = JSON.stringify(ids);
  memory.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // keep the in-memory value only
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

const NONE: readonly string[] = [];

/**
 * `ids`: every task closed by the app, unfiltered. `unseen` is empty until the page is hydrated.
 * Ids no longer closed by the app are forgotten, so closing again is news again.
 */
export function useAutoSeen(
  scope: string,
  ids: readonly string[],
): { unseen: readonly string[]; markSeen: () => void } {
  const key = `r2y-auto-seen:${scope}`;
  const stored = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );

  const joined = ids.join(",");
  useEffect(() => {
    const closed = new Set(joined.split(","));
    const seen = parse(read(key));
    const kept = seen.filter((id) => closed.has(id));
    if (kept.length !== seen.length) write(key, kept);
  }, [key, joined]);

  const markSeen = useCallback(() => write(key, joined ? joined.split(",") : []), [key, joined]);

  if (stored === null) return { unseen: NONE, markSeen };
  const seen = new Set(parse(stored));
  return { unseen: ids.filter((id) => !seen.has(id)), markSeen };
}
