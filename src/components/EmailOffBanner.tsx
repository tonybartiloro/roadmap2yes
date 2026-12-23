"use client";

import { createContext, useContext, type ReactNode } from "react";
import Link from "next/link";
import { MailX } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

type EmailStatus = { enabled: boolean; fault: boolean };

const EmailStatusContext = createContext<EmailStatus | null>(null);

/**
 * The `(app)` layout computes "are emails on?" on the server (`loadEmailState()`, never a
 * `NEXT_PUBLIC_` variable) and provides it here; pages only render `<EmailOffBanner />`.
 * `emailEnabled` is false only when the service is really off: an unknown state (database slow or
 * down) is never shown as "off". `emailFault`: the service is set up but does not send (the provider
 * refuses the credentials, or the saved secret cannot be read).
 */
export function EmailStatusProvider({
  emailEnabled,
  emailFault = false,
  children,
}: {
  emailEnabled: boolean;
  emailFault?: boolean;
  children: ReactNode;
}) {
  return (
    <EmailStatusContext.Provider value={{ enabled: emailEnabled, fault: emailFault }}>
      {children}
    </EmailStatusContext.Provider>
  );
}

/** Persistent, discreet notice on Home and Percorso when the app sends no email. */
export function EmailOffBanner({
  emailEnabled,
  emailFault,
}: {
  emailEnabled?: boolean;
  emailFault?: boolean;
}) {
  const fromContext = useContext(EmailStatusContext);
  const fault = emailFault ?? fromContext?.fault ?? false;
  const enabled = emailEnabled ?? fromContext?.enabled ?? true;
  if (fault) {
    return (
      <Alert variant="warning" role="status" data-slot="email-fault-banner" className="text-sm">
        <MailX aria-hidden className="size-5" />
        <AlertDescription>
          Le email non partono.{" "}
          <Link href="/altro/servizio-email" className="font-medium underline underline-offset-2">
            Controlla
          </Link>
        </AlertDescription>
      </Alert>
    );
  }
  if (enabled) return null;
  return (
    <Alert variant="default" role="status" data-slot="email-off-banner" className="text-sm">
      <MailX aria-hidden className="size-5" />
      <AlertDescription>
        Le email sono spente: i promemoria li trovi solo qui nell&apos;app.
      </AlertDescription>
    </Alert>
  );
}
