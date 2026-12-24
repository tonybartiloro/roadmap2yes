import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Info } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { GiftsLoadError, loadGifts } from "@/features/gifts/data";
import { guestView } from "@/features/gifts/guest-preview";
import { GuestPreview } from "@/features/gifts/GuestPreview";
import { loadReservations } from "@/features/gifts/reservations";
import type { Db } from "@/features/gifts/types";
import { pageContext } from "@/features/guests/server";

export const metadata: Metadata = { title: "Come la vede un invitato" };

async function loadCouple(db: Db): Promise<[string | null, string | null]> {
  const { data } = await db.from("wedding_partners").select("slot, first_name");
  const name = (slot: string) => data?.find((p) => p.slot === slot)?.first_name?.trim() || null;
  return [name("A"), name("B")];
}

/**
 * "Come la vede un invitato": the guests' gift section with the couple's own data, read only. Reads with
 * the user's client (RLS). Without the list or the permission there is nothing to show: back to /regali,
 * which explains why.
 */
export default async function GuestPreviewRoute() {
  const { db } = await pageContext();
  let data;
  try {
    data = await Promise.all([loadGifts(db), loadReservations(db), loadCouple(db)]);
  } catch (error) {
    if (error instanceof GiftsLoadError && !error.infra) redirect("/regali");
    throw error;
  }
  const [{ items, received }, reservations, couple] = data;
  if (!reservations.ready) redirect("/regali");
  const gifts = guestView(items, received, reservations.rows);
  return (
    <div className="flex max-w-xl min-w-0 flex-col gap-4 pb-12">
      <PageHeader
        title="Come la vede un invitato"
        back={{ href: "/regali", label: "Lista nozze" }}
        className="mb-0 md:mb-0"
      />
      <Alert role="status">
        <Info aria-hidden className="size-5" />
        <AlertDescription className="flex flex-col gap-1">
          {reservations.visible ? null : (
            <p className="font-semibold">Ora la lista è spenta: gli invitati non la vedono.</p>
          )}
          <p>
            È un&apos;anteprima per chi non ha ancora scelto niente. I pulsanti qui non prenotano
            nulla.
          </p>
        </AlertDescription>
      </Alert>
      {gifts ? (
        <GuestPreview couple={couple} gifts={gifts} />
      ) : (
        <p className="text-lg" data-testid="guest-preview-empty">
          Non hai ancora voci: agli invitati la sezione non compare.
        </p>
      )}
    </div>
  );
}
