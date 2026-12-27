import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { canReadGuests } from "@/features/guests/data";
import { pageContext } from "@/features/guests/server";
import { previewAnswer, previewGift } from "@/features/page/preview/actions";
import { loadPreview, NOWHERE, type PreviewOptions } from "@/features/page/preview/data";
import { NoSend } from "@/features/page/preview/NoSend";
import { PreviewBand } from "@/features/page/preview/PreviewBand";
import { PageLoadFailure } from "@/features/page/couple/PageScreen";
import { GuestPageView } from "@/features/rsvp/public/GuestPageView";
import { getNow } from "@/lib/clock";

export const metadata: Metadata = {
  title: "Anteprima della pagina",
  robots: { index: false, follow: false },
};

/**
 * "Guardala come un ospite" (FEAT-2026-039): the guest page itself, outside the app's frame, for who is
 * signed in and reads the guests. No token, no form that sends.
 */
export default async function GuestPreviewRoute({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { db } = await pageContext();
  if (!(await canReadGuests(db))) redirect("/invitati");
  const query = await searchParams;
  const options: PreviewOptions = {
    view: query["come"] === "party" ? "party" : "tutto",
    answered: query["risposta"] === "si",
    showOff: query["spente"] === "1",
  };
  const now = await getNow();
  const load = await loadPreview(db, options, now);
  // a database without the wedding page: the couple's page says so
  if (load.status === "off") redirect("/invitati/pagina");
  if (load.status === "error") return <PageLoadFailure />;
  return (
    <>
      <PreviewBand options={options} {...load} />
      {/* a new family for every choice of the band: nothing of the one before stays on screen */}
      <NoSend key={`${options.view}-${options.answered}-${options.showOff}`}>
        {await GuestPageView({
          page: load.page,
          programme: load.programme,
          photos: load.photos,
          info: load.info,
          links: {
            image: (slot, size, stamp) => `/api/pagina/immagine/${slot}-${size}-${stamp}`,
            calendar: () => NOWHERE,
          },
          invito: undefined,
          esito: null,
          now,
          answer: previewAnswer,
          gift: previewGift,
        })}
      </NoSend>
    </>
  );
}
