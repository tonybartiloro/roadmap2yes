"use client";

import { useId, useRef } from "react";
import { ChevronDown, Plus, X } from "lucide-react";
import { Chip } from "@/components/Chip";
import { DateField } from "@/components/DateField";
import { formatDayMonth, formatShortDate } from "@/components/format";
import { MoneyInput } from "@/components/MoneyInput";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { KIND_LABELS } from "@/features/budget/model";
import type { ItemView, PaymentView } from "@/features/budget/types";
import { Field, NativeSelect } from "@/features/decisions/form-bits";
import type { PlainDate } from "@/lib/dates/plain-date";
import { deriveBalance } from "@/domain/suppliers";
import { formatCents, formatEuroNb, parseEuroToCents, type Cents } from "@/lib/money";
import { SUPPLIER_LIMITS } from "./model";
import type { DepositValues, SupplierFormErrors, SupplierFormValues } from "./types";

/**
 * What the money block of the sheet is (design.md, "Voce già in Soldi"):
 * `full` price, deposits and balance; `price` the price only (old payments count again);
 * `linked` read only; `cancelled` the box is off.
 */
export type MoneyMode = "full" | "price" | "linked" | "cancelled";

export function cents(text: string): Cents | null {
  const parsed = parseEuroToCents(text);
  return parsed.ok ? parsed.cents : null;
}

export const emptyDeposit = (key: number): DepositValues => ({
  key,
  amount: "",
  due: "",
  paid: false,
  paidOn: "",
});

/** What the deposits typed so far add up to; `null` with none. */
export function depositSum(deposits: readonly DepositValues[]): Cents | null {
  const typed = deposits.flatMap((d) => cents(d.amount) ?? []);
  return typed.length === 0 ? null : typed.reduce((sum, amount) => sum + amount, 0);
}

/** The balance in the field: what follows price and deposits, until it is written by hand. */
export function shownBalance(values: SupplierFormValues, byHand: boolean): string {
  if (byHand) return values.balanceAmount;
  const balance = deriveBalance(cents(values.price), depositSum(values.deposits));
  return balance === null ? "" : formatCents(balance);
}

/** 320 px gets one column; top alignment keeps labels and boxes level when one field has a text below. */
const PAIR = "grid grid-cols-1 items-start gap-3 min-[360px]:grid-cols-2";

