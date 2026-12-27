"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DateField } from "@/components/DateField";
import { MoneyInput } from "@/components/MoneyInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  currentItemOf,
  eligibleItems,
  MAX_NOTES,
  MAX_PERSON,
  MAX_WHAT,
  notInFuture,
  parseReceivedAmount,
  reservationsFor,
  type GiftItem,
  type GiftReceived,
  type GiftReservation,
} from "@/domain/gifts";
import { Field, NativeSelect, Textarea } from "@/features/decisions/form-bits";
import { useConflict } from "@/features/budget/use-conflict";
import { STALE_CODES } from "@/features/guests/data";
import { PanelContent } from "@/features/timeline/PanelContent";
import type { PlainDate } from "@/lib/dates/plain-date";
import { formatCents } from "@/lib/money";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";
import { addReceivedAction, updateReceivedAction } from "./actions";
import { formatGiftConflictValue, RECEIVED_FIELD_LABELS } from "./field-labels";
import { MESSAGES } from "./messages";
import type { GiftField, GiftsFailure, ReceivedValues } from "./types";
import { conflictSubject, write } from "./write";

const OFF_LIST = "__off";
const ERR = {
  item: "Scegli per quale voce, o «Fuori lista».",
  giver: "Scrivi da chi arriva il regalo.",
  what: "Scrivi cosa avete ricevuto, per esempio «Busta».",
  amount: "Scrivi un importo valido, come 95,50.",
  fundAmount: "Per una quota serve l'importo.",
  notes: `Le note possono avere al massimo ${MAX_NOTES} caratteri.`,
  date: "Scrivi una data che non sia nel futuro.",
};

type Errors = Partial<
  Record<"itemId" | "giver" | "what" | "amount" | "receivedOn" | "notes", string>
>;

export interface ReceivedSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The entry being edited, or null for a new one. */
  editing?: GiftReceived | null;
  /** New entry: the item already chosen (from "Segna ricevuto" on the Lista). */
  initialItemId?: string | null;
  items: readonly GiftItem[];
  received: readonly GiftReceived[];
  /** The guests' choices (live items): a reserved Regalo proposes its recipient as "Da chi". */
  reservations?: readonly GiftReservation[];
  /** Guest and group names for "Da chi" (empty without the guests permission). */
  suggestions: readonly string[];
  today: PlainDate;
  partnerName: string;
  /** "Vedi" of the toast after a new entry. */
  onView?: (receivedId: string) => void;
}

/** "Regalo ricevuto" sheet (AC6): the form of a new entry and of an edit (AC7). */
export function ReceivedSheet(props: ReceivedSheetProps) {
  const returnFocus = useFocusReturn(props.open, []);
  return (
    <Sheet open={props.open} onOpenChange={props.onOpenChange}>
      <PanelContent className="max-h-[92dvh] overflow-y-auto" onCloseAutoFocus={returnFocus}>
        <SheetHeader>
          <SheetTitle>
            {props.editing ? "Modifica il regalo ricevuto" : "Regalo ricevuto"}
          </SheetTitle>
          <SheetDescription>I campi con l&apos;asterisco servono per salvare.</SheetDescription>
        </SheetHeader>
        <ReceivedForm {...props} />
      </PanelContent>
    </Sheet>
  );
}

