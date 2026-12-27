"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { MoneyInput } from "@/components/MoneyInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  isHttpUrl,
  MAX_NAME,
  MAX_NOTES,
  MAX_URL,
  parseItemAmount,
  type GiftItem,
  type ItemKind,
} from "@/domain/gifts";
import { useConflict } from "@/features/budget/use-conflict";
import { Field, Textarea } from "@/features/decisions/form-bits";
import { STALE_CODES } from "@/features/guests/data";
import { PanelContent } from "@/features/timeline/PanelContent";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";
import { formatCents } from "@/lib/money";
import { addItemAction, updateItemAction } from "./actions";
import { formatGiftConflictValue, ITEM_FIELD_LABELS, promiseValue } from "./field-labels";
import { MESSAGES } from "./messages";
import type { GiftField, GiftsVersionedResult, ItemValues } from "./types";
import { conflictSubject, write } from "./write";

type FormField = Extract<GiftField, "kind" | "name" | "url" | "amount" | "notes">;
type Errors = Partial<Record<FormField, string>>;

export const KIND_LOCKED =
  "Non puoi cambiare il tipo: ci sono già regali ricevuti per questa voce.";
export const KIND_LOCKED_CHOICES =
  "Il tipo non si cambia: ci sono già delle scelte degli invitati. Toglile prima.";
const KIND_HELP = "Un regalo è un oggetto; una quota raccoglie denaro, come il viaggio di nozze.";

/** Check the form like the server does (same limits from the domain); the database stays the guard. */
function parse(v: {
  kind: string;
  name: string;
  url: string;
  amount: string;
  notes: string;
}): { ok: true; values: ItemValues } | { ok: false; errors: Errors } {
  const errors: Errors = {};
  if (v.kind !== "item" && v.kind !== "fund") errors.kind = "Scegli se è un regalo o una quota.";
  const name = v.name.trim();
  if (name === "") errors.name = "Scrivi il nome del regalo.";
  else if (name.length > MAX_NAME)
    errors.name = `Il nome può avere al massimo ${MAX_NAME} caratteri.`;
  const url = v.url.trim();
  if (url.length > MAX_URL) errors.url = MESSAGES.urlLong;
  else if (url !== "" && !isHttpUrl(url)) errors.url = MESSAGES.url;
  let amountCents: number | null = null;
  if (v.amount.trim() !== "") {
    const parsed = parseItemAmount(v.amount);
    if (parsed.ok) amountCents = parsed.cents;
    else errors.amount = "Scrivi un importo valido, come 95,50.";
  }
  const notes = v.notes.trim();
  if (notes.length > MAX_NOTES)
    errors.notes = `Le note possono avere al massimo ${MAX_NOTES} caratteri.`;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      kind: v.kind as ItemKind,
      name,
      url: url === "" ? null : url,
      amountCents,
      notes: notes === "" ? null : notes,
    },
  };
}

/**
 * Add or edit a list entry (AC3): type (none preselected), name, link, price or goal, notes. When the
 * item has live received gifts the type is disabled WITH its reason (DES-11). Editing is versioned:
 * a conflict opens the existing dialog (AC11). Mount with `key` so the fields start from the item.
 */