function paymentLine(payment: PaymentView): string {
  const kind = KIND_LABELS[payment.kind];
  if (payment.paid) {
    return payment.paidOn
      ? `${kind}, pagato il ${formatDayMonth(payment.paidOn)}`
      : `${kind}, pagato`;
  }
  return payment.dueDate
    ? `${kind}, entro il ${formatShortDate(payment.dueDate)}`
    : `${kind}, senza data`;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground min-w-0">{label}</dt>
      <dd className="shrink-0 text-right font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

export interface MoneyFieldsProps {
  mode: MoneyMode;
  /** The Soldi item already there, `null` for a new one. */
  item: ItemView | null;
  /** Its live payments. */
  payments: readonly PaymentView[];
  categories: readonly { readonly id: string; readonly name: string }[];
  values: SupplierFormValues;
  errors: SupplierFormErrors;
  onChange: (patch: Partial<SupplierFormValues>) => void;
  balanceByHand: boolean;
  onBalanceByHand: (text: string) => void;
  today: PlainDate;
  weddingDay: PlainDate | null;
  /** What the price means now: under the price and category pair, as wide as both. */
  note: string | undefined;
}

export function MoneyFields(props: MoneyFieldsProps) {
  const { mode, item, payments, categories, values, errors, onChange, today, weddingDay } = props;
  const noteId = useId();
  const categoryName = categories.find((c) => c.id === item?.categoryId)?.name ?? "";

  if (mode === "linked" && item) {
    return (
      <div className="bg-muted flex flex-col gap-3 rounded-lg p-4">
        <p className="border-border border-b pb-3">
          <strong>Già in Soldi.</strong> Qui salvate solo il fornitore: le cifre restano come sono.
        </p>
        <dl className="flex flex-col gap-1">
          <Row label="Categoria" value={categoryName} />
          {item.status === "agreed" ? (
            <Row label="Concordato" value={formatEuroNb(item.agreedCents ?? 0)} />
          ) : (
            <Row label="Previsto" value={formatEuroNb(item.plannedCents)} />
          )}
          {payments.map((payment) => (
            <Row
              key={payment.id}
              label={paymentLine(payment)}
              value={formatEuroNb(payment.amountCents)}
            />
          ))}
        </dl>
      </div>
    );
  }

  const cancelled = item?.status === "cancelled";
  return (
    <>
      {cancelled ? (
        <div className="flex flex-col gap-1">
          <p>Questa voce è annullata.</p>
          <label className="flex min-h-11 items-center gap-3">
            <Checkbox
              checked={values.agreeAgain}
              onCheckedChange={(checked) => onChange({ agreeAgain: checked === true })}
            />
            <span>La concordiamo di nuovo</span>
          </label>
          {values.agreeAgain && payments.length > 0 ? (
            <p className="text-muted-foreground text-sm">I pagamenti di prima tornano a contare.</p>
          ) : null}
        </div>
      ) : null}

      {mode === "cancelled" ? null : (
        <>
          <div className="flex flex-col gap-1.5">
            <div className={PAIR}>
              <MoneyInput
                label="Prezzo concordato"
                value={values.price}
                onValueChange={(price) => onChange({ price })}
                {...(errors.price ? { error: errors.price } : {})}
                {...(props.note ? { "aria-describedby": noteId } : {})}
              />
              {item ? (
                <Field label="Categoria">
                  {(control) => (
                    <Input {...control} readOnly value={categoryName} className="bg-muted" />
                  )}
                </Field>
              ) : (
                <Field label="Categoria" error={errors.categoryId}>
                  {(control) => (
                    <div className="relative">
                      <NativeSelect
                        {...control}
                        className="bg-surface appearance-none truncate pr-10"
                        value={values.categoryId}
                        onChange={(event) => onChange({ categoryId: event.target.value })}
                      >
                        <option value="">Scegliete</option>
                        {categories.map((category) => (
                          <option key={category.id} value={category.id}>
                            {category.name}
                          </option>
                        ))}
                      </NativeSelect>
                      <ChevronDown
                        aria-hidden
                        className="pointer-events-none absolute top-3 right-3 size-5"
                      />
                    </div>
                  )}
                </Field>
              )}
            </div>
            {props.note ? (
              <p id={noteId} className="text-muted-foreground text-sm">
                {props.note}
              </p>
            ) : null}
          </div>

          {mode === "full" ? (
            <>
              <Deposits
                deposits={values.deposits}
                errors={errors.deposits}
                onChange={(deposits) => onChange({ deposits })}
                today={today}
              />
              <div className={PAIR}>
                <MoneyInput
                  label="Saldo"
                  value={shownBalance(values, props.balanceByHand)}
                  onValueChange={props.onBalanceByHand}
                  {...(errors.balanceAmount ? { error: errors.balanceAmount } : {})}
                  {...(props.balanceByHand
                    ? {}
                    : {
                        // The muted suffix of the picture, without touching the shared field.
                        className:
                          "[&_input]:bg-muted [&_label]:after:text-muted-foreground [&_label]:after:text-sm [&_label]:after:font-normal [&_label]:after:ml-1 [&_label]:after:content-['·_calcolato']",
                      })}
                />
                <DateField
                  label="Entro il"
                  value={values.balanceDue}
                  onChange={(balanceDue) => onChange({ balanceDue })}
                  {...(errors.balanceDue ? { error: errors.balanceDue } : {})}
                />
              </div>
              {weddingDay ? (
                <div>
                  <Chip
                    pressed={values.balanceDue === weddingDay}
                    onPressedChange={(on) => onChange({ balanceDue: on ? weddingDay : "" })}
                  >
                    Il giorno del matrimonio
                  </Chip>
                </div>
              ) : null}
            </>
          ) : null}
        </>
      )}
    </>
  );
}

/** One or more deposits: a second one gives each its number, its own date and a way out. */
function Deposits({
  deposits,
  errors,
  onChange,
  today,
}: {
  deposits: readonly DepositValues[];
  errors: SupplierFormErrors["deposits"];
  onChange: (deposits: readonly DepositValues[]) => void;
  today: PlainDate;
}) {
  // Where the focus goes once the rows have changed: the new amount, or the button after a removal.
  const focusNext = useRef<number | "add" | null>(null);
  const focusOn = (target: number | "add") => (el: HTMLElement | null) => {
    if (!el || focusNext.current !== target) return;
    focusNext.current = null;
    el.focus();
  };
  const several = deposits.length > 1;
  const patch = (key: number, change: Partial<DepositValues>) =>
    onChange(deposits.map((d) => (d.key === key ? { ...d, ...change } : d)));

  return (
    <>
      {deposits.map((deposit, at) => {
        const label = several ? `Acconto ${at + 1}` : "Acconto";
        const error = errors?.[at];
        return (
          <div
            key={deposit.key}
            {...(several ? { role: "group", "aria-label": `Dati dell'acconto ${at + 1}` } : {})}
            className="flex flex-col gap-1"
          >
            <div className={PAIR}>
              <MoneyInput
                ref={focusOn(deposit.key)}
                label={label}
                value={deposit.amount}
                onValueChange={(amount) => patch(deposit.key, { amount })}
                {...(error?.amount ? { error: error.amount } : {})}
              />
              {deposit.paid ? (
                <DateField
                  key="paid"
                  label="Data del pagamento"
                  value={deposit.paidOn}
                  onChange={(paidOn) => patch(deposit.key, { paidOn })}
                  {...(error?.paidOn ? { error: error.paidOn } : {})}
                />
              ) : (
                <DateField
                  key="due"
                  label="Entro il"
                  value={deposit.due}
                  onChange={(due) => patch(deposit.key, { due })}
                  {...(error?.due ? { error: error.due } : {})}
                />
              )}
            </div>
            <div className="flex items-center justify-between gap-3">
              <label className="flex min-h-11 items-center gap-3">
                <Checkbox
                  checked={deposit.paid}
                  onCheckedChange={(checked) =>
                    patch(deposit.key, {
                      paid: checked === true,
                      paidOn: checked === true ? deposit.paidOn || today : "",
                    })
                  }
                />
                <span>Già pagato</span>
              </label>
              {several ? (
                <Button
                  type="button"
                  variant="ghost"
                  // its words end where the fields end
                  className="-mr-3 px-3"
                  aria-label={`Togli ${label.toLowerCase()}`}
                  onClick={() => {
                    focusNext.current = "add";
                    onChange(deposits.filter((d) => d.key !== deposit.key));
                  }}
                >
                  <X aria-hidden />
                  Togli
                </Button>
              ) : null}
            </div>
          </div>
        );
      })}
      {deposits.length < SUPPLIER_LIMITS.deposits ? (
        <div>
          <Button
            ref={focusOn("add")}
            type="button"
            variant="outline"
            onClick={() => {
              const key = Math.max(...deposits.map((d) => d.key)) + 1;
              focusNext.current = key;
              onChange([...deposits, emptyDeposit(key)]);
            }}
          >
            <Plus aria-hidden />
            Aggiungi un altro acconto
          </Button>
        </div>
      ) : null}
    </>
  );
}
