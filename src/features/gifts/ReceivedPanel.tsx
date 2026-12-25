"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Chip } from "@/components/Chip";
import { Button } from "@/components/ui/button";
import {
  MAX_RECEIVED,
  receivedView,
  toThankOnly,
  type GiftItem,
  type GiftReceived,
  type ReceivedView,
} from "@/domain/gifts";
import { formatShortDate } from "@/components/format";
import { useConflict } from "@/features/budget/use-conflict";
import { STALE_CODES } from "@/features/guests/data";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";
import type { PlainDate } from "@/lib/dates/plain-date";
import { cn } from "@/lib/utils";
import { removeReceivedAction, restoreReceivedAction, setThankedAction } from "./actions";
import { formatGiftConflictValue, RECEIVED_FIELD_LABELS } from "./field-labels";
import { focusAfterToast } from "./focus-after-toast";
import { EMPTY_CARD, LIST_CARD, TAB_TITLE } from "./list-card";
import { ReceivedRow } from "./ReceivedRow";
import { ReceivedSheet } from "./ReceivedSheet";
import { ThankDateDialog } from "./ThankDateDialog";
import type { GiftsVersionedResult } from "./types";
import { conflictSubject, LOST, write } from "./write";

const PAGE = 20;
const TITLE = "title";

export interface ReceivedPanelProps {
  /** The heading of the section, on the same row as the button. */
  title?: React.ReactNode;
  items: readonly GiftItem[];
  /** All rows, deleted ones included (the panel shows the live ones). */
  received: readonly GiftReceived[];
  canWrite: boolean;
  suggestions: readonly string[];
  today: PlainDate;
  partnerName: string;
  /** Controlled filter "Da ringraziare": true = only the gifts still to thank. */
  filter: boolean;
  onFilterChange: (filter: boolean) => void;
  /** Entry to bring into view and focus (the "Vedi" of the toast); `onFocusHandled` clears it. */
  focusReceivedId?: string | null;
  onFocusHandled?: () => void;
}

