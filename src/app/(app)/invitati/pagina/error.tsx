"use client";

import { ErrorState } from "@/components/ErrorState";
import { classifyDbError } from "@/lib/supabase/errors";

/** Unexpected failure inside the app shell, with "Riprova". A service outage goes to the root boundary. */
export default function WeddingPageError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  if (classifyDbError(error)) throw error;
  return (
    <ErrorState
      title="Non riesco a caricare la pagina"
      description="Quello che avevate salvato non è andato perso. Riprovate."
      onRetry={retry}
    />
  );
}
