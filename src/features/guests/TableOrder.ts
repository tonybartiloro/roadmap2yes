"use client";

import { useLayoutEffect, useRef } from "react";
import type { TableView } from "./data";

/** Live tables as they are listed: the wedding-party table first, then by name. */
export function orderTables(tables: readonly TableView[]): TableView[] {
  return tables
    .filter((t) => !t.deletedAt)
    .toSorted(
      (a, b) =>
        Number(b.spouses === true) - Number(a.spouses === true) ||
        a.name.localeCompare(b.name, "it"),
    );
}

/** The table to choose when `gone` is not there: the next of the old order, else the one before. */
export function successorTable(
  previous: readonly string[],
  gone: string | null,
  now: readonly string[],
): string | null {
  const at = gone ? previous.indexOf(gone) : -1;
  if (at >= 0) {
    const near = [...previous.slice(at + 1), ...previous.slice(0, at).reverse()].find((id) =>
      now.includes(id),
    );
    if (near) return near;
  }
  return now[0] ?? null;
}

/**
 * The table of the right column. The screen keeps the id (it survives saves and Elenco/Sala); here
 * the first is chosen at opening and the next one after a delete (`onReplaced` with its id,
 * `null` when none is left).
 */
export function useChosenTable(
  ids: readonly string[],
  tableId: string | null,
  onTable: (id: string | null) => void,
  onReplaced: (id: string | null) => void,
): string | null {
  const previous = useRef<readonly string[]>([]);
  const chosen = tableId !== null && ids.includes(tableId) ? tableId : (ids[0] ?? null);
  const key = ids.join(" ");
  useLayoutEffect(() => {
    if (tableId !== null && ids.includes(tableId)) {
      previous.current = ids;
      return;
    }
    const next = successorTable(previous.current, tableId, ids);
    previous.current = ids;
    if (next !== tableId) onTable(next);
    if (tableId !== null) onReplaced(next);
    // `ids` is read through `key`: a new array with the same tables changes nothing
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tableId]);
  return chosen;
}
