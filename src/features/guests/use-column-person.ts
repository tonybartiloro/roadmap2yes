"use client";

import { useColumnItem, type ColumnItem } from "@/components/use-column-item";
import type { GuestFilters } from "@/domain/guests";
import type { GuestView } from "./data";

export type ColumnPerson = ColumnItem<GuestView>;

/** Who the right column of Invitati shows: the rules are `useColumnItem`'s. */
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
  return useColumnItem({ live, order, filter: filters, active });
}
