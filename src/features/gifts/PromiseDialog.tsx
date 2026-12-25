"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { MAX_PERSON, type GiftItem } from "@/domain/gifts";
import { useConflict } from "@/features/budget/use-conflict";
import { Field } from "@/features/decisions/form-bits";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";
import { setPromisedAction } from "./actions";
import { formatGiftConflictValue, ITEM_FIELD_LABELS, promiseValue } from "./field-labels";
import type { GiftsVersionedResult } from "./types";
import { conflictSubject, LOST, write } from "./write";

/**
 * "Segna promesso": a small dialog with "Da chi" (optional, DES-10). A conflict opens the existing
 * conflict dialog; a gone row asks the screen to reload.
 */
export function PromiseDialog({
  item,
  onClose,
  partnerName,
  onStale,
}: {
  /** The Regalo to promise; `null` = closed. */
  item: GiftItem | null;
  onClose: () => void;
  partnerName: string;
  onStale: () => void;
}) {
  // The "Segna promesso" button is gone when this closes: the focus goes to the row's "Altre azioni".
  const returnFocus = useFocusReturn(item !== null, item ? [`Altre azioni: ${item.name}`] : []);
  return (
    <Dialog open={item !== null} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent onCloseAutoFocus={returnFocus}>
        {item ? (
          <PromiseForm
            key={item.id}
            item={item}
            onClose={onClose}
            partnerName={partnerName}
            onStale={onStale}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function PromiseForm({
  item,
  onClose,
  partnerName,
  onStale,
}: {
  item: GiftItem;
  onClose: () => void;
  partnerName: string;
  onStale: () => void;
}) {
  const [by, setBy] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);

  function finish(result: GiftsVersionedResult) {
    if (result.ok) {
      toast("Segnato come promesso.");
      onClose();
    } else if ("field" in result && result.field === "promisedBy") {
      setError(result.message);
    } else {
      if (result.code === LOST) toast.error(result.message);
      else toast.error(result.message, { description: `«${item.name}»` });
      // gone, or reserved by a guest in the meantime: close and read the list again
      if (result.code === "not_found" || result.code === "item_reserved") {
        onClose();
        onStale();
      }
    }
  }

  const conflict = useConflict({
    labels: ITEM_FIELD_LABELS,
    formatValue: (field, value) => formatGiftConflictValue(field, value),
    partnerName,
    onResolved: finish,
    onCancel: () => {
      onClose();
      onStale();
    },
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    const text = by.trim();
    if (text.length > MAX_PERSON) {
      setError(`Il nome può avere al massimo ${MAX_PERSON} caratteri.`);
      return;
    }
    const send = (version: number) =>
      write(
        `la promessa su «${item.name}»`,
        () =>
          setPromisedAction({
            id: item.id,
            version,
            promised: true,
            promisedBy: text === "" ? null : text,
          }),
        onStale,
      );
    setPending(true);
    let result;
    try {
      result = await send(item.version);
    } finally {
      setPending(false);
    }
    const mine = {
      name: item.name,
      promise: promiseValue(true, text === "" ? null : text),
    };
    if (conflict.handle(result, mine, send, conflictSubject(item.name))) return;
    finish(result);
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Segna promesso</DialogTitle>
        <DialogDescription>{item.name}</DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Field label="Da chi (facoltativo)" error={error}>
          {(control) => (
            <Input
              {...control}
              value={by}
              maxLength={MAX_PERSON + 20}
              autoComplete="off"
              onChange={(event) => setBy(event.target.value)}
            />
          )}
        </Field>
        <DialogFooter>
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {pending ? "Salvo…" : "Segna promesso"}
          </Button>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
            Annulla
          </Button>
        </DialogFooter>
      </form>
      {conflict.dialog}
    </>
  );
}
