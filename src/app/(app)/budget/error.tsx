"use client";

import { ErrorState } from "@/components/ErrorState";
import { AddressBreadcrumbs } from "@/components/use-trail";
import { classifyDbError } from "@/lib/supabase/errors";

/**
 * Inline error of Budget, inside the app shell, with "Riprova". A service outage is handed to the
 * root boundary, which shows the "L'app è in pausa" / "non raggiungibile" page.
 */
export default function BudgetError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  if (classifyDbError(error)) throw error;
  return (
    <div className="flex flex-col">
      <AddressBreadcrumbs className="mb-3" />
      <ErrorState
        title="Non riesco a mostrarti la pagina Soldi"
        description="Quello che avevi salvato non è andato perso. Riprova."
        onRetry={retry}
      />
    </div>
  );
}
