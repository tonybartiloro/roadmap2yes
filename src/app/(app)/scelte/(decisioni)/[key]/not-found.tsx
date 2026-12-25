import Link from "next/link";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";

export default function DecisionNotFound() {
  return (
    <EmptyState
      className="lg:col-span-full xl:col-span-1 xl:col-start-2 xl:row-start-2"
      title="Questa scelta non esiste"
      description="Forse il link non è più valido. Torna all'elenco e riparti da lì."
      action={
        <Button asChild>
          <Link href="/scelte">Vai a Data e location</Link>
        </Button>
      }
    />
  );
}
