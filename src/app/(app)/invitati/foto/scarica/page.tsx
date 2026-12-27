import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Images, Lock } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { TRAILS } from "@/components/trails";
import { canReadGuests } from "@/features/guests/data";
import { pageContext } from "@/features/guests/server";
import { hasPhotos } from "@/features/photos/couple/data";
import { loadDownload } from "@/features/photos/download/data";
import { DownloadScreen } from "@/features/photos/download/DownloadScreen";

export const metadata: Metadata = { title: "Scarica tutto" };

/**
 * Invitati > Foto > Scarica tutto (AC14). Only for who can write: the download may hand the browser a key that
 * deletes. A page of its own because its policy lets the browser reach the services (next.config): it is linked
 * with `<a>`, and loads itself again when reached by a link inside the app.
 */
export default async function PhotoDownloadRoute() {
  const { db } = await pageContext();
  if (!(await canReadGuests(db))) redirect("/invitati");
  const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (wedding.error) throw wedding.error;
  if (!wedding.data) redirect("/invitati");
  if (!(await hasPhotos(db))) redirect("/invitati");
  const may = await db.rpc("has_permission", {
    p_wedding_id: wedding.data.id,
    p_area: "guests",
    p_action: "write",
  });
  if (may.error) throw may.error;
  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col pb-4">
      <PageHeader title="Scarica tutto" trail={TRAILS["/invitati/foto/scarica"]} />
      {may.data === true ? (
        <DownloadScreen page={await loadDownload(db, wedding.data.id)} />
      ) : (
        <div className="bg-card shadow-card flex flex-col items-start gap-4 rounded-xl p-5 md:p-6">
          <p className="flex items-start gap-3">
            <Lock aria-hidden className="text-primary mt-0.5 size-5 shrink-0" />
            <span>
              Per scaricare tutto serve il permesso di modifica. I file si possono scaricare uno
              alla volta.
            </span>
          </p>
          <Button asChild className="h-12 w-full gap-2 sm:w-auto">
            <a href="/invitati/foto">
              <Images aria-hidden />
              Torna alle foto
            </a>
          </Button>
        </div>
      )}
    </div>
  );
}
