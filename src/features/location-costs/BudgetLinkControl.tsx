"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  BRING_BLOCK_TEXT,
  canBring,
  type CostItem,
  type PartyPrices,
  type PerPersonPrices,
} from "@/domain/location-costs";
import { formatEuroNb } from "@/lib/money";
import { BudgetLinkDialog, type BroughtItem } from "./BudgetLinkDialog";
import { computeFor } from "./EstimateSummary";
import type { BudgetLink, EstimateContext, LiveCategory } from "./types";

/**
 * On the card of the CHOSEN location only (DES-21): "Porta nel Budget" (disabled with the reason
 * when `canBring` says no, but still focusable), or "Vedi nel Budget" once the item exists.
 */
export function BudgetLinkControl({
  option,
  link,
  context,
  categories,
  otherItemDescription,
  partnerName,
}: {
  option: {
    id: string;
    title: string;
    prices: PerPersonPrices;
    /** Absent = none (below `partyReady`). */
    partyPrices?: PartyPrices;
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
  const [open, setOpen] = useState(false);
  // Shown at once after "Porta"; the refreshed page then brings the real link.
  const [brought, setBrought] = useState<BroughtItem | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const reasonId = useId();

  const existing = link
    ? { categoryId: link.categoryId, plannedCents: link.plannedCents }
    : brought;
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
  if (existing) {
    return (
      <div className="flex flex-col items-start gap-1" data-testid="budget-link">
        <p className="tabular-nums">È nel Budget: {formatEuroNb(existing.plannedCents)} previsti</p>
        <Button asChild variant="outline" className="min-h-11">
          <Link ref={seeLink} href={`/budget/${existing.categoryId}`}>
            Vedi nel Budget
          </Link>
        </Button>
      </div>
    );
  }

  const { estimate } = computeFor(option.prices, option.costItems, context, option.partyPrices);
  const allowed = canBring(estimate, context.writesReady);
  return (
    <div className="flex flex-col items-start gap-1" data-testid="budget-link">
      <Button
        ref={button}
        type="button"
        variant="outline"
        aria-disabled={allowed.ok ? undefined : true}
        aria-describedby={allowed.ok ? undefined : reasonId}
        className={allowed.ok ? undefined : "opacity-60"}
        onClick={() => {
          if (allowed.ok) setOpen(true);
        }}
      >
        Porta nel Budget
      </Button>
      {allowed.ok ? null : (
        <p id={reasonId} className="text-muted-foreground text-sm">
          {BRING_BLOCK_TEXT[allowed.reason]}
        </p>
      )}
      {allowed.ok && open ? (
        <BudgetLinkDialog
          open
          onOpenChange={setOpen}
          returnFocus={button}
          optionId={option.id}
          title={option.title}
          prices={option.prices}
          {...(option.partyPrices ? { partyPrices: option.partyPrices } : {})}
          items={option.costItems}
          context={context}
          categories={categories}
          otherItemDescription={otherItemDescription}
          partnerName={partnerName}
          onBrought={(item) => {
            wantFocus.current = true;
            setBrought(item);
          }}
        />
      ) : null}
    </div>
  );
}
