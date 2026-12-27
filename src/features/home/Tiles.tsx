import Link from "next/link";
import type { ReactNode } from "react";
import { CalendarCheck, MapPin, Users } from "lucide-react";
import { categoryIcon } from "@/components/category-icon";
import { NewYes } from "@/components/motion/NewYes";
import { formatShortDate, plural } from "@/components/format";
import { StackedBar } from "@/components/StackedBar";
import { Button } from "@/components/ui/button";
import { EMPTY_LEDGER, moneyOutlook, type UpcomingPayment } from "@/domain/budget";
import { formatEuro, formatEuroNb } from "@/lib/money";
import { CARD } from "./card";
import type { Answer, AnswersData, DayData, MoneyData } from "./box-data";
import type { PaymentsData } from "./types";

/**
 * The boxes of a computer (design §6: Risposte, Soldi, I vostri inviti) and of the special days.
 * Each title is the link to its section.
 */

const TILE = `${CARD} flex min-w-0 flex-col p-6`;

function TileTitle({ href, children }: { href: string; children: ReactNode }) {
  return (
    <h2 className="text-base font-semibold">
      <Link
        href={href}
        className="focus-visible:ring-ring -my-2.5 inline-flex min-h-11 items-center rounded-md underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
      >
        {children}
      </Link>
    </h2>
  );
}

const BIG = "font-heading text-[3.5rem] leading-[3.25rem] [overflow-wrap:anywhere]";

/** "Vengono" only when all of them said yes; otherwise who said what, and who has not. */
function answerWords({ yes, no, people }: Answer): { text: string; tone: string } {
  if (yes === people) return { text: people > 1 ? "Vengono" : "Viene", tone: "text-success" };
  if (no === people) {
    return { text: people > 1 ? "Non vengono" : "Non viene", tone: "text-destructive" };
  }
  const waiting = people - yes - no;
  const text = [
    yes > 0 ? `${yes} sì` : null,
    no > 0 ? `${no} no` : null,
    waiting > 0 ? `${waiting} in attesa` : null,
  ]
    .filter(Boolean)
    .join(", ");
  return { text, tone: "text-foreground" };
}

function ago(days: number): string {
  if (days === 0) return "oggi";
  return days === 1 ? "ieri" : `${days} giorni fa`;
}

