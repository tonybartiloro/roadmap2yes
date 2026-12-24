"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, Clock } from "lucide-react";
import { MONTHS_LONG, formatLongDate, plural } from "@/components/format";
import { Button } from "@/components/ui/button";
import type { UpcomingPayment } from "@/domain/budget";
import { parsePlainDate, type PlainDate } from "@/lib/dates/plain-date";
import { cn } from "@/lib/utils";
import { dueText, KIND_LABELS } from "./model";
import { AMOUNT, CARD_BOX, CARD_TITLE, euroList } from "./parts";
import type { PaymentView } from "./types";

/** "15 gennaio": the soonest one needs no year unless it is another than the next. */
function dayMonth(date: PlainDate): string {
  const { month, day } = parsePlainDate(date);
  return `${day} ${MONTHS_LONG[month - 1]}`;
}

/**
 * "Prossimi pagamenti": the soonest stands out, the others follow. A phone shows one and a
 * computer three before "Altri N pagamenti".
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
  const money = euroList(upcoming.map((p) => p.amountCents));
  const more = (count: number) => (count === 1 ? "Altro 1 pagamento" : `Altri ${count} pagamenti`);

  return (
    <section aria-labelledby="upcoming-heading" className={cn(CARD_BOX, "p-5")}>
      <h2 id="upcoming-heading" className={CARD_TITLE}>
        Prossimi pagamenti
      </h2>
      {upcoming.length === 0 ? (
        <p className="text-muted-foreground mt-2" data-testid="upcoming-empty">
          Nessun pagamento in programma.
        </p>
      ) : (
        <ul className="mt-2 flex flex-col" data-testid="upcoming-payments">
          {upcoming.map((payment, index) => {
            const row = payments.find((p) => p.id === payment.paymentId);
            const first = index === 0;
            const due = payment.daysUntil < 0 ? formatLongDate : dayMonth;
            return (
              <li
                key={payment.paymentId}
                className={cn(
                  first &&
                    (payment.overdue
                      ? "bg-wine-soft rounded-[18px] px-4 py-3"
                      : "bg-gold-soft rounded-[18px] px-4 py-3"),
                  !first && "border-border border-b py-2 last:border-b-0",
                  !first && !open && (index < 3 ? "hidden lg:block" : "hidden"),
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
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col">
                    <Link
                      href={`/budget/${payment.categoryId}`}
                      scroll={false}
                      className="focus-visible:ring-ring -my-2.5 flex min-h-11 items-center rounded-md font-semibold [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
                    >
                      <span className="py-2.5">
                        {row ? `${KIND_LABELS[row.kind]} · ` : ""}
                        {payment.itemDescription}
                      </span>
                    </Link>
                    {first ? (
                      <span className="text-muted-foreground text-sm">{payment.categoryName}</span>
                    ) : (
                      <span className="text-muted-foreground flex items-center gap-1.5 text-sm">
                        {payment.overdue ? <Clock aria-hidden className="size-4 shrink-0" /> : null}
                        {payment.overdue ? `${dueText(payment.daysUntil)} · ` : ""}
                        {formatLongDate(payment.dueDate)} · {payment.categoryName}
                      </span>
                    )}
                  </div>
                  <span className={cn(AMOUNT, "font-semibold")}>{money(payment.amountCents)}</span>
                </div>
                {row && canWrite ? (
                  <Button
                    type="button"
                    variant={first ? "default" : "ghost"}
                    className={cn("mt-2", !first && "mt-0 -ml-4")}
                    onClick={() => onPaid(row)}
                  >
                    Segna pagato
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {upcoming.length > 1 ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className={cn(
            "text-primary focus-visible:ring-ring flex min-h-11 w-full items-center justify-between gap-2 rounded-md font-semibold focus-visible:ring-2 focus-visible:outline-none",
            upcoming.length <= 3 && "lg:hidden",
          )}
        >
          {open ? (
            "Mostra meno"
          ) : (
            <>
              <span className="lg:hidden">{more(upcoming.length - 1)}</span>
              <span className="hidden lg:inline">{more(upcoming.length - 3)}</span>
            </>
          )}
          <ChevronDown aria-hidden className={cn("size-5", open && "rotate-180")} />
        </button>
      ) : null}
      {upcoming.length > 0 ? (
        <p className="text-muted-foreground mt-1 text-sm">
          {plural(upcoming.length, "pagamento", "pagamenti")} da fare, in ordine di scadenza.
        </p>
      ) : null}
    </section>
  );
}