/** "Ricevuti": newest first in blocks of 20, filter, one-tap thanks, edit and delete (AC7, AC8, AC10). */
export function ReceivedPanel(props: ReceivedPanelProps) {
  const { items, received, canWrite, suggestions, today, partnerName, filter, onFilterChange } =
    props;
  const { title } = props;
  const router = useRouter();
  const all = receivedView(received, items);
  const pendingThanks = toThankOnly(all);
  const rows = filter ? pendingThanks : all;
  const [shown, setShown] = useState(PAGE);
  const [sheet, setSheet] = useState<{ editing: GiftReceived | null } | null>(null);
  const [dateFor, setDateFor] = useState<GiftReceived | null>(null);
  const regionRef = useRef<HTMLDivElement>(null);
  const atLimit = all.length >= MAX_RECEIVED;

  /** Whose gift the open conflict is about, to name it if "Salva comunque" fails. */
  const inConflict = useRef("");
  const conflict = useConflict({
    labels: RECEIVED_FIELD_LABELS,
    formatValue: (field, value) =>
      formatGiftConflictValue(field, value, {
        itemNames: new Map(items.map((i) => [i.id, i.name])),
      }),
    partnerName,
    onResolved: (result) => (result.ok ? toast("Salvato") : fail(result, inConflict.current)),
    onCancel: () => router.refresh(),
  });

  const { focusReceivedId, onFocusHandled } = props;
  const handled = useRef<string | null>(null);
  const wanted = useRef<string | null>(null);
  const [revealId, setRevealId] = useState<string | null>(null);
  const [, setAsked] = useState(0);
  const reveal = revealId ?? focusReceivedId ?? null;
  const revealAt = reveal ? rows.findIndex((v) => v.received.id === reveal) : -1;
  const visible = rows.slice(0, Math.max(shown, revealAt + 1));
  /** Ask for the focus on a row (or the list, "title"): given on the next commit it is on the page. */
  const setTarget = (id: string) => {
    wanted.current = id;
    setRevealId(id);
    setAsked((n) => n + 1); // same row twice still renders
  };

  /** After an "Annulla": Sonner may give the focus back to another element as the toast closes. */
  const refocusAfterToast = (id: string) =>
    focusAfterToast(
      () => setTarget(id),
      () => !!document.activeElement?.closest(`[data-received-id="${id}"]`),
    );

  // Focus: a row, or the list itself, once it is on the page. Never left on `body`.
  useEffect(() => {
    const fromProp =
      focusReceivedId && handled.current !== focusReceivedId ? focusReceivedId : null;
    const id = wanted.current ?? fromProp;
    if (id === null) return;
    const el =
      id === TITLE
        ? regionRef.current
        : document.querySelector<HTMLElement>(`[data-received-id="${id}"]`);
    if (!el) {
      // "Vedi" on a gift the filter hides: show all, it is found on the next render
      if (filter && all.some((v) => v.received.id === id)) onFilterChange(false);
      return;
    }
    el.focus();
    if (wanted.current !== null) wanted.current = null;
    else {
      handled.current = id;
      onFocusHandled?.();
    }
  });

  /** The row after (or before) `id` in what is on screen, else the list itself. */
  function neighbour(id: string): string {
    const i = visible.findIndex((v) => v.received.id === id);
    return visible[i + 1]?.received.id ?? visible[i - 1]?.received.id ?? TITLE;
  }

  /** A failed write: say why; a conflict or a row that is gone also reloads the page. */
  function fail(result: { code: string; message: string }, giver: string) {
    if (result.code === LOST) return void toast.error(result.message);
    toast.error(result.message, { description: `Regalo di ${giver}` });
    if (result.code === "conflict" || STALE_CODES.has(result.code)) router.refresh();
  }

  /** Rows with a thanks write in flight: a second tap would send the old version (conflict). */
  const inFlight = useRef(new Set<string>());
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  async function once(id: string, run: () => Promise<void>) {
    if (inFlight.current.has(id)) return;
    inFlight.current.add(id);
    setBusy(new Set(inFlight.current));
    try {
      await run();
    } finally {
      inFlight.current.delete(id);
      setBusy(new Set(inFlight.current));
    }
  }

  /**
   * The version each row reached with our own thanks writes. The page data catches up only when the
   * revalidation arrives: a quick "Togli ringraziato" after "Cambia data" would send the old one and
   * hit a conflict with ourselves.
   */
  const saved = useRef(new Map<string, number>());
  const versionOf = (r: GiftReceived) => Math.max(r.version, saved.current.get(r.id) ?? 0);

  async function thank(r: GiftReceived, date: PlainDate | null): Promise<GiftsVersionedResult> {
    const send = (version: number) =>
      write(
        `la data del ringraziamento a ${r.giver}`,
        () => setThankedAction({ id: r.id, version, thankedOn: date }),
        () => router.refresh(),
      );
    const result = await send(versionOf(r));
    if (result.ok) saved.current.set(r.id, result.data.version);
    if (conflict.handle(result, { thankedOn: date }, send, conflictSubject(r.giver)))
      inConflict.current = r.giver;
    return result;
  }

  const markThanked = (v: ReceivedView) => once(v.received.id, () => doMarkThanked(v));
  const unthank = (v: ReceivedView) => once(v.received.id, () => doUnthank(v));

  async function doMarkThanked(v: ReceivedView) {
    const r = v.received;
    const result = await thank(r, today);
    if (!result.ok) {
      if (!("conflict" in result)) fail(result, r.giver);
      return;
    }
    const next = filter ? neighbour(r.id) : r.id;
    setTarget(next);
    toast(`Ringraziato il ${formatShortDate(today)}`, {
      duration: UNDO_TOAST_MS,
      action: {
        label: "Annulla",
        onClick: async () => {
          const back = await write(
            `la data del ringraziamento a ${r.giver}`,
            () => setThankedAction({ id: r.id, version: result.data.version, thankedOn: null }),
            () => router.refresh(),
          );
          if (back.ok) {
            saved.current.set(r.id, back.data.version);
            refocusAfterToast(r.id);
          } else fail(back, r.giver);
        },
      },
      cancel: {
        label: "Cambia data",
        onClick: () => setDateFor({ ...r, thankedOn: today, version: result.data.version }),
      },
    });
  }

  async function doUnthank(v: ReceivedView) {
    const result = await thank(v.received, null);
    if (result.ok) {
      toast("Da ringraziare");
      setTarget(v.received.id);
    } else if (!("conflict" in result)) fail(result, v.received.giver);
  }

  async function changeDate(date: PlainDate): Promise<string | null> {
    if (!dateFor) return null;
    const result = await thank(dateFor, date);
    if ("conflict" in result) {
      setDateFor(null);
      return null;
    }
    if (!result.ok) {
      if (!STALE_CODES.has(result.code)) return result.message;
      fail(result, dateFor.giver);
      setDateFor(null);
      return null;
    }
    toast(`Ringraziato il ${formatShortDate(date)}`);
    setTarget(dateFor.id);
    setDateFor(null);
    return null;
  }

  async function remove(v: ReceivedView) {
    const r = v.received;
    const result = await write(
      `l'eliminazione del regalo di ${r.giver}`,
      () => removeReceivedAction({ id: r.id, version: r.version }),
      () => router.refresh(),
    );
    if (!result.ok) return fail(result, r.giver);
    setTarget(neighbour(r.id));
    toast("Regalo ricevuto eliminato", {
      duration: UNDO_TOAST_MS,
      action: {
        label: "Annulla",
        onClick: async () => {
          const back = await write(
            `la riga del regalo di ${r.giver}`,
            () => restoreReceivedAction({ id: r.id, version: result.data.version }),
            () => router.refresh(),
          );
          if (back.ok) refocusAfterToast(r.id);
          else fail(back, r.giver);
        },
      },
    });
  }

  const openSheet = (editing: GiftReceived | null) => setSheet({ editing });

  return (
    <div className="flex flex-col gap-3">
      {/* The same row as "Lista" next to it. Below 1024 px the tab says "Ricevuti" and the "+" of
          the header adds: the title stays for who listens and for focus. */}
      <div className={`flex flex-wrap items-center justify-between gap-2 lg:min-h-11 ${TAB_TITLE}`}>
        {title}
        {canWrite ? (
          <Button
            type="button"
            variant="outline"
            disabled={atLimit}
            className="max-lg:hidden"
            aria-describedby={atLimit ? "received-limit" : undefined}
            onClick={() => openSheet(null)}
          >
            <Plus aria-hidden />
            Segna un regalo ricevuto
          </Button>
        ) : null}
      </div>
      {atLimit ? (
        <p id="received-limit" className="text-muted-foreground text-sm">
          Hai raggiunto il massimo di 1.000 regali ricevuti.
        </p>
      ) : null}
      {all.length > 0 ? (
        <div className="flex">
          <Chip
            pressed={filter}
            onPressedChange={(next) => {
              onFilterChange(next);
              setShown(PAGE);
            }}
          >
            Da ringraziare ({pendingThanks.length})
          </Chip>
        </div>
      ) : null}
      <p role="status" className="sr-only">
        {filter ? `Mostro i regali da ringraziare: ${pendingThanks.length}` : ""}
      </p>

      <div ref={regionRef} tabIndex={-1} className="flex flex-col gap-3 focus-visible:outline-none">
        {all.length === 0 ? (
          <p className={EMPTY_CARD}>Quando arriva un regalo, segnalo qui.</p>
        ) : rows.length === 0 ? (
          <div className={cn(EMPTY_CARD, "flex flex-col items-start gap-2")}>
            <p>Hai ringraziato tutti.</p>
            <Button type="button" variant="outline" onClick={() => onFilterChange(false)}>
              Mostra tutti
            </Button>
          </div>
        ) : (
          <ul className={LIST_CARD}>
            {visible.map((v) => (
              <ReceivedRow
                key={v.received.id}
                view={v}
                canWrite={canWrite}
                busy={busy.has(v.received.id)}
                onThank={() => void markThanked(v)}
                onChangeDate={() => setDateFor(v.received)}
                onUnthank={() => void unthank(v)}
                onEdit={() => openSheet(v.received)}
                onDelete={() => void remove(v)}
              />
            ))}
          </ul>
        )}
        {rows.length > shown ? (
          <Button type="button" variant="outline" onClick={() => setShown((n) => n + PAGE)}>
            Mostra altri {Math.min(PAGE, rows.length - shown)}
          </Button>
        ) : null}
      </div>

      {sheet ? (
        <ReceivedSheet
          open
          onOpenChange={(open) => {
            if (open) return;
            if (sheet.editing) setTarget(sheet.editing.id);
            setSheet(null);
          }}
          editing={sheet.editing}
          items={items}
          received={received}
          suggestions={suggestions}
          today={today}
          partnerName={partnerName}
          onView={(id) => {
            if (filter) onFilterChange(false);
            setTarget(id);
          }}
        />
      ) : null}
      {dateFor ? (
        <ThankDateDialog
          received={dateFor}
          today={today}
          onSave={changeDate}
          onClose={() => setDateFor(null)}
        />
      ) : null}
      {conflict.dialog}
    </div>
  );
}
