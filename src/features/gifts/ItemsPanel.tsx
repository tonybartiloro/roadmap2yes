"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  displayState,
  fundProgress,
  MAX_ITEMS,
  receivedFor,
  reservationsFor,
  sortByDisplayState,
  type GiftItem,
  type GiftReceived,
  type GiftReservation,
} from "@/domain/gifts";
import { useConflict } from "@/features/budget/use-conflict";
import { STALE_CODES } from "@/features/guests/data";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";
import { focusAfterToast } from "./focus-after-toast";
import {
  removeItemAction,
  removeReservationAction,
  restoreItemAction,
  restoreReservationAction,
  setPromisedAction,
} from "./actions";
import { DeleteItemDialog, type DeleteTarget } from "./DeleteItemDialog";
import { formatGiftConflictValue, ITEM_FIELD_LABELS, promiseValue } from "./field-labels";
import { ItemRow } from "./ItemRow";
import { ItemSheet, KIND_LOCKED, KIND_LOCKED_CHOICES } from "./ItemSheet";
import { PromiseDialog } from "./PromiseDialog";
import { RemoveReservationDialog, type RemoveTarget } from "./RemoveReservationDialog";
import type { GiftChoice, GiftsFailure, GiftsVersionedResult } from "./types";

export interface ItemsPanelProps {
  /** Every item of the snapshot (deleted ones are skipped here). */
  items: readonly GiftItem[];
  /** Every received gift of the snapshot (state, Quota progress and contributions come from it). */
  received: readonly GiftReceived[];
  /** The guests' choices on live items (`liveReservations`); none on the old schema. */
  reservations?: readonly GiftChoice[];
  canWrite: boolean;
  /** 200 live items reached (the panel also checks the count itself). */
  atLimit: boolean;
  /** 1.000 live received gifts: "Segna ricevuto" is disabled with the reason. */
  receivedAtLimit?: boolean;
  /** Opens the "Regalo ricevuto" sheet for this item (T10). */
  onMarkReceived: (itemId: string) => void;
  /** Takes the user to this row of "Ricevuti". */
  onShowReceived: (receivedId: string) => void;
  /** Name for the conflict dialog when the server does not know who changed the row. */
  partnerName?: string;
}

const STALE = "Nel frattempo qualcosa è cambiato: ho ricaricato la versione attuale.";
const LIMIT = "Hai raggiunto il massimo di 200 voci.";
const NO_CHOICES: readonly GiftChoice[] = [];

/**
 * The "Lista" section (AC3-AC5, AC10, AC11, AC14): the items with their state, add, edit, promise,
 * delete with Annulla (>= 8 s) and a confirmation when received gifts exist. The focus never falls
 * on `body`: new row after an add, next row (or the title) after a delete, the row after an undo.
 */
