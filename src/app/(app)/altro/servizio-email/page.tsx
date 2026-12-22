import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { HelpLink } from "@/components/HelpLink";
import { loadServicePage, type Db } from "@/features/email-service/data";
import { EmailServiceView } from "@/features/email-service/EmailServiceView";
import { COPY } from "@/features/email-service/copy";
import { getNow } from "@/lib/clock";
import { loadEmailService } from "@/lib/email/service";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: COPY.title };
/** The test send talks to Gmail or Resend from a server action: up to 60 seconds, like the login. */
export const maxDuration = 60;

/**
 * Opzioni > Servizio email: where the app's emails leave from. Never prerendered (per-user data, live state).
 * The password or key is never read here: the page gets the columns the browser may see.
 */
export default async function EmailServicePage() {
  await connection();
  const db = (await createClient()) as unknown as Db;
  const { data } = await db.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/accesso");
  const email = typeof data?.claims?.email === "string" ? data.claims.email : null;
  const snapshot = await loadServicePage(db, {
    info: await loadEmailService(),
    email,
    now: await getNow(),
  });
  return (
    <div className="flex max-w-xl min-w-0 flex-col gap-6">
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-heading text-[28px] leading-9">{COPY.title}</h1>
        <HelpLink route="/altro/servizio-email" />
      </div>
      <EmailServiceView snapshot={snapshot} />
    </div>
  );
}
