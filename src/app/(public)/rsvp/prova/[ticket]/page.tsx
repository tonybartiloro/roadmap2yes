import type { Metadata } from "next";
import { connection } from "next/server";
import { answerTest } from "@/features/invites/test/answer-action";
import { testLive } from "@/features/invites/test/live";
import { testPageData } from "@/features/invites/test/page-data";
import { readPageTicket } from "@/features/invites/test/ticket";
import { previewGift } from "@/features/page/preview/actions";
import { NoSend } from "@/features/page/preview/NoSend";
import { GuestPageView } from "@/features/rsvp/public/GuestPageView";
import { LinkUnavailable } from "@/features/rsvp/public/LinkUnavailable";
import { someoneComes } from "@/features/rsvp/public/programme";
import { RsvpShell } from "@/features/rsvp/public/RsvpShell";
import type { RsvpFormState } from "@/features/rsvp/public/state";
import { getNow } from "@/lib/clock";
import styles from "./test-page.module.css";

/** Static, like the real page: never a name in the tab or in the preview of a chat. */
export const metadata: Metadata = {
  title: { absolute: "Prova · Conferma la tua presenza" },
  description: "Ci vuole un minuto",
  robots: { index: false, follow: false },
  openGraph: { title: "Prova · Conferma la tua presenza", description: "Ci vuole un minuto" },
};

/**
 * The test page of "Manda una prova" (FEAT-2026-030): the guest page of the encrypted ticket in the address. What
 * a guest sees of the wedding today (FEAT-2026-039) is read by `testLive`, read-only; nothing is ever written. The
 * proxy answers the neutral 404 for an altered ticket and sets the theme; the neutral view below is for when it
 * did not run.
 */
export default async function TestRsvpPage({ params }: { params: Promise<{ ticket: string }> }) {
  await connection();
  const { ticket } = await params;
  const now = await getNow();
  const read = readPageTicket(ticket, now);
  if (!read.ok) {
    return (
      <RsvpShell>
        {read.why === "expired" ? (
          <div className="flex flex-col gap-3">
            <h1 className="font-heading text-[28px] leading-9">Questa prova è scaduta</h1>
            <p>Il link di una prova vale 72 ore. Per rivederla mandatene un&apos;altra.</p>
          </div>
        ) : (
          <LinkUnavailable />
        )}
      </RsvpShell>
    );
  }

  const live = await testLive(ticket, read.data, now);
  // The answer reaches no database: today's deadline and the programme of who says yes are handed to it here
  // (encrypted by Next).
  const programme = live?.programme ?? null;
  const deadline = live?.page.deadline ?? null;
  async function answerWithDay(
    previous: RsvpFormState,
    formData: FormData,
  ): Promise<RsvpFormState> {
    "use server";
    const state = await answerTest(ticket, previous, formData, { deadline });
    return state.status === "saved"
      ? { ...state, programme: someoneComes(state.people) ? programme : null }
      : state;
  }

  return (
    <div className={styles.page}>
      <p
        role="note"
        data-testid="test-band"
        className={`${styles.band} bg-primary text-primary-foreground text-sm leading-5 font-semibold`}
      >
        È una prova: le risposte non vengono salvate.
      </p>
      <NoSend only="#lista-nozze" message="È una prova: non viene salvato nulla.">
        {await GuestPageView({
          page: live?.page ?? testPageData(read.data, now),
          info: live?.info ?? null,
          links: live?.links ?? null,
          photos: live?.photos ?? null,
          invito: undefined,
          esito: null,
          now,
          answer: live ? answerWithDay : answerTest.bind(null, ticket),
          gift: live?.page.gifts ? previewGift : null,
          savedTitle: "Prova: non ho salvato nulla",
          testLink: true,
        })}
      </NoSend>
    </div>
  );
}
