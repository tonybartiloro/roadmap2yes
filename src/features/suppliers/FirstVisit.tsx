"use client";

import { createElement, type ReactNode } from "react";
import { CalendarDays, Check, Clock, Mail, MapPin, Phone, Plus } from "lucide-react";
import { categoryIcon } from "@/components/category-icon";
import { Button } from "@/components/ui/button";
import { AMOUNT, CARD_BOX, CARD_TITLE } from "@/features/budget/parts";
import type { BudgetSnapshot, ItemView } from "@/features/budget/types";
import { formatEuroNb } from "@/lib/money";
import { cn } from "@/lib/utils";
import { itemAmount } from "./list-model";
import type { SupplierOffer } from "./offers";
import type { SupplierStart } from "./types";

/** What the page knows about the chosen location beyond the offer. */
export interface LocationDetails {
  readonly comune: string | null;
  /** "per 90 persone"; `null` when the numbers are not readable. */
  readonly people: string | null;
}

const startOf = ({ source }: SupplierOffer): SupplierStart =>
  source.kind === "location"
    ? { kind: "location", locationOptionId: source.locationOptionId }
    : { kind: "cost", otherCostId: source.otherCostId };

/** The Soldi item an offer already has, if any. */
export function offerItem(offer: SupplierOffer, items: readonly ItemView[]): ItemView | null {
  const { source } = offer;
  return (
    items.find((item) =>
      source.kind === "location"
        ? item.locationOptionId === source.locationOptionId
        : item.otherCostId === source.otherCostId,
    ) ?? null
  );
}

function Circle({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "bg-muted text-primary grid size-10 shrink-0 place-items-center rounded-full",
        className,
      )}
    >
      {children}
    </span>
  );
}

function LocationCard({
  offer,
  item,
  details,
  onAdd,
}: {
  offer: SupplierOffer;
  item: ItemView | null;
  details: LocationDetails;
  onAdd: () => void;
}) {
  const amount = item ? itemAmount(item) : offer.estimateCents;
  const words = item ? "Già in Soldi" : details.people ? `Stimato ${details.people}` : "Stimato";
  return (
    <section
      aria-label="La location che avete scelto"
      className="bg-wine-soft shadow-card flex flex-col rounded-lg p-4 lg:rounded-xl lg:p-5"
    >
      <div className="flex items-start gap-3.5">
        <Circle className="bg-card size-14">
          <MapPin className="size-[26px]" />
        </Circle>
        <div className="min-w-0">
          <p className="text-sm font-semibold">La location che avete scelto</p>
          {/* An h3 is in Figtree: the display face goes on the words. */}
          <h3>
            <span className="font-heading text-section block [overflow-wrap:anywhere]">
              {offer.title}
            </span>
          </h3>
          {details.comune ? <p className="text-sm">{details.comune}</p> : null}
        </div>
      </div>
      {amount !== null ? (
        <p className="border-foreground/15 mt-3 flex flex-wrap items-baseline justify-between gap-x-3 border-t pt-3">
          <span>{words}</span>
          <span className="font-heading ml-auto text-[2rem] leading-9 whitespace-nowrap lining-nums tabular-nums">
            {formatEuroNb(amount)}
          </span>
        </p>
      ) : null}
      <div className="mt-3.5 flex flex-wrap items-center gap-3">
        <Button type="button" className="w-full lg:w-auto" onClick={onAdd}>
          <Plus aria-hidden />
          Aggiungi come fornitore
        </Button>
        {!item && offer.estimateCents !== null ? (
          <p className="hidden text-sm lg:block">Nome, categoria e cifra sono già scritti.</p>
        ) : null}
      </div>
    </section>
  );
}

function CostCard({
  offer,
  item,
  category,
  onAdd,
}: {
  offer: SupplierOffer;
  item: ItemView | null;
  category: string;
  onAdd: () => void;
}) {
  const amount = item ? itemAmount(item) : offer.estimateCents;
  return (
    // The last of an odd number takes the whole row: no hole beside it.
    <li className={cn(CARD_BOX, "flex flex-col gap-4 p-4 lg:p-5 lg:odd:last:col-span-2")}>
      <div className="flex items-center gap-3">
        <Circle>
          {createElement(categoryIcon(category || offer.title), { className: "size-5" })}
        </Circle>
        <div className="min-w-0 flex-1">
          <h3 className={cn(CARD_TITLE, "[overflow-wrap:anywhere]")}>{offer.title}</h3>
          <p className="text-muted-foreground text-sm">{category}</p>
        </div>
        {amount !== null ? (
          <p className="text-right">
            <span className={cn(AMOUNT, "block font-semibold")}>{formatEuroNb(amount)}</span>
            <span className="text-muted-foreground block text-sm">
              {item ? "Già in Soldi" : "stimato"}
            </span>
          </p>
        ) : null}
      </div>
      <Button
        type="button"
        variant="outline"
        className="mt-auto w-full"
        aria-label={`Aggiungi come fornitore ${offer.title}`}
        onClick={onAdd}
      >
        <Plus aria-hidden />
        Aggiungi come fornitore
      </Button>
    </li>
  );
}

