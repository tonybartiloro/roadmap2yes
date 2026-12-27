"use client";

import { ErrorState } from "@/components/ErrorState";
import { classifyDbError } from "@/lib/supabase/errors";

/** A failed read, with "Riprova". A service outage goes to the root boundary. */
export default function CateringError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  if (classifyDbError(error)) throw error;
  return (
    <ErrorState
      title="Non riesco a preparare il foglio"
      description="Quello che avevate salvato non è andato perso. Riprovate."
      onRetry={reset}
    />
  );
}
