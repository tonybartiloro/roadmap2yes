"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { attempt, lostMessage, readAgain } from "@/components/lost-write";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ItemView, PaymentView } from "@/features/budget/types";
import type { PlainDate } from "@/lib/dates/plain-date";
import { formatCents, formatEuroNb } from "@/lib/money";
import { saveSupplierAction } from "./actions";
import { ContactFields } from "./ContactFields";
import { parseSupplierForm, SUPPLIER_LIMITS } from "./model";
import type { SupplierOffer } from "./offers";
import { cents, MoneyFields, shownBalance, type MoneyMode } from "./MoneyFields";
import {
  SheetAlert,
  SheetButtons,
  SheetForm,
  SheetFrame,
  type SheetFrameProps,
} from "./SheetFrame";
import type {
  SupplierErrorCode,
  SupplierFormContext,
  SupplierFormErrors,
  SupplierFormValues,
  SupplierStart,
  SupplierView,
} from "./types";

export interface SupplierSheetData {
  /** Live categories. */
  readonly categories: readonly { readonly id: string; readonly name: string }[];
  /** Live items and payments, as in the Soldi snapshot. */
  readonly items: readonly ItemView[];
  readonly payments: readonly PaymentView[];
  readonly suppliers: readonly SupplierView[];
  /** `loadSupplierOffers`: the chosen location and the counted costs. */
  readonly offers: readonly SupplierOffer[];
  readonly today: PlainDate;
  /** `null`: no single day chosen, the shortcut is not offered. */
  readonly weddingDay: PlainDate | null;
}

/**
 * The page passes the `start`, its data (refreshed data is picked up while open), and `onSaved`
 * (`itemId` is `null` for contacts only and for a repeated save).
 */
export type SupplierSheetProps = SheetFrameProps & {
  start: SupplierStart;
  data: SupplierSheetData;
  onSaved: (saved: { supplierId: string; itemId: string | null }) => void;
};

/** The page's data no longer matches: read it again, keeping what was typed. */
const STALE: ReadonlySet<SupplierErrorCode> = new Set<SupplierErrorCode>([
  "already_linked",
  "amount_changed",
  "category_deleted",
  "cost_not_countable",
  "invalid_item",
  "item_changed",
  "item_has_payments",
  "location_not_chosen",
  "supplier_changed",
  "supplier_gone",
]);

function offerOf(start: SupplierStart, data: SupplierSheetData): SupplierOffer | null {
  const match = ({ source }: SupplierOffer) =>
    source.kind === "location"
      ? start.kind === "location" && source.locationOptionId === start.locationOptionId
      : start.kind === "cost" && source.otherCostId === start.otherCostId;
  return data.offers.find(match) ?? null;
}

function itemOf(start: SupplierStart, data: SupplierSheetData): ItemView | null {
  const match = (item: ItemView) => {
    switch (start.kind) {
      case "location":
        return item.locationOptionId === start.locationOptionId;
      case "cost":
        return item.otherCostId === start.otherCostId;
      case "item":
      case "price":
        return item.id === start.itemId;
      case "blank":
        return false;
    }
  };
  return data.items.find(match) ?? null;
}

function initialValues(start: SupplierStart, data: SupplierSheetData): SupplierFormValues {
  const offer = offerOf(start, data);
  const supplier =
    start.kind === "price" ? data.suppliers.find((s) => s.id === start.supplierId) : undefined;
  const categoryId = start.kind === "blank" ? start.categoryId : (offer?.categoryId ?? null);
  // The location usually costs per person and is agreed late: its price is never proposed as agreed.
  const estimate =
    itemOf(start, data) || offer?.source.kind === "location"
      ? null
      : (offer?.estimateCents ?? null);
  return {
    name: supplier?.name ?? offer?.title ?? "",
    price: estimate === null ? "" : formatCents(estimate),
    categoryId: data.categories.some((c) => c.id === categoryId) ? (categoryId as string) : "",
    depositAmount: "",
    depositDue: "",
    depositPaid: false,
    depositPaidOn: "",
    balanceAmount: "",
    balanceDue: "",
    phone: "",
    email: "",
    contactName: "",
    site: "",
    notes: "",
    agreeAgain: false,
  };
}

