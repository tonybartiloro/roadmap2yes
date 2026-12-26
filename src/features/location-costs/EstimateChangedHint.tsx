"use client";

import { useRef, useState } from "react";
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
import {
  agreedChange,
  countsPeople,
  linkState,
  type CostItem,
  type PartyPrices,
  type PerPersonPrices,
} from "@/domain/location-costs";
import { formatConflictValue, ITEM_FIELD_LABELS } from "@/features/budget/field-labels";
import { useConflict } from "@/features/budget/use-conflict";
import type { VersionedResult } from "@/features/budget/types";
import { formatEuroBig, formatEuroNb } from "@/lib/money";
import { AgreedChangedNotice } from "./AgreedChangedNotice";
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
  /** Absent or `null` = not filled in (or below `operatorsReady`). */
  operatorPriceCents?: number | null;
  costItems: readonly CostItem[];
}

const STATE_TEXT = {
  not_chosen: "La location collegata non è più scelta",
  deleted: "La location collegata è stata eliminata",
} as const;

/**
 * The stale notice, for any source: the message, "Aggiorna il previsto" that asks first with both
 * amounts (nothing is written without the "Sì", BR6), and the Budget's own conflict dialog
 * (DES-19). `update` writes the new amount for a given version.
 */
export function ChangedNotice({
  item,
  freshCents,
  fresh,
  message,
  testId,
  update,
  toastText,
  partnerName,
  refreshCodes = [],
  focusAfterUpdate,
  readOnly = false,
}: {
  /** Who may not write reads the notice, without the command and its dialog. */
  readOnly?: boolean;
  /**
   * Opt-in: where the focus goes once the update went through (the notice is gone by then), found
   * from the notice's own element. Without it the focus is not moved (the location's behaviour).
   */
  focusAfterUpdate?: (notice: HTMLElement) => HTMLElement | null;
  /** More refusals after which the page is refreshed (the figure on screen is out of date). */
  refreshCodes?: readonly string[];
  item: HintItem;
  /** The amount the item should have (within the Budget cap, so it fits a number). */
  freshCents: number;
  /** The same amount as text. */
  fresh: string;
  message: string;
  testId: string;
  update: (version: number) => Promise<VersionedResult>;
  toastText: string;
  partnerName: string;
}) {
  const router = useRouter();
  const { ask } = useWrites();
  const watching = useWatching();
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const notice = useRef<HTMLDivElement>(null);
  const focusTarget = useRef<HTMLElement | null>(null);

  const conflict = useConflict({
    labels: ITEM_FIELD_LABELS,
    formatValue: formatConflictValue,
    partnerName,
    onResolved: (result) => done(result),
    onCancel: () => router.refresh(),
  });

  const old = formatEuroNb(item.plannedCents);

  const denied = `Non puoi modificare il budget: chiedi a ${partnerName}.`;
  function done(result: VersionedResult) {
    if (result.ok) {
      toast(toastText);
      if (notice.current) focusTarget.current = focusAfterUpdate?.(notice.current) ?? null;
      router.refresh();
      return;
    }
    // Gone meanwhile (browser Back): `ask` has said it, and there is no dialog to open.
    if (!watching()) return;
    toast.error(result.code === "forbidden" ? denied : result.message);
    if (["not_planned", "not_found", ...refreshCodes].includes(result.code)) router.refresh();
  }

  // Never rejects: also the retry of the conflict dialog answers.
  const send = (version: number): Promise<VersionedResult> =>
    ask(`la nuova cifra di «${item.description}»`, () => update(version), watching);

  async function confirm() {
    setPending(true);
    const result = await send(item.version);
    if (!result.ok && !watching()) return;
    setPending(false);
    setAsking(false);
    const mine = {
      description: item.description,
      status: item.status,
      plannedCents: freshCents,
      agreedCents: item.agreedCents ?? null,
    };
    if (conflict.handle(result, mine, send, `questo elemento («${item.description}»)`)) return;
    done(result);
  }

  return (
    <>
      <div
        role="status"
        ref={notice}
        data-testid={testId}
        className="border-border border-l-warning flex flex-col items-start gap-2 rounded-md border border-l-4 p-3"
      >
        <p className="break-words tabular-nums">{message}</p>
        {readOnly ? null : (
          <Button type="button" variant="outline" onClick={() => setAsking(true)}>
            Aggiorna il previsto
          </Button>
        )}
      </div>
      <Dialog
        open={asking && !readOnly}
        onOpenChange={(next) => (pending ? undefined : setAsking(next))}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            // The button that opened it is gone after a successful update.
            const target = focusTarget.current;
            if (!target) return;
            event.preventDefault();
            focusTarget.current = null;
            target.focus();
          }}
        >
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

/**
 * One notice, two places (DES-20): the card of the chosen location (`card`: only the changed
 * estimate shows) and the item in the Budget (`budget`: also "non più scelta" / "eliminata").
 */
export function EstimateChangedHint({
  place,
  item,
  option,
  context,
  partnerName,
  readOnly = false,
}: {
  readOnly?: boolean;
  place: "card" | "budget";
  item: HintItem;
  option: HintOption | null;
  context: EstimateContext;
  partnerName: string;
}) {
  if (!option) return null;
  const { estimate } = computeFor(
    option.prices,
    option.costItems,
    context,
    option.partyPrices,
    option.operatorPriceCents ?? null,
  );
  const state = linkState(item, option, estimate);

  if (state === "not_chosen" || state === "deleted") {
    return place === "budget" ? (
      <p role="status" className="text-muted-foreground text-sm">
        {STATE_TEXT[state]}
      </p>
    ) : null;
  }
  if (state !== "stale") {
    const change = countsPeople(estimate) ? agreedChange(item, estimate.total) : null;
    return change ? (
      <AgreedChangedNotice
        item={item}
        change={change}
        partnerName={partnerName}
        readOnly={readOnly}
      />
    ) : null;
  }

  // `stale` implies a total within the Budget cap, so it fits a number exactly.
  const plannedCents = Number(estimate.total);
  const fresh = formatEuroBig(estimate.total);
  return (
    <ChangedNotice
      item={item}
      freshCents={plannedCents}
      fresh={fresh}
      message={`La stima della location è cambiata: ${fresh} (in Soldi ${formatEuroNb(item.plannedCents)})`}
      testId="estimate-changed"
      update={(version) =>
        updatePlannedFromEstimateAction({ itemId: item.id, version, plannedCents })
      }
      toastText={`Previsto aggiornato a ${fresh}`}
      partnerName={partnerName}
      readOnly={readOnly}
    />
  );
}
