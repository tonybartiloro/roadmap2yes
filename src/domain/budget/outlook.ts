import type { GrandState } from "../other-costs/grand-total";
import { itemAgreedCents, type BudgetTotals } from "./totals";
import type { BudgetItem } from "./types";
import type { Cents } from "@/lib/money";

/**
 * "Vi restano" (FEAT-2026-031), one count for Soldi and Home: what will be spent is the higher of
 * the estimate (chosen location plus counted costs) and what is already committed in Soldi.
 */

export type MoneyEstimate =
  | { readonly state: "ready"; readonly cents: Cents }
  | { readonly state: "partial" | "no_location" | "none" };

/** Only a complete total with its location is an estimate to count against the budget. */
export function moneyEstimate(g: { state: GrandState; totalCents: Cents | null }): MoneyEstimate {
  if (g.state === "to_enter") return { state: "none" };
  if (g.totalCents === null) return { state: "partial" };
  if (g.state === "no_location") return { state: "no_location" };
  return { state: "ready", cents: g.totalCents };
}

export interface MoneyOutlook {
  /** `unknown`: no complete estimate and what is committed is within the budget. */
  readonly state: "no_budget" | "unknown" | "ok" | "near" | "over";
  readonly budget: Cents | null;
  /** `null` without a complete estimate. */
  readonly spent: Cents | null;
  /** The four parts of the bar: they add up to the budget when not over it. */
  readonly paid: Cents;
  readonly toPay: Cents;
  readonly estimated: Cents;
  readonly free: Cents;
  readonly over: Cents;
  /** Spent over the budget; never 100 or less when over, however little. */
  readonly percent: number | null;
  /** What is committed is more than the estimate. */
  readonly committedWins: boolean;
}

/** From this share of the budget the page warns. */
const NEAR_PERCENT = 95;

export function moneyOutlook(
  budget: Cents | null,
  totals: Pick<BudgetTotals, "paid" | "remaining">,
  estimate: MoneyEstimate,
): MoneyOutlook {
  const { paid, remaining: toPay } = totals;
  const committed = paid + toPay;
  const spent = estimate.state === "ready" ? Math.max(estimate.cents, committed) : null;
  const known = spent ?? committed;
  const over = budget === null ? 0 : Math.max(0, known - budget);
  const exact = spent === null || !budget ? 100 : (spent / budget) * 100;
  const percent =
    budget === null || spent === null
      ? null
      : over > 0
        ? Math.max(101, Math.round(exact))
        : Math.min(100, Math.round(exact));
  const state =
    budget === null
      ? "no_budget"
      : over > 0
        ? "over"
        : spent === null
          ? "unknown"
          : spent * 100 >= budget * NEAR_PERCENT
            ? "near"
            : "ok";
  return {
    state,
    budget,
    spent,
    paid,
    toPay,
    estimated: spent === null ? 0 : spent - committed,
    free: budget === null ? 0 : Math.max(0, budget - known),
    over,
    percent,
    committedWins: estimate.state === "ready" && committed > estimate.cents,
  };
}

/** What a category weighs: the agreed amount of agreed items, the planned one of the others. */
export function categoryAmount(items: readonly BudgetItem[], categoryId: string): Cents {
  let total = 0;
  for (const item of items) {
    if (item.categoryId !== categoryId || item.deleted || item.status === "cancelled") continue;
    total += item.status === "agreed" ? itemAgreedCents(item) : item.plannedCents;
  }
  return total;
}
