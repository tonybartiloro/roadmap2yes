import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CateringHeader, CateringScreen } from "@/features/catering/CateringScreen";
import { loadCatering } from "@/features/catering/data";
import { canReadGuests } from "@/features/guests/data";
import { pageContext } from "@/features/guests/server";
import { getNow } from "@/lib/clock";

export const metadata: Metadata = { title: "Foglio per il catering" };

/**
 * The sheet for who cooks (FEAT-2026-039). Without `guests/read`, Invitati itself explains. A failed read throws to
 * `error.tsx` ("Riprova"): never half a sheet.
 */
export default async function CateringRoute() {
  const { db } = await pageContext();
  if (!(await canReadGuests(db))) redirect("/invitati");
  const data = await loadCatering(db, await getNow());
  if (!data) {
    return (
      <div className="flex flex-col">
        <CateringHeader />
        <p className="bg-card shadow-card rounded-lg p-4 text-base">
          Il foglio non è ancora disponibile. Riprovate fra poco.
        </p>
      </div>
    );
  }
  return <CateringScreen data={data} />;
}
