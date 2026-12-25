"use client";

import { useRef, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  estimate as estimateOf,
  forPeopleText,
  hasTotal,
  incompleteText,
  NO_OPERATORS,
  NO_PEOPLE_MESSAGE,
  resolvePeople,
  SOURCE_TEXT,
  withExtrasText,
  type CostItem,
  type Estimate,
  type OperatorsInput,
  type PartyPrices,
  type PerPersonPrices,
  type ResolvedPeople,
} from "@/domain/location-costs";
import { formatEuroBig } from "@/lib/money";
import { CostBreakdown } from "./CostBreakdown";
import { GuestCountDialog } from "./GuestCountDialog";
import { NO_PARTY_PRICES, type EstimateContext } from "./types";

/** Who the dialogs speak about; the same three values everywhere the number can be changed. */
export interface PeopleNames {
  partnerName: string;
  /** No longer used by the views ("Cambiato da" comes from `writerName`); kept so callers compile. */
  meName?: string;
  /** Who changed the number last, when the page knows it. */
  writerName?: string | null;
}

export interface Computed {
  estimate: Estimate;
  resolved: ResolvedPeople;
  /** The counted operators (N) in this estimate: 0 below `operatorsReady` (AC12: hidden). */
  operators: number;
}

/**
 * The estimate of one location where it is shown (AC8: never stored, never a `bigint` prop). Old
 * schema (`writesReady = false`): no numbers exist, so the one-off costs (the legacy "Costo
 * indicativo") are counted with nobody else, which keeps BR7's total.
 */
export function computeFor(
  prices: PerPersonPrices,
  items: readonly CostItem[],
  context: EstimateContext,
  /** Last on purpose: it cannot be swapped with `prices` by mistake (REV-1). Absent = none. */
  partyPrices: PartyPrices = NO_PARTY_PRICES,
  /** Also last: the per-operator price; absent = not filled in. Ignored below `operatorsReady`. */
  operatorPriceCents: number | null = null,
): Computed {
  const resolved = resolvePeople(context.setting, context.counts, context.band);
  const none = { adults: 0, children: 0, infants: 0 };
  const people = context.writesReady ? resolved.people : { main: none, party: none };
  // Below `partyReady` there is no party price and no party person: the estimate is today's.
  const party = context.partyReady === true ? partyPrices : NO_PARTY_PRICES;
  // Below `operatorsReady` there are no operators: the estimate is today's (same rule as the server).
  const counted = context.operatorsReady === true ? (context.operators ?? 0) : 0;
  const operators: OperatorsInput =
    context.operatorsReady === true
      ? { count: counted, priceCents: operatorPriceCents }
      : NO_OPERATORS;
  return {
    estimate: estimateOf(prices, party, items, people, operators),
    resolved,
    operators: counted,
  };
}

