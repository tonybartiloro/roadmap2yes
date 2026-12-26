"use client";

import { ChevronDown } from "lucide-react";
import { Chip } from "@/components/Chip";
import { DateField } from "@/components/DateField";
import { formatDayMonth, formatShortDate } from "@/components/format";
import { MoneyInput } from "@/components/MoneyInput";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { KIND_LABELS } from "@/features/budget/model";
import type { ItemView, PaymentView } from "@/features/budget/types";
import { Field, NativeSelect } from "@/features/decisions/form-bits";
import type { PlainDate } from "@/lib/dates/plain-date";
import { deriveBalance } from "@/domain/suppliers";
import { formatCents, formatEuroNb, parseEuroToCents, type Cents } from "@/lib/money";
import type { SupplierFormErrors, SupplierFormValues } from "./types";

/**
 * What the money block of the sheet is (design.md, "Voce già in Soldi"):
 * `full` price, deposit and balance; `price` the price only (old payments count again);
 * `linked` read only; `cancelled` the box is off.
 */
export type MoneyMode = "full" | "price" | "linked" | "cancelled";

export function cents(text: string): Cents | null {
  const parsed = parseEuroToCents(text);
  return parsed.ok ? parsed.cents : null;
}

/** The balance in the field: what follows price and deposit, until it is written by hand. */
export function shownBalance(values: SupplierFormValues, byHand: boolean): string {
  if (byHand) return values.balanceAmount;
  const balance = deriveBalance(cents(values.price), cents(values.depositAmount));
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
  priceHint: string | undefined;
  /** Said under the price and category pair. */
  note: string | undefined;
}

export function MoneyFields(props: MoneyFieldsProps) {
  const { mode, item, payments, categories, values, errors, onChange, today, weddingDay } = props;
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
                {...(props.priceHint ? { hint: props.priceHint } : {})}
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
            {props.note ? <p className="text-muted-foreground text-sm">{props.note}</p> : null}
          </div>

          {mode === "full" ? (
            <>
              <div className={PAIR}>
                <MoneyInput
                  label="Acconto"
                  value={values.depositAmount}
                  onValueChange={(depositAmount) => onChange({ depositAmount })}
                  {...(errors.depositAmount ? { error: errors.depositAmount } : {})}
                />
                {values.depositPaid ? (
                  <DateField
                    key="paid"
                    label="Data del pagamento"
                    value={values.depositPaidOn}
                    onChange={(depositPaidOn) => onChange({ depositPaidOn })}
                    {...(errors.depositPaidOn ? { error: errors.depositPaidOn } : {})}
                  />
                ) : (
                  <DateField
                    key="due"
                    label="Entro il"
                    value={values.depositDue}
                    onChange={(depositDue) => onChange({ depositDue })}
                    {...(errors.depositDue ? { error: errors.depositDue } : {})}
                  />
                )}
              </div>
              <label className="flex min-h-11 items-center gap-3">
                <Checkbox
                  checked={values.depositPaid}
                  onCheckedChange={(checked) =>
                    onChange({
                      depositPaid: checked === true,
                      depositPaidOn: checked === true ? values.depositPaidOn || today : "",
                    })
                  }
                />
                <span>Già pagato</span>
              </label>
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