const EXAMPLE = [
  {
    title: "Acconto",
    text: "pagato il giorno dell’accordo",
    amount: 60_000,
    icon: <Check className="text-success size-5" />,
  },
  {
    title: "Saldo",
    text: "entro il giorno del matrimonio",
    amount: 130_000,
    icon: <CalendarDays className="text-gold-text size-5" />,
  },
];

const WHY = [
  [Phone, "Il numero da chiamare, a un tocco."],
  [Clock, "Le scadenze in ordine, anche in Soldi e in Home."],
  [Mail, "Il riepilogo del lunedì dice chi pagare."],
] as const;

function WhatYouKeep() {
  return (
    <aside aria-labelledby="keep-heading" className={cn(CARD_BOX, "hidden p-7 lg:block")}>
      <h2 id="keep-heading" className="text-section">
        Cosa tenete qui
      </h2>
      <p className="text-muted-foreground">Per ogni fornitore, in un foglio solo.</p>
      <div className="bg-background mt-4 rounded-[20px] p-4">
        <p className="text-muted-foreground text-sm font-semibold">Per esempio</p>
        <ul>
          {EXAMPLE.map((step) => (
            <li
              key={step.title}
              className="border-border grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 border-b py-2.5"
            >
              <Circle className="bg-card">{step.icon}</Circle>
              <span>
                <span className="block font-semibold">{step.title}</span>
                <span className="text-muted-foreground block text-sm">{step.text}</span>
              </span>
              <span className={cn(AMOUNT, "font-semibold")}>{formatEuroNb(step.amount)}</span>
            </li>
          ))}
        </ul>
        <p className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] gap-3 pt-3 font-semibold">
          <span />
          <span>Concordato</span>
          <span className={AMOUNT}>{formatEuroNb(190_000)}</span>
        </p>
      </div>
      <ul className="mt-5 flex flex-col gap-3.5">
        {WHY.map(([Icon, text]) => (
          <li key={text} className="flex items-start gap-3">
            <Icon aria-hidden className="text-primary mt-0.5 size-5 shrink-0" />
            {text}
          </li>
        ))}
      </ul>
    </aside>
  );
}

/**
 * The first time: what the couple already has (the chosen location, the counted costs), then the
 * categories; beside them on a computer, what a supplier keeps. `children` is shown below the
 * offers (the items without a supplier).
 */
export function FirstVisit({
  offers,
  snapshot,
  details,
  onAdd,
  children,
}: {
  offers: readonly SupplierOffer[];
  snapshot: BudgetSnapshot;
  details: LocationDetails;
  onAdd: (start: SupplierStart) => void;
  children?: ReactNode;
}) {
  const location = offers.find((o) => o.source.kind === "location");
  const costs = offers.filter((o) => o.source.kind === "cost");
  const categoryName = (id: string | null) =>
    snapshot.categories.find((c) => c.id === id)?.name ?? "";
  const covered = new Set(offers.map((o) => o.categoryId));
  const others = snapshot.categories.filter((c) => !covered.has(c.id) && c.defaultKey !== "altro");
  // Equal bottoms as long as the left side is not much taller than the example.
  const stretch = offers.length > 0 && offers.length <= 3;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground text-lg leading-7 lg:-mt-2.5">
        Chi vi accompagna quel giorno: quanto avete concordato, quando pagare e a che numero
        chiamare.
      </p>
      {offers.length > 0 ? (
        <h2 className={cn(CARD_TITLE, "lg:mt-1.5")}>Cominciate da quello che avete già</h2>
      ) : null}
      <div
        className={cn(
          "flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_420px]",
          !stretch && "lg:items-start",
        )}
      >
        <div className="flex min-w-0 flex-col gap-4">
          {location ? (
            <LocationCard
              offer={location}
              item={offerItem(location, snapshot.items)}
              details={details}
              onAdd={() => onAdd(startOf(location))}
            />
          ) : null}
          {costs.length > 0 ? (
            <ul className="flex flex-col gap-4 lg:grid lg:grid-cols-2">
              {costs.map((offer) => (
                <CostCard
                  key={offer.title + (offer.source.kind === "cost" ? offer.source.otherCostId : "")}
                  offer={offer}
                  item={offerItem(offer, snapshot.items)}
                  category={categoryName(offer.categoryId)}
                  onAdd={() => onAdd(startOf(offer))}
                />
              ))}
            </ul>
          ) : null}
          <section aria-labelledby="others-heading" className={cn(CARD_BOX, "p-4 lg:p-5")}>
            <h2 id="others-heading" className={CARD_TITLE}>
              Chi altro vi serve?
            </h2>
            <p className="text-muted-foreground text-sm">
              Toccate una categoria: il foglio si apre già pronto.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {others.map((category) => {
                const Icon = categoryIcon(category.name);
                return (
                  <Button
                    key={category.id}
                    type="button"
                    variant="secondary"
                    className="px-4 text-sm"
                    onClick={() => onAdd({ kind: "blank", categoryId: category.id })}
                  >
                    <Icon aria-hidden />
                    {category.name}
                  </Button>
                );
              })}
              <Button
                type="button"
                variant="secondary"
                className="px-4 text-sm"
                onClick={() => onAdd({ kind: "blank", categoryId: null })}
              >
                <Plus aria-hidden />
                Altro fornitore
              </Button>
            </div>
          </section>
          {children}
        </div>
        <WhatYouKeep />
      </div>
    </div>
  );
}
