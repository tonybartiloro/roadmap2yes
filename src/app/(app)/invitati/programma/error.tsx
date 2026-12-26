"use client";

import { ErrorState } from "@/components/ErrorState";
import { classifyDbError } from "@/lib/supabase/errors";

/** Unexpected failure inside the app shell, with "Riprova". A service outage goes to the root boundary. */
export default function ProgrammeError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  if (classifyDbError(error)) throw error;
  return (
    <ErrorState
      title="Non riesco a caricare il programma"
      description="Quello che avevate salvato non è andato perso. Riprovate."
      onRetry={reset}
    />
  );
}
