"use client";

import Link from "next/link";
import { createElement, type ReactNode } from "react";
import { CircleCheck, Clock, Info, Pencil, Plus, Trash2 } from "lucide-react";
import { categoryIcon } from "@/components/category-icon";
import { formatLongDate } from "@/components/format";
import { Button } from "@/components/ui/button";
import { itemMoney } from "@/domain/budget";
import { normaliseSite } from "@/domain/suppliers";
import { dueText, KIND_LABELS, STATUS_LABELS } from "@/features/budget/model";
import { AMOUNT, CARD_TITLE } from "@/features/budget/parts";
import { PaymentRow } from "@/features/budget/PaymentRow";
import type { BudgetSnapshot, ItemView, PaymentView } from "@/features/budget/types";
import { diffDays, type PlainDate } from "@/lib/dates/plain-date";
import { formatEuroNb } from "@/lib/money";
import { cn } from "@/lib/utils";
import { ContactButtons } from "./ContactButtons";
import { dayText, itemAmount, type SupplierRow } from "./list-model";

export const SUPPLIER_HEADING = "supplier-heading";
export const ITEMS_HEADING = "supplier-items-heading";
export const PAYMENTS_HEADING = "supplier-payments-heading";

export interface SupplierCommands {
  onPaid: (payment: PaymentView) => void;
  onEditPayment: (payment: PaymentView) => void;
  /** `start`: the missing amount, when a box offers to add it. */
  onAddPayment: (
    item: ItemView,
    start?: { kind: "balance" | "other"; amountCents: number },
  ) => void;
  /** "Aggiungi il prezzo": `null` when the supplier has no item yet. */
  onAddPrice: (item: ItemView | null) => void;
  onAssign: (item: ItemView) => void;
  onEdit: () => void;
  onDelete: () => void;
}

const BOX = "rounded-[18px] px-4 py-3";

/** A payment that waits, on top of the list: late (wine) or the next one (gold). */
function NextBox({
  payment,
  title,
  today,
  onPaid,
}: {
  payment: PaymentView;
  title: string;
  today: PlainDate;
  onPaid: (() => void) | undefined;
}) {
  const days = payment.dueDate ? diffDays(today, payment.dueDate) : null;
  const late = days !== null && days < 0;
  return (
    <div className={cn(BOX, "flex flex-col", late ? "bg-wine-soft" : "bg-gold-soft")}>
      <p
        className={cn(
          "flex items-center gap-1.5 text-sm font-semibold",
          late ? "text-destructive" : "text-gold-text",
        )}
      >
        {late ? <Clock aria-hidden className="size-4 shrink-0" /> : null}
        {payment.dueDate && days !== null
          ? `${dueText(days)} · ${dayText(payment.dueDate, today)}`
          : "Senza data"}
      </p>
      <p className="flex items-center justify-between gap-3 font-semibold">
        <span className="min-w-0 [overflow-wrap:anywhere]">{title}</span>
        <span className={AMOUNT}>{formatEuroNb(payment.amountCents)}</span>
      </p>
      {onPaid ? (
        <Button type="button" className="mt-2 self-start" onClick={onPaid}>
          Segna pagato
        </Button>
      ) : null}
    </div>
  );
}

/** The calm gold box of payments that do not add up to the price (AC8). */
function GapBox({ title, text, action }: { title: string; text: string; action: ReactNode }) {
  return (
    <div className={cn(BOX, "bg-gold-soft flex items-start gap-3")}>
      <Info aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        <p className="text-sm [overflow-wrap:anywhere]">{text}</p>
        {action}
      </div>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col">
      <h3 id={id} tabIndex={-1} className={cn(CARD_TITLE, "border-border border-b pb-1.5")}>
        {title}
      </h3>
      {children}
    </section>
  );
}

