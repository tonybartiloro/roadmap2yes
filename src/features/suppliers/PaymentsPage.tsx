"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, Clock } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { formatDayMonth, formatShortDate, MONTHS_LONG } from "@/components/format";
import { StackedBar } from "@/components/StackedBar";
import { Button } from "@/components/ui/button";
import { TRAILS } from "@/components/trails";
import {
  paymentGroups,
  type PaymentGroups,
  type PaymentLine,
  type UncoveredRow,
} from "@/domain/budget";
import { budgetInput, KIND_LABELS } from "@/features/budget/model";
import { AMOUNT, CARD_BOX, CARD_TITLE, euroList } from "@/features/budget/parts";
import { PAYMENT_COLUMNS, PaymentRow } from "@/features/budget/PaymentRow";
import { PaymentSheet } from "@/features/budget/PaymentSheet";
import type { BudgetSnapshot } from "@/features/budget/types";
import { usePaymentActions } from "@/features/budget/use-payment-actions";
import { parsePlainDate, type PlainDate } from "@/lib/dates/plain-date";
import type { Cents } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { SupplierNames, SupplierRead } from "./types";

type Sheet = { kind: "edit"; paymentId: string } | { kind: "add"; row: UncoveredRow };

interface Group {
  readonly id: string;
  readonly title: string;
  readonly total: Cents;
  readonly late?: boolean;
}

const sum = (rows: readonly { amountCents: Cents }[]) =>
  rows.reduce((total, row) => total + row.amountCents, 0);

const titleOf = (row: { supplierName: string | null; itemDescription: string }) =>
  row.supplierName ?? row.itemDescription;

function monthTitle(month: string): string {
  const name = MONTHS_LONG[Number(month.slice(5)) - 1]!;
  return `${name[0]!.toUpperCase()}${name.slice(1)} ${month.slice(0, 4)}`;
}

/** The year only when it is not this one. */
function day(date: PlainDate, today: PlainDate): string {
  return parsePlainDate(date).year === parsePlainDate(today).year
    ? formatDayMonth(date)
    : formatShortDate(date);
}

/**
 * "Pagamenti" (AC9): late first, then by month, without a date, without a payment; the paid ones
 * and the not counted ones folded. "Da pagare" is Soldi's figure.
 */
