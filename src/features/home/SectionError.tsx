"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { RotateCcw } from "lucide-react";
import { ErrorState } from "@/components/ErrorState";

/**
 * One block of the Home failed to load: a calm card with "Riprova", the rest stays visible.
 * `compact` takes the room of a ring.
 */
export function SectionError({ title, compact = false }: { title: string; compact?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const retry = () => startTransition(() => router.refresh());
  if (compact) {
    return (
      <button
        type="button"
        onClick={retry}
        className="bg-card shadow-card focus-visible:ring-ring flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1.5 py-3.5 text-center focus-visible:ring-2 focus-visible:outline-none lg:rounded-xl"
      >
        <RotateCcw aria-hidden className="size-6" />
        <span className="font-semibold">{title}</span>
        <span className="text-muted-foreground text-sm">
          {pending ? "Ci riprovo…" : "Non si legge. Riprova"}
        </span>
      </button>
    );
  }
  return (
    <ErrorState
      title={title}
      description={
        pending
          ? "Ci riprovo…"
          : "Quello che avevi salvato non è andato perso. Riprova tra un attimo."
      }
      onRetry={retry}
    />
  );
}
