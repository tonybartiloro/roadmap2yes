"use client";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatEventTime } from "@/features/decisions/model";
import { cn } from "@/lib/utils";
import { AMOUNT, euroList } from "./parts";
import type { VersionView } from "./types";

/** Read-only history of the total (AC33): amount, who, when, and the reason if there is one. */
export function HistorySheet({
  open,
  onOpenChange,
  versions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Newest first. */
  versions: readonly VersionView[];
}) {
  const euro = euroList(versions.map((version) => version.totalCents));
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto md:mx-auto md:max-w-lg">
        <SheetHeader>
          <SheetTitle>Storico del budget</SheetTitle>
          <SheetDescription>
            Ogni cambio del totale resta qui, dal più recente: niente viene sovrascritto.
          </SheetDescription>
        </SheetHeader>

        {versions.length === 0 ? (
          <p className="text-muted-foreground">Non hai ancora impostato un totale.</p>
        ) : (
          <ol className="flex flex-col gap-3" data-testid="budget-history">
            {versions.map((version, index) => (
              <li key={version.id} className="border-border flex gap-3 border-b pb-3">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <p className="text-muted-foreground text-sm">
                    {version.authorName}, {formatEventTime(version.createdAt)}
                  </p>
                  {version.reason ? (
                    <p className="[overflow-wrap:anywhere] whitespace-pre-line">{version.reason}</p>
                  ) : null}
                </div>
                {/* Every amount ends on the same edge. */}
                <p className="flex flex-col items-end">
                  <span className={cn(AMOUNT, "font-semibold")}>{euro(version.totalCents)}</span>
                  {index === 0 ? (
                    <span className="text-muted-foreground text-sm">attuale</span>
                  ) : null}
                </p>
              </li>
            ))}
          </ol>
        )}

        <SheetFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Chiudi
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
