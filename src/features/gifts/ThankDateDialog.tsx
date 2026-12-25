"use client";

import { useState } from "react";
import { DateField } from "@/components/DateField";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { GiftReceived } from "@/domain/gifts";
import { thankedValid } from "@/domain/gifts";
import type { PlainDate } from "@/lib/dates/plain-date";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";

const INVALID = "Scrivi una data che non sia nel futuro né prima del regalo.";

/**
 * "Cambia data" of a thanked gift (AC8): not before the gift date, not in the future. `onSave`
 * returns the error text to show under the field, or null when it saved (the caller closes).
 */
export function ThankDateDialog({
  received,
  today,
  onSave,
  onClose,
}: {
  received: GiftReceived;
  today: PlainDate;
  onSave: (date: PlainDate) => Promise<string | null>;
  onClose: () => void;
}) {
  const [value, setValue] = useState<PlainDate | "">(received.thankedOn ?? today);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const returnFocus = useFocusReturn(true, [`Altre azioni: ${received.giver}`]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (value === "" || !thankedValid(value, received.receivedOn, today)) {
      setError(INVALID);
      return;
    }
    setPending(true);
    try {
      const failure = await onSave(value);
      if (failure) setError(failure);
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => (!next && !pending ? onClose() : undefined)}>
      <DialogContent onCloseAutoFocus={returnFocus}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Cambia la data del ringraziamento</DialogTitle>
            <DialogDescription>
              {received.giver}: non prima del regalo, non nel futuro.
            </DialogDescription>
          </DialogHeader>
          <DateField
            label="Ringraziato il"
            value={value}
            min={received.receivedOn}
            max={today}
            onChange={(next) => {
              setValue(next);
              setError(null);
            }}
            {...(error ? { error } : {})}
          />
          <DialogFooter>
            <Button type="submit" disabled={pending} aria-busy={pending}>
              {pending ? "Salvo…" : "Salva"}
            </Button>
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
              Annulla
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
