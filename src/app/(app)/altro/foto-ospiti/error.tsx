"use client";

import { ErrorState } from "@/components/ErrorState";
import { classifyDbError } from "@/lib/supabase/errors";
import { OptionPage } from "../OptionPage";

export default function PhotoOptionsError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  if (classifyDbError(error)) throw error;
  return (
    <OptionPage title="Foto degli ospiti">
      <ErrorState
        title="Non riesco a leggere le impostazioni delle foto"
        description="Riprova tra poco. Gli invitati continuano come prima."
        onRetry={retry}
      />
    </OptionPage>
  );
}
