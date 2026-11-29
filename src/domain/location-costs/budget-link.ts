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

/** Whether the current estimate differs from the planned amount of a "Previsto" item (AC11). */
export function estimateChanged(item: LinkedItem | null, est: Estimate): boolean {
  if (!item || item.status !== "planned") return false;
  if (est.state !== "complete" && est.state !== "incomplete") return false;
  if (est.total > BUDGET_CAP) return false;
  return est.total !== BigInt(item.plannedCents);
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
  empty: "Inserisci i costi per portare la stima nel Budget.",
  unavailable: "Numero non disponibile: non si può calcolare la stima.",
  too_large: "Il totale supera il limite del Budget (€ 1 miliardo).",
};

/**
 * "Porta nel Budget" is possible with complete, incomplete and no_people estimates, a total
 * within the Budget cap and a database that accepts writes (PO-1, DES-17).
 */
export function canBring(est: Estimate, writesReady: boolean): CanBring {
  if (!writesReady) return { ok: false, reason: "no_schema" };
  if (est.state === "empty") return { ok: false, reason: "empty" };
  if (est.state === "unavailable") return { ok: false, reason: "unavailable" };
  if (est.total > BUDGET_CAP) return { ok: false, reason: "too_large" };
  return { ok: true };
}
