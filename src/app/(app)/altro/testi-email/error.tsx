"use client";

import { ErrorState } from "@/components/ErrorState";
import { classifyDbError } from "@/lib/supabase/errors";

/** Inline error of Testi delle email. A service outage goes to the root boundary. */
export default function EmailTextsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  if (classifyDbError(error)) throw error;
  return (
    <ErrorState
      title="Non riesco a mostrarti i testi delle email"
      description="Quello che hai scritto non è andato perso. Riprova."
      onRetry={reset}
    />
  );
}
