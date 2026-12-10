"use client";

import { useId, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import type { CostItem, PartyPrices, PerPersonPrices } from "@/domain/location-costs";
import { forPeopleText, incompleteText } from "@/domain/location-costs";
import { NativeSelect } from "@/features/decisions/form-bits";
import { formatEuroBig } from "@/lib/money";
import { bringToBudgetAction } from "./actions";
import { computeFor } from "./EstimateSummary";
import type { EstimateContext, LiveCategory } from "./types";

/** Longest description the Budget accepts. */
const DESCRIPTION_MAX = 200;

export interface BroughtItem {
  categoryId: string;
  plannedCents: number;
}

/**
 * "Porta nel Budget" confirmation (design §D2, PO-4): category (BR8), read-only description, the
 * amount that will be written ("per N persone", without the optional extras) and the reminder that
 * the Budget never changes by itself. An incomplete estimate warns but does not block.
 */
export function BudgetLinkDialog({
  open,
  onOpenChange,
  returnFocus,
  optionId,
  title,
  prices,
  partyPrices,
  items,
  context,
  categories,
  otherItemDescription,
  partnerName,
  onBrought,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus?: RefObject<HTMLElement | null>;
  optionId: string;
  title: string;
  prices: PerPersonPrices;
  /** The party price of the location; absent = none. */
  partyPrices?: PartyPrices;
  items: readonly CostItem[];
  context: EstimateContext;
  categories: readonly LiveCategory[];
  /** Description of another live item from a location, for the reminder. */
  otherItemDescription: string | null;
  partnerName: string;
  /** The item exists now (also when someone else created it first). */
  onBrought: (item: BroughtItem | null) => void;
}) {
  const router = useRouter();
  const uid = useId();
  const { estimate, resolved } = computeFor(prices, items, context, partyPrices);
  // BR8: the live "Location" category, else the first one (same rule as `defaultCategoryId`).
  const [categoryId, setCategoryId] = useState(
    (categories.find((c) => c.defaultKey === "location") ?? categories[0])?.id ?? "",
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const description = `Location: ${title}`.slice(0, DESCRIPTION_MAX);
  const amount = formatEuroBig(estimate.total);
  const extras = estimate.withExtras === null ? null : estimate.withExtras - estimate.total;
  const incomplete = estimate.state === "incomplete";

  async function confirm() {
    setPending(true);
    setError(null);
    const result = await bringToBudgetAction({
      optionId,
      categoryId: categoryId || null,
      description,
      // Confirmed on screen (BR6); `bring` accepts only a total within the cap, which `canBring` ensured.
      plannedCents: Number(estimate.total),
    });
    setPending(false);
    if (result.ok) {
      toast("Portata nel Budget");
      onBrought({ categoryId: result.data.categoryId, plannedCents: Number(estimate.total) });
      onOpenChange(false);
      router.refresh();
      return;
    }
    if (result.code === "already_linked") {
      toast("È già nel Budget");
      onBrought(null);
      onOpenChange(false);
      router.refresh();
      return;
    }
    setError(
      result.code === "forbidden"
        ? `Non puoi modificare il Budget: chiedi a ${partnerName}.`
        : result.message,
    );
    if (result.code === "location_not_chosen") router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (pending ? undefined : onOpenChange(next))}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus?.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Porta nel Budget</DialogTitle>
          <DialogDescription>
            Il Budget non cambia da solo: potrai aggiornarlo quando vuoi.
          </DialogDescription>
        </DialogHeader>
        {categories.length > 0 ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${uid}-cat`}>Categoria</Label>
            <NativeSelect
              id={`${uid}-cat`}
              value={categoryId}
              disabled={pending}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </div>
        ) : (
          <p className="text-muted-foreground">
            Il Budget non ha ancora categorie: creo quelle predefinite.
          </p>
        )}
        <div className="flex flex-col gap-1.5">
          <span className="text-base leading-6 font-medium">Descrizione</span>
          <p className="break-words" data-testid="bring-description">
            {description}
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <p className="font-semibold tabular-nums" data-testid="bring-amount">
            Previsto {amount}
            {resolved.people ? ` · ${forPeopleText(resolved.people)}` : ""}
          </p>
          {extras !== null && extras > 0n ? (
            <p className="text-muted-foreground tabular-nums">
              Gli extra a scelta ({formatEuroBig(extras)}) non sono contati
            </p>
          ) : null}
          {incomplete ? <p role="status">{incompleteText(estimate.missing)}</p> : null}
        </div>
        {otherItemDescription ? (
          <p className="break-words">
            Hai già «{otherItemDescription}» nel Budget: annullala dal Budget se non serve più.
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-destructive text-base">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Annulla
          </Button>
          <Button type="button" disabled={pending} onClick={() => void confirm()}>
            {pending ? "Un attimo…" : "Porta nel Budget"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