function moneyMode(
  start: SupplierStart,
  item: ItemView | null,
  hasPayments: boolean,
  agreeAgain: boolean,
): MoneyMode {
  if (!item) return "full";
  if (item.status === "cancelled") {
    if (!agreeAgain) return "cancelled";
    return hasPayments ? "price" : "full";
  }
  if (item.status === "planned") {
    if (!hasPayments) return "full";
    // "Aggiungi il prezzo" still asks the price; elsewhere the figures stay as they are.
    if (start.kind === "price") return "price";
  }
  return "linked";
}

/** What the fields not shown would have sent. */
function visibleValues(
  values: SupplierFormValues,
  mode: MoneyMode,
  item: ItemView | null,
  balance: string,
): SupplierFormValues {
  const hasPrice = mode === "full" || mode === "price";
  const full = mode === "full";
  return {
    ...values,
    price: hasPrice ? values.price : "",
    categoryId: item ? item.categoryId : values.categoryId,
    depositAmount: full ? values.depositAmount : "",
    depositDue: full && !values.depositPaid ? values.depositDue : "",
    depositPaid: full && values.depositPaid,
    depositPaidOn: full && values.depositPaid ? values.depositPaidOn : "",
    balanceAmount: full ? balance : "",
    balanceDue: full ? values.balanceDue : "",
    agreeAgain: item?.status === "cancelled" && values.agreeAgain,
  };
}

export function SupplierSheet(props: SupplierSheetProps) {
  const [pending, setPending] = useState(false);
  const { start, data } = props;
  const supplier =
    start.kind === "price" ? data.suppliers.find((s) => s.id === start.supplierId) : undefined;
  return (
    <SheetFrame
      open={props.open}
      onOpenChange={props.onOpenChange}
      fallbackFocus={props.fallbackFocus}
      title={start.kind === "price" ? "Aggiungi il prezzo" : "Aggiungi un fornitore"}
      description={supplier?.name}
      pending={pending}
    >
      {/* Mounted only while open: every opening starts clean, with its own request key. */}
      <Body {...props} pending={pending} setPending={setPending} />
    </SheetFrame>
  );
}

