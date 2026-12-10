import type { Metadata } from "next";
import { BudgetOverview } from "@/features/budget/BudgetOverview";
import { loadBudget } from "@/features/budget/data";
import { pageContext } from "@/features/budget/server";
import { loadCostsSummary } from "@/features/other-costs/reads";

export const metadata: Metadata = { title: "Budget" };

export default async function BudgetRoute() {
  const { db, userId, today } = await pageContext();
  // The card's read never throws (a failure is `error`): the Budget opens either way.
  const [snapshot, costs] = await Promise.all([
    loadBudget(db, { userId, seedMissing: true }),
    loadCostsSummary(db),
  ]);
  return <BudgetOverview snapshot={snapshot} today={today} costs={costs} />;
}
