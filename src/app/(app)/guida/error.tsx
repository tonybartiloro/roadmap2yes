"use client";

import { ErrorState } from "@/components/ErrorState";
import { AddressBreadcrumbs } from "@/components/use-trail";

/** Inline error of the Guida (e.g. docs/functional missing from the deploy), with "Riprova". */
export default function GuideError({ retry }: { error: Error; retry: () => void }) {
  return (
    <>
      <AddressBreadcrumbs className="lg:hidden" />
      <ErrorState title="Non riesco a caricare la Guida." onRetry={retry} />
    </>
  );
}
