import type { ReactNode } from "react";
import { loadBudget } from "@/features/budget/data";
import { withSupplierNames } from "@/features/budget/model";
import { MoneyShell } from "@/features/budget/MoneyShell";
import { canWriteBudget, pageContext } from "@/features/budget/server";
import { loadCostsSummary } from "@/features/other-costs/reads";
import { loadSupplierNames } from "@/features/suppliers/reads";

/**
 * The one read of `/budget` and `/budget/[id]` (FEAT-2026-031): a computer shows both, so going
 * from a category to another keeps the page where it is.
 */
export default async function MoneyLayout({ children }: { children: ReactNode }) {
  const { db, userId, today } = await pageContext();
  const canWrite = await canWriteBudget(db);
  // The reads of the rows never throw (a failure is `error`): Soldi opens either way.
  const [snapshot, costs, suppliers] = await Promise.all([
    loadBudget(db, {
      userId,
      // Who may not write never creates the default categories.
      seedMissing: canWrite,
      withLinkedLocations: true,
      withCostCounts: true,
    }),
    loadCostsSummary(db),
    loadSupplierNames(db),
  ]);
  return (
    <MoneyShell
      snapshot={withSupplierNames(snapshot, suppliers)}
      today={today}
      costs={costs}
      suppliers={suppliers}
      canWrite={canWrite}
    >
      {children}
    </MoneyShell>
  );
}
