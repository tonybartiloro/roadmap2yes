import type { Metadata } from "next";
import { connection } from "next/server";
import { MailX } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { loadPreferences } from "@/features/notifications/data";
import { PreferenceSwitches } from "@/features/notifications/PreferenceSwitches";
import { pageContext } from "@/features/notifications/server";
import { emailNotOff } from "@/components/email-status";
import { loadEmailState } from "@/lib/email";
import { OptionPage } from "../OptionPage";

export const metadata: Metadata = { title: "Promemoria email" };

/**
 * Altro > Promemoria (AC52, AC59). Two switches, for this person only. With email off no email is
 * ever sent, so the switches are replaced by an explanation (and nothing is read from the database).
 */
export default async function PromemoriaPage() {
  // The email state comes from the runtime (environment and database): never frozen at build time.
  // `unknown` (database slow) keeps the switches: only a real `off` hides them.
  await connection();
  const emailEnabled = emailNotOff(await loadEmailState());
  return (
    <OptionPage title="Promemoria email">
      {emailEnabled ? <Switches /> : <EmailOffExplanation />}
    </OptionPage>
  );
}

async function Switches() {
  const { db, userId } = await pageContext();
  const preferences = await loadPreferences(db, userId);
  return <PreferenceSwitches initial={preferences} />;
}

function EmailOffExplanation() {
  return (
    <Alert data-testid="email-off-explanation">
      <MailX aria-hidden className="size-5" />
      <AlertTitle>Le email sono spente</AlertTitle>
      <AlertDescription>
        <p>
          Per ora l&apos;app non manda nessuna email: i promemoria li trovi solo qui, nel Percorso e
          nella Home. Quando le email si accenderanno potrai scegliere da qui quali ricevere.
        </p>
      </AlertDescription>
    </Alert>
  );
}
