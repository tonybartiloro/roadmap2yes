"use client";

import { Breadcrumbs } from "@/components/Breadcrumbs";
import { ErrorState } from "@/components/ErrorState";
import { TRAILS } from "@/components/trails";

/** Inline error of the Guida (e.g. docs/functional missing from the deploy), with "Riprova". */
export default function GuideError({ retry }: { error: Error; retry: () => void }) {
  return (
    <>
      <Breadcrumbs trail={TRAILS["/guida/[...pagina]"]} className="lg:hidden" />
      <ErrorState title="Non riesco a caricare la Guida." onRetry={retry} />
    </>
  );
}
