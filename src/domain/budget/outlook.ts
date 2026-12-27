import type { GrandState } from "../other-costs/grand-total";
import type { EstimateSource } from "../other-costs/types";
import {
  budgetTotals,
  itemAgreedCents,
  itemPaidCents,
  itemScheduledCents,
  type BudgetInput,
} from "./totals";
import type { BudgetItem, ItemStatus } from "./types";
import type { Cents } from "@/lib/money";

/**
 * "Vi restano" (FEAT-2026-031), one count for Soldi and Home. Every expense counts once: at its
 * agreed price when there is one, else at its estimate. An item of Soldi stands for the location or
 * the cost it is linked to; an item linked to nothing is an expense of its own.
 */

export type MoneyEstimate =
  | {
      readonly state: "ready";
      readonly cents: Cents;
      /** The expenses `cents` is made of. */
      readonly sources: readonly EstimateSource[];
    }
  | { readonly state: "partial" | "no_location" | "none" };

/** Only a complete total with its location is an estimate to count against the budget. */
export function moneyEstimate(g: {
  state: GrandState;
  totalCents: Cents | null;
  sources: readonly EstimateSource[];
}): MoneyEstimate {
  if (g.state === "to_enter") return { state: "none" };
  if (g.totalCents === null) return { state: "partial" };
  if (g.state === "no_location") return { state: "no_location" };
  return { state: "ready", cents: g.totalCents, sources: g.sources };
}

/** One live item of Soldi, as the count needs it. */
export interface LedgerItem {
  readonly status: ItemStatus;
  /** The location or the cost it came from, `null` when written by hand. */
  readonly sourceId: string | null;
  readonly plannedCents: Cents;
  /** `null` while no price is agreed (also on an agreed item whose price is still empty). */
  readonly agreedCents: Cents | null;
  readonly paidCents: Cents;
  /** Payments to make before the price is agreed; already in what is still to pay. */
  readonly scheduledCents: Cents;
}

/** What is written in Soldi: the paid and still to pay of the page, and the items behind them. */
export interface MoneyLedger {
  readonly paid: Cents;
  readonly remaining: Cents;
  readonly items: readonly LedgerItem[];
}

export const EMPTY_LEDGER: MoneyLedger = { paid: 0, remaining: 0, items: [] };

export function moneyLedger(
  input: Pick<BudgetInput, "categories" | "items" | "payments">,
): MoneyLedger {
  const { paid, remaining, categories } = budgetTotals({ ...input, versions: [] });
  const live = new Set(categories.map((c) => c.categoryId));
  return {
    paid,
    remaining,
    items: input.items
      .filter((i) => !i.deleted && live.has(i.categoryId))
      .map((i) => ({
        status: i.status,
        sourceId: i.locationOptionId ?? i.otherCostId ?? null,
        plannedCents: i.plannedCents,
        agreedCents: i.status === "agreed" ? i.agreedCents : null,
        paidCents: itemPaidCents(i, input.payments),
        scheduledCents: itemScheduledCents(i, input.payments),
      })),
  };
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
  /** Expenses without an agreed price yet. */
  readonly estimated: Cents;
  readonly free: Cents;
  readonly over: Cents;
  /** Spent over the budget; never 100 or less when over, however little. */
  readonly percent: number | null;
  /** The part of `spent` from items that are not in the estimate; 0 without a complete one. */
  readonly outside: Cents;
}

/** From this share of the budget the page warns. */
const NEAR_PERCENT = 95;

/** What an item without an agreed price already has in "paid" and "to pay". */
const committedCents = (item: LedgerItem): Cents => item.paidCents + item.scheduledCents;

/** What has no agreed price yet, and what comes from items outside the estimate. */
function openParts(
  sources: readonly EstimateSource[],
  items: readonly LedgerItem[],
): { estimated: Cents; outside: Cents } {
  const linked = new Map(items.flatMap((i) => (i.sourceId ? [[i.sourceId, i] as const] : [])));
  let estimated = 0;
  let outside = 0;
  for (const source of sources) {
    const item = linked.get(source.id);
    // An agreed price is already in what is paid and to pay; so are the payments written before it.
    if (item && item.agreedCents !== null) continue;
    estimated += Math.max(0, source.cents - (item ? committedCents(item) : 0));
  }
  const counted = new Set(sources.map((s) => s.id));
  for (const item of items) {
    if (item.status === "cancelled" || (item.sourceId && counted.has(item.sourceId))) continue;
    if (item.agreedCents !== null) {
      outside += Math.max(item.agreedCents, item.paidCents);
    } else if (item.status === "agreed" || item.sourceId === null) {
      estimated += Math.max(0, item.plannedCents - committedCents(item));
      outside += Math.max(item.plannedCents, committedCents(item));
    } else {
      // Still "Previsto" from a location no longer chosen, or a cost no longer counted: not an
      // expense, except for what was paid or is to pay.
      outside += committedCents(item);
    }
  }
  return { estimated, outside };
}

export function moneyOutlook(
  budget: Cents | null,
  ledger: MoneyLedger,
  estimate: MoneyEstimate,
): MoneyOutlook {
  const { paid, remaining: toPay } = ledger;
  const committed = paid + toPay;
  const { estimated, outside } =
    estimate.state === "ready"
      ? openParts(estimate.sources, ledger.items)
      : { estimated: 0, outside: 0 };
  const spent = estimate.state === "ready" ? committed + estimated : null;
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
    estimated,
    free: budget === null ? 0 : Math.max(0, budget - known),
    over,
    percent,
    outside,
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
