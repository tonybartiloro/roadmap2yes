import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { canReadGuests } from "@/features/guests/data";
import { pageContext } from "@/features/guests/server";
import { loadPage } from "@/features/page/couple/data";
import { PageLoadFailure, PageNotReady, PageScreen } from "@/features/page/couple/PageScreen";

export const metadata: Metadata = { title: "La pagina del matrimonio" };

/** The wedding page (FEAT-2026-039). Without `guests/read`, Invitati itself explains. */
export default async function WeddingPageRoute() {
  const { db } = await pageContext();
  if (!(await canReadGuests(db))) redirect("/invitati");
  const load = await loadPage(db);
  if (load.status === "off") return <PageNotReady />;
  if (load.status === "error") return <PageLoadFailure />;
  return <PageScreen {...load} />;
}