function Body({
  start,
  data,
  onOpenChange,
  onSaved,
  pending,
  setPending,
}: SupplierSheetProps & { pending: boolean; setPending: (pending: boolean) => void }) {
  const router = useRouter();
  const nameId = useId();
  const [requestKey] = useState(() => crypto.randomUUID());
  const [values, setValues] = useState(() => initialValues(start, data));
  const [prefill] = useState(values.price);
  const [balanceByHand, setBalanceByHand] = useState(false);
  const [errors, setErrors] = useState<SupplierFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const change = (patch: Partial<SupplierFormValues>) =>
    setValues((current) => ({ ...current, ...patch }));

  const existingSupplier = start.kind === "price";
  const offer = offerOf(start, data);
  const item = itemOf(start, data);
  const payments = item ? data.payments.filter((p) => p.itemId === item.id) : [];
  const mode = moneyMode(start, item, payments.length > 0, values.agreeAgain);
  const balance = shownBalance(values, balanceByHand);
  const emptyPrice = values.price.trim() === "";

  let priceHint: string | undefined;
  let note: string | undefined;
  if (item?.status === "planned") {
    const planned = formatEuroNb(item.plannedCents);
    // "Aggiungi il prezzo" wants the price: nothing is saved without it.
    if (!emptyPrice) priceHint = `Diventa Concordato; il previsto resta ${planned}.`;
    else if (start.kind !== "price")
      priceHint = `Vuoto se non è ancora concordato: resta previsto, ${planned}.`;
  } else if (!item && offer) {
    const planned = offer.plannedCents;
    if (planned === null) {
      if (emptyPrice) {
        priceHint = "La stima non è completa: scrivete la cifra dell'accordo.";
        note = "Senza prezzo salviamo solo nome e contatti: la stima non resta collegata.";
      }
    } else if (emptyPrice) {
      priceHint = `Vuoto se non è ancora concordato: resta previsto, ${formatEuroNb(planned)}, e segue la stima.`;
      if (offer.estimateCents === null)
        note = "La stima non è ancora completa: il previsto si aggiorna quando la completate.";
    } else if (values.price === prefill) {
      priceHint = "È la stima: scrivete la cifra dell'accordo.";
    }
  }

  const agreed = cents(values.price);
  const deposit = cents(values.depositAmount);
  const rest = cents(balance);
  const recap =
    mode === "full" && agreed !== null && deposit && rest
      ? `Acconto ${formatEuroNb(deposit)} + saldo ${formatEuroNb(rest)} = ${formatEuroNb(deposit + rest)}`
      : "";

  async function submit() {
    setFormError(null);
    const context: SupplierFormContext = {
      requestKey,
      existing:
        start.kind === "price"
          ? {
              id: start.supplierId,
              version: data.suppliers.find((s) => s.id === start.supplierId)?.version ?? 0,
            }
          : null,
      item: item
        ? {
            id: item.id,
            version: item.version,
            status: item.status,
            hasPayments: payments.length > 0,
          }
        : null,
      source: offer?.source ?? null,
      plannedCents: offer?.plannedCents ?? null,
      today: data.today,
    };
    const parsed = parseSupplierForm(visibleValues(values, mode, item, balance), context);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    setErrors({});
    // A new supplier for an item that has one: the save must say which it takes the place of.
    const replaced = start.kind === "item" ? item?.supplierId : null;
    const { item: wanted } = parsed.input;
    const input =
      replaced && wanted && wanted.mode !== "new"
        ? { ...parsed.input, item: { ...wanted, fromSupplierId: replaced } }
        : parsed.input;
    setPending(true);
    const result = await attempt(() => saveSupplierAction(input));
    setPending(false);
    if (result === "lost") {
      // The request key and the versions make the retry safe.
      setFormError(lostMessage(`la scheda di ${values.name.trim()}`));
      readAgain(() => router.refresh());
      return;
    }
    if (!result.ok) {
      setFormError(result.message);
      if (STALE.has(result.code)) router.refresh();
      return;
    }
    const { supplierId, itemId, repeated } = result.data;
    if (repeated) toast("Era già salvato: controllate le cifre.");
    onOpenChange(false);
    onSaved({ supplierId, itemId });
  }

  return (
    <SheetForm
      onSubmit={() => void submit()}
      footer={
        <>
          <p aria-live="polite" className="text-muted-foreground text-sm tabular-nums empty:hidden">
            {recap}
          </p>
          {Object.keys(errors).length > 0 ? (
            <SheetAlert>Controlla i campi segnati: ce n&apos;è almeno uno da sistemare.</SheetAlert>
          ) : null}
          {formError ? <SheetAlert>{formError}</SheetAlert> : null}
          <SheetButtons
            label={existingSupplier ? "Salva" : "Salva il fornitore"}
            pending={pending}
            onCancel={() => onOpenChange(false)}
          />
        </>
      }
    >
      {existingSupplier ? null : (
        <div className="border-border flex flex-col gap-1.5 border-b pb-5">
          <p className="flex flex-wrap items-baseline gap-x-1">
            <Label htmlFor={nameId}>Nome</Label>
            <span id={`${nameId}-hint`} className="text-muted-foreground text-sm">
              · basta questo per salvare
            </span>
          </p>
          <Input
            id={nameId}
            required
            aria-required="true"
            autoComplete="off"
            maxLength={SUPPLIER_LIMITS.name}
            value={values.name}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={`${nameId}-hint${errors.name ? ` ${nameId}-error` : ""}`}
            onChange={(event) => change({ name: event.target.value })}
          />
          {errors.name ? (
            <p id={`${nameId}-error`} className="text-destructive text-sm">
              {errors.name}
            </p>
          ) : null}
        </div>
      )}

      <section aria-label="Soldi" className="flex flex-col gap-3">
        <h3 className="font-semibold">Soldi</h3>
        <MoneyFields
          mode={mode}
          item={item}
          payments={payments}
          categories={data.categories}
          values={values}
          errors={errors}
          onChange={change}
          balanceByHand={balanceByHand}
          onBalanceByHand={(balanceAmount) => {
            setBalanceByHand(true);
            change({ balanceAmount });
          }}
          today={data.today}
          weddingDay={data.weddingDay}
          priceHint={priceHint}
          note={note}
        />
      </section>

      {existingSupplier ? null : (
        <section aria-label="Contatti" className="border-border flex flex-col gap-3 border-t pt-4">
          <h3 className="font-semibold">
            Contatti{" "}
            <span className="text-muted-foreground text-sm font-normal">· se li avete</span>
          </h3>
          <ContactFields
            foldMore
            values={values}
            errors={errors}
            onChange={(field, value) => change({ [field]: value })}
          />
        </section>
      )}
    </SheetForm>
  );
}