export function ItemsPanel({
  items,
  received,
  reservations = NO_CHOICES,
  canWrite,
  atLimit,
  receivedAtLimit = false,
  onMarkReceived,
  onShowReceived,
  partnerName = "Il partner",
}: ItemsPanelProps) {
  const router = useRouter();
  const [sheet, setSheet] = useState({ open: false, item: null as GiftItem | null, n: 0 });
  const [promiseFor, setPromiseFor] = useState<GiftItem | null>(null);
  const [confirm, setConfirm] = useState<DeleteTarget | null>(null);
  const [removing, setRemoving] = useState<RemoveTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const wanted = useRef<string | null>(null);

  // Ricevuto, Prenotato, Promesso, Da regalare (AC8); within a state, the order of writing
  const live = useMemo(
    () =>
      sortByDisplayState(
        items
          .filter((i) => i.deletedAt === null)
          .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0)),
        received,
        reservations,
      ),
    [items, received, reservations],
  );
  const limitReached = atLimit || live.length >= MAX_ITEMS;

  /** Focus a row (or the title) now, or as soon as it is on the page. */
  function focusNow(id: string) {
    const el = id === "title" ? title.current : document.getElementById(`item-${id}`);
    if (el) {
      el.focus();
      wanted.current = null;
    } else wanted.current = id;
  }
  useEffect(() => {
    if (wanted.current) {
      const id = wanted.current;
      const el = document.getElementById(`item-${id}`);
      if (el) {
        el.focus();
        wanted.current = null;
      }
    }
  }, [items]);

  function fail(result: GiftsFailure | { code: string; message: string }) {
    toast.error(result.code === "conflict" ? STALE : result.message);
    if (result.code === "conflict" || STALE_CODES.has(result.code)) router.refresh();
  }

  /** The promise being removed, for the "Annulla" that puts it back (also after a conflict retry). */
  const unpromised = useRef<{ id: string; by: string | null }>({ id: "", by: null });

  const conflict = useConflict({
    labels: ITEM_FIELD_LABELS,
    formatValue: (field, value) => formatGiftConflictValue(field, value),
    partnerName,
    onResolved: (result) => afterUnpromise(result as GiftsVersionedResult),
    onCancel: () => router.refresh(),
  });

  function afterUnpromise(result: GiftsVersionedResult) {
    if (!result.ok) return fail(result);
    const version = result.data.version;
    const { id, by } = unpromised.current;
    toast("Promesso tolto", {
      duration: UNDO_TOAST_MS,
      action: {
        label: "Annulla",
        onClick: () =>
          void setPromisedAction({ id, version, promised: true, promisedBy: by }).then((back) => {
            if (!back.ok) fail(back);
          }),
      },
    });
  }

  async function unpromise(item: GiftItem) {
    unpromised.current = { id: item.id, by: item.promisedBy };
    const send = (version: number) =>
      setPromisedAction({ id: item.id, version, promised: false, promisedBy: null });
    setBusy(true);
    const result = await send(item.version);
    setBusy(false);
    if (conflict.handle(result, { promise: promiseValue(false, null) }, send)) return;
    afterUnpromise(result);
  }

  async function undoDelete(item: GiftItem, version: number) {
    const back = await restoreItemAction({ id: item.id, version });
    if (!back.ok) return fail(back);
    // Sonner may give the focus back to the next row when the toast closes: assert it again after
    focusAfterToast(
      () => focusNow(item.id),
      () => document.activeElement === document.getElementById(`item-${item.id}`),
    );
  }

  async function remove(item: GiftItem) {
    const index = live.findIndex((i) => i.id === item.id);
    const next = live[index + 1];
    setBusy(true);
    const result = await removeItemAction({ id: item.id, version: item.version });
    setBusy(false);
    if (!result.ok) return fail(result);
    focusNow(next?.id ?? "title");
    const version = result.data.version;
    toast("Voce eliminata", {
      duration: UNDO_TOAST_MS,
      action: { label: "Annulla", onClick: () => void undoDelete(item, version) },
    });
  }

  function askDelete(item: GiftItem) {
    const receivedCount = received.filter(
      (r) => r.itemId === item.id && r.deletedAt === null,
    ).length;
    const choices = reservationsFor(item, reservations);
    if (receivedCount > 0 || choices.length > 0) setConfirm({ item, receivedCount, choices });
    else void remove(item);
  }

  /** "Annulla" of a removed choice: never overwrites; each refusal says why (item_taken, ...). */
  const splitIdOf = (id: string): string | null =>
    reservations.find((x) => x.id === id)?.splitId ?? null;

  async function undoReservation(item: GiftItem, r: GiftReservation, splitId: string | null) {
    const back = await restoreReservationAction({
      itemId: r.itemId,
      groupId: r.groupId,
      guestId: r.guestId,
      ...(splitId ? { splitId } : {}),
    });
    if (!back.ok) return fail(back);
    router.refresh();
    focusAfterToast(
      () => focusNow(item.id),
      () => document.activeElement === document.getElementById(`item-${item.id}`),
    );
  }

  /** Takes a choice away: "Togli prenotazione" (after the confirmation) or "Togli partecipazione". */
  async function removeChoice(item: GiftItem, r: GiftReservation, done: string) {
    setBusy(true);
    const result = await removeReservationAction({ id: r.id });
    setBusy(false);
    if (!result.ok) return fail(result);
    // read before the refresh drops the row: the domain functions hand back plain choices
    const splitId = splitIdOf(r.id) ?? result.data?.splitId ?? null;
    router.refresh();
    focusNow(item.id);
    // Already taken away from another tab: a fact, and there is nothing to put back
    toast(done, {
      duration: UNDO_TOAST_MS,
      ...(result.data
        ? { action: { label: "Annulla", onClick: () => void undoReservation(item, r, splitId) } }
        : {}),
    });
  }

  function openSheet(item: GiftItem | null) {
    setSheet((s) => ({ open: true, item, n: s.n + 1 }));
  }

  const sheetItem = sheet.item;
  const lockedByReceived =
    sheetItem !== null && received.some((r) => r.itemId === sheetItem.id && r.deletedAt === null);
  const lockedByChoices = sheetItem !== null && reservationsFor(sheetItem, reservations).length > 0;
  const sheetLocked = lockedByReceived || lockedByChoices;

  return (
    <section aria-labelledby="items-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="items-title" ref={title} tabIndex={-1} className="text-xl font-semibold">
          Lista
        </h2>
        {canWrite ? (
          <Button
            type="button"
            aria-disabled={limitReached ? true : undefined}
            aria-describedby={limitReached ? "items-limit" : undefined}
            className={limitReached ? "opacity-50" : undefined}
            onClick={() => (limitReached ? undefined : openSheet(null))}
          >
            <Plus aria-hidden />
            Aggiungi un regalo
          </Button>
        ) : null}
      </div>
      {canWrite && limitReached ? (
        <p id="items-limit" className="text-muted-foreground text-sm">
          {LIMIT}
        </p>
      ) : null}
      {!canWrite ? (
        <p className="text-muted-foreground text-sm">Puoi guardare la lista, ma non modificarla.</p>
      ) : null}

      {live.length === 0 ? (
        <p className="text-muted-foreground">
          Non avete ancora scritto una lista.
          {canWrite ? " Aggiungi i regali che desiderate." : ""}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {live.map((item) => {
            const isFund = item.kind === "fund";
            return (
              <ItemRow
                key={item.id}
                item={item}
                state={displayState(item, received, reservations)}
                reservations={reservationsFor(item, reservations)}
                onRemoveReservation={(reservation) => setRemoving({ item, reservation })}
                onRemoveParticipation={(r) => void removeChoice(item, r, "Partecipazione tolta.")}
                receivedEntry={isFund ? undefined : receivedFor(item, received)}
                progress={isFund ? fundProgress(item, received) : null}
                contributions={
                  isFund ? received.filter((r) => r.itemId === item.id && r.deletedAt === null) : []
                }
                canWrite={canWrite}
                busy={busy}
                receivedAtLimit={receivedAtLimit}
                onEdit={() => openSheet(item)}
                onPromise={() => setPromiseFor(item)}
                onUnpromise={() => void unpromise(item)}
                onMarkReceived={() => onMarkReceived(item.id)}
                onShowReceived={onShowReceived}
                onDelete={() => askDelete(item)}
              />
            );
          })}
        </ul>
      )}

      {canWrite ? (
        <>
          <ItemSheet
            key={sheet.n}
            open={sheet.open}
            onOpenChange={(open) => setSheet((s) => ({ ...s, open }))}
            item={sheetItem}
            kindLocked={sheetLocked}
            kindLockReason={lockedByReceived ? KIND_LOCKED : KIND_LOCKED_CHOICES}
            partnerName={partnerName}
            onStale={() => router.refresh()}
            onSaved={(id) => focusNow(id)}
          />
          <PromiseDialog
            item={promiseFor}
            onClose={() => setPromiseFor(null)}
            partnerName={partnerName}
            onStale={() => {
              router.refresh();
              // after the dialog closes the focus goes back to the row, not to the menu button
              const id = promiseFor?.id;
              if (id)
                focusAfterToast(
                  () => focusNow(id),
                  () => document.activeElement === document.getElementById(`item-${id}`),
                );
            }}
          />
          <DeleteItemDialog
            target={confirm}
            onConfirm={(item) => void remove(item)}
            onClose={() => setConfirm(null)}
          />
          <RemoveReservationDialog
            target={removing}
            onConfirm={(t) => void removeChoice(t.item, t.reservation, "Prenotazione tolta.")}
            onClose={() => setRemoving(null)}
          />
          {conflict.dialog}
        </>
      ) : null}
    </section>
  );
}
