import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { TRAILS } from "@/components/trails";
import { canReadGuests } from "@/features/guests/data";
import { pageContext } from "@/features/guests/server";
import { CardStudio } from "@/features/photos/card/CardStudio";
import { loadCard } from "@/features/photos/card/data";

export const metadata: Metadata = { title: "Cartoncino da stampare" };

/** Invitati > Foto > Cartoncino (AC15): the sheet with the guests' QR, to print. */
export default async function PhotoCardRoute() {
  const { db } = await pageContext();
  if (!(await canReadGuests(db))) redirect("/invitati");
  const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (wedding.error) throw wedding.error;
  if (!wedding.data) redirect("/invitati");
  const page = await loadCard(db, wedding.data.id);
  if (page.kind !== "ok") redirect("/invitati");
  const { url } = page;
  return (
    <div className="flex flex-col pb-4" data-wide="">
      <PageHeader title="Cartoncino da stampare" trail={TRAILS["/invitati/foto/cartoncino"]} />
      {url ? (
        <CardStudio page={{ ...page, url }} />
      ) : (
        <div className="bg-card shadow-card flex max-w-xl flex-col items-start gap-3 rounded-xl p-5 md:p-6">
          <p>Il QR nasce quando accendete la raccolta.</p>
          <Button asChild>
            <Link href="/altro/foto-ospiti">Apri le impostazioni</Link>
          </Button>
        </div>
      )}
    </div>
  );
}
