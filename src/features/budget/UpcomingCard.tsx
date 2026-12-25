"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarCheck, ChevronDown, ChevronRight, Clock } from "lucide-react";
import { MONTHS_LONG, formatLongDate } from "@/components/format";
import { useWide } from "@/components/SideColumn";
import { Button } from "@/components/ui/button";
import type { UpcomingPayment } from "@/domain/budget";
import { parsePlainDate, type PlainDate } from "@/lib/dates/plain-date";
import { cn } from "@/lib/utils";
import { dueText, KIND_LABELS } from "./model";
import { AMOUNT, CARD_BOX, CARD_TITLE, euroList } from "./parts";
import type { PaymentView } from "./types";

/** "15 gennaio": the soonest one needs no year, unless it is late by about a year or more. */
function dayMonth(date: PlainDate): string {
  const { month, day } = parsePlainDate(date);
  return `${day} ${MONTHS_LONG[month - 1]}`;
}

const FOOT_ROW =
  "text-primary focus-visible:ring-ring flex min-h-11 w-full items-center justify-between gap-2 rounded-md font-semibold focus-visible:ring-2 focus-visible:outline-none";

/**
 * "Prossimi pagamenti": who is paid first, kind and date below; the soonest stands out. A phone
 * shows one before "Altri N pagamenti", a computer three; all of them are on their own page.
 */
export function UpcomingCard({
  upcoming,
  payments,
  canWrite,
  onPaid,
}: {
  upcoming: readonly UpcomingPayment[];
  payments: readonly PaymentView[];
  canWrite: boolean;
  onPaid: (payment: PaymentView) => void;
}) {
  const [open, setOpen] = useState(false);
  // Below 1024 px the link opens a page, which starts at its top.
  const wide = useWide();
  const money = euroList(upcoming.map((p) => p.amountCents));
  const others = upcoming.length - 1;

  return (
    <section aria-labelledby="upcoming-heading" className={cn(CARD_BOX, "flex flex-col p-5")}>
      <h2 id="upcoming-heading" className={CARD_TITLE}>
        Prossimi pagamenti
      </h2>
      {upcoming.length === 0 ? (
        // Beside a taller total the sentence sits in the middle of what is left.
        <div className="text-muted-foreground mt-2 lg:flex lg:flex-1 lg:flex-col lg:items-center lg:justify-center lg:gap-2 lg:text-center">
          <CalendarCheck aria-hidden className="text-primary hidden size-8 lg:block" />
          <p data-testid="upcoming-empty">Nessun pagamento in programma.</p>
        </div>
      ) : (
        <ul className="mt-2 flex flex-col" data-testid="upcoming-payments">
          {upcoming.map((payment, index) => {
            const row = payments.find((p) => p.id === payment.paymentId);
            const first = index === 0;
            const due = payment.daysUntil < -300 ? formatLongDate : dayMonth;
            const title = payment.supplierName ?? payment.itemDescription;
            const kind = payment.kind ? KIND_LABELS[payment.kind] : null;
            const paid =
              row && canWrite ? (
                <Button
                  type="button"
                  variant={first ? "default" : "ghost"}
                  // the words, not the padding, end under the amounts
                  className={cn(first ? "mt-2 self-start" : "-my-2 -mr-2 ml-auto shrink-0 px-2")}
                  onClick={() => onPaid(row)}
                >
                  Segna pagato
                </Button>
              ) : null;
            return (
              <li
                key={payment.paymentId}
                className={cn(
                  first && "flex flex-col rounded-[18px] px-4 py-3",
                  first && (payment.overdue ? "bg-wine-soft" : "bg-gold-soft"),
                  !first && "border-border flex-col border-b py-2 last:border-b-0",
                  !first && (open ? "flex" : index < 3 ? "hidden lg:flex" : "hidden"),
                  index >= 3 && "lg:hidden",
                )}
              >
                {first ? (
                  <p
                    className={cn(
                      "flex items-center gap-1.5 text-sm font-semibold",
                      payment.overdue ? "text-destructive" : "text-gold-text",
                    )}
                  >
                    {payment.overdue ? <Clock aria-hidden className="size-4 shrink-0" /> : null}
                    {dueText(payment.daysUntil)} · {due(payment.dueDate)}
                  </p>
                ) : null}
                <div className="flex items-center justify-between gap-3">
                  <Link
                    href={`/budget/${payment.categoryId}`}
                    scroll={!wide}
                    aria-label={
                      payment.supplierName ? `${title} · ${payment.itemDescription}` : undefined
                    }
                    className="focus-visible:ring-ring relative min-w-0 rounded-md font-semibold [overflow-wrap:anywhere] underline-offset-4 after:absolute after:inset-x-0 after:-inset-y-2.5 hover:underline focus-visible:ring-2 focus-visible:outline-none"
                  >
                    {title}
                  </Link>
                  <span className={cn(AMOUNT, "font-semibold")}>{money(payment.amountCents)}</span>
                </div>
                {first ? (
                  <>
                    <p className="text-muted-foreground text-sm [overflow-wrap:anywhere]">
                      {kind ? `${kind} · ` : ""}
                      {payment.categoryName}
                    </p>
                    {paid}
                  </>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <p
                      className={cn(
                        "min-w-0 text-sm",
                        payment.overdue ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {payment.overdue ? (
                        <Clock aria-hidden className="mr-1.5 inline size-4 align-[-3px]" />
                      ) : null}
                      {kind ? `${kind} · ` : ""}
                      {payment.overdue ? `${dueText(payment.daysUntil)} · ` : ""}
                      {formatLongDate(payment.dueDate)}
                    </p>
                    {paid}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {/* At the foot of a card made taller by the total beside it. */}
      <div className="mt-auto">
        {others > 0 ? (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className={cn(FOOT_ROW, "lg:hidden")}
          >
            {open
              ? "Mostra meno"
              : others === 1
                ? "Altro 1 pagamento"
                : `Altri ${others} pagamenti`}
            <ChevronDown aria-hidden className={cn("size-5", open && "rotate-180")} />
          </button>
        ) : null}
        <Link href="/budget/pagamenti" className={cn(FOOT_ROW, "mt-1")}>
          Tutti i pagamenti
          <ChevronRight aria-hidden className="size-5" />
        </Link>
      </div>
    </section>
  );
}
