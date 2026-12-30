"use client";

import { useEffect, useId, useState } from "react";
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
import { NativeSelect } from "@/features/decisions/form-bits";
import type { ActionResult } from "@/features/decisions/types";
import { formatEuroNb } from "@/lib/money";
import type { LiveCategory } from "./types";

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
 * The confirmation of "Porta in Soldi" for a cost: category (changeable; `""` = none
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
  plannedCents,
  categories,
  initialCategoryId,
  bring,
  refreshCodes = [],
  loadItems,
  partnerName,
  onBrought,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus?: () => void;
  description: string;
  /** "Previsto € X · per N persone". */
  amountText: string;
  /** The amount shown on screen, for the control that appears at once. */
  plannedCents: number;
  categories: readonly LiveCategory[];
  initialCategoryId: string;
  /** `plannedCents`: the amount the server stored, shown instead of the client's figure (BR4). */
  bring: (
    categoryId: string,
  ) => Promise<ActionResult<{ categoryId: string; plannedCents?: number }>>;
  /** Failure codes after which the page is refreshed too. */
  refreshCodes?: readonly string[];
  loadItems?: (categoryId: string) => Promise<readonly ListedItem[] | null>;
  partnerName: string;
  /** The item exists now (also when someone else created it first). */
  onBrought: (item: BroughtItem | null) => void;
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
            In Soldi non c&apos;è nessuna categoria: creane una lì.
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
        </div>
        {alreadyThere.length > 0 ? (
          <p className="break-words tabular-nums" data-testid="bring-existing">
            In {categoryName} c&apos;è già:{" "}
            {alreadyThere
              .map((i) => `${i.description} ${formatEuroNb(i.agreedCents ?? i.plannedCents)}`)
              .join(", ")}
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
          <Button
            type="button"
            disabled={pending || categoryId === ""}
            onClick={() => void confirm()}
          >
            {pending ? "Un attimo…" : "Porta in Soldi"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
