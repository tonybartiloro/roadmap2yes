"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useWrites } from "@/components/use-writes";
import { useWatching } from "@/components/use-watching";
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
import type { ActionResult } from "@/features/decisions/types";
import { formatEuroBig, formatEuroNb } from "@/lib/money";
import { bringToBudgetAction } from "./actions";
import { computeFor } from "./EstimateSummary";
import type { EstimateContext, LiveCategory } from "./types";

/** Longest description the Budget accepts. */
const DESCRIPTION_MAX = 200;

export interface BroughtItem {
  categoryId: string;
  plannedCents: number;
}

/** A live item already in the chosen category (anti-duplicates list, PO-2). */
export interface ListedItem {
  id: string;
  description: string;
  status: "planned" | "agreed" | "cancelled";
  plannedCents: number;
  agreedCents: number | null;
}

/**
 * The confirmation, for any source (a location or a cost): category (changeable; `""` = none
 * preselected), read-only description, the amount that will be written and the reminder that the
 * Budget never changes by itself. `bring` does the write; `loadItems` (optional) lists what the
 * chosen category already holds, live on each change.
 */
export function BringDialog({
  open,
  onOpenChange,
  returnFocus,
  description,
  amountText,
  notes,
  plannedCents,
  categories,
  initialCategoryId,
  bring,
  refreshCodes = [],
  seedsCategories = true,
  loadItems,
  partnerName,
  onBrought,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus?: () => void;
  description: string;
  /** "Previsto € X · per N persone". */
  amountText: string;
  /** Under the amount (extras, incomplete estimate). */
  notes?: ReactNode;
  /** The amount shown on screen, for the control that appears at once. */
  plannedCents: number;
  categories: readonly LiveCategory[];
  initialCategoryId: string;
  /** `plannedCents`: the amount the server stored, shown instead of the client's figure (BR4). */
  bring: (
    categoryId: string,
  ) => Promise<ActionResult<{ categoryId: string; plannedCents?: number }>>;
  /** `false` for a cost: the server seeds no categories, so with none there is nothing to choose. */
  seedsCategories?: boolean;
  /** Failure codes after which the page is refreshed too. */
  refreshCodes?: readonly string[];
  loadItems?: (categoryId: string) => Promise<readonly ListedItem[] | null>;
  partnerName: string;
  /** The item exists now (also when someone else created it first). */
  onBrought: (item: BroughtItem | null) => void;
  /** After the amount, before the error (the location's reminder). */
  children?: ReactNode;
}) {
  const router = useRouter();
  const { ask } = useWrites();
  const watching = useWatching();
  const uid = useId();
  const [categoryId, setCategoryId] = useState(initialCategoryId);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listed, setListed] = useState<readonly ListedItem[]>([]);

  useEffect(() => {
    if (!loadItems || !categoryId) return;
    let current = true;
    // Only a reminder: without an answer the dialog goes on without it.
    void loadItems(categoryId)
      .catch(() => null)
      .then((items) => {
        if (current) setListed(items ?? []);
      });
    return () => {
      current = false;
    };
    // `loadItems` is a fresh closure on each render: the category is the only trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryId]);

  // A category deleted meanwhile (the refreshed list no longer has it) is not resent (REV-13).
  if (categoryId !== "" && !categories.some((c) => c.id === categoryId)) setCategoryId("");
  const needsCategory = categories.length > 0 || !seedsCategories;
  const categoryName = categories.find((c) => c.id === categoryId)?.name;
  const alreadyThere = listed.filter((i) => i.status !== "cancelled");

  async function confirm() {
    setPending(true);
    setError(null);
    const result = await ask(`la spesa «${description}»`, () => bring(categoryId), watching);
    setPending(false);
    if (result.ok) {
      toast("Portata in Soldi");
      onBrought({
        categoryId: result.data.categoryId,
        plannedCents: result.data.plannedCents ?? plannedCents,
      });
      onOpenChange(false);
      router.refresh();
      return;
    }
    if (result.code === "already_linked") {
      toast("È già in Soldi");
      onBrought(null);
      onOpenChange(false);
      router.refresh();
      return;
    }
    setError(
      result.code === "forbidden"
        ? `Non puoi modificare il budget: chiedi a ${partnerName}.`
        : result.message,
    );
    if (refreshCodes.includes(result.code)) router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (pending ? undefined : onOpenChange(next))}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus?.();
        }}
      >
        <DialogHeader>
          <DialogTitle>Porta in Soldi</DialogTitle>
          <DialogDescription>
            Finché non è concordata, la voce segue la stima: cambia da sola con gli invitati e con i
            prezzi.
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
              {categoryId === "" ? <option value="">Scegli una categoria</option> : null}
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </div>
        ) : (
          <p className="text-muted-foreground">
            {seedsCategories
              ? "In Soldi non ci sono ancora categorie: creo quelle predefinite."
              : "In Soldi non c'è nessuna categoria: creane una lì."}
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
            {amountText}
          </p>
          {notes}
        </div>
        {alreadyThere.length > 0 ? (
          <p className="break-words tabular-nums" data-testid="bring-existing">
            In {categoryName} c&apos;è già:{" "}
            {alreadyThere
              .map((i) => `${i.description} ${formatEuroNb(i.agreedCents ?? i.plannedCents)}`)
              .join(", ")}
          </p>
        ) : null}
        {children}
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
          <Button
            type="button"
            disabled={pending || (needsCategory && categoryId === "")}
            onClick={() => void confirm()}
          >
            {pending ? "Un attimo…" : "Porta in Soldi"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The location's confirmation (design §D2, PO-4); an incomplete estimate warns but does not block. */
export function BudgetLinkDialog({
  open,
  onOpenChange,
  returnFocus,
  optionId,
  title,
  prices,
  partyPrices,
  operatorPriceCents,
  items,
  context,
  categories,
  otherItemDescription,
  partnerName,
  onBrought,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus?: () => void;
  optionId: string;
  title: string;
  prices: PerPersonPrices;
  /** The party price of the location; absent = none. */
  partyPrices?: PartyPrices;
  /** The per-operator price of the location; absent = not filled in. */
  operatorPriceCents?: number | null;
  items: readonly CostItem[];
  context: EstimateContext;
  categories: readonly LiveCategory[];
  /** Description of another live item from a location, for the reminder. */
  otherItemDescription: string | null;
  partnerName: string;
  onBrought: (item: BroughtItem | null) => void;
}) {
  const { estimate, resolved, operators } = computeFor(
    prices,
    items,
    context,
    partyPrices,
    operatorPriceCents ?? null,
  );
  const description = `Location: ${title}`.slice(0, DESCRIPTION_MAX);
  const extras = estimate.withExtras === null ? null : estimate.withExtras - estimate.total;
  return (
    <BringDialog
      open={open}
      onOpenChange={onOpenChange}
      {...(returnFocus ? { returnFocus } : {})}
      description={description}
      amountText={`Previsto ${formatEuroBig(estimate.total)}${
        resolved.people ? ` · ${forPeopleText(resolved.people, operators)}` : ""
      }`}
      notes={
        <>
          {extras !== null && extras > 0n ? (
            <p className="text-muted-foreground tabular-nums">
              Gli extra a scelta ({formatEuroBig(extras)}) non sono contati
            </p>
          ) : null}
          {estimate.state === "incomplete" ? (
            <p role="status">{incompleteText(estimate.missing, estimate.missingOperators)}</p>
          ) : null}
        </>
      }
      // Confirmed on screen (BR6); `bring` accepts only a total within the cap, which `canBring` ensured.
      plannedCents={Number(estimate.total)}
      categories={categories}
      // BR8: the live "Location" category, else the first one (same rule as `defaultCategoryId`).
      initialCategoryId={
        (categories.find((c) => c.defaultKey === "location") ?? categories[0])?.id ?? ""
      }
      bring={(categoryId) =>
        bringToBudgetAction({
          optionId,
          categoryId: categoryId || null,
          description,
          plannedCents: Number(estimate.total),
        })
      }
      refreshCodes={["location_not_chosen"]}
      partnerName={partnerName}
      onBrought={onBrought}
    >
      {otherItemDescription ? (
        <p className="break-words">
          Hai già «{otherItemDescription}» in Soldi: annullala da lì se non serve più.
        </p>
      ) : null}
    </BringDialog>
  );
}
