import type { ReactNode } from "react";
import { Check, ExternalLink, Minus, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EstimateSummary, type PeopleNames } from "@/features/location-costs/EstimateSummary";
import type { EstimateContext } from "@/features/location-costs/types";
import { cn } from "@/lib/utils";
import { linkHost } from "./model";
import type { OptionView } from "./types";

export interface OptionCostsProps extends PeopleNames {
  context: EstimateContext;
  /** Empty state "Aggiungi i costi": opens the option sheet on its Costi section. */
  onAddCosts?: (option: OptionView) => void;
}

const NONE = <span aria-label="nessun dato">—</span>;

/** Pro/contro list: the icon (+ / −) carries the meaning together with the hidden word, not the colour. */
export function ProConList({ items, tone }: { items: readonly string[]; tone: "pro" | "con" }) {
  if (items.length === 0) return NONE;
  const Icon = tone === "pro" ? Plus : Minus;
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item, index) => (
        <li key={`${index}-${item}`} className="flex items-start gap-2">
          <Icon
            aria-hidden
            className={cn(
              "mt-1 size-4 shrink-0",
              tone === "pro" ? "text-success" : "text-destructive",
            )}
          />
          <span className="min-w-0 break-words">
            <span className="sr-only">{tone === "pro" ? "Pro: " : "Contro: "}</span>
            {item}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function SafeLink({ href }: { href: string | null }) {
  const host = linkHost(href);
  if (!host || !href) return NONE;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary -my-2.5 inline-flex min-h-11 max-w-full items-center gap-1 underline underline-offset-4"
    >
      {/* a long address has no space to break at: it breaks anywhere instead of widening the page */}
      <span className="min-w-0 wrap-anywhere">{host}</span>
      <ExternalLink aria-hidden className="size-4 shrink-0" />
      <span className="sr-only">(si apre in una nuova scheda)</span>
    </a>
  );
}

/** Which rows any card of the grid fills: the others keep those rows too, so the lines meet. */
export interface SharedRows {
  procon: boolean;
  notes: boolean;
}

/**
 * One row of a card. It is always in the document with its labels (AC17); with nothing to show in
 * this card nor in its neighbours it takes no room.
 */
function Row({ filled, kept, children }: { filled: boolean; kept: boolean; children: ReactNode }) {
  if (!filled && !kept) return <div className="h-0 overflow-hidden">{children}</div>;
  return (
    <div className="border-border mt-3 flex min-w-0 flex-col gap-1 border-t pt-3">
      {children}
      {filled ? null : (
        <span aria-hidden className="text-muted-foreground">
          —
        </span>
      )}
    </div>
  );
}

/**
 * Card of a candidate (design §3.5, AC17): the same rows in the same order on every card, one under
 * the other on a phone and level across the cards on a computer (subgrid: the parent is a grid and
 * each card spans its eight rows). Actions come from the parent.
 */
export function OptionCard({
  option,
  chosen = false,
  discarded = false,
  costs,
  budget,
  reactions,
  shared,
  children,
}: {
  option: OptionView;
  chosen?: boolean;
  discarded?: boolean;
  /** Location only: what the "Totale stimato" row needs; without it the card has no cost row. */
  costs?: OptionCostsProps;
  /** Mount point of the Budget link controls (T10), under the total. */
  budget?: ReactNode;
  /** What the partners said, above the actions. */
  reactions?: ReactNode;
  shared?: SharedRows;
  /** Compare toggle and buttons: up to three rows. */
  children?: ReactNode;
}) {
  const link = linkHost(option.link) ? option.link : null;
  const procon = option.pros.length + option.cons.length > 0;
  return (
    <li
      id={`option-${option.id}`}
      data-testid={`option-${option.id}`}
      data-status={option.status}
      className={cn(
        "bg-card shadow-card flex min-w-0 flex-col rounded-lg p-4 lg:row-span-8 lg:mb-3 lg:grid lg:grid-rows-subgrid lg:gap-y-0 lg:rounded-xl",
        chosen && "inset-ring-primary inset-ring-2",
        discarded && "text-muted-foreground",
      )}
    >
      <div className="flex min-w-0 flex-col items-start gap-1">
        {chosen ? (
          <Badge variant="secondary" className="text-success">
            <Check aria-hidden className="size-4" />
            Scelta
          </Badge>
        ) : discarded ? (
          <Badge variant="secondary">Scartata</Badge>
        ) : null}
        <h2 className="text-section max-w-full font-semibold break-words">{option.title}</h2>
        <dl className="text-muted-foreground flex max-w-full flex-wrap items-center gap-x-1.5 text-sm">
          <div className="max-w-full min-w-0">
            <dt className="sr-only">Comune</dt>
            <dd className={cn("break-words", !option.comune && "sr-only")}>
              {option.comune ?? NONE}
            </dd>
          </div>
          <div className="max-w-full min-w-0">
            <dt className="sr-only">Link</dt>
            <dd className={cn("flex items-center gap-1.5", !link && "sr-only")}>
              {option.comune && link ? <span aria-hidden>·</span> : null}
              <SafeLink href={option.link} />
            </dd>
          </div>
        </dl>
      </div>

      {costs || budget ? (
        <div className="border-border mt-3 flex min-w-0 flex-col gap-3 border-t pt-3">
          {costs ? (
            <dl>
              <dt className="text-muted-foreground text-sm">Totale stimato</dt>
              <dd className="min-w-0 break-words">
                <EstimateSummary
                  bare
                  prices={option.pricePerPerson}
                  {...(option.partyPricePerPerson
                    ? { partyPrices: option.partyPricePerPerson }
                    : {})}
                  operatorPriceCents={option.operatorPriceCents ?? null}
                  items={option.costItems}
                  context={costs.context}
                  partnerName={costs.partnerName}
                  meName={costs.meName}
                  writerName={costs.writerName ?? null}
                  {...(costs.onAddCosts ? { onAddCosts: () => costs.onAddCosts?.(option) } : {})}
                />
              </dd>
            </dl>
          ) : null}
          {budget}
        </div>
      ) : (
        <div className="max-lg:hidden" />
      )}

      <Row filled={procon} kept={shared?.procon ?? false}>
        <dl className="flex flex-col gap-1">
          <div className={cn(option.pros.length === 0 && "sr-only")}>
            <dt className="sr-only">Pro</dt>
            <dd>
              <ProConList items={option.pros} tone="pro" />
            </dd>
          </div>
          <div className={cn(option.cons.length === 0 && "sr-only")}>
            <dt className="sr-only">Contro</dt>
            <dd>
              <ProConList items={option.cons} tone="con" />
            </dd>
          </div>
        </dl>
      </Row>

      <Row filled={Boolean(option.notes)} kept={shared?.notes ?? false}>
        <dl className={cn(!option.notes && "sr-only")}>
          <dt className="sr-only">Note</dt>
          <dd className="break-words whitespace-pre-line">{option.notes ?? NONE}</dd>
        </dl>
      </Row>

      <div className="pt-3 empty:pt-0 max-lg:empty:hidden">{reactions}</div>
      {children}
    </li>
  );
}
