"use client";

import { useState } from "react";
import { formatEuroBig, formatEuroNb } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  fixedCents,
  hasTotal,
  incompleteText,
  sortByEstimate,
  withExtrasText,
  type Estimate,
} from "@/domain/location-costs";
import { computeFor, PeopleChange, type PeopleNames } from "./EstimateSummary";
import { OperatorsSummary } from "./OperatorsSummary";
import type { EstimateContext, OperatorsSummaryData } from "./types";
import type { OptionView } from "@/features/decisions/types";

interface Entry {
  option: OptionView;
  estimate: Estimate;
}

/** "Manca il prezzo a persona" / "Manca il prezzo party" / "Mancano il prezzo a persona e il prezzo party". */
const missingText = (missing: Estimate["missing"], missingOperators: boolean): string => {
  const text = incompleteText(missing, missingOperators).replace(/^Incompleta: /, "");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** Which optional parts exist on this schema (below them the row is as before). */
interface Ready {
  partyReady: boolean;
  operatorsReady: boolean;
}

function EntryRow({
  entry,
  discarded,
  partyReady,
  operatorsReady,
}: Ready & {
  entry: Entry;
  discarded: boolean;
}) {
  const { option, estimate: est } = entry;
  const { state } = est;
  const adult = option.pricePerPerson.adultCents;
  const partyAdult = partyReady ? (option.partyPricePerPerson?.adultCents ?? null) : null;
  const operatorPrice = operatorsReady ? (option.operatorPriceCents ?? null) : null;
  const prices = [
    adult !== null ? `Prezzo adulti ${formatEuroNb(adult)}` : null,
    partyAdult !== null ? `Prezzo party ${formatEuroNb(partyAdult)}` : null,
    operatorPrice !== null ? `Prezzo operatori ${formatEuroNb(operatorPrice)}` : null,
  ].filter(Boolean);
  const fixed = fixedCents(est);
  const extras = withExtrasText(est);
  return (
    <li className="border-border flex flex-col gap-0.5 border-t py-2 first:border-t-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <a
          href={`#option-${option.id}`}
          className="text-primary inline-flex min-h-11 min-w-0 items-center break-words underline underline-offset-4"
        >
          {option.title}
          {discarded ? <span className="text-muted-foreground">{" (scartata)"}</span> : null}
        </a>
        <span className="font-semibold tabular-nums">
          {state === "empty"
            ? "Costi da inserire"
            : state === "unavailable"
              ? "Numero non disponibile"
              : state === "incomplete"
                ? "Incompleta"
                : !hasTotal(est)
                  ? "Nessuna persona"
                  : formatEuroBig(est.total)}
        </span>
      </div>
      {state === "complete" || state === "no_people" ? (
        <div className="text-muted-foreground flex flex-col text-sm tabular-nums">
          {extras ? <span>{extras}</span> : null}
          {prices.length > 0 ? <span>{prices.join(" · ")}</span> : null}
          {fixed > 0n ? <span>Costi fissi {formatEuroBig(fixed)}</span> : null}
          {state === "no_people" ? <span>Nessuna persona nel numero scelto</span> : null}
        </div>
      ) : state === "incomplete" ? (
        <span className="text-muted-foreground text-sm">
          {missingText(est.missing, est.missingOperators)}
        </span>
      ) : null}
    </li>
  );
}

function Group({
  title,
  entries,
  partyReady,
  operatorsReady,
  discarded = false,
}: Ready & {
  title: string;
  entries: Entry[];
  discarded?: boolean;
}) {
  if (entries.length === 0) return null;
  return (
    <section className="flex flex-col">
      <h2 className="text-muted-foreground text-base font-semibold">{title}</h2>
      <ul>
        {entries.map((e) => (
          <EntryRow
            key={e.option.id}
            entry={e}
            discarded={discarded}
            partyReady={partyReady}
            operatorsReady={operatorsReady}
          />
        ))}
      </ul>
    </section>
  );
}

/**
 * "Costi a confronto" (AC9, D11): every live location with its total, cheapest first, then the
 * incomplete ones, then those whose number is unreadable, then those with no costs; discarded ones
 * in a closed part. Open at mount when at least two locations have costs; after that the user's own
 * toggle wins (no auto-toggle when a save changes the data). `quiet` (computer) starts closed. Hidden on the old schema (read-only, as before).
 */
export function CostCompare({
  options,
  context,
  operatorsSummary,
  quiet = false,
  ...names
}: PeopleNames & {
  options: readonly OptionView[];
  context: EstimateContext;
  /** The counted operators beneath the people line (list and link only with `budget/read`). */
  operatorsSummary?: OperatorsSummaryData | undefined;
  /** Under the cards of a computer: one closed row, the card only around what it opens. */
  quiet?: boolean;
}) {
  const entries: Entry[] = options.map((option) => ({
    option,
    estimate: computeFor(
      option.pricePerPerson,
      option.costItems,
      context,
      option.partyPricePerPerson,
      option.operatorPriceCents ?? null,
    ).estimate,
  }));
  const partyReady = context.partyReady === true;
  const operatorsReady = context.operatorsReady === true;
  const ready = { partyReady, operatorsReady };
  const live = entries.filter((e) => e.option.status !== "discarded");
  const dropped = entries.filter((e) => e.option.status === "discarded");
  const withCosts = entries.filter((e) => e.estimate.state !== "empty").length;
  const [open, setOpen] = useState(!quiet && withCosts >= 2);
  if (!context.writesReady || options.length === 0) return null;

  const { resolved, operators } = computeFor(
    options[0]!.pricePerPerson,
    options[0]!.costItems,
    context,
  );
  const sorted = sortByEstimate(live);
  const best = sorted.filter((e) => hasTotal(e.estimate) && e.estimate.state !== "incomplete");
  const incomplete = sorted.filter((e) => e.estimate.state === "incomplete");
  const noPeople = sorted.filter((e) => e.estimate.state === "no_people" && !hasTotal(e.estimate));
  const noNumber = sorted.filter((e) => e.estimate.state === "unavailable");
  const empty = sorted.filter((e) => e.estimate.state === "empty");
  return (
    <details
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className={cn(!quiet && "bg-card border-border rounded-lg border p-4")}
      data-testid="cost-compare"
    >
      <summary
        className={cn(
          "min-h-11 cursor-pointer py-2 font-semibold",
          !quiet && "font-heading text-section",
        )}
      >
        Costi a confronto
      </summary>
      <div
        className={cn(
          "flex flex-col gap-3",
          quiet ? "bg-card shadow-card mt-2 rounded-lg p-4 lg:rounded-xl" : "pt-2",
        )}
      >
        <PeopleChange
          context={context}
          resolved={resolved}
          showSource
          operators={operators}
          {...names}
        />
        {operatorsSummary ? <OperatorsSummary summary={operatorsSummary} /> : null}
        <Group title="Dal più economico" entries={best} {...ready} />
        <Group title="Incompleta" entries={incomplete} {...ready} />
        <Group title="Nessuna persona nel numero scelto" entries={noPeople} {...ready} />
        <Group title="Numero non disponibile" entries={noNumber} {...ready} />
        <Group title="Costi da inserire" entries={empty} {...ready} />
        {dropped.length > 0 ? (
          <details data-testid="cost-compare-discarded">
            <summary className="min-h-11 cursor-pointer py-2 font-semibold">
              Scartate ({dropped.length})
            </summary>
            <ul>
              {sortByEstimate(dropped).map((e) => (
                <EntryRow key={e.option.id} entry={e} discarded {...ready} />
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </details>
  );
}
