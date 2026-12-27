"use client";

import { ErrorState } from "@/components/ErrorState";
import { classifyDbError } from "@/lib/supabase/errors";

/** A failed read, with "Riprova", which reads again (`reset` would only draw again). A service outage goes to the root boundary. */
export default function CateringError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  if (classifyDbError(error)) throw error;
  return (
    <ErrorState
      title="Non riesco a preparare il foglio"
      description="Quello che avevate salvato non è andato perso. Riprovate."
      onRetry={retry}
    />
  );
}
