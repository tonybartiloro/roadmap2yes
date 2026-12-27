"use client";

import { ErrorState } from "@/components/ErrorState";
import { LIST_COPY } from "@/features/email-texts/copy";
import { classifyDbError } from "@/lib/supabase/errors";
import { OptionPage } from "../OptionPage";

/** Inline error of Testi delle email. A service outage goes to the root boundary. */
export default function EmailTextsError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  if (classifyDbError(error)) throw error;
  return (
    <OptionPage title="Testi delle email">
      <ErrorState
        title={LIST_COPY.errorTitle}
        description={LIST_COPY.errorDescription}
        onRetry={retry}
      />
    </OptionPage>
  );
}
