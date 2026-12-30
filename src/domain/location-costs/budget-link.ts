import { MAX_CENTS } from "@/lib/money";
import type { Estimate } from "./estimate";

/** Budget cap as a bigint: a total above it never goes into the Budget (BR2, AC10). */
export const BUDGET_CAP = BigInt(MAX_CENTS);

/** The part of a linked budget item the rules need. */
export interface LinkedItem {
  readonly status: "planned" | "agreed" | "cancelled";
  readonly plannedCents: number;
}

export interface LinkedOption {
  readonly status: "candidate" | "chosen" | "discarded";
  readonly deletedAt: string | null;
}

export type LinkState = "none" | "linked" | "not_chosen" | "deleted";

/**
 * What a linked item is worth as "Previsto": the estimate of now, so it follows the guests, the
 * prices and the costs by itself. Its own amount when the price is agreed (there `plannedCents` is
 * the estimate it was agreed on), without a usable estimate, or with one above the Budget cap.
 */
export function followedCents(item: LinkedItem, totalCents: bigint | null): number {
  if (item.status !== "planned" || totalCents === null || totalCents > BUDGET_CAP) {
    return item.plannedCents;
  }
  return Number(totalCents);
}

/** The total a "Previsto" item follows; `null` when the estimate has none. */
export function followedTotal(est: Estimate): bigint | null {
  return est.state === "complete" || est.state === "incomplete" ? est.total : null;
}

/** An agreed price whose estimate has moved since. `beforeCents` = the estimate it was agreed on. */
export interface AgreedChange {
  readonly estimateCents: number;
  readonly beforeCents: number;
  readonly agreedCents: number;
  /** The agreed price with the same difference applied: a proposal, never written by itself. */
  readonly suggestedCents: number;
}

/** Whether people enter the amount: with fixed costs only, a new number of guests changes nothing. */
export function countsPeople(est: Estimate): boolean {
  if (est.state !== "complete" && est.state !== "incomplete") return false;
  return est.lines.some((l) => l.kind !== "one_off" && l.kind !== "per_unit");
}

/**
 * The estimate moved after the price was agreed. The planned amount of an item is the estimate last
 * confirmed, so it is the one the price was agreed on. Nothing to say without a price (or with a
 * gift, 0), and when the price already is the new estimate.
 */
export function agreedChange(
  item: (LinkedItem & { readonly agreedCents: number | null }) | null,
  totalCents: bigint,
): AgreedChange | null {
  if (!item || item.status !== "agreed" || !item.agreedCents) return null;
  if (totalCents > BUDGET_CAP) return null;
  const estimateCents = Number(totalCents);
  if (estimateCents === item.plannedCents || estimateCents === item.agreedCents) return null;
  const suggested = item.agreedCents + estimateCents - item.plannedCents;
  return {
    estimateCents,
    beforeCents: item.plannedCents,
    agreedCents: item.agreedCents,
    suggestedCents: Math.min(Math.max(suggested, 0), MAX_CENTS),
  };
}

/** State of the link between a location and its budget item (AC10-AC12, DES-20). */
export function linkState(item: LinkedItem | null, option: LinkedOption): LinkState {
  if (!item) return "none";
  if (option.deletedAt) return "deleted";
  return option.status === "chosen" ? "linked" : "not_chosen";
}

/** An amount fits in the Budget when it is at most the cap (BR2). Shared with other costs. */
export function canBringCents(
  totalCents: bigint,
): { ok: true } | { ok: false; reason: "too_large" } {
  return totalCents > BUDGET_CAP ? { ok: false, reason: "too_large" } : { ok: true };
}

/**
 * What a location goes to Soldi with before the agreement. A partial total (a price missing, nobody
 * to count yet) is fine, because the item follows the estimate; `null` when there is no total at all
 * or it is above the cap: a supplier saved without a price then leaves no item.
 */
export function plannedFor(est: Estimate): bigint | null {
  if (est.state === "empty" || est.state === "unavailable") return null;
  return canBringCents(est.total).ok ? est.total : null;
}
