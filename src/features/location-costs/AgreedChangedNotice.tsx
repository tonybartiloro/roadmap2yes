"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MoneyInput } from "@/components/MoneyInput";
import { useWatching } from "@/components/use-watching";
import { useWrites } from "@/components/use-writes";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { AgreedChange } from "@/domain/location-costs";
import { updateItemAgreedAction } from "@/features/budget/actions";
import { formatConflictValue, ITEM_FIELD_LABELS } from "@/features/budget/field-labels";
import type { VersionedResult } from "@/features/budget/types";
import { useConflict } from "@/features/budget/use-conflict";
import { formatCents, formatEuroNb, parseEuroToCents } from "@/lib/money";
import type { HintItem } from "./EstimateChangedHint";

/**
 * The estimate moved after the price was agreed, typically because the number of people changed.
 * The agreed price is the supplier's word, so it never follows by itself: "Aggiorna il concordato"
 * proposes the new figure in a field, "Lascia così" keeps the price and takes the new estimate as
 * the one already looked at.
 */
export function AgreedChangedNotice({
  item,
  change,
  partnerName,
  readOnly = false,
}: {
  item: HintItem;
  change: AgreedChange;
  partnerName: string;
  /** Who may not write reads the notice, without the commands. */
  readOnly?: boolean;
}) {
  const router = useRouter();
  const { ask } = useWrites();
  const watching = useWatching();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);

  const conflict = useConflict({
    labels: ITEM_FIELD_LABELS,
    formatValue: formatConflictValue,
    partnerName,
    onResolved: done,
    onCancel: () => router.refresh(),
  });

  function done(result: VersionedResult) {
    if (result.ok) {
      toast("Voce aggiornata.");
      router.refresh();
      return;
    }
    if (!watching()) return;
    toast.error(
      result.code === "forbidden"
        ? `Non puoi modificare il budget: chiedi a ${partnerName}.`
        : result.message,
    );
    if (["not_agreed", "not_found"].includes(result.code)) router.refresh();
  }

  /** `agreedCents` null = the price stays. */
  async function save(agreedCents: number | null) {
    const send = (version: number): Promise<VersionedResult> =>
      ask(
        `il prezzo concordato di «${item.description}»`,
        () =>
          updateItemAgreedAction({
            itemId: item.id,
            version,
            plannedCents: change.estimateCents,
            agreedCents,
          }),
        watching,
      );
    setPending(true);
    const result = await send(item.version);
    if (!result.ok && !watching()) return;
    setPending(false);
    setOpen(false);
    const mine = {
      description: item.description,
      status: item.status,
      plannedCents: change.estimateCents,
      agreedCents: agreedCents ?? change.agreedCents,
    };
    if (conflict.handle(result, mine, send, `questo elemento («${item.description}»)`)) return;
    done(result);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    const parsed = text.trim() === "" ? null : parseEuroToCents(text);
    if (!parsed) return setError("Scrivete il nuovo prezzo.");
    if (!parsed.ok) return setError(parsed.message);
    void save(parsed.cents);
  }

  const now = formatEuroNb(change.estimateCents);
  const before = formatEuroNb(change.beforeCents);
  const agreed = formatEuroNb(change.agreedCents);

  return (
    <>
      <div
        role="status"
        data-testid="agreed-changed"
        className="border-border border-l-warning flex flex-col items-start gap-2 rounded-md border border-l-4 p-3"
      >
        <p className="break-words tabular-nums">
          La stima è cambiata dopo l&apos;accordo: ora {now}, prima {before}. Il prezzo concordato è{" "}
          {agreed}: se pagate a persona, va aggiornato.
        </p>
        {readOnly ? null : (
          <div className="flex flex-wrap gap-2">
            <Button
              ref={opener}
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => {
                setText(formatCents(change.suggestedCents));
                setError(null);
                setOpen(true);
              }}
            >
              Aggiorna il concordato
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => void save(null)}
            >
              Lascia così
            </Button>
          </div>
        )}
      </div>
      <Dialog
        open={open && !readOnly}
        onOpenChange={(next) => (pending ? undefined : setOpen(next))}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener.current?.focus();
          }}
        >
          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Aggiorna il concordato</DialogTitle>
              <DialogDescription className="tabular-nums">
                La stima passa da {before} a {now}. Abbiamo applicato la stessa differenza al prezzo
                concordato di {agreed}: se il fornitore vi ha detto un&apos;altra cifra, scrivetela.
              </DialogDescription>
            </DialogHeader>
            <MoneyInput
              label="Nuovo prezzo concordato"
              value={text}
              onValueChange={(next) => {
                setText(next);
                setError(null);
              }}
              hint="Acconto e saldo già scritti non cambiano: controllate il saldo."
              {...(error ? { error } : {})}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => setOpen(false)}
              >
                Annulla
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Un attimo…" : "Aggiorna"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {conflict.dialog}
    </>
  );
}
