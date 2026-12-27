"use client";

import { ErrorState } from "@/components/ErrorState";
import { PageHeader } from "@/components/PageHeader";
import { TRAILS } from "@/components/trails";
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
    <div className="flex flex-col">
      <PageHeader
        title="La pagina del matrimonio"
        trail={TRAILS["/invitati/pagina"]}
        help="/invitati/pagina"
      />
      <ErrorState
        title="Non riesco a caricare la pagina"
        description="Quello che avevate salvato non è andato perso. Riprovate."
        onRetry={retry}
      />
    </div>
  );
}
