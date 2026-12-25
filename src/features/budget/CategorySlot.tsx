"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { EmptyState } from "@/components/EmptyState";
import { Skeleton } from "@/components/Skeleton";
import { Button } from "@/components/ui/button";
import { useSteadyWide } from "@/components/use-steady-wide";
import { CategoryDetail } from "./CategoryDetail";
import { CategorySheet } from "./CategorySheet";
import { useMoney } from "./MoneyShell";

/**
 * The category column. `id` is the one of `/budget/[id]`; `null` on `/budget`, where only a
 * computer shows one (the chosen one).
 */
export function CategorySlot({ id }: { id: string | null }) {
  const { snapshot, today, canWrite, selectedId } = useMoney();
  const wide = useSteadyWide();
  const router = useRouter();
  const [adding, setAdding] = useState(false);

  if (id === null && !wide) return <Skeleton className="h-96 w-full" />;
  const shown = id ?? selectedId;
  if (shown === null) {
    return (
      <>
        <EmptyState
          title="Nessuna categoria: aggiungi la prima."
          action={
            canWrite ? (
              <Button type="button" variant="outline" onClick={() => setAdding(true)}>
                Aggiungi categoria
              </Button>
            ) : null
          }
        />
        {adding ? (
          <CategorySheet
            open
            onOpenChange={setAdding}
            category={null}
            partnerName={snapshot.partnerName}
            onStale={() => router.refresh()}
          />
        ) : null}
      </>
    );
  }
  return (
    <CategoryDetail
      key={shown}
      snapshot={snapshot}
      categoryId={shown}
      today={today}
      canWrite={canWrite}
      wide={wide}
    />
  );
}