/** "per 92 persone · dalla lista invitati · Cambia" (or "Numero non disponibile · Cambia"). */
export function PeopleChange({
  context,
  resolved,
  showSource = false,
  partnerName,
  writerName = null,
  text: textOverride,
  operators = 0,
  card = false,
}: PeopleNames & {
  context: EstimateContext;
  resolved: ResolvedPeople;
  showSource?: boolean;
  /** The counted operators, read-only: "per 92 persone · 5 operatori" (0 = as before). */
  operators?: number;
  /** In a card of its own (Costi stimati): the number, its source below, a button on the right. */
  card?: boolean;
  /** Replaces the people text (0 people: the explanation instead of "per 0 persone"). */
  text?: string;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const people = resolved.people ? forPeopleText(resolved.people, operators) : null;
  const source = showSource && resolved.people ? SOURCE_TEXT[resolved.source] : null;
  const text =
    textOverride ??
    (people ? [people, source].filter(Boolean).join(" · ") : "Numero non disponibile");
  // No "·" before "Cambia": a separator wrapped to the start of the next line dangles at 320 px.
  return (
    <div
      className={
        card
          ? "bg-card shadow-card flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg p-5 lg:rounded-xl"
          : "text-muted-foreground flex flex-wrap items-center gap-x-2"
      }
    >
      {card && !textOverride && people ? (
        <p className="min-w-0">
          <span className="block font-semibold first-letter:uppercase">{people}</span>{" "}
          <span className="text-muted-foreground block text-sm">{source}</span>
        </p>
      ) : (
        <span className={card ? "min-w-0 flex-1" : undefined}>{text}</span>
      )}
      {context.writesReady ? (
        <>
          <Button
            ref={button}
            type="button"
            variant={card ? "outline" : "link"}
            className={card ? "h-11" : "h-11 px-0 underline"}
            onClick={() => setOpen(true)}
          >
            Cambia
            <span className="sr-only"> il numero di persone</span>
          </Button>
          <GuestCountDialog
            open={open}
            onOpenChange={setOpen}
            returnFocus={button}
            context={context}
            partnerName={partnerName}
            writerName={writerName}
          />
        </>
      ) : null}
    </div>
  );
}

/**
 * The total of a location (AC5-AC7) with its people, the extras and "Mostra il calcolo". Used on the
 * card (`bare`: the row label already says "Totale stimato") and at the end of the cost sheet
 * (whose `CostsSection` wraps it in the polite status).
 */
export function EstimateSummary({
  prices,
  partyPrices,
  operatorPriceCents,
  items,
  context,
  bare = false,
  onAddCosts,
  ...names
}: PeopleNames & {
  prices: PerPersonPrices;
  /** The party price of the location; absent = none. */
  partyPrices?: PartyPrices;
  /** The per-operator price of the location; absent or `null` = not filled in. */
  operatorPriceCents?: number | null;
  items: readonly CostItem[];
  context: EstimateContext;
  bare?: boolean;
  /** Empty state: "Aggiungi i costi" (the card opens the sheet; the sheet itself passes nothing). */
  onAddCosts?: () => void;
}) {
  const { estimate, resolved, operators } = computeFor(
    prices,
    items,
    context,
    partyPrices,
    operatorPriceCents ?? null,
  );
  const { state } = estimate;
  const legacy = !context.writesReady;
  const total = formatEuroBig(estimate.total);
  const extras = withExtrasText(estimate);

  // Three fixed slots: the headline, "per N persone · Cambia", the rest. "Cambia" keeps its place
  // whatever the state, so its dialog stays open while the live total settles (R-10 QA-A).
  let head: ReactNode = null;
  let people: ReactNode = null;
  let rest: ReactNode = null;
  if (state === "empty") {
    head = <p className="font-semibold">Costi da inserire</p>;
    rest =
      onAddCosts && context.writesReady ? (
        // a text button: its padding is taken back, so the icon meets the text above
        <Button
          type="button"
          variant="ghost"
          className="-ml-3 self-start px-3"
          onClick={onAddCosts}
        >
          <Plus aria-hidden className="size-4" />
          Aggiungi i costi
        </Button>
      ) : null;
  } else if (state === "unavailable") {
    people = <PeopleChange context={context} resolved={resolved} {...names} />;
  } else if (state === "incomplete" && !legacy) {
    head = (
      <p className="font-semibold">{incompleteText(estimate.missing, estimate.missingOperators)}</p>
    );
    people = (
      <PeopleChange context={context} resolved={resolved} operators={operators} {...names} />
    );
  } else {
    head =
      legacy || hasTotal(estimate) ? (
        bare ? (
          <p className="font-heading text-[2.75rem] leading-[2.75rem] [overflow-wrap:anywhere] lining-nums">
            {total}
          </p>
        ) : (
          <p className="text-xl font-semibold tabular-nums">Totale stimato {total}</p>
        )
      ) : null;
    people = legacy ? null : state === "no_people" ? (
      <PeopleChange context={context} resolved={resolved} text={NO_PEOPLE_MESSAGE} {...names} />
    ) : (
      <PeopleChange
        context={context}
        resolved={resolved}
        showSource
        operators={operators}
        {...names}
      />
    );
    rest = (
      <>
        {extras ? <p className="tabular-nums">{extras}</p> : null}
        <CostBreakdown
          estimate={estimate}
          people={legacy ? null : resolved.people}
          source={resolved.source}
        />
      </>
    );
  }
  return (
    <div
      className="flex min-w-0 flex-col gap-1 break-words"
      data-testid="estimate-summary"
      data-state={state}
    >
      {head}
      {people}
      {rest}
    </div>
  );
}
