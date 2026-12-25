import type { ReactNode } from "react";
import { MapPin } from "lucide-react";
import { parsePlainDate, type PlainDate } from "@/lib/dates/plain-date";
import { cn } from "@/lib/utils";
import { MONTHS_SHORT, formatDayMonth, formatShortDate } from "./format";
import { ReferenceBadge } from "./ReferenceBadge";

export interface DateScenarioItem {
  id: string;
  label: string;
  kind: "fixed" | "period";
  /** The date, or the first day of the period. */
  dateFrom: PlainDate;
  /** Last day of a period. */
  dateTo?: PlainDate;
  /** Name of the linked candidate location (AC60). */
  locationName?: string | null;
  /** This scenario is the reference of the Percorso. */
  isReference?: boolean;
  referenceStatus?: "provisional" | "definitive";
  /** Who set the reference by hand (badge "scelto da …"). */
  referenceSetBy?: string | null;
  /** Shown as "scartata" once another date was chosen. */
  discarded?: boolean;
}

/** Title of a scenario: its label, or a neutral one when the label is empty or just a raw date. */
export function scenarioTitle(item: DateScenarioItem): string {
  const label = item.label.trim();
  if (label && !/^\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}$/.test(label)) return label;
  return item.kind === "period" ? "Periodo" : "Data fissa";
}

/** "14 mag 2028" or, for a period, "mag–giu 2028 · calcolata dal 1 mag". */
export function scenarioDateText(item: DateScenarioItem): string {
  if (item.kind === "fixed") return formatShortDate(item.dateFrom);
  const from = parsePlainDate(item.dateFrom);
  const to = item.dateTo ? parsePlainDate(item.dateTo) : from;
  const start = MONTHS_SHORT[from.month - 1];
  const end = MONTHS_SHORT[to.month - 1];
  const range =
    from.year === to.year
      ? from.month === to.month
        ? `${start} ${from.year}`
        : `${start}–${end} ${from.year}`
      : `${start} ${from.year}–${end} ${to.year}`;
  return `${range} · calcolata dal ${formatDayMonth(item.dateFrom)}`;
}

/** The card's title: the date (or the months) alone. */
const dateTitle = (item: DateScenarioItem): string => scenarioDateText(item).split(" · ")[0]!;

/** Under the title: the label or the kind, and for a period the day it is computed from. */
const dateKind = (item: DateScenarioItem): string =>
  [scenarioTitle(item), ...scenarioDateText(item).split(" · ").slice(1)].join(" · ");

/**
 * List of date scenarios (fixed date or period) with the reference badge and the linked location.
 * Used by onboarding, Impostazioni and Scelte; each screen injects its actions through `actions`.
 */
export function DateScenarioList({
  items,
  actions,
  emptyText = "Ancora nessuna data.",
  className,
  itemClassName,
  actionsClassName,
  tags,
}: {
  items: readonly DateScenarioItem[];
  actions?: (item: DateScenarioItem) => ReactNode;
  emptyText?: string;
  className?: string;
  /** Per card: the choice screen lines the rows of the cards up (subgrid). */
  itemClassName?: (item: DateScenarioItem) => string;
  actionsClassName?: string;
  /** More tags, on the row of the reference badge. */
  tags?: (item: DateScenarioItem) => ReactNode;
}) {
  if (items.length === 0) {
    return <p className="text-muted-foreground">{emptyText}</p>;
  }
  return (
    <ul className={cn("flex flex-col gap-3", className)} data-slot="date-scenario-list">
      {items.map((item) => (
        <li
          key={item.id}
          className={cn(
            "bg-card shadow-card flex flex-col gap-2 rounded-lg p-4 lg:rounded-xl",
            item.discarded && "text-muted-foreground",
            itemClassName?.(item),
          )}
        >
          {/* same anatomy as a location card: the date as title, what it is below, then tags */}
          <div className="min-w-0">
            <p className="font-heading text-section font-semibold break-words tabular-nums">
              {dateTitle(item)}
            </p>
            <p className="text-muted-foreground text-sm break-words">{dateKind(item)}</p>
          </div>
          {/* always there: with subgrid every card needs the same rows */}
          <div data-tags className="flex flex-wrap items-center gap-2 max-lg:empty:hidden">
            {tags?.(item)}
            {item.isReference && item.referenceStatus ? (
              <ReferenceBadge
                status={item.referenceStatus}
                setBy={item.referenceSetBy}
                locationName={item.locationName}
              />
            ) : item.locationName ? (
              <ReferenceBadgeLocationOnly name={item.locationName} />
            ) : null}
            {item.discarded ? <span className="text-sm">Scartata</span> : null}
          </div>
          {actions ? (
            <div className={cn("flex flex-wrap gap-2", actionsClassName)}>{actions(item)}</div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function ReferenceBadgeLocationOnly({ name }: { name: string }) {
  return (
    <p className="text-muted-foreground inline-flex items-center gap-1 text-sm">
      <MapPin aria-hidden className="size-4" />
      <span>
        <span className="sr-only">Location collegata: </span>
        {name}
      </span>
    </p>
  );
}
