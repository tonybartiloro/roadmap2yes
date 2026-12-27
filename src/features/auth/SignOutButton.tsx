"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { currentSubscription, forgetAlerts } from "@/features/alerts/subscription";
import { forgetCopy } from "@/features/day/device-copy";
import { clearAllFormDrafts } from "@/lib/hooks/use-form-draft";
import { signOutAction } from "./actions";

/**
 * "Esci" (AC62, Q12). Clears every form draft of this device first (a shared device must never
 * show the previous person's drafts), then ends the session on the server and goes to the login.
 * The phone alerts of this browser go in the same action: its address travels with the form.
 * Used by Altro (T15) and by the account / "su invito" pages.
 */
export function SignOutButton({
  variant = "outline",
  children = "Esci",
  ...props
}: Omit<ComponentProps<typeof Button>, "type" | "onClick" | "formAction">) {
  const [endpoint, setEndpoint] = useState<string | null>(null);
  useEffect(() => {
    void currentSubscription().then((subscription) => setEndpoint(subscription?.endpoint ?? null));
  }, []);
  return (
    <form action={signOutAction}>
      {endpoint ? <input type="hidden" name="push" value={endpoint} /> : null}
      <Button
        type="submit"
        variant={variant}
        data-testid="sign-out"
        {...props}
        onClick={() => {
          clearAllFormDrafts();
          // the copy of the wedding day goes before signing out, with or without network; then the alerts
          void forgetCopy().then(forgetAlerts);
        }}
      >
        {children}
      </Button>
    </form>
  );
}