export function AnswersTile({ data }: { data: AnswersData }) {
  const { total, yes, no, pending, latest } = data;
  return (
    <section aria-label="Risposte" className={`${TILE} relative`}>
      {/* in the empty corner beside the title */}
      <NewYes
        wedding={data.wedding ?? ""}
        ids={data.guestYes ?? []}
        radius={24}
        className="top-9 right-12"
      />
      <TileTitle href="/invitati">Risposte</TileTitle>
      {total === 0 ? (
        <Empty href="/invitati" action="Aggiungi gli invitati">
          Ancora nessun invitato in lista.
        </Empty>
      ) : yes + no === 0 ? (
        <Empty href="/invitati" action="Vai agli invitati">
          Ancora nessuna risposta. In lista: {plural(total, "persona", "persone")}.
        </Empty>
      ) : (
        <>
          <p className="mt-2.5 flex flex-wrap items-baseline gap-x-2">
            <span className={BIG}>{yes + no}</span>
            <span className="text-muted-foreground">su {plural(total, "persona", "persone")}</span>
          </p>
          <StackedBar
            className="mt-3"
            segments={[
              { value: yes, tone: "yes", label: `${yes} sì` },
              { value: no, tone: "no", label: `${no} no` },
              { value: pending, tone: "wait", label: `${pending} in attesa` },
            ]}
          />
          {latest.length > 0 ? (
            <ul className="mt-2">
              {latest.map((answer, i) => {
                const words = answerWords(answer);
                return (
                  <li
                    key={`${answer.name}-${i}`}
                    className="border-border flex items-center gap-3 border-t py-2.5 first:border-t-0 last:pb-0"
                  >
                    <span
                      aria-hidden
                      className="bg-soft grid size-[42px] shrink-0 place-items-center rounded-full font-semibold"
                    >
                      {answer.name.trim().charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      <span className="block font-semibold">{answer.name}</span>
                      <span className="text-muted-foreground block text-sm">
                        {ago(answer.daysAgo)}
                        {answer.fromGuest ? ", dal suo link" : ", segnata da voi"}
                      </span>
                    </span>
                    <span className={`${words.tone} shrink-0 text-sm font-semibold`}>
                      <span aria-hidden>● </span>
                      {words.text}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </>
      )}
    </section>
  );
}

function Empty({ href, action, children }: { href: string; action: string; children: ReactNode }) {
  return (
    <>
      <p className="text-muted-foreground mt-2.5">{children}</p>
      <Link
        href={href}
        className="text-primary focus-visible:ring-ring mt-1 inline-flex min-h-11 items-center self-start rounded-md font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
      >
        {action}
      </Link>
    </>
  );
}

/** How many categories of the estimate the tile lists. */
const TOP = 3;

export function MoneyTile({ data, payments }: { data: MoneyData; payments: PaymentsData | null }) {
  const { budgetCents, estimate, categories } = data;
  // The same count as Soldi.
  const { spent, free, over } = moneyOutlook(
    budgetCents,
    payments?.ledger ?? EMPTY_LEDGER,
    estimate,
  );
  return (
    <section aria-label="Soldi" className={TILE}>
      <TileTitle href="/budget">Soldi</TileTitle>
      {budgetCents === null ? (
        <Empty href="/budget" action="Definisci il budget">
          Budget da definire. Parti da una cifra indicativa: potrai cambiarla.
        </Empty>
      ) : spent !== null || over > 0 ? (
        <>
          <p className={`${BIG} mt-2.5 ${over > 0 ? "text-destructive" : ""}`}>
            {formatEuroNb(over > 0 ? over : free)}
          </p>
          <p className="text-muted-foreground">
            {over > 0 ? "oltre il budget di" : "liberi, su"} {formatEuroNb(budgetCents)}
          </p>
          <ul className="mt-2">
            {categories.slice(0, TOP).map((category) => {
              const share =
                estimate.state === "ready" && estimate.cents > 0
                  ? Math.round((category.cents / estimate.cents) * 100)
                  : 0;
              const Icon = categoryIcon(category.name);
              return (
                <li
                  key={category.name}
                  className="border-border flex items-center gap-3 border-t py-2.5 first:border-t-0 last:pb-0"
                >
                  <span
                    aria-hidden
                    className="bg-soft grid size-[42px] shrink-0 place-items-center rounded-full"
                  >
                    <Icon className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-2 font-semibold">
                      <span className="min-w-0 [overflow-wrap:anywhere]">{category.name}</span>
                      <span>{formatEuroNb(category.cents)}</span>
                    </span>
                    <span
                      aria-hidden
                      className="bg-muted my-1.5 block h-[7px] overflow-hidden rounded-full"
                    >
                      <span
                        className="bg-primary block h-full rounded-full"
                        style={{ width: `${share}%` }}
                      />
                    </span>
                    <span className="text-muted-foreground block text-sm">
                      {share}% dei Costi stimati
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <>
          <p className={`${BIG} mt-2.5`}>{formatEuroNb(budgetCents)}</p>
          <p className="text-muted-foreground">di budget</p>
          {estimate.state === "no_location" ? (
            <Empty href="/scelte/location" action="Scegli la location">
              Stima senza la location: manca la voce più grossa.
            </Empty>
          ) : (
            <Empty
              href="/budget"
              action={estimate.state === "partial" ? "Completa la stima" : "Stima i costi"}
            >
              {estimate.state === "partial"
                ? "Stima parziale: manca ancora qualche dato."
                : "Ancora nessun costo stimato."}
            </Empty>
          )}
        </>
      )}
      {payments && payments.upcoming.length > 0 ? (
        <div className="border-border mt-4 border-t pt-4">
          <h3 className="text-sm font-semibold">Pagamenti vicini</h3>
          <PaymentList payments={payments.upcoming} />
        </div>
      ) : null}
    </section>
  );
}

function dueText(payment: UpcomingPayment): string {
  const date = formatShortDate(payment.dueDate);
  if (payment.overdue) return `Scaduto il ${date}`;
  if (payment.daysUntil === 0) return "Scade oggi";
  if (payment.daysUntil === 1) return "Scade domani";
  return `Entro il ${date}`;
}

function PaymentList({ payments }: { payments: readonly UpcomingPayment[] }) {
  return (
    <ul>
      {payments.map((payment) => (
        <li key={payment.paymentId} className="border-border border-t first:border-t-0">
          <Link
            href="/budget"
            className="hover:bg-muted focus-visible:ring-ring -mx-2 flex min-h-11 items-center justify-between gap-3 rounded-md px-2 py-2 focus-visible:ring-2 focus-visible:outline-none"
          >
            <span className="min-w-0 [overflow-wrap:anywhere]">
              <span className="block font-semibold">
                {payment.supplierName ?? payment.itemDescription}
              </span>
              <span
                className={`block text-sm ${payment.overdue ? "text-destructive" : "text-muted-foreground"}`}
              >
                {payment.categoryName} · {dueText(payment)}
              </span>
            </span>
            <span className="shrink-0 font-semibold tabular-nums">
              {formatEuro(payment.amountCents)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The payments as their own card: on the phone, and after the wedding everywhere. */
export function PaymentsCard({
  title,
  payments,
  className = "",
}: {
  title: string;
  payments: readonly UpcomingPayment[];
  className?: string;
}) {
  return (
    <section
      aria-label={title}
      className={`${CARD} flex min-w-0 flex-col justify-center p-[18px] lg:p-6 ${className}`}
    >
      <h2 className="text-base font-semibold">{title}</h2>
      <PaymentList payments={payments} />
    </section>
  );
}

/** "Godetevi la giornata": the hour, the place and who is coming, only what is known. */
export function DayCard({ data }: { data: DayData }) {
  const rows: { icon: ReactNode; title: string; detail: string | null }[] = [];
  if (data.time) {
    rows.push({
      icon: <CalendarCheck />,
      title: "Cerimonia",
      detail: `ore ${data.time.replace(":", ".")}`,
    });
  }
  if (data.place) {
    rows.push({ icon: <MapPin />, title: data.place.name, detail: data.place.town });
  }
  if (data.guests) {
    const { coming, tables } = data.guests;
    rows.push({
      icon: <Users />,
      title: `${plural(coming, "persona vi aspetta", "persone vi aspettano")}`,
      detail: tables > 0 ? plural(tables, "tavolo", "tavoli") : null,
    });
  }
  return (
    <section
      aria-label="Godetevi la giornata"
      className={`${CARD} flex min-w-0 flex-col justify-center p-[18px] lg:p-[26px]`}
    >
      <h2 className="text-section lg:text-4xl">Godetevi la giornata</h2>
      {rows.length > 0 ? (
        <ul className="mt-2">
          {rows.map((row) => (
            <li
              key={row.title}
              className="border-border flex items-center gap-3 border-t py-2.5 first:border-t-0 last:pb-0"
            >
              <span
                aria-hidden
                className="bg-soft grid size-[42px] shrink-0 place-items-center rounded-full [&_svg]:size-5"
              >
                {row.icon}
              </span>
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <span className="block font-semibold">{row.title}</span>
                {row.detail ? (
                  <span className="text-muted-foreground block text-sm">{row.detail}</span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {/* a plain link: `/giorno` is always a whole page load */}
      <Button asChild className="mt-4 w-full sm:w-fit">
        <a href="/giorno">Apri la pagina del giorno</a>
      </Button>
    </section>
  );
}
