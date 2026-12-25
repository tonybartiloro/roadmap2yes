import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { MailX } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { EmailTextForm } from "@/features/email-texts/EmailTextForm";
import { SecurityEmailView } from "@/features/email-texts/SecurityEmailView";
import {
  EMAIL_OFF_COPY,
  INVITE_ONLY_COPY,
  LIST_COPY,
  entryOfSlug,
} from "@/features/email-texts/copy";
import { loadEmailTexts, type Db } from "@/features/email-texts/data";
import { emailNotOff } from "@/components/email-status";
import { loadEmailState } from "@/lib/email";
import { createClient } from "@/lib/supabase/server";
import { OPTION_CARD } from "@/features/settings/card";
import { OptionPage } from "../../OptionPage";

export const metadata: Metadata = { title: "Testi delle email" };

/**
 * One email of "Testi delle email" (design 1.3, 1.7, 1.8). Unknown slug: 404. Without `email_texts/read` the page
 * itself says "su invito" (no redirect). The two security emails are preview only: no form.
 */
export default async function EmailTextPage({ params }: { params: Promise<{ email: string }> }) {
  const { email } = await params;
  const entry = entryOfSlug(email);
  if (!entry) notFound();

  // Per-user data and the email flag come from the runtime: never frozen at build time.
  await connection();
  const db = (await createClient()) as unknown as Db;
  const { data } = await db.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/accesso");

  const snapshot = await loadEmailTexts(db, userId);
  if (snapshot.ready && !snapshot.allowed) {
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

  const emailEnabled = emailNotOff(await loadEmailState());
  const item = snapshot.items.find((candidate) => candidate.kind === entry.kind);

  // From 1280 px an editable text has its preview beside it: more room than the other pages.
  return (
    <OptionPage
      title={entry.name}
      back={{ href: "/altro/testi-email", label: LIST_COPY.backToList }}
      {...(entry.kind === "temp_code" || entry.kind === "email_changed"
        ? {}
        : { className: "xl:max-w-[1100px]" })}
    >
      {entry.kind === "temp_code" || entry.kind === "email_changed" ? (
        <>
          {!emailEnabled ? (
            <Alert role="status">
              <MailX aria-hidden className="size-5" />
              <AlertDescription>{EMAIL_OFF_COPY.short}</AlertDescription>
            </Alert>
          ) : null}
          <SecurityEmailView kind={entry.kind} emailEnabled={emailEnabled} />
        </>
      ) : item ? (
        <EmailTextForm
          kind={entry.kind}
          item={item}
          ready={snapshot.ready}
          partnerJoined={snapshot.partnerJoined}
          partnerName={snapshot.partnerName}
          emailEnabled={emailEnabled}
        />
      ) : null}
    </OptionPage>
  );
}
