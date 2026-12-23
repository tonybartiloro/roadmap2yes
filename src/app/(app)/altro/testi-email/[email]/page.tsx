import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft, MailX } from "lucide-react";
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
      <div className="flex max-w-xl flex-col gap-2" data-testid={INVITE_ONLY_COPY.testId}>
        <h1 className="text-2xl leading-8 font-semibold">{INVITE_ONLY_COPY.title}</h1>
        <p className="text-muted-foreground text-lg">{INVITE_ONLY_COPY.body}</p>
      </div>
    );
  }

  const emailEnabled = emailNotOff(await loadEmailState());
  const item = snapshot.items.find((candidate) => candidate.kind === entry.kind);

  return (
    <div className="flex max-w-xl min-w-0 flex-col gap-4">
      <Link
        href="/altro/testi-email"
        className="text-primary inline-flex min-h-11 items-center gap-2 font-semibold underline-offset-4 hover:underline"
      >
        <ArrowLeft aria-hidden className="size-5" />
        {LIST_COPY.backToList}
      </Link>
      <h1 className="font-heading text-[28px] leading-9">{entry.name}</h1>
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
    </div>
  );
}
