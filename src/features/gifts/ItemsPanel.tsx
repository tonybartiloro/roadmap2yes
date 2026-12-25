"use client";

import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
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
import { EMPTY_CARD, LIST_CARD, TAB_TITLE } from "./list-card";
import type { GiftChoice, GiftsFailure, GiftsVersionedResult } from "./types";
import { conflictSubject, LOST, write } from "./write";

/** What the header's "+" asks of this panel. */
export interface ItemsPanelHandle {
  openNew: () => void;
}

export interface ItemsPanelProps {
  ref?: Ref<ItemsPanelHandle>;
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
  ref,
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

  /** Why a write failed, and which item it was (a lost one says it in the message). */
  function fail(result: GiftsFailure | { code: string; message: string }, name: string) {
    if (result.code === LOST) return void toast.error(result.message);
    toast.error(result.code === "conflict" ? STALE : result.message, { description: `«${name}»` });
    if (result.code === "conflict" || STALE_CODES.has(result.code)) router.refresh();
  }

  /** The promise being removed, for the "Annulla" that puts it back (also after a conflict retry). */
  const unpromised = useRef({ id: "", name: "", by: null as string | null });
  const refresh = () => router.refresh();

  const conflict = useConflict({
    labels: ITEM_FIELD_LABELS,
    formatValue: (field, value) => formatGiftConflictValue(field, value),
    partnerName,
    onResolved: (result) => afterUnpromise(result as GiftsVersionedResult),
    onCancel: () => router.refresh(),
  });

  function afterUnpromise(result: GiftsVersionedResult) {
    const { id, name, by } = unpromised.current;
    if (!result.ok) return fail(result, name);
    const version = result.data.version;
    toast("Promesso tolto", {
      duration: UNDO_TOAST_MS,
      action: {
        label: "Annulla",
        onClick: () =>
          void write(
            `la promessa su «${name}»`,
            () => setPromisedAction({ id, version, promised: true, promisedBy: by }),
            refresh,
          ).then((back) => {
            if (!back.ok) fail(back, name);
          }),
      },
    });
  }

  async function unpromise(item: GiftItem) {
    unpromised.current = { id: item.id, name: item.name, by: item.promisedBy };
    const send = (version: number) =>
      write(
        `la promessa su «${item.name}»`,
        () => setPromisedAction({ id: item.id, version, promised: false, promisedBy: null }),
        refresh,
      );
    setBusy(true);
    try {
      const result = await send(item.version);
      if (
        conflict.handle(
          result,
          { promise: promiseValue(false, null) },
          send,
          conflictSubject(item.name),
        )
      )
        return;
      afterUnpromise(result);
    } finally {
      setBusy(false);
    }
  }

  async function undoDelete(item: GiftItem, version: number) {
    const back = await write(
      `la voce «${item.name}»`,
      () => restoreItemAction({ id: item.id, version }),
      refresh,
    );
    if (!back.ok) return fail(back, item.name);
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
    try {
      const result = await write(
        `l'eliminazione di «${item.name}»`,
        () => removeItemAction({ id: item.id, version: item.version }),
        refresh,
      );
      if (!result.ok) return fail(result, item.name);
      focusNow(next?.id ?? "title");
      const version = result.data.version;
      toast("Voce eliminata", {
        duration: UNDO_TOAST_MS,
        action: { label: "Annulla", onClick: () => void undoDelete(item, version) },
      });
    } finally {
      setBusy(false);
    }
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
    const back = await write(
      `la prenotazione di «${item.name}»`,
      () =>
        restoreReservationAction({
          itemId: r.itemId,
          groupId: r.groupId,
          guestId: r.guestId,
          ...(splitId ? { splitId } : {}),
        }),
      refresh,
    );
    if (!back.ok) return fail(back, item.name);
    router.refresh();
    focusAfterToast(
      () => focusNow(item.id),
      () => document.activeElement === document.getElementById(`item-${item.id}`),
    );
  }

  /** Takes a choice away: "Togli prenotazione" (after the confirmation) or "Togli partecipazione". */
  async function removeChoice(item: GiftItem, r: GiftReservation, done: string) {
    setBusy(true);
    try {
      const result = await write(
        `la prenotazione di «${item.name}»`,
        () => removeReservationAction({ id: r.id }),
        refresh,
      );
      if (!result.ok) return fail(result, item.name);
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
    } finally {
      setBusy(false);
    }
  }

  function openSheet(item: GiftItem | null) {
    setSheet((s) => ({ open: true, item, n: s.n + 1 }));
  }

  useImperativeHandle(ref, () => ({ openNew: () => openSheet(null) }), []);

  const sheetItem = sheet.item;
  const lockedByReceived =
    sheetItem !== null && received.some((r) => r.itemId === sheetItem.id && r.deletedAt === null);
  const lockedByChoices = sheetItem !== null && reservationsFor(sheetItem, reservations).length > 0;
  const sheetLocked = lockedByReceived || lockedByChoices;

  return (
    <section aria-labelledby="items-title" className="flex flex-col gap-3">
      {/* Below 1024 px the tab already says "Lista": the title stays for who listens and for focus */}
      <div className={`flex items-center lg:min-h-11 ${TAB_TITLE}`}>
        <h2 id="items-title" ref={title} tabIndex={-1} className="text-section">
          Lista
        </h2>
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
        <p className={EMPTY_CARD}>
          Non avete ancora scritto una lista.
          {canWrite ? " Aggiungi i regali che desiderate." : ""}
        </p>
      ) : (
        <ul className={LIST_CARD}>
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