export function PaymentsPage({
  snapshot,
  suppliers,
  today,
  canWrite,
}: {
  snapshot: BudgetSnapshot;
  suppliers: SupplierRead<SupplierNames>;
  today: PlainDate;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  // The sheet has no trigger: where the focus goes back, and the group's title if that row is gone.
  const opener = useRef<{ from: HTMLElement | null; heading: string | undefined }>(null);
  const openSheet = (next: Sheet) => {
    const from = document.activeElement as HTMLElement | null;
    const group = from?.closest("section[aria-labelledby]");
    opener.current = { from, heading: group?.getAttribute("aria-labelledby") ?? undefined };
    setSheet(next);
  };
  const closeSheet = () => {
    setSheet(null);
    setTimeout(() => {
      const { from, heading } = opener.current ?? {};
      if (from?.isConnected) return from.focus();
      const title = heading ? document.getElementById(heading) : null;
      (title ?? document.getElementById("to-pay-heading"))?.focus();
    }, 0);
  };
  const actions = usePaymentActions({ partnerName: snapshot.partnerName, today });
  const groups = paymentGroups(budgetInput(snapshot), today);
  const { totals, late, months, undated, uncovered, paid, notCounted } = groups;

  const money = euroList([
    totals.remaining,
    totals.paid,
    groups.over,
    ...snapshot.payments.map((p) => p.amountCents),
    ...uncovered.map((r) => r.amountCents),
  ]);

  const toPay: (Group & { lines: readonly PaymentLine[] })[] = [
    { id: "late", title: "In ritardo", lines: late, total: sum(late), late: true },
    ...months.map((m) => ({
      id: m.month,
      title: monthTitle(m.month),
      lines: m.rows,
      total: sum(m.rows),
    })),
    { id: "undated", title: "Senza data", lines: undated, total: sum(undated) },
  ].filter((g) => g.lines.length > 0);
  const index: Group[] = [
    ...toPay,
    ...(uncovered.length > 0
      ? [{ id: "uncovered", title: "Senza un pagamento", total: sum(uncovered) }]
      : []),
  ];
  const empty = index.length + paid.length + notCounted.length === 0;

  const paymentOf = (id: string) => snapshot.payments.find((p) => p.id === id);
  const edit = (line: PaymentLine) =>
    canWrite ? { onEdit: () => openSheet({ kind: "edit", paymentId: line.paymentId }) } : {};
  const named = (line: PaymentLine) => `${titleOf(line)}, ${money(line.amountCents)}`;
  const paidText = (line: PaymentLine) =>
    line.paidOn ? `pagato il ${day(line.paidOn, today)}` : "pagato";

  const openRow = (line: PaymentLine) => {
    const kind = KIND_LABELS[line.kind];
    const due = line.dueDate ? day(line.dueDate, today) : null;
    return (
      <PaymentRow
        key={line.paymentId}
        testId={`payment-row-${line.paymentId}`}
        className="px-4"
        title={titleOf(line)}
        amount={money(line.amountCents)}
        detail={due ? `${kind} · ${due}` : kind}
        {...(line.overdue ? { tone: "late" as const } : {})}
        columns={{ date: due ?? "—", note: kind.toLowerCase() }}
        name={named(line)}
        {...(canWrite
          ? {
              onPaid: () => {
                const payment = paymentOf(line.paymentId);
                if (payment) void actions.markPaid(payment);
              },
            }
          : {})}
        {...edit(line)}
        editWide
      />
    );
  };

  const paidRow = (line: PaymentLine) => (
    <PaymentRow
      key={line.paymentId}
      testId={`payment-row-${line.paymentId}`}
      className="px-4"
      title={titleOf(line)}
      amount={money(line.amountCents)}
      detail={`${KIND_LABELS[line.kind]} · ${paidText(line)}`}
      tone="paid"
      columns={{
        date: line.dueDate ? day(line.dueDate, today) : "—",
        note: `${KIND_LABELS[line.kind].toLowerCase()} · ${paidText(line)}`,
      }}
      name={named(line)}
      {...edit(line)}
    />
  );

  const notCountedRow = (line: PaymentLine) => {
    const state = [
      KIND_LABELS[line.kind].toLowerCase(),
      line.paid ? paidText(line) : null,
      "voce annullata",
    ]
      .filter(Boolean)
      .join(" · ");
    const due = line.dueDate ? day(line.dueDate, today) : null;
    return (
      <PaymentRow
        key={line.paymentId}
        testId={`payment-row-${line.paymentId}`}
        className="px-4"
        title={titleOf(line)}
        amount={money(line.amountCents)}
        detail={[due, state].filter(Boolean).join(" · ")}
        columns={{ date: due ?? "—", below: state }}
        name={named(line)}
        {...edit(line)}
      />
    );
  };

  const added = sheet?.kind === "add" ? sheet.row : null;
  const edited = sheet?.kind === "edit" ? paymentOf(sheet.paymentId) : undefined;
  const sheetItemId = added?.itemId ?? edited?.itemId;
  const sheetItem = snapshot.items.find((i) => i.id === sheetItemId);
  const siblings = snapshot.payments.filter((p) => p.itemId === sheetItemId);

  const header = (
    <PageHeader
      title="Pagamenti"
      trail={TRAILS["/budget/pagamenti"]}
      help="/budget"
      className="mb-0 md:mb-0"
    />
  );

  return (
    <div data-wide className="flex w-full flex-col gap-4">
      {header}
      {empty ? (
        <EmptyState
          title="Ancora nessun pagamento."
          action={
            suppliers.status === "off" ? null : (
              <Button asChild variant="outline">
                <Link href="/budget/fornitori">Vai ai fornitori</Link>
              </Button>
            )
          }
        />
      ) : (
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start xl:grid-cols-[300px_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-4">
            <Summary
              groups={groups}
              money={money}
              allPaid={
                index.length === 0 &&
                totals.remaining === 0 &&
                groups.forecast === 0 &&
                totals.paid > 0
              }
            />
            {index.length > 0 ? (
              <nav
                aria-label="Indice dei pagamenti"
                className={cn(CARD_BOX, "hidden px-5 py-2 lg:block")}
              >
                <ul>
                  {index.map((group) => (
                    <li key={group.id} className="border-border border-t first:border-t-0">
                      <a
                        href={`#group-${group.id}`}
                        className={cn(
                          "focus-visible:ring-ring flex min-h-11 items-center justify-between gap-3 rounded-md focus-visible:ring-2 focus-visible:outline-none",
                          group.late && "text-destructive font-semibold",
                        )}
                      >
                        <span className="min-w-0">{group.title}</span>
                        <span className={AMOUNT}>{money(group.total)}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : null}
            {suppliers.status === "off" ? null : (
              <Link
                href="/budget/fornitori"
                className={cn(
                  CARD_BOX,
                  "focus-visible:ring-ring hidden min-h-11 items-center gap-3 px-5 py-4 focus-visible:ring-2 focus-visible:outline-none lg:flex",
                )}
              >
                <span className="flex-1 font-semibold">Fornitori</span>
                {suppliers.status === "ready" ? (
                  <span className="text-muted-foreground text-sm">
                    {Object.keys(suppliers.data).length}
                  </span>
                ) : null}
                <ChevronRight aria-hidden className="text-muted-foreground size-5 shrink-0" />
              </Link>
            )}
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            {toPay.map((group) => (
              <Section key={group.id} group={group} total={money(group.total)}>
                {group.lines.map(openRow)}
              </Section>
            ))}
            {uncovered.length > 0 ? (
              <Section
                group={{ id: "uncovered", title: "Senza un pagamento", total: sum(uncovered) }}
                total={money(sum(uncovered))}
              >
                {uncovered.map((row) => (
                  <PaymentRow
                    key={row.itemId}
                    testId={`uncovered-row-${row.itemId}`}
                    className="px-4"
                    title={titleOf(row)}
                    amount={money(row.amountCents)}
                    detail="Restano senza un pagamento"
                    columns={{ date: "—", below: "restano senza un pagamento" }}
                    name={`${titleOf(row)}, ${money(row.amountCents)}`}
                    {...(canWrite ? { onAdd: () => openSheet({ kind: "add", row }) } : {})}
                  />
                ))}
              </Section>
            ) : null}
            {paid.length > 0 ? (
              <Fold title={`Pagati (${paid.length})`} total={money(sum(paid))}>
                {paid.map(paidRow)}
              </Fold>
            ) : null}
            {notCounted.length > 0 ? (
              <Fold title={`Non contati (${notCounted.length})`} note="voci annullate">
                {notCounted.map(notCountedRow)}
              </Fold>
            ) : null}
          </div>
        </div>
      )}

      {sheet && sheetItem && (added || edited) ? (
        <PaymentSheet
          key={edited?.id ?? `new-${sheetItem.id}`}
          open
          onOpenChange={(open) => {
            if (!open) closeSheet();
          }}
          item={sheetItem}
          payment={edited ?? null}
          siblings={siblings}
          today={today}
          partnerName={snapshot.partnerName}
          onStale={() => router.refresh()}
          {...(added
            ? {
                start: {
                  kind: siblings.some((p) => p.kind === "balance") ? "other" : "balance",
                  amountCents: added.amountCents,
                },
              }
            : {})}
        />
      ) : null}
      {actions.dialog}
    </div>
  );
}

/** "Da pagare", how much is paid, and why the rows add up to more when they do. */
function Summary({
  groups,
  money,
  allPaid,
}: {
  groups: PaymentGroups;
  money: (cents: Cents) => string;
  allPaid: boolean;
}) {
  const { totals, over, overItems, forecast } = groups;
  const only = overItems.length === 1 ? overItems[0]! : null;
  return (
    <section aria-labelledby="to-pay-heading" className={cn(CARD_BOX, "p-5")}>
      <h2
        id="to-pay-heading"
        tabIndex={-1}
        className="text-muted-foreground font-sans text-sm font-semibold"
      >
        Da pagare
      </h2>
      <p
        className="font-heading text-[3.25rem] leading-[3.5rem] [overflow-wrap:anywhere] lg:text-[2.75rem] xl:text-[3.5rem]"
        data-testid="to-pay"
      >
        {money(totals.remaining)}
      </p>
      {allPaid ? <p className="text-success font-semibold">Tutto pagato</p> : null}
      {forecast > 0 ? (
        <p className="text-muted-foreground text-sm" data-testid="forecast">
          più {money(forecast)} previsti, ancora da concordare
        </p>
      ) : null}
      {over > 0 ? (
        <p className="text-sm" data-testid="rows-over">
          Le righe fanno {money(over)} più del totale:{" "}
          {only ? (
            <>
              su{" "}
              <Link
                href={`/budget/${only.categoryId}`}
                className="text-primary -my-3 inline-block py-3 font-semibold underline underline-offset-4"
              >
                «{only.itemDescription}»
              </Link>
            </>
          ) : (
            "su qualche voce"
          )}{" "}
          i pagamenti superano il concordato.
        </p>
      ) : null}
      <StackedBar
        className="[&_[data-segment=primary]]:bg-success/50 mt-3"
        segments={[
          { value: totals.paid, tone: "yes", label: "Pagati" },
          { value: totals.remaining, tone: "primary", label: "Da pagare" },
        ]}
        legend={
          <p className="flex items-center gap-1.5 text-sm">
            <span aria-hidden className="bg-success size-[9px] shrink-0 rounded-full" />
            Pagati
            <span className={cn(AMOUNT, "ml-auto font-semibold")}>{money(totals.paid)}</span>
          </p>
        }
      />
    </section>
  );
}

/** A group of payments to make: its total ends where the amounts of its rows do. */
function Section({ group, total, children }: { group: Group; total: string; children: ReactNode }) {
  const heading = `heading-${group.id}`;
  return (
    <section id={`group-${group.id}`} aria-labelledby={heading} className="scroll-mt-4">
      <div
        className={cn(
          "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 pb-2",
          PAYMENT_COLUMNS,
          group.late && "text-destructive",
        )}
      >
        <h2
          id={heading}
          tabIndex={-1}
          className={cn(CARD_TITLE, "flex items-center gap-2 xl:col-span-2")}
        >
          {group.late ? <Clock aria-hidden className="size-[18px] shrink-0" /> : null}
          {group.title}
        </h2>
        <span className={cn(AMOUNT, "justify-self-end font-semibold")}>{total}</span>
      </div>
      <ul className={cn(CARD_BOX, "overflow-hidden")}>{children}</ul>
    </section>
  );
}

/** "Pagati" and "Non contati": folded until asked for. */
function Fold({
  title,
  note,
  total,
  children,
}: {
  title: string;
  note?: string;
  total?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section className={cn(CARD_BOX, "overflow-hidden")}>
      <h2 className="font-sans text-base">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className={cn(
            "focus-visible:ring-ring grid min-h-15 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2 text-left focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
            PAYMENT_COLUMNS,
          )}
        >
          <span className="flex min-w-0 items-center gap-2 xl:col-span-2">
            <ChevronDown aria-hidden className={cn("size-5 shrink-0", open && "rotate-180")} />
            <span className="min-w-0">
              <span className="block font-semibold">{title}</span>
              {note ? <span className="text-muted-foreground block text-sm">{note}</span> : null}
            </span>
          </span>
          {total ? (
            <span className={cn(AMOUNT, "justify-self-end font-semibold")}>{total}</span>
          ) : null}
        </button>
      </h2>
      {open ? <ul className="border-border border-t">{children}</ul> : null}
    </section>
  );
}
