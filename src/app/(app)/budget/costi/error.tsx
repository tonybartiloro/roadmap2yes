"use client";

import { ErrorState } from "@/components/ErrorState";
import { PageHeader } from "@/components/PageHeader";
import { TRAILS } from "@/components/trails";
import { classifyDbError } from "@/lib/supabase/errors";

/**
 * Inline error of the costs page, inside the app shell, with "Riprova". A service outage is handed
 * to the root boundary, which shows the "L'app è in pausa" / "non raggiungibile" page.
 */
export default function OtherCostsError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  if (classifyDbError(error)) throw error;
  return (
    <div>
      <PageHeader title="Costi stimati" trail={TRAILS["/budget/costi"]} help="/budget" />
      <ErrorState
        title="Non riesco a mostrarti i costi stimati"
        description="Quello che avevi salvato non è andato perso. Riprova."
        onRetry={retry}
      />
    </div>
  );
}
