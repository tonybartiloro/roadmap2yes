import type { Metadata } from "next";
import { connection } from "next/server";
import { answerTest } from "@/features/invites/test/answer-action";
import { testPageData } from "@/features/invites/test/page-data";
import { readPageTicket } from "@/features/invites/test/ticket";
import { GuestPageView } from "@/features/rsvp/public/GuestPageView";
import { LinkUnavailable } from "@/features/rsvp/public/LinkUnavailable";
import { RsvpShell } from "@/features/rsvp/public/RsvpShell";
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
 * The test page of "Manda una prova" (FEAT-2026-030): the guest page drawn from the encrypted ticket in the
 * address, with NO database (no Supabase, no `public-rpc`). The proxy answers the neutral 404 for an altered
 * ticket and sets the theme; the neutral view below is for when it did not run.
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

  return (
    <div className={styles.page}>
      <p
        role="note"
        data-testid="test-band"
        className={`${styles.band} bg-primary text-primary-foreground text-sm leading-5 font-semibold`}
      >
        È una prova: le risposte non vengono salvate.
      </p>
      {await GuestPageView({
        page: testPageData(read.data, now),
        invito: undefined,
        esito: null,
        now,
        answer: answerTest.bind(null, ticket),
        gift: null,
        savedTitle: "Prova: non ho salvato nulla",
      })}
    </div>
  );
}
