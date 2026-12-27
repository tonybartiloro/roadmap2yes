import type { Metadata } from "next";
import { loadBudget } from "@/features/budget/data";
import { withSupplierNames } from "@/features/budget/model";
import { canWriteBudget, pageContext } from "@/features/budget/server";
import { PaymentsPage } from "@/features/suppliers/PaymentsPage";
import { loadSupplierNames } from "@/features/suppliers/reads";

export const metadata: Metadata = { title: "Pagamenti" };

/** `/budget/pagamenti`: every payment by date. Without suppliers it works without their names. */
export default async function PaymentsRoute() {
  const { db, userId, today } = await pageContext();
  const [canWrite, snapshot, suppliers] = await Promise.all([
    canWriteBudget(db),
    loadBudget(db, { userId, withLinkedLocations: true }),
    loadSupplierNames(db),
  ]);
  return (
    <PaymentsPage
      snapshot={withSupplierNames(snapshot, suppliers)}
      suppliers={suppliers}
      today={today}
      canWrite={canWrite}
    />
  );
}
