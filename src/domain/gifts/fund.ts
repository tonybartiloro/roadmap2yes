import { formatEuroNb, type Cents } from "@/lib/money";
import type { GiftItem, GiftReceived } from "./types";

export interface FundProgress {
  /** Exact sum of the live linked received amounts. */
  readonly raisedCents: Cents;
  /** Null when there is no goal, or the goal is 0 (P8: same as no goal). */
  readonly goalCents: Cents | null;
  /** Rounded DOWN (99.6% stays 99%); null without goal. Not capped: 340 for 3.400 of 1.000. */
  readonly percent: number | null;
  readonly reached: boolean;
}

export function fundProgress(item: GiftItem, received: readonly GiftReceived[]): FundProgress {
  let raisedCents = 0;
  for (const r of received) {
    if (r.itemId === item.id && r.deletedAt === null) raisedCents += r.amountCents ?? 0;
  }
  const goal = item.amountCents;
  if (goal === null || goal <= 0) {
    return { raisedCents, goalCents: null, percent: null, reached: false };
  }
  // BigInt: 1e14 * 100 would exceed 2^53.
  const percent = Number((BigInt(raisedCents) * 100n) / BigInt(goal));
  return { raisedCents, goalCents: goal, percent, reached: raisedCents >= goal };
}

/** Quota line text (design.md). */
export function fundText(p: FundProgress): string {
  if (p.goalCents !== null && p.reached) {
    return `Obiettivo raggiunto · ${formatEuroNb(p.raisedCents)} di ${formatEuroNb(p.goalCents)}`;
  }
  if (p.raisedCents === 0) return "Nessun contributo ancora";
  if (p.goalCents === null) return `${formatEuroNb(p.raisedCents)} raccolti`;
  return `${formatEuroNb(p.raisedCents)} raccolti di ${formatEuroNb(p.goalCents)}`;
}
