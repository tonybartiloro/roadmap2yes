"use client";

import { ErrorState } from "@/components/ErrorState";
import { classifyDbError } from "@/lib/supabase/errors";

/** Inline error of Fornitori with "Riprova"; a service outage goes to the root boundary. */
export default function SuppliersError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  if (classifyDbError(error)) throw error;
  return (
    <ErrorState
      title="Non riesco a mostrarti i fornitori"
      description="Quello che avevi salvato non è andato perso. Riprova."
      onRetry={retry}
    />
  );
}
