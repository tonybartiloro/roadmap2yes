"use client";

import { ErrorState } from "@/components/ErrorState";
import { PageHeader } from "@/components/PageHeader";
import { classifyDbError } from "@/lib/supabase/errors";

/** Inline error of the payments page, with "Riprova"; an outage goes to the root boundary. */
export default function PaymentsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  if (classifyDbError(error)) throw error;
  return (
    <div>
      <PageHeader title="Pagamenti" back={{ href: "/budget", label: "Soldi" }} help="/budget" />
      <ErrorState
        title="Non riesco a mostrarti i pagamenti"
        description="Quello che avevi salvato non è andato perso. Riprova."
        onRetry={reset}
      />
    </div>
  );
}
