import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { loadEmailTexts, type Db } from "@/features/email-texts/data";
import { EmailTextsList } from "@/features/email-texts/EmailTextsList";
import { INVITE_ONLY_COPY, LIST_COPY } from "@/features/email-texts/copy";
import { emailNotOff } from "@/components/email-status";
import { loadEmailState } from "@/lib/email";
import { createClient } from "@/lib/supabase/server";
import { OPTION_CARD } from "@/features/settings/card";
import { OptionPage } from "../OptionPage";

export const metadata: Metadata = { title: LIST_COPY.title };

/**
 * Opzioni > Testi delle email: the six emails the app sends, in two groups. Without the permission the page itself
 * says "Questo spazio è su invito" (no redirect, like the gift list). A service outage goes to the root boundary.
 */
export default async function EmailTextsPage() {
  // Per-user data and the email flag from the runtime environment: never prerendered.
  await connection();
  const db = (await createClient()) as unknown as Db;
  const { data } = await db.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/accesso");
  const snapshot = await loadEmailTexts(db, userId);

  if (!snapshot.allowed) {
    return (
      <OptionPage title={INVITE_ONLY_COPY.title}>
        <p
          className={`${OPTION_CARD} text-muted-foreground text-lg`}
          data-testid={INVITE_ONLY_COPY.testId}
        >
          {INVITE_ONLY_COPY.body}
        </p>
      </OptionPage>
    );
  }
  return (
    <OptionPage title={LIST_COPY.title}>
      <EmailTextsList snapshot={snapshot} emailEnabled={emailNotOff(await loadEmailState())} />
    </OptionPage>
  );
}
