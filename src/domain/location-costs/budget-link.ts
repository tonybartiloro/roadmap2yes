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

export type LinkState = "none" | "linked" | "stale" | "not_chosen" | "deleted";

/**
 * Whether a known amount differs from the planned amount of a "Previsto" item (AC11/AC12).
 * Shared by locations and other costs; an amount above the Budget cap never counts as a change.
 */
export function estimateChangedCents(item: LinkedItem | null, totalCents: bigint): boolean {
  if (!item || item.status !== "planned") return false;
  if (totalCents > BUDGET_CAP) return false;
  return totalCents !== BigInt(item.plannedCents);
}

/** Whether the current estimate differs from the planned amount of a "Previsto" item (AC11). */
export function estimateChanged(item: LinkedItem | null, est: Estimate): boolean {
  if (est.state !== "complete" && est.state !== "incomplete") return false;
  return estimateChangedCents(item, est.total);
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

/**
 * State of the link between a location and its budget item (AC10-AC12, DES-20).
 * `stale` needs the current estimate; without it a live link is just `linked`.
 */
export function linkState(
  item: LinkedItem | null,
  option: LinkedOption,
  est: Estimate | null = null,
): LinkState {
  if (!item) return "none";
  if (option.deletedAt) return "deleted";
  if (option.status !== "chosen") return "not_chosen";
  return est && estimateChanged(item, est) ? "stale" : "linked";
}

export type BringBlock = "no_schema" | "empty" | "unavailable" | "too_large";

export type CanBring = { readonly ok: true } | { readonly ok: false; readonly reason: BringBlock };

/** Reasons shown under the disabled "Porta nel Budget" (`aria-describedby`). */
export const BRING_BLOCK_TEXT: Record<BringBlock, string> = {
  no_schema: "Per ora i costi si possono solo leggere.",
  empty: "Inserisci i costi per portare la stima in Soldi.",
  unavailable: "Numero non disponibile: non si può calcolare la stima.",
  too_large: "Il totale supera il limite del budget (€ 1 miliardo).",
};

/** An amount fits in the Budget when it is at most the cap (BR2). Shared with other costs. */
export function canBringCents(
  totalCents: bigint,
): { ok: true } | { ok: false; reason: "too_large" } {
  return totalCents > BUDGET_CAP ? { ok: false, reason: "too_large" } : { ok: true };
}

/**
 * "Porta nel Budget" is possible with complete, incomplete and no_people estimates, a total
 * within the Budget cap and a database that accepts writes (PO-1, DES-17).
 */
export function canBring(est: Estimate, writesReady: boolean): CanBring {
  if (!writesReady) return { ok: false, reason: "no_schema" };
  if (est.state === "empty") return { ok: false, reason: "empty" };
  if (est.state === "unavailable") return { ok: false, reason: "unavailable" };
  return canBringCents(est.total);
}
