"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { SupplierLinks } from "@/features/suppliers/types";
import {
  followedCents,
  followedTotal,
  plannedFor,
  type CostItem,
  type Estimate,
  type PartyPrices,
  type PerPersonPrices,
} from "@/domain/location-costs";
import { formatEuroNb } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { BroughtItem } from "./BudgetLinkDialog";
import { computeFor } from "./EstimateSummary";
import type { BudgetLink, EstimateContext } from "./types";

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

/** The source of an item already in Soldi: what it is worth there. */
function InSoldi({ cents }: { cents: number }) {
  return <p className="tabular-nums">È in Soldi: {formatEuroNb(cents)} previsti</p>;
}

/**
 * On a counted cost: "Porta in Soldi" (disabled with the reason when `allowed` says no, but still
 * focusable), or "Vedi in Soldi" once the item exists. A cost may have no supplier (favours bought
 * online), so both commands stay; `children` show under the "È in Soldi" status.
 */
export function BringControl({
  link,
  allowed,
  buttonless = false,
  dialog,
  children,
  supplier = null,
}: {
  /** The link to Fornitori, beside the command and in its style. */
  supplier?: SupplierOffer | null;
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
  // The controls end on the right edge of the card, also when they wrap.
  const commands = "flex flex-wrap items-center gap-2 @lg:justify-end";
  // In a narrow card the two buttons share one line.
  const outline = "min-h-11 max-xl:flex-auto max-xl:px-3 max-xl:text-sm";

  if (existing) {
    return (
      <div className="flex flex-col items-start gap-1" data-testid="budget-link">
        <InSoldi cents={existing.plannedCents} />
        <div className={cn(commands, "gap-x-4 gap-y-0")}>
          <Button asChild variant="link" className="h-11 px-0">
            <Link ref={seeLink} href={`/budget/${existing.categoryId}`}>
              Vedi in Soldi
            </Link>
          </Button>
          {supplier ? (
            <Button asChild variant="link" className="h-11 px-0">
              <Link href={supplier.href}>{supplier.label}</Link>
            </Button>
          ) : null}
        </div>
        {children}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1" data-testid="budget-link">
      {buttonless && !supplier ? null : (
        <div className={commands}>
          {buttonless ? null : (
            <Button
              ref={button}
              type="button"
              variant="outline"
              aria-disabled={allowed.ok ? undefined : true}
              aria-describedby={allowed.ok ? undefined : reasonId}
              className={cn(supplier && outline, !allowed.ok && "opacity-60")}
              onClick={() => {
                if (allowed.ok) setOpen(true);
              }}
            >
              Porta in Soldi
            </Button>
          )}
          {supplier ? (
            <Button asChild variant="outline" className={outline}>
              <Link href={supplier.href}>{supplier.label}</Link>
            </Button>
          ) : null}
        </div>
      )}
      {allowed.ok ? null : (
        <p id={reasonId} className="text-muted-foreground text-sm">
          {allowed.text}
        </p>
      )}
      {/* The dialog stays up when the cost stops being allowed meanwhile: the refusal is read in it. */}
      {open ? (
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
 * On the card of the CHOSEN location only (DES-21). A chosen location IS a supplier, so there is one
 * command, "Aggiungi come fornitore", which writes the expense too; once in Soldi, "Vedi in Soldi".
 * Without the suppliers or the permission to write there is no command.
 */
export function BudgetLinkControl({
  option,
  link,
  context,
  otherItemDescription,
  suppliers,
}: {
  suppliers?: SupplierLinks | null;
  option: {
    id: string;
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
  /** Description of another live item from a location, for the reminder. */
  otherItemDescription: string | null;
}) {
  const helpId = useId();
  const supplier = supplierOffer(suppliers, { locationOptionId: option.id });
  if (!link && !supplier) return null;
  const { estimate } = computeFor(
    option.prices,
    option.costItems,
    context,
    option.partyPrices,
    option.operatorPriceCents ?? null,
  );
  const adds = supplier?.label === ADD_LABEL;
  return (
    <div className="flex flex-col items-start gap-2" data-testid="budget-link">
      {link ? <InSoldi cents={followedCents(link, followedTotal(estimate))} /> : null}
      <div className="flex flex-wrap items-center gap-2">
        {link ? (
          <Button asChild variant="outline" className="min-h-11">
            <Link href={`/budget/${link.categoryId}`}>Vedi in Soldi</Link>
          </Button>
        ) : null}
        {supplier ? (
          <Button asChild variant="outline" className="min-h-11">
            <Link href={supplier.href} aria-describedby={adds ? helpId : undefined}>
              {supplier.label}
            </Link>
          </Button>
        ) : null}
      </div>
      {adds ? (
        <p
          id={helpId}
          className="text-muted-foreground max-w-prose text-sm"
          data-testid="commands-help"
        >
          {addHelp(link !== null, estimate)}
        </p>
      ) : null}
      {!link && otherItemDescription ? (
        <p className="text-sm break-words">
          Avete già «{otherItemDescription}» in Soldi: annullatela da lì se non serve più.
        </p>
      ) : null}
    </div>
  );
}

/**
 * What "Aggiungi come fornitore" does, only as far as it is true now: an item already in Soldi is
 * never doubled, a partial total is said to be one, and with no total a supplier saved without a
 * price leaves nothing in Soldi.
 */
function addHelp(inSoldi: boolean, estimate: Estimate): string {
  if (inSoldi) return "Il fornitore si aggiunge a questa spesa: non ne nasce un'altra.";
  if (plannedFor(estimate) === null) {
    const why =
      estimate.state === "empty"
        ? "Mancano ancora i costi"
        : estimate.state === "unavailable"
          ? "Il numero di persone non è disponibile"
          : "Il totale supera il limite del budget (€ 1 miliardo)";
    return `${why}: si salvano solo i contatti, a meno che scriviate subito il prezzo concordato.`;
  }
  switch (estimate.state) {
    case "incomplete":
      return "Segna in Soldi la spesa stimata finora e salva i contatti. L'importo si aggiorna quando completate la stima.";
    case "no_people":
      return "Segna la spesa in Soldi e salva i contatti. L'importo si aggiorna quando c'è qualcuno da contare.";
    default:
      return "Segna la spesa in Soldi e salva i contatti. Il prezzo concordato potete scriverlo più avanti.";
  }
}
