"use client";

import { ErrorState } from "@/components/ErrorState";
import { classifyDbError } from "@/lib/supabase/errors";
import { OptionPage } from "../OptionPage";

/** Inline error of Servizio email. A service outage goes to the root boundary. */
export default function EmailServiceError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  if (classifyDbError(error)) throw error;
  return (
    <OptionPage title="Servizio email">
      <ErrorState
        title="Non riesco a leggere il servizio email"
        description="Riprova tra poco. Le email continuano come prima."
        onRetry={reset}
      />
    </OptionPage>
  );
}
