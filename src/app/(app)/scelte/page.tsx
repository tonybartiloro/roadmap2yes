import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { loadDecisionList } from "@/features/decisions/data";
import { DecisionList } from "@/features/decisions/DecisionList";
import { pageContext } from "@/features/decisions/server";

export const metadata: Metadata = { title: "Data e location" };

export default async function ScelteRoute() {
  const { db } = await pageContext();
  const items = await loadDecisionList(db);
  return (
    <div className="flex flex-col gap-6">
      <div>
        <PageHeader title="Data e location" help="/scelte" className="mb-1 md:mb-1" />
        <p className="text-muted-foreground">
          Le decisioni grandi, una alla volta: confronta le opzioni, scegli e, se serve, riapri.
        </p>
      </div>
      <DecisionList items={items} />
    </div>
  );
}
