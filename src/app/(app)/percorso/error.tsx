"use client";

import { ErrorState } from "@/components/ErrorState";
import { PageHeader } from "@/components/PageHeader";
import { classifyDbError } from "@/lib/supabase/errors";

/**
 * Inline error of the Percorso, inside the app shell, with "Riprova". A service outage is handed to
 * the root boundary, which shows the "L'app è in pausa" / "non raggiungibile" page.
 */
export default function PercorsoError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  if (classifyDbError(error)) throw error;
  return (
    <div data-testid="percorso-error">
      <PageHeader title="Percorso" help="/percorso" />
      <ErrorState
        title="Non riesco a mostrarti il Percorso"
        description="Quello che avevi salvato non è andato perso. Riprova."
        onRetry={reset}
      />
    </div>
  );
}