function paymentDetail(payment: PaymentView, today: PlainDate) {
  if (payment.paid) {
    const text = payment.paidOn ? `Pagato il ${formatLongDate(payment.paidOn)}` : "Pagato";
    return { detail: text, tone: "paid" as const };
  }
  if (!payment.dueDate) return { detail: "Senza data" };
  if (diffDays(today, payment.dueDate) < 0) {
    return { detail: `Era per il ${dayText(payment.dueDate, today)}`, tone: "late" as const };
  }
  return { detail: `Entro il ${formatLongDate(payment.dueDate)}` };
}

/** Paid first, then by date, the undated last. */
function order(a: PaymentView, b: PaymentView): number {
  if (a.paid !== b.paid) return a.paid ? -1 : 1;
  const day = (p: PaymentView) => (p.paid ? p.paidOn : p.dueDate) ?? "9999";
  return day(a).localeCompare(day(b));
}

/**
 * One supplier: contacts, the three figures, what needs attention, its payments, its Soldi items
 * and the contacts in full. In the right column (`wide`) it has its own name; on a phone the page
 * header has it. Without `canWrite` there is no command, the contacts stay.
 */
export function SupplierDetail({
  row,
  snapshot,
  today,
  canWrite,
  wide,
  commands,
}: {
  row: SupplierRow;
  snapshot: BudgetSnapshot;
  today: PlainDate;
  canWrite: boolean;
  wide: boolean;
  commands: SupplierCommands;
}) {
  const { supplier, figures, category } = row;
  const icon = categoryIcon(category);
  const items = snapshot.items.filter((i) => i.supplierId === supplier.id);
  const agreedItems = items.filter((i) => i.status === "agreed");
  // A deposit is often paid before the price is agreed: it counts, and it is recorded here too.
  const payable = items.filter((i) => i.status !== "cancelled");
  const payments = snapshot.payments
    .filter((p) => payable.some((i) => i.id === p.itemId))
    .sort(order);
  const itemOf = (id: string) => items.find((i) => i.id === id);
  // With several items a payment says which one it is for.
  const titleOf = (payment: PaymentView) => {
    const kind = KIND_LABELS[payment.kind];
    return payable.length > 1 ? `${kind} · ${itemOf(payment.itemId)?.description}` : kind;
  };

  const gaps = agreedItems.map((item) => ({ item, ...itemMoney(item, snapshot.payments) }));
  const uncovered = gaps.filter((g) => g.uncovered > 0);
  const excess = gaps.filter((g) => g.excess > 0);
  const next = payments.find((p) => p.id === figures.next?.id);
  const showNext = next && (figures.late > 0 || (uncovered.length === 0 && excess.length === 0));
  const prefix = (item: ItemView) => (agreedItems.length > 1 ? `«${item.description}»: ` : "");

  const forecast = figures.unpriced.reduce((sum, i) => sum + i.plannedCents, 0);

  const contacts: [string, ReactNode][] = [];
  if (supplier.contactName) contacts.push(["Referente", supplier.contactName]);
  if (supplier.phone) contacts.push(["Telefono", supplier.phone]);
  if (supplier.email) contacts.push(["Email", supplier.email]);
  if (supplier.site) {
    const href = normaliseSite(supplier.site);
    const text = supplier.site.replace(/^https?:\/\//i, "").replace(/\/$/, "");
    contacts.push([
      "Sito",
      href ? (
        <a
          key="site"
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline underline-offset-4"
        >
          {text}
        </a>
      ) : (
        text
      ),
    ]);
  }
  if (supplier.notes) {
    contacts.push([
      "Note",
      <span key="notes" className="whitespace-pre-line">
        {supplier.notes}
      </span>,
    ]);
  }

  // One command per item still without a price; with no item at all, one for a new one.
  const toPrice: readonly (ItemView | null)[] =
    figures.unpriced.length > 0
      ? figures.unpriced.map((u) => items.find((i) => i.id === u.id)!)
      : agreedItems.length === 0
        ? [null]
        : [];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-4">
        {wide ? (
          <div className="flex items-start gap-3.5">
            <span
              aria-hidden
              className="bg-muted text-primary grid size-14 shrink-0 place-items-center rounded-full"
            >
              {createElement(icon, { className: "size-[26px]" })}
            </span>
            <div className="min-w-0">
              <h2
                id={SUPPLIER_HEADING}
                tabIndex={-1}
                className="text-section [overflow-wrap:anywhere]"
              >
                {supplier.name}
              </h2>
              <p className="text-muted-foreground text-sm">{category}</p>
            </div>
          </div>
        ) : category ? (
          <p className="text-muted-foreground flex items-center gap-2.5">
            <span
              aria-hidden
              className="bg-muted text-primary grid size-10 shrink-0 place-items-center rounded-full"
            >
              {createElement(icon, { className: "size-5" })}
            </span>
            {category}
          </p>
        ) : null}

        <ContactButtons supplier={supplier} />

        {agreedItems.length > 0 || payments.length > 0 ? (
          <dl className="grid grid-cols-3 gap-3">
            {(
              [
                agreedItems.length > 0
                  ? (["Concordato", figures.agreed] as const)
                  : (["Previsto", forecast] as const),
                ["Pagato", figures.paid],
                agreedItems.length > 0
                  ? (["Da pagare", figures.left] as const)
                  : (["Resta, stimato", Math.max(0, forecast - figures.paid)] as const),
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-muted-foreground text-sm">{label}</dt>
                <dd className={cn(AMOUNT, "font-semibold")}>{formatEuroNb(value)}</dd>
              </div>
            ))}
          </dl>
        ) : null}

        {showNext ? (
          <NextBox
            payment={next}
            title={titleOf(next)}
            today={today}
            onPaid={canWrite ? () => commands.onPaid(next) : undefined}
          />
        ) : null}

        {uncovered.map(({ item, uncovered: cents }) => (
          <GapBox
            key={item.id}
            title={`Restano ${formatEuroNb(cents)} senza un pagamento`}
            text={`${prefix(item)}Aggiungetelo per non dimenticare la scadenza.`}
            action={
              canWrite ? (
                <Button
                  type="button"
                  className="mt-2"
                  onClick={() =>
                    commands.onAddPayment(item, {
                      kind: payments.some((p) => p.itemId === item.id && p.kind === "balance")
                        ? "other"
                        : "balance",
                      amountCents: cents,
                    })
                  }
                >
                  <Plus aria-hidden />
                  Aggiungi il pagamento
                </Button>
              ) : null
            }
          />
        ))}
        {excess.map(({ item, excess: cents }) => (
          <GapBox
            key={item.id}
            title={`I pagamenti superano il concordato di ${formatEuroNb(cents)}`}
            text={`${prefix(item)}Se il prezzo è cambiato, aggiornatelo in Soldi.`}
            action={
              canWrite ? (
                <Link
                  href={`/budget/${item.categoryId}`}
                  className="text-primary flex min-h-11 w-fit items-center font-semibold"
                >
                  Vedi in Soldi
                </Link>
              ) : null
            }
          />
        ))}
        {figures.settled ? (
          <p className="bg-muted flex items-center gap-3 rounded-[18px] px-4 py-3 font-semibold">
            <CircleCheck aria-hidden className="text-success size-5 shrink-0" />
            Tutto pagato
          </p>
        ) : null}

        {toPrice.map((item) => (
          <div key={item?.id ?? "new"} className="bg-muted rounded-[18px] px-4 py-3">
            <p className="font-semibold">Nessun prezzo ancora</p>
            {item ? (
              <p className="text-muted-foreground text-sm [overflow-wrap:anywhere]">
                {toPrice.length > 1 || agreedItems.length > 0 ? `«${item.description}»: ` : ""}
                Previsto {formatEuroNb(item.plannedCents)}
              </p>
            ) : null}
            {canWrite ? (
              <Button type="button" className="mt-2" onClick={() => commands.onAddPrice(item)}>
                <Plus aria-hidden />
                Aggiungi il prezzo
              </Button>
            ) : null}
          </div>
        ))}
      </div>

      {payable.length > 0 ? (
        <Section id={PAYMENTS_HEADING} title="Pagamenti">
          <ul>
            {payments.map((payment) => (
              <PaymentRow
                key={payment.id}
                title={titleOf(payment)}
                amount={formatEuroNb(payment.amountCents)}
                {...paymentDetail(payment, today)}
                name={`${titleOf(payment)} di ${formatEuroNb(payment.amountCents)}`}
                {...(canWrite && !payment.paid ? { onPaid: () => commands.onPaid(payment) } : {})}
                {...(canWrite ? { onEdit: () => commands.onEditPayment(payment) } : {})}
              />
            ))}
          </ul>
          {canWrite
            ? payable.map((item) => (
                <Button
                  key={item.id}
                  type="button"
                  variant="ghost"
                  className="-ml-3 h-auto min-h-11 self-start px-3 text-left whitespace-normal"
                  onClick={() => commands.onAddPayment(item)}
                >
                  <Plus aria-hidden />
                  {payable.length > 1
                    ? `Registra un pagamento per «${item.description}»`
                    : "Registra un pagamento"}
                </Button>
              ))
            : null}
        </Section>
      ) : null}

      {items.length > 0 ? (
        <Section id={ITEMS_HEADING} title="In Soldi">
          <ul>
            {items.map((item) => (
              <li
                key={item.id}
                className="border-border grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-t py-2 first:border-t-0"
              >
                <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">
                  {item.description}
                </span>
                <span className={cn(AMOUNT, "justify-self-end font-semibold")}>
                  {formatEuroNb(itemAmount(item))}
                </span>
                <span className="text-muted-foreground min-w-0 text-sm">
                  {snapshot.categories.find((c) => c.id === item.categoryId)?.name} ·{" "}
                  {STATUS_LABELS[item.status].toLowerCase()}
                </span>
                <span className="flex min-h-11 items-center justify-end gap-1">
                  <Link
                    href={`/budget/${item.categoryId}`}
                    aria-label={`Vedi in Soldi ${item.description}`}
                    className={cn(
                      "text-primary focus-visible:ring-ring flex min-h-11 items-center rounded-md px-2 font-semibold whitespace-nowrap focus-visible:ring-2 focus-visible:outline-none",
                      !canWrite && "-mr-2",
                    )}
                  >
                    Vedi in Soldi
                  </Link>
                  {canWrite ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="text-foreground -mr-3.5"
                      aria-label={`Cambia il fornitore di ${item.description}`}
                      onClick={() => commands.onAssign(item)}
                    >
                      <Pencil aria-hidden className="size-4" />
                    </Button>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {contacts.length > 0 ? (
        <section aria-label="Contatti" className="flex flex-col gap-2">
          <h3 className={CARD_TITLE}>Contatti</h3>
          <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-2">
            {contacts.map(([label, value]) => (
              <div key={label} className="col-span-2 grid grid-cols-subgrid">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="min-w-0 [overflow-wrap:anywhere]">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {canWrite ? (
        <div className="border-border flex items-center justify-between gap-2 border-t pt-4">
          <Button
            type="button"
            variant="outline"
            aria-label={`Modifica ${supplier.name}`}
            onClick={commands.onEdit}
          >
            <Pencil aria-hidden className="size-4" />
            Modifica
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="text-destructive -mr-5"
            aria-label={`Elimina ${supplier.name}`}
            onClick={commands.onDelete}
          >
            <Trash2 aria-hidden className="size-4" />
            Elimina
          </Button>
        </div>
      ) : null}
    </div>
  );
}
