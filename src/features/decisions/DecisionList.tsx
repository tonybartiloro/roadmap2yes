"use client";

import Link, { useLinkStatus } from "next/link";
import { Check, ChevronRight, Wallet } from "lucide-react";
import { formatDayMonth, plural } from "@/components/format";
import { EmptyState } from "@/components/EmptyState";
import { Badge } from "@/components/ui/badge";
import { diffDays, type PlainDate } from "@/lib/dates/plain-date";
import { cn } from "@/lib/utils";
import { defaultScenarioTitle, formatChosenDay, weekdayName } from "./model";
import type { DecisionListItem } from "./types";

const LABELS: Record<string, string> = { date: "La data", location: "La location" };

/** "tra 254 giorni"; nothing once the day is past. */
function countdown(today: PlainDate, date: PlainDate): string | null {
  const days = diffDays(today, date);
  if (days < 0) return null;
  if (days === 0) return "oggi";
  return days === 1 ? "domani" : `tra ${days} giorni`;
}

/** The big value of a card and the lines under it (design §4). */
function cardText(item: DecisionListItem, today: PlainDate): { value: string; lines: string[] } {
  const taken = item.state === "taken";
  const by =
    taken && item.chosenByName
      ? `Scelta da ${item.chosenByName}${item.chosenAt ? `, ${formatChosenDay(item.chosenAt)}` : ""}`
      : null;
  if (item.type === "date" && item.date) {
    const { kind, dateFrom, dateTo } = item.date;
    const value = defaultScenarioTitle({ kind, dateFrom, dateTo, locationOptionId: null });
    const when =
      kind === "fixed"
        ? [weekdayName(dateFrom), countdown(today, dateFrom)].filter(Boolean).join(" · ")
        : `calcolata dal ${formatDayMonth(dateFrom)}`;
    const last = taken ? by : plural(item.optionCount, "data, per ora", "date a confronto");
    return { value, lines: [when, last].filter((line): line is string => Boolean(line)) };
  }
  if (taken && item.chosenText) {
    return {
      value: item.chosenText,
      lines: [item.comune, by].filter((line): line is string => Boolean(line)),
    };
  }
  const count =
    item.optionCount === 0
      ? item.type === "date"
        ? "Nessuna data ancora"
        : "Nessuna opzione ancora"
      : item.optionCount === 1
        ? item.type === "date"
          ? "1 data, per ora"
          : "1 opzione, per ora"
        : item.type === "date"
          ? `${item.optionCount} date a confronto`
          : `${item.optionCount} opzioni da confrontare`;
  return { value: item.question, lines: [count] };
}

function Pill({ item }: { item: DecisionListItem }) {
  if (item.state === "taken") {
    return (
      <Badge variant="secondary" className="text-success">
        <Check aria-hidden className="size-4" />
        Scelta
      </Badge>
    );
  }
  if (item.state === "review") return <Badge variant="provisional">Da rivedere</Badge>;
  if (item.type === "date" && item.date) return <Badge variant="provisional">Provvisoria</Badge>;
  return <Badge variant="secondary">Aperta</Badge>;
}

/** The tapped card says it is waiting: the two addresses share a segment, so no skeleton shows. */
function Waiting() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      data-pending={pending || undefined}
      className={cn(
        "bg-primary absolute inset-x-6 bottom-1.5 h-0.5 rounded-full opacity-0",
        pending && "opacity-100 delay-100 motion-safe:animate-pulse",
      )}
    />
  );
}

/** The two choices with their state: the list of a phone, the left column of a computer. */
export function DecisionList({
  items,
  today,
  costsReady = false,
  selected = null,
  wide = false,
  className,
}: {
  items: readonly DecisionListItem[];
  today: PlainDate;
  costsReady?: boolean;
  /** Key of the choice shown beside, on a computer. */
  selected?: string | null;
  wide?: boolean;
  className?: string;
}) {
  if (items.length === 0) {
    return (
      <EmptyState
        className={className}
        title="Ancora nessuna scelta"
        description="Le scelte compaiono qui appena finisci di impostare il vostro matrimonio."
      />
    );
  }
  return (
    <div className={cn("flex min-w-0 flex-col gap-3 lg:gap-4", className)}>
      <p className="text-muted-foreground -mt-2 lg:hidden">Le decisioni grandi, una alla volta.</p>
      <ul
        className="flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:gap-4 xl:flex xl:items-stretch"
        data-testid="decision-list"
      >
        {items.map((item) => {
          const { value, lines } = cardText(item, today);
          const current = selected === item.key;
          return (
            <li key={item.id} className="flex">
              <Link
                href={`/scelte/${item.key}`}
                scroll={!wide}
                aria-current={current ? "page" : undefined}
                data-testid={`decision-link-${item.key}`}
                data-opens=""
                className={cn(
                  "bg-card shadow-card hover:bg-muted focus-visible:ring-ring relative flex min-w-0 flex-1 flex-col gap-1 rounded-lg p-5 focus-visible:ring-2 focus-visible:outline-none lg:rounded-xl",
                  current && "inset-ring-primary inset-ring-2",
                )}
              >
                <span className="text-muted-foreground flex items-center justify-between gap-2 text-sm">
                  <span>{LABELS[item.key] ?? "Scelta"}</span>
                  <Pill item={item} />
                </span>
                <span className="font-heading text-[30px] leading-9 font-semibold text-balance break-words">
                  {value}
                </span>
                {lines.map((line) => (
                  <span key={line} className="text-muted-foreground text-sm break-words">
                    {line}
                  </span>
                ))}
                <Waiting />
              </Link>
            </li>
          );
        })}
      </ul>
      {costsReady ? (
        <Link
          href="/budget/costi"
          className="bg-card shadow-card hover:bg-muted focus-visible:ring-ring flex min-h-11 items-center gap-3 rounded-lg p-4 focus-visible:ring-2 focus-visible:outline-none lg:hidden"
        >
          <span className="bg-muted text-primary flex size-10 shrink-0 items-center justify-center rounded-full">
            <Wallet aria-hidden className="size-5" />
          </span>
          <span className="min-w-0 flex-1 font-semibold">Altri costi della coppia</span>
          <ChevronRight aria-hidden className="text-muted-foreground size-5 shrink-0" />
        </Link>
      ) : null}
    </div>
  );
}
