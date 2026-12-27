"use client";

import { ErrorState } from "@/components/ErrorState";
import { PageHeader } from "@/components/PageHeader";
import { TRAILS } from "@/components/trails";
import { classifyDbError } from "@/lib/supabase/errors";

/** Inline error of the payments page, with "Riprova"; an outage goes to the root boundary. */
export default function PaymentsError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  if (classifyDbError(error)) throw error;
  return (
    <div>
      <PageHeader title="Pagamenti" trail={TRAILS["/budget/pagamenti"]} help="/budget" />
      <ErrorState
        title="Non riesco a mostrarti i pagamenti"
        description="Quello che avevi salvato non è andato perso. Riprova."
        onRetry={retry}
      />
    </div>
  );
}
