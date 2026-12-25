import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadDecisionDetail } from "@/features/decisions/data";
import { DecisionDetail } from "@/features/decisions/DecisionDetail";
import { pageContext } from "@/features/decisions/server";
import { probeCostsReady } from "@/features/other-costs/reads";

export const metadata: Metadata = { title: "Scelta" };

export default async function DecisionRoute({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { db, userId, today } = await pageContext();
  const view = await loadDecisionDetail(db, key, { userId, today });
  if (!view) notFound();
  // Only the location page links to the costs. The probe throws on any error other than "table
  // missing": here that only hides the link, it never breaks the page.
  const costsReady =
    view.type === "location" ? await probeCostsReady(db).catch(() => false) : false;
  return <DecisionDetail key={view.key} view={view} costsReady={costsReady} />;
}
