import type { ReactNode } from "react";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { TRAILS } from "@/components/trails";
import { forPeopleText } from "@/domain/location-costs/text";
import { loadBudget } from "@/features/budget/data";
import { withSupplierNames } from "@/features/budget/model";
import { canWriteBudget, pageContext } from "@/features/budget/server";
import { loadHeadcount, type Db as CostsDb } from "@/features/other-costs/reads";
import type { LocationDetails } from "@/features/suppliers/FirstVisit";
import { loadSupplierOffers, type SupplierOffer } from "@/features/suppliers/offers";
import { loadSuppliers, loadWeddingDay } from "@/features/suppliers/reads";
import { SuppliersShell } from "@/features/suppliers/SuppliersShell";
import type { Db } from "@/features/budget/data";

/** What the first visit says of the chosen location; without it the card is only shorter. */
async function locationDetails(
  db: Db,
  weddingId: string,
  offers: readonly SupplierOffer[],
): Promise<LocationDetails> {
  const source = offers.find((o) => o.source.kind === "location")?.source;
  if (source?.kind !== "location") return { comune: null, people: null };
  const [option, headcount] = await Promise.all([
    db.from("decision_options").select("comune").eq("id", source.locationOptionId).maybeSingle(),
    loadHeadcount(db as unknown as CostsDb, weddingId).catch(() => null),
  ]);
  return {
    comune: option.data?.comune ?? null,
    people: headcount ? forPeopleText(headcount) : null,
  };
}

/**
 * The one read of `/budget/fornitori` and `/budget/fornitori/[id]` (FEAT-2026-034): the list and
 * one supplier are the same data.
 */
export default async function SuppliersLayout({ children }: { children: ReactNode }) {
  const { db, userId, today } = await pageContext();
  const suppliers = await loadSuppliers(db);
  if (suppliers.status === "error") throw new Error("Fornitori: lettura non riuscita");
  if (suppliers.status === "off") {
    return (
      <div className="flex flex-col">
        <PageHeader title="Fornitori" trail={TRAILS["/budget/fornitori"]} help="/budget" />
        <EmptyState
          title="I fornitori non sono ancora disponibili."
          description="Riprova tra poco."
        />
      </div>
    );
  }

  const canWrite = await canWriteBudget(db);
  const [snapshot, offers, weddingDay] = await Promise.all([
    loadBudget(db, { userId, seedMissing: canWrite, withLinkedLocations: true }),
    loadSupplierOffers(db),
    loadWeddingDay(db),
  ]);
  const location =
    suppliers.data.length === 0
      ? await locationDetails(db, snapshot.weddingId, offers)
      : { comune: null, people: null };
  const names = Object.fromEntries(suppliers.data.map((s) => [s.id, s.name]));

  return (
    <SuppliersShell
      snapshot={withSupplierNames(snapshot, { status: "ready", data: names })}
      suppliers={suppliers.data}
      offers={offers}
      location={location}
      today={today}
      weddingDay={weddingDay}
      canWrite={canWrite}
    >
      {children}
    </SuppliersShell>
  );
}
