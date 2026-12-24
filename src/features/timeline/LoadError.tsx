"use client";

import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { ErrorState } from "@/components/ErrorState";

/** Percorso failed to load: the error card with "Riprova" (design §4). */
export function LoadError() {
  const router = useRouter();
  return (
    <div className="flex flex-col gap-6" data-testid="percorso-error">
      <PageHeader title="Percorso" help="/percorso" className="mb-0 md:mb-0" />
      <ErrorState
        title="Non riesco a caricare il Percorso"
        description="Controlla la connessione e riprova tra un attimo."
        onRetry={() => router.refresh()}
      />
    </div>
  );
}
