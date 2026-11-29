"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  estimate as estimateOf,
  forPeopleText,
  resolvePeople,
  SOURCE_TEXT,
  withExtrasText,
  type CostItem,
  type Estimate,
  type PerPersonPrices,
  type ResolvedPeople,
} from "@/domain/location-costs";
import { formatEuroBig } from "@/lib/money";
import { CostBreakdown } from "./CostBreakdown";
import { GuestCountDialog } from "./GuestCountDialog";
import type { EstimateContext } from "./types";

/** Who the dialogs speak about; the same three values everywhere the number can be changed. */
export interface PeopleNames {
  partnerName: string;
  meName: string;
  /** Who changed the number last, when the page knows it. */
  writerName?: string | null;
}

export interface Computed {
  estimate: Estimate;
  resolved: ResolvedPeople;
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
): Computed {
  const resolved = resolvePeople(context.setting, context.counts, context.band);
  const people = context.writesReady ? resolved.people : { adults: 0, children: 0, infants: 0 };
  return { estimate: estimateOf(prices, items, people), resolved };
}

/** "per 92 persone · dalla lista invitati · Cambia" (or "Numero non disponibile · Cambia"). */
export function PeopleChange({
  context,
  resolved,
  showSource = false,
  partnerName,
  meName,
  writerName = null,
}: PeopleNames & {
  context: EstimateContext;
  resolved: ResolvedPeople;
  showSource?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [changedBy, setChangedBy] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const text = resolved.people
    ? `${forPeopleText(resolved.people)}${showSource ? ` · ${SOURCE_TEXT[resolved.source]}` : ""}`
    : "Numero non disponibile";
  return (
    <p className="text-muted-foreground flex flex-wrap items-center gap-x-2">
      <span>{text}</span>
      {context.writesReady ? (
        <>
          <span aria-hidden>·</span>
          <Button
            ref={button}
            type="button"
            variant="link"
            className="h-11 px-1"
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
            meName={meName}
            writerName={changedBy ?? writerName}
            onChanged={setChangedBy}
          />
        </>
      ) : null}
    </p>
  );
}

/**
 * The total of a location (AC5-AC7) with its people, the extras and "Mostra il calcolo". Used on the
 * card (`bare`: the row label already says "Totale stimato") and at the end of the cost sheet
 * (`live`: a polite status, so the total is read out without moving the focus).
 */
export function EstimateSummary({
  prices,
  items,
  context,
  bare = false,
  live = false,
  onAddCosts,
  ...names
}: PeopleNames & {
  prices: PerPersonPrices;
  items: readonly CostItem[];
  context: EstimateContext;
  bare?: boolean;
  live?: boolean;
  /** Empty state: "Aggiungi i costi" (the card opens the sheet; the sheet itself passes nothing). */
  onAddCosts?: () => void;
}) {
  const { estimate, resolved } = computeFor(prices, items, context);
  const { state } = estimate;
  const legacy = !context.writesReady;
  const total = formatEuroBig(estimate.total);
  const extras = withExtrasText(estimate);

  let body;
  if (state === "empty") {
    body = (
      <>
        <p className="font-semibold">Costi da inserire</p>
        {onAddCosts && context.writesReady ? (
          <Button type="button" variant="outline" className="self-start" onClick={onAddCosts}>
            Aggiungi i costi
          </Button>
        ) : null}
      </>
    );
  } else if (state === "unavailable") {
    body = (
      <>
        <p className="font-semibold">Numero non disponibile</p>
        <PeopleChange context={context} resolved={resolved} {...names} />
      </>
    );
  } else if (state === "incomplete" && !legacy) {
    body = (
      <>
        <p className="font-semibold">Incompleta: manca il prezzo a persona</p>
        <PeopleChange context={context} resolved={resolved} {...names} />
      </>
    );
  } else {
    body = (
      <>
        <p className="text-xl font-semibold tabular-nums">
          {bare ? total : `Totale stimato ${total}`}
        </p>
        {legacy ? null : state === "no_people" ? (
          <>
            <p>Nessuna persona nel numero scelto: conta solo ciò che si paga una volta sola.</p>
            <PeopleChange context={context} resolved={resolved} {...names} />
          </>
        ) : (
          <PeopleChange context={context} resolved={resolved} showSource {...names} />
        )}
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
      {...(live ? { role: "status", "aria-live": "polite" as const } : {})}
    >
      {body}
    </div>
  );
}
