import type { ReactNode } from "react";
import { loadBudget } from "@/features/budget/data";
import { MoneyShell } from "@/features/budget/MoneyShell";
import { canWriteBudget, pageContext } from "@/features/budget/server";
import { loadCostsSummary } from "@/features/other-costs/reads";

/**
 * The one read of `/budget` and `/budget/[id]` (FEAT-2026-031): a computer shows both, so going
 * from a category to another keeps the page where it is.
 */
export default async function MoneyLayout({ children }: { children: ReactNode }) {
  const { db, userId, today } = await pageContext();
  const canWrite = await canWriteBudget(db);
  // The card's read never throws (a failure is `error`): Soldi opens either way.
  const [snapshot, costs] = await Promise.all([
    loadBudget(db, {
      userId,
      // Who may not write never creates the default categories.
      seedMissing: canWrite,
      withLinkedLocations: true,
      withCostCounts: true,
    }),
    loadCostsSummary(db),
  ]);
  return (
    <MoneyShell snapshot={snapshot} today={today} costs={costs} canWrite={canWrite}>
      {children}
    </MoneyShell>
  );
}
