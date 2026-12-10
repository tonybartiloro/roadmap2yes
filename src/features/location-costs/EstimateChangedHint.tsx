"use client";

import { useState } from "react";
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
import {
  linkState,
  type CostItem,
  type PartyPrices,
  type PerPersonPrices,
} from "@/domain/location-costs";
import { formatConflictValue, ITEM_FIELD_LABELS } from "@/features/budget/field-labels";
import { useConflict } from "@/features/budget/use-conflict";
import type { VersionedResult } from "@/features/budget/types";
import { formatEuroBig, formatEuroNb } from "@/lib/money";
import { updatePlannedFromEstimateAction } from "./actions";
import { computeFor } from "./EstimateSummary";
import type { EstimateContext } from "./types";

/** The Budget item as the notice needs it (plain JSON). */
export interface HintItem {
  id: string;
  version: number;
  status: "planned" | "agreed" | "cancelled";
  plannedCents: number;
  /** Both are the item's own values: the Budget's conflict dialog ("mine" side) must not invent a diff. */
  description: string;
  agreedCents: number | null;
}

export interface HintOption {
  status: "candidate" | "chosen" | "discarded";
  deletedAt: string | null;
  prices: PerPersonPrices;
  /** Absent = none (below `partyReady`). */
  partyPrices?: PartyPrices;
  costItems: readonly CostItem[];
}

const STATE_TEXT = {
  not_chosen: "La location collegata non è più scelta",
  deleted: "La location collegata è stata eliminata",
} as const;

/**
 * One notice, two places (DES-20): the card of the chosen location (`card`: only the changed
 * estimate shows) and the item in the Budget (`budget`: also "non più scelta" / "eliminata").
 * "Aggiorna il previsto" asks first, with both amounts; nothing is written without the "Sì"
 * (BR6). A conflict opens the Budget's own dialog (DES-19).
 */
export function EstimateChangedHint({
  place,
  item,
  option,
  context,
  partnerName,
}: {
  place: "card" | "budget";
  item: HintItem;
  option: HintOption | null;
  context: EstimateContext;
  partnerName: string;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);

  const conflict = useConflict({
    labels: ITEM_FIELD_LABELS,
    formatValue: formatConflictValue,
    partnerName,
    onResolved: (result) => done(result),
    onCancel: () => router.refresh(),
  });

  if (!option) return null;
  const { estimate } = computeFor(option.prices, option.costItems, context, option.partyPrices);
  const state = linkState(item, option, estimate);

  if (state === "not_chosen" || state === "deleted") {
    return place === "budget" ? (
      <p role="status" className="text-muted-foreground text-sm">
        {STATE_TEXT[state]}
      </p>
    ) : null;
  }
  if (state !== "stale") return null;

  // `stale` implies a total within the Budget cap, so it fits a number exactly.
  const plannedCents = Number(estimate.total);
  const fresh = formatEuroBig(estimate.total);
  const old = formatEuroNb(item.plannedCents);

  const denied = `Non puoi modificare il Budget: chiedi a ${partnerName}.`;
  function done(result: VersionedResult) {
    if (result.ok) {
      toast(`Previsto aggiornato a ${fresh}`);
      router.refresh();
      return;
    }
    toast.error(result.code === "forbidden" ? denied : result.message);
    if (result.code === "not_planned" || result.code === "not_found") router.refresh();
  }

  const send = (version: number) =>
    updatePlannedFromEstimateAction({ itemId: item.id, version, plannedCents });

  async function confirm() {
    setPending(true);
    const result = await send(item.version);
    setPending(false);
    setAsking(false);
    const mine = {
      description: item.description,
      status: item.status,
      plannedCents,
      agreedCents: item.agreedCents ?? null,
    };
    if (conflict.handle(result, mine, send)) return;
    done(result);
  }

  return (
    <>
      <div
        role="status"
        data-testid="estimate-changed"
        className="border-border border-l-warning flex flex-col items-start gap-2 rounded-md border border-l-4 p-3"
      >
        <p className="break-words tabular-nums">
          La stima della location è cambiata: {fresh} (nel Budget {old})
        </p>
        <Button type="button" variant="outline" onClick={() => setAsking(true)}>
          Aggiorna il previsto
        </Button>
      </div>
      <Dialog open={asking} onOpenChange={(next) => (pending ? undefined : setAsking(next))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Aggiorna il previsto</DialogTitle>
            <DialogDescription className="tabular-nums">
              Il previsto passa da {old} a {fresh}?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setAsking(false)}
            >
              No
            </Button>
            <Button type="button" disabled={pending} onClick={() => void confirm()}>
              {pending ? "Un attimo…" : "Sì, aggiorna"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {conflict.dialog}
    </>
  );
}