export function ItemSheet({
  open,
  onOpenChange,
  item,
  kindLocked,
  kindLockReason = KIND_LOCKED,
  partnerName,
  onStale,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** `null` to add. */
  item: GiftItem | null;
  /** The item has live received gifts: the type cannot change. */
  kindLocked: boolean;
  /** Why it is locked: received gifts (default) or the guests' choices. */
  kindLockReason?: string;
  partnerName: string;
  onStale: () => void;
  /** After a save, once the sheet is closed: the id (to move the focus to its row), and whether it is new. */
  onSaved: (itemId: string, created: boolean) => void;
}) {
  const [kind, setKind] = useState<string>(item?.kind ?? "");
  const [name, setName] = useState(item?.name ?? "");
  const [url, setUrl] = useState(item?.url ?? "");
  const [amount, setAmount] = useState(
    item?.amountCents != null ? formatCents(item.amountCents) : "",
  );
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const saved = useRef<{ id: string; created: boolean } | null>(null);
  const returnFocus = useFocusReturn(open, item ? [`Altre azioni: ${item.name}`] : []);

  /** Saved: the screen moves the focus to the row once the sheet is gone; else back to the opener. */
  function onCloseAutoFocus(event: Event) {
    const done = saved.current;
    saved.current = null;
    if (!done) return returnFocus(event);
    event.preventDefault();
    onSaved(done.id, done.created);
  }

  // Focus on the first invalid field (WCAG 3.3.1).
  useEffect(() => {
    if (Object.keys(errors).length === 0) return;
    // The first invalid control; for the type, its first radio (the group itself cannot take focus).
    const first = errors.kind
      ? form.current?.querySelector<HTMLElement>("#kind-item")
      : form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    first?.focus();
  }, [errors]);

  function finish(result: GiftsVersionedResult) {
    if (result.ok && item) {
      toast("Voce salvata.");
      saved.current = { id: item.id, created: false };
      onOpenChange(false);
    } else if (!result.ok && "field" in result && result.field && result.field !== "itemId") {
      setErrors({ [result.field as FormField]: result.message });
    } else if (!result.ok) {
      if (STALE_CODES.has(result.code)) {
        // The row is gone: the message stays as a toast, the sheet closes and the page reloads.
        toast.error(result.message, { description: `«${item?.name ?? name}»` });
        onOpenChange(false);
        onStale();
      } else setFormError(result.message);
    }
  }

  const conflict = useConflict({
    labels: ITEM_FIELD_LABELS,
    formatValue: (field, value) => formatGiftConflictValue(field, value),
    partnerName,
    onResolved: finish,
    onCancel: () => {
      onOpenChange(false);
      onStale();
    },
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    const parsed = parse({ kind, name, url, amount, notes });
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    setErrors({});
    const { values } = parsed;

    if (!item) {
      setPending(true);
      let added;
      try {
        added = await write(`la voce «${values.name}»`, () => addItemAction(values), onStale);
      } finally {
        setPending(false);
      }
      if (!added.ok) {
        if ("field" in added && added.field && added.field !== "itemId") {
          setErrors({ [added.field as FormField]: added.message });
        } else setFormError(added.message);
        return;
      }
      toast("Voce aggiunta.");
      saved.current = { id: added.data.itemId, created: true };
      onOpenChange(false);
      return;
    }

    const same =
      item.kind === values.kind &&
      item.name === values.name &&
      item.url === values.url &&
      item.amountCents === values.amountCents &&
      item.notes === values.notes;
    if (same) {
      onOpenChange(false);
      return;
    }
    const send = (version: number) =>
      write(
        `la voce «${values.name}»`,
        () => updateItemAction({ id: item.id, version, ...values }),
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
      ...values,
      promise: promiseValue(item.promised, item.promisedBy),
    };
    if (conflict.handle(result, mine, send, conflictSubject(item.name))) return;
    finish(result);
  }

  const amountLabel =
    kind === "fund" ? "Obiettivo" : kind === "item" ? "Prezzo indicativo" : "Prezzo o obiettivo";
  const amountHint =
    kind === "fund"
      ? "Lascia vuoto se non c'è un obiettivo."
      : "Se non lo sai ancora, lascia vuoto.";
  const kindMessage = errors.kind ?? (kindLocked ? kindLockReason : undefined);

  return (
    <>
      <Sheet open={open} onOpenChange={(next) => (pending ? undefined : onOpenChange(next))}>
        <PanelContent className="max-h-[92dvh] overflow-y-auto" onCloseAutoFocus={onCloseAutoFocus}>
          <SheetHeader>
            <SheetTitle>{item ? "Modifica la voce" : "Nuova voce"}</SheetTitle>
            <SheetDescription>{KIND_HELP}</SheetDescription>
          </SheetHeader>

          <form
            ref={form}
            onSubmit={submit}
            noValidate
            aria-busy={pending}
            className="flex flex-col gap-4"
          >
            <fieldset className="flex flex-col gap-2" disabled={kindLocked}>
              <legend className="text-base leading-6 font-semibold">Tipo</legend>
              <RadioGroup
                value={kind}
                onValueChange={setKind}
                aria-invalid={errors.kind ? true : undefined}
                aria-describedby={kindMessage ? "item-kind-message" : undefined}
              >
                {(["item", "fund"] as const).map((k) => (
                  <div key={k} className="flex min-h-11 items-center gap-2">
                    <RadioGroupItem value={k} id={`kind-${k}`} disabled={kindLocked} />
                    <Label htmlFor={`kind-${k}`}>{k === "item" ? "Regalo" : "Quota"}</Label>
                  </div>
                ))}
              </RadioGroup>
              {kindMessage ? (
                <p
                  id="item-kind-message"
                  className={
                    errors.kind ? "text-destructive text-sm" : "text-muted-foreground text-sm"
                  }
                >
                  {kindMessage}
                </p>
              ) : null}
            </fieldset>

            <Field label="Nome" error={errors.name}>
              {(control) => (
                <Input
                  {...control}
                  value={name}
                  maxLength={MAX_NAME + 20}
                  required
                  aria-required="true"
                  onChange={(event) => setName(event.target.value)}
                />
              )}
            </Field>

            <Field label="Link (facoltativo)" error={errors.url}>
              {(control) => (
                <Input
                  {...control}
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                />
              )}
            </Field>

            <MoneyInput
              label={amountLabel}
              value={amount}
              onValueChange={(text) => setAmount(text)}
              hint={amountHint}
              {...(errors.amount ? { error: errors.amount } : {})}
            />

            <Field label="Note (facoltative)" error={errors.notes}>
              {(control) => (
                <Textarea
                  {...control}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                />
              )}
            </Field>

            {formError ? (
              <p role="alert" className="text-destructive text-base">
                {formError}
              </p>
            ) : null}

            <SheetFooter>
              <Button type="submit" disabled={pending} aria-busy={pending}>
                {pending ? "Salvo…" : item ? "Salva" : "Aggiungi"}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => onOpenChange(false)}
              >
                Annulla
              </Button>
            </SheetFooter>
          </form>
        </PanelContent>
      </Sheet>
      {conflict.dialog}
    </>
  );
}
