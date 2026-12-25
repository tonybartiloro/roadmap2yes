import type { ReactNode } from "react";
import { loadDecisionList } from "@/features/decisions/data";
import { DecisionsShell } from "@/features/decisions/DecisionsShell";
import { pageContext } from "@/features/decisions/server";
import { probeCostsReady } from "@/features/other-costs/reads";

/**
 * The one read of the two choices for `/scelte` and `/scelte/[key]` (FEAT-2026-032): a computer
 * shows the list beside the choice, so going from one to the other keeps it where it is.
 */
export default async function DecisionsLayout({ children }: { children: ReactNode }) {
  const { db, userId, today } = await pageContext();
  const [items, costsReady] = await Promise.all([
    loadDecisionList(db, { userId, today }),
    // Only the link to the costs: a failure hides it, never breaks the page.
    probeCostsReady(db).catch(() => false),
  ]);
  return (
    <DecisionsShell items={items} today={today} costsReady={costsReady}>
      {children}
    </DecisionsShell>
  );
}