function ReceivedForm({
  onOpenChange,
  editing = null,
  initialItemId = null,
  items,
  received,
  reservations = [],
  suggestions,
  today,
  partnerName,
  onView,
}: ReceivedSheetProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const eligible = eligibleItems(items, received, editing?.id);
  const linked = editing ? currentItemOf(editing, items) : null;
  const deletedLink = linked && linked.deletedAt !== null ? linked : null;
  const [choice, setChoice] = useState(
    editing
      ? (editing.itemId ?? OFF_LIST)
      : initialItemId && eligible.some((i) => i.id === initialItemId)
        ? initialItemId
        : "",
  );
  /** Who reserved a Regalo (empty without a name, PO-3, or for a Quota / off list / an edit). */
  const recipientFor = (id: string): string => {
    const target = items.find((i) => i.id === id);
    if (editing || !target || target.kind !== "item") return "";
    return reservationsFor(target, reservations)[0]?.label?.trim() ?? "";
  };
  const [giver, setGiver] = useState(
    editing?.giver ?? (initialItemId && choice === initialItemId ? recipientFor(choice) : ""),
  );
  /** The name we wrote ourselves: changing the item replaces it, a name typed by hand stays. */
  const [proposed, setProposed] = useState(editing ? "" : giver);
  const [what, setWhat] = useState(editing?.what ?? "");
  const [amount, setAmount] = useState(
    editing?.amountCents != null ? formatCents(editing.amountCents) : "",
  );
  const [receivedOn, setReceivedOn] = useState<PlainDate | "">(editing?.receivedOn ?? today);
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const offList = choice === OFF_LIST;
  const chosen = items.find((i) => i.id === choice);
  const isFund = chosen?.kind === "fund";

  useEffect(() => {
    if (Object.keys(errors).length === 0) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  const conflict = useConflict({
    labels: RECEIVED_FIELD_LABELS,
    formatValue: (field, value) =>
      formatGiftConflictValue(field, value, {
        itemNames: new Map(items.map((i) => [i.id, i.name])),
      }),
    partnerName,
    onResolved: (result) => {
      if (result.ok) {
        toast("Salvato");
        onOpenChange(false);
      } else showFailure(result);
    },
    onCancel: () => {
      onOpenChange(false);
      router.refresh();
    },
  });

  function showFailure(failure: GiftsFailure) {
    const field = failure.field;
    if (STALE_CODES.has(failure.code)) {
      // The row is gone: say so, close and reload the page (the message stays as a toast).
      toast.error(failure.message, { description: `Regalo di ${giver.trim()}` });
      onOpenChange(false);
      router.refresh();
      return;
    }
    if (!field) {
      setFormError(failure.message);
      return;
    }
    if (field === "itemId" && failure.code === "item_deleted") setChoice("");
    const key = (
      field === "thankedOn" ? "receivedOn" : field === "amount" ? "amount" : field
    ) as GiftField;
    setErrors({ [key]: failure.message } as Errors);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    const next: Errors = {};
    if (choice === "") next.itemId = ERR.item;
    if (giver.trim() === "") next.giver = ERR.giver;
    else if (giver.trim().length > MAX_PERSON) next.giver = MESSAGES.giverLong;
    if (offList && what.trim() === "") next.what = ERR.what;
    else if (offList && what.trim().length > MAX_WHAT) next.what = MESSAGES.whatLong;
    let cents: number | null = null;
    if (amount.trim() !== "") {
      const parsed = parseReceivedAmount(amount);
      if (parsed.ok) cents = parsed.cents;
      else next.amount = ERR.amount;
    } else if (isFund) next.amount = ERR.fundAmount;
    if (receivedOn === "" || !notInFuture(receivedOn, today)) {
      next.receivedOn = ERR.date;
    }
    if (notes.length > MAX_NOTES) next.notes = ERR.notes;
    setErrors(next);
    if (Object.keys(next).length > 0 || receivedOn === "") return;

    const itemId = offList ? null : choice;
    const values: ReceivedValues = {
      itemId,
      giver: giver.trim(),
      what: offList ? what.trim() : null,
      amountCents: cents,
      receivedOn,
      thankedOn: editing?.thankedOn ?? null,
      notes: notes.trim() === "" ? null : notes.trim(),
    };
    const lost = `la scheda del regalo di ${values.giver}`;
    const refresh = () => router.refresh();
    setPending(true);
    if (!editing) {
      let added;
      try {
        added = await write(lost, () => addReceivedAction(values), refresh);
      } finally {
        setPending(false);
      }
      if (!added.ok) return showFailure(added);
      const { receivedId } = added.data;
      toast("Segnato come ricevuto", {
        action: onView ? { label: "Vedi", onClick: () => onView(receivedId) } : undefined,
      });
      onOpenChange(false);
      return;
    }
    const send = (version: number) =>
      write(lost, () => updateReceivedAction({ id: editing.id, version, ...values }), refresh);
    let result;
    try {
      result = await send(editing.version);
    } finally {
      setPending(false);
    }
    if (conflict.handle(result, { ...values }, send, conflictSubject(editing.giver))) return;
    if (!result.ok) return showFailure(result);
    toast("Salvato");
    onOpenChange(false);
  }

  return (
    <>
      <form
        ref={formRef}
        onSubmit={submit}
        noValidate
        aria-busy={pending}
        className="flex flex-col gap-4"
      >
        {Object.keys(errors).length > 0 ? (
          <p role="alert" className="text-destructive text-base">
            Controlla i campi segnati: ce n&apos;è almeno uno da sistemare.
          </p>
        ) : null}
        <Field label="Per quale voce *" error={errors.itemId}>
          {(control) => (
            <NativeSelect
              {...control}
              value={choice}
              onChange={(e) => {
                const next = recipientFor(e.target.value);
                if (giver === proposed) {
                  setGiver(next);
                  setProposed(next);
                }
                setChoice(e.target.value);
              }}
            >
              <option value="">Scegli…</option>
              <option value={OFF_LIST}>Fuori lista</option>
              {deletedLink ? (
                <option value={deletedLink.id}>{deletedLink.name} (voce eliminata)</option>
              ) : null}
              {eligible.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                  {item.kind === "fund" ? " (quota)" : ""}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field
          label="Da chi *"
          error={errors.giver}
          {...(giver !== "" && giver === proposed && recipientFor(choice) !== ""
            ? { hint: "Puoi cambiarlo." }
            : {})}
        >
          {(control) => (
            <>
              <Input
                {...control}
                list="received-givers"
                value={giver}
                maxLength={MAX_PERSON}
                autoComplete="off"
                onChange={(e) => setGiver(e.target.value)}
              />
              <datalist id="received-givers">
                {suggestions.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        {offList ? (
          <Field
            label="Cosa *"
            error={errors.what}
            hint="Per esempio «Busta» o «Servizio di piatti»."
          >
            {(control) => (
              <Input
                {...control}
                value={what}
                maxLength={MAX_WHAT}
                onChange={(e) => setWhat(e.target.value)}
              />
            )}
          </Field>
        ) : null}
        <MoneyInput
          label={isFund ? "Importo *" : "Importo (facoltativo)"}
          value={amount}
          onValueChange={setAmount}
          {...(isFund ? { hint: "Obbligatorio per una quota." } : {})}
          {...(errors.amount ? { error: errors.amount } : {})}
        />
        <DateField
          label="Data *"
          value={receivedOn}
          max={today}
          onChange={setReceivedOn}
          {...(errors.receivedOn ? { error: errors.receivedOn } : {})}
        />
        <Field label="Note (facoltative)" error={errors.notes}>
          {(control) => (
            <Textarea {...control} value={notes} onChange={(e) => setNotes(e.target.value)} />
          )}
        </Field>
        {formError ? (
          <p role="alert" className="text-destructive text-base">
            {formError}
          </p>
        ) : null}
        <SheetFooter>
          <Button type="submit" disabled={pending}>
            {pending ? "Salvo…" : "Salva"}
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
      {conflict.dialog}
    </>
  );
}
