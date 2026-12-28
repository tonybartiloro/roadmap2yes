"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { SupplierLinks } from "@/features/suppliers/types";
import {
  BRING_BLOCK_TEXT,
  canBring,
  followedCents,
  followedTotal,
  type CostItem,
  type PartyPrices,
  type PerPersonPrices,
} from "@/domain/location-costs";
import { formatEuroNb } from "@/lib/money";
import { cn } from "@/lib/utils";
import { BudgetLinkDialog, type BroughtItem } from "./BudgetLinkDialog";
import { computeFor } from "./EstimateSummary";
import type { BudgetLink, EstimateContext, LiveCategory } from "./types";

/** What the dialog needs from the control to open, close and report. */
export interface DialogSlot {
  onOpenChange: (open: boolean) => void;
  /** Gives the focus back to the "Porta" button when the dialog closes. */
  returnFocus: () => void;
  onBrought: (item: BroughtItem | null) => void;
}

/** Renders the source's dialog with the slot (a component, so no ref is touched while rendering the control). */
function Slot({ render, slot }: { render: (slot: DialogSlot) => ReactNode; slot: DialogSlot }) {
  return <>{render(slot)}</>;
}

export interface SupplierOffer {
  readonly href: string;
  readonly label: string;
}

const ADD_LABEL = "Aggiungi come fornitore";

/** `null` without the suppliers (off, error) or the write permission: nothing is shown then. */
export function supplierOffer(
  suppliers: SupplierLinks | null | undefined,
  source: { locationOptionId: string } | { otherCostId: string },
): SupplierOffer | null {
  if (!suppliers?.canWrite) return null;
  const [query, id] =
    "locationOptionId" in source
      ? (["location", source.locationOptionId] as const)
      : (["costo", source.otherCostId] as const);
  const own = suppliers.links.find(
    (l) => (query === "location" ? l.locationOptionId : l.otherCostId) === id,
  );
  return own
    ? { href: `/budget/fornitori/${own.supplierId}`, label: "Vedi il fornitore" }
    : { href: `/budget/fornitori?${query}=${id}`, label: ADD_LABEL };
}

/**
 * What the commands do, in words, under them. Only what is true now: without a complete estimate a
 * supplier saved with no price leaves nothing in Soldi, and an item already there is never doubled.
 */
function CommandsHelp({
  id,
  brought,
  adds,
  complete,
}: {
  id: string;
  /** The item is already in Soldi: "Porta in Soldi" is gone. */
  brought: boolean;
  /** "Aggiungi come fornitore" is offered (not "Vedi il fornitore"). */
  adds: boolean;
  complete: boolean;
}) {
  const add = <strong className="font-semibold">{ADD_LABEL}</strong>;
  return (
    <p id={id} className="text-muted-foreground max-w-prose text-sm" data-testid="commands-help">
      {brought ? (
        <>{add} salva nome e contatti su questa spesa: non ne crea un&apos;altra.</>
      ) : (
        <>
          <strong className="font-semibold">Porta in Soldi</strong> segna la spesa prevista.
          {!adds ? null : complete ? (
            <> {add} fa lo stesso e salva anche contatti e prezzo concordato: ne basta uno.</>
          ) : (
            <> {add} salva contatti e prezzo concordato.</>
          )}
        </>
      )}
    </p>
  );
}

/**
 * "Porta nel Budget" (disabled with the reason when `allowed` says no, but still focusable), or
 * "Vedi nel Budget" once the item exists. The source (a location or a cost) brings its own
 * `allowed` and its dialog; `children` show under the "È nel Budget" status.
 */
