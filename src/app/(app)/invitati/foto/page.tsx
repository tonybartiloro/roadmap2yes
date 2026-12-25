import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { canReadGuests } from "@/features/guests/data";
import { pageContext } from "@/features/guests/server";
import { loadPhotos } from "@/features/photos/couple/data";
import { FirstVisit } from "@/features/photos/couple/FirstVisit";
import { readQuery } from "@/features/photos/couple/model";
import { PhotosScreen } from "@/features/photos/couple/PhotosScreen";
import { PhotosHeader } from "@/features/photos/couple/PhotoTabs";
import { getNow } from "@/lib/clock";
import { displayName } from "@/lib/display-name";

export const metadata: Metadata = { title: "Foto degli ospiti" };

/**
 * Invitati > Foto (FEAT-2026-035). A route of its own: it does not load the guests list. The permission is the one
 * of Invitati; without it, or with a database that has no photos yet, the guests page says the rest.
 */
export default async function GuestPhotosRoute({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = readQuery(await searchParams);
  const { db } = await pageContext();
  if (!(await canReadGuests(db))) redirect("/invitati");
  const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (wedding.error) throw wedding.error;
  if (!wedding.data) redirect("/invitati");
  const [may, partners] = await Promise.all([
    db.rpc("has_permission", {
      p_wedding_id: wedding.data.id,
      p_area: "guests",
      p_action: "write",
    }),
    db.from("wedding_partners").select("first_name, label, slot").order("slot"),
  ]);
  const page = await loadPhotos(db, await getNow(), query, may.data === true);
  if (page.kind !== "ok") redirect("/invitati");
  const couple = (partners.data ?? [])
    .map((p) => displayName({ firstName: p.first_name, label: p.label }, ""))
    .filter(Boolean);
  return (
    <div className="flex flex-col gap-4 pb-4" data-testid="photos-screen" data-wide="">
      <PhotosHeader />
      {page.first ? (
        <FirstVisit page={page} couple={couple} />
      ) : (
        <PhotosScreen page={page} query={query} />
      )}
    </div>
  );
}
