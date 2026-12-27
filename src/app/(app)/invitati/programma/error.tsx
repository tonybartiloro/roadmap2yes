"use client";

import { ErrorState } from "@/components/ErrorState";
import { ProgrammeHeader } from "@/features/programme/ProgrammeScreen";
import { classifyDbError } from "@/lib/supabase/errors";

/** Unexpected failure inside the app shell, with "Riprova". A service outage goes to the root boundary. */
export default function ProgrammeError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  if (classifyDbError(error)) throw error;
  return (
    <div className="flex flex-col">
      <ProgrammeHeader />
      <ErrorState
        title="Non riesco a caricare il programma"
        description="Quello che avevate salvato non è andato perso. Riprovate."
        onRetry={retry}
      />
    </div>
  );
}
