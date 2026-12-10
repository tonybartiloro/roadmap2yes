import { formatEuroBig, formatEuroNb } from "@/lib/money";
import {
  canBringCents,
  estimateChangedCents,
  type LinkedItem,
} from "../location-costs/budget-link";
import type { CostLineResult } from "./total";

/** The part of a cost the link rules need. */
export interface LinkedCost {
  readonly included: boolean;
  readonly deletedAt: string | null;
}

export type CostLinkState = "none" | "linked" | "stale" | "not_counted" | "deleted";

/**
 * State of the link between a cost and its budget item (AC11, AC12, BR7). `stale` needs the
 * calculated amount (`null` = not computable); "Concordato"/"Annullata" items never go stale.
 */
export function costLinkState(
  item: LinkedItem | null,
  cost: LinkedCost,
  totalCents: bigint | null = null,
): CostLinkState {
  if (!item) return "none";
  if (cost.deletedAt) return "deleted";
  if (!cost.included) return "not_counted";
  return totalCents !== null && estimateChangedCents(item, totalCents) ? "stale" : "linked";
}

export type CostBringBlock =
  | "no_schema"
  | "not_counted"
  | "no_people"
  | "unavailable"
  | "too_large";

export type CanBringCost =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: CostBringBlock };

/** Reasons shown under the disabled "Porta nel Budget" (`aria-describedby`, DES-15). */
export const COST_BRING_BLOCK_TEXT: Record<CostBringBlock, string> = {
  no_schema: "Per ora non si può portare nel Budget.",
  not_counted: "Prima contalo nel totale",
  no_people: "Persone da indicare",
  unavailable: "Numero non disponibile",
  too_large: "Il costo supera il limite del Budget (€ 1 miliardo).",
};

/**
 * Only counted costs with a computable amount within the Budget cap, on a database that has
 * the link column (AC11, BR2). A per-person cost with nobody to count shows no figure (REV-3,
 * D8) and is blocked, never brought as € 0. For `costLinkState` pass `null` for such a cost.
 */
export function canBringCost(
  cost: Pick<LinkedCost, "included">,
  result: CostLineResult,
  writesReady: boolean,
): CanBringCost {
  if (!writesReady) return { ok: false, reason: "no_schema" };
  if (!cost.included) return { ok: false, reason: "not_counted" };
  if (result.state === "no_people") return { ok: false, reason: "no_people" };
  if (result.line === null) return { ok: false, reason: "unavailable" };
  return canBringCents(result.line.cents);
}

/** "La stima è cambiata: € Y (nel Budget € X)" (AC12). */
export function costChangedText(totalCents: bigint, plannedCents: number): string {
  return `La stima è cambiata: ${formatEuroBig(totalCents)} (nel Budget ${formatEuroNb(plannedCents)})`;
}

/** The "Aggiorna il previsto" toast (AC12). */
export const costUpdatedText = (totalCents: bigint): string =>
  `Previsto aggiornato a ${formatEuroBig(totalCents)}`;

/** Status text of a linked cost that no longer feeds the item (AC12), `null` otherwise. */
export function costLinkNote(state: CostLinkState): string | null {
  if (state === "deleted") return "Il costo collegato è stato eliminato";
  if (state === "not_counted") return "Il costo collegato non è più contato";
  return null;
}
