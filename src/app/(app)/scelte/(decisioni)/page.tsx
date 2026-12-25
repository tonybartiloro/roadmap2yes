import type { Metadata } from "next";
import { loadDecisionDetail } from "@/features/decisions/data";
import { LocationColumn, type LocationRead } from "@/features/decisions/LocationColumn";
import { pageContext } from "@/features/decisions/server";
import { probeCostsReady } from "@/features/other-costs/reads";

export const metadata: Metadata = { title: "Data e location" };

/** The list is in the frame; here only the location a computer shows beside it. */
export default async function ScelteRoute() {
  const { db, userId, today } = await pageContext();
  // Not awaited: a phone does not show it, and a failure stays in its column.
  const read: Promise<LocationRead> = Promise.all([
    loadDecisionDetail(db, "location", { userId, today }),
    probeCostsReady(db).catch(() => false),
  ]).then(
    ([view, costsReady]) => ({ view, costsReady }),
    () => null,
  );
  return <LocationColumn read={read} />;
}
