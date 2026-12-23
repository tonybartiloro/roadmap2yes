"use client";

import { Button } from "@/components/ui/button";
import { hasLongNames } from "./send-invite";

/**
 * Over 12 names, before sending (design 2.5): nothing up to 12. The host keeps its send buttons off until
 * `onSendAnyway`. Without `onSplit` (a person alone, an old database) only "Mandalo lo stesso" is offered.
 */
export function LongNamesNotice({
  count,
  onSplit,
  onSendAnyway,
}: {
  /** Names on the card (`namesCount`). */
  count: number;
  onSplit?: (() => void) | undefined;
  onSendAnyway: () => void;
}) {
  if (!hasLongNames(count)) return null;
  return (
    <div role="note" className="border-border flex flex-col gap-3 rounded-md border p-3 text-base">
      <p>{`Qui ci sono ${count} nomi: nell'invito saranno piccoli.`}</p>
      <div className="flex flex-wrap gap-2">
        {onSplit ? (
          <Button type="button" className="min-h-11" onClick={onSplit}>
            Dividi il gruppo
          </Button>
        ) : null}
        <Button type="button" variant="outline" className="min-h-11" onClick={onSendAnyway}>
          Mandalo lo stesso
        </Button>
      </div>
    </div>
  );
}