export function BringControl({
  link,
  allowed,
  buttonless = false,
  keepOpen = false,
  dialog,
  children,
  textLink = false,
  supplier = null,
  help = null,
}: {
  /** Says under the commands what they do (the location's card; a row of Costi stimati has no room). */
  help?: { complete: boolean } | null;
  /** The link to Fornitori, beside the command and in its style. */
  supplier?: SupplierOffer | null;
  /** In a row of Costi stimati: "Vedi in Soldi" as a text, flush with the right edge. */
  textLink?: boolean;
  /** Keep an open dialog when `allowed` turns false (opt-in; the location does not). */
  keepOpen?: boolean;
  /** Only the reason, no command (an optional cost); an open dialog stays up. */
  buttonless?: boolean;
  /** The live Budget item of the source, if any. */
  link: BroughtItem | null;
  allowed: { ok: true } | { ok: false; text: string };
  dialog: (slot: DialogSlot) => ReactNode;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // Shown at once after "Porta"; the refreshed page then brings the real link.
  const [brought, setBrought] = useState<BroughtItem | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const reasonId = useId();
  const helpId = useId();

  const existing = link ?? brought;
  // The "Porta" button and its dialog are gone once the item exists: focus moves to the link that
  // replaces them (also when the other partner was first and the refresh brings the link).
  const wantFocus = useRef(false);
  const seeLink = useRef<HTMLAnchorElement>(null);
  const hasItem = existing !== null;
  useEffect(() => {
    if (hasItem && wantFocus.current) {
      wantFocus.current = false;
      seeLink.current?.focus();
    }
  }, [hasItem]);
  // In a row of Costi stimati the controls end on the right edge of the card, also when they wrap.
  const commands = cn(
    "flex flex-wrap items-center gap-2",
    textLink && "@lg:justify-end",
    textLink && existing && "gap-x-4 gap-y-0",
  );
  // In a narrow card the two buttons of a cost share one line.
  const outline = cn("min-h-11", textLink && "max-xl:flex-auto max-xl:px-3 max-xl:text-sm");
  const adds = supplier?.label === ADD_LABEL;
  // One text at a time: while "Porta" is off, its reason.
  const helped = help !== null && (existing ? adds : allowed.ok && !buttonless);
  const helpText = helped ? (
    <CommandsHelp id={helpId} brought={existing !== null} adds={adds} complete={help.complete} />
  ) : null;
  const supplierLink = (style: "link" | "outline") =>
    supplier ? (
      <Button asChild variant={style} className={style === "link" ? "h-11 px-0" : outline}>
        <Link href={supplier.href} aria-describedby={helped && adds ? helpId : undefined}>
          {supplier.label}
        </Link>
      </Button>
    ) : null;

  if (existing) {
    return (
      <div
        className={cn("flex flex-col items-start", helped ? "gap-2" : "gap-1")}
        data-testid="budget-link"
      >
        <p className="tabular-nums">È in Soldi: {formatEuroNb(existing.plannedCents)} previsti</p>
        <div className={commands}>
          <Button
            asChild
            variant={textLink ? "link" : "outline"}
            className={textLink ? "h-11 px-0" : "min-h-11"}
          >
            <Link ref={seeLink} href={`/budget/${existing.categoryId}`}>
              Vedi in Soldi
            </Link>
          </Button>
          {supplierLink(textLink ? "link" : "outline")}
        </div>
        {helpText}
        {children}
      </div>
    );
  }

  return (
    <div
      className={cn("flex flex-col items-start", helped ? "gap-2" : "gap-1")}
      data-testid="budget-link"
    >
      {buttonless && !supplier ? null : (
        <div className={commands}>
          {buttonless ? null : (
            <Button
              ref={button}
              type="button"
              variant="outline"
              aria-disabled={allowed.ok ? undefined : true}
              aria-describedby={!allowed.ok ? reasonId : helped ? helpId : undefined}
              className={cn(supplier && outline, !allowed.ok && "opacity-60")}
              onClick={() => {
                if (allowed.ok) setOpen(true);
              }}
            >
              Porta in Soldi
            </Button>
          )}
          {supplierLink("outline")}
        </div>
      )}
      {helpText}
      {allowed.ok ? null : (
        <p id={reasonId} className="text-muted-foreground text-sm">
          {allowed.text}
        </p>
      )}
      {/* A cost's dialog stays up when it stops being allowed meanwhile (the refusal is read in it); the location's goes away. */}
      {open && (keepOpen || allowed.ok) ? (
        <Slot
          render={dialog}
          slot={{
            onOpenChange: setOpen,
            returnFocus: () => button.current?.focus(),
            onBrought: (item) => {
              wantFocus.current = true;
              setBrought(item);
            },
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * On the card of the CHOSEN location only (DES-21): "Porta nel Budget" or "Vedi nel Budget".
 */
export function BudgetLinkControl({
  option,
  link,
  context,
  categories,
  otherItemDescription,
  partnerName,
  suppliers,
}: {
  suppliers?: SupplierLinks | null;
  option: {
    id: string;
    title: string;
    prices: PerPersonPrices;
    /** Absent = none (below `partyReady`). */
    partyPrices?: PartyPrices;
    /** Absent or `null` = not filled in (or below `operatorsReady`). */
    operatorPriceCents?: number | null;
    costItems: readonly CostItem[];
  };
  /** The live Budget item of this location, if any. */
  link: BudgetLink | null;
  context: EstimateContext;
  categories: readonly LiveCategory[];
  /** Description of another live item from a location, for the reminder. */
  otherItemDescription: string | null;
  partnerName: string;
}) {
  const { estimate } = computeFor(
    option.prices,
    option.costItems,
    context,
    option.partyPrices,
    option.operatorPriceCents ?? null,
  );
  const allowed = canBring(estimate, context.writesReady);
  return (
    <BringControl
      supplier={supplierOffer(suppliers, { locationOptionId: option.id })}
      help={{ complete: estimate.state === "complete" }}
      link={
        link
          ? {
              categoryId: link.categoryId,
              plannedCents: followedCents(link, followedTotal(estimate)),
            }
          : null
      }
      allowed={allowed.ok ? { ok: true } : { ok: false, text: BRING_BLOCK_TEXT[allowed.reason] }}
      dialog={(slot) => (
        <BudgetLinkDialog
          open
          onOpenChange={slot.onOpenChange}
          returnFocus={slot.returnFocus}
          optionId={option.id}
          title={option.title}
          prices={option.prices}
          {...(option.partyPrices ? { partyPrices: option.partyPrices } : {})}
          operatorPriceCents={option.operatorPriceCents ?? null}
          items={option.costItems}
          context={context}
          categories={categories}
          otherItemDescription={otherItemDescription}
          partnerName={partnerName}
          onBrought={slot.onBrought}
        />
      )}
    />
  );
}
