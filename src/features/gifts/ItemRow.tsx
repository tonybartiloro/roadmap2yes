"use client";

import { useState } from "react";
import { BookmarkCheck, CheckCircle2, Ellipsis, ExternalLink, Gift, Hourglass } from "lucide-react";
import { formatShortDate } from "@/components/format";
import { Button } from "@/components/ui/button";
import {
  fundText,
  isHttpUrl,
  type DisplayState,
  type FundProgress as Progress,
  type GiftItem,
  type GiftReceived,
  type GiftReservation,
} from "@/domain/gifts";
import { formatEuroNb } from "@/lib/money";
import { cn } from "@/lib/utils";
import { FundProgress } from "./FundProgress";
import { LIST_ROW } from "./list-card";
import { recipientOf } from "./recipient";

export interface ItemRowProps {
  item: GiftItem;
  state: DisplayState;
  /** The guests' choices on this item (live ones): one for a Regalo, any number for a Quota. */
  reservations?: readonly GiftReservation[];
  onRemoveReservation?: (reservation: GiftReservation) => void;
  onRemoveParticipation?: (reservation: GiftReservation) => void;
  /** The live received gift of a Regalo (state "received"). */
  receivedEntry: GiftReceived | undefined;
  /** A Quota: progress and the contributions that make it. */
  progress: Progress | null;
  contributions: readonly GiftReceived[];
  canWrite: boolean;
  busy: boolean;
  /** 1.000 received gifts: "Segna ricevuto" is disabled with the reason (AC6). */
  receivedAtLimit?: boolean;
  onEdit: () => void;
  onPromise: () => void;
  onUnpromise: () => void;
  onMarkReceived: () => void;
  onShowReceived: (receivedId: string) => void;
  onDelete: () => void;
}

const INACTIVE = "non più tra i link attivi";
const TEXT_BUTTON =
  "text-primary focus-visible:ring-ring inline-flex min-h-11 items-center rounded-md font-semibold focus-visible:ring-2 focus-visible:outline-none";

function ReservedLine({ reservation }: { reservation: GiftReservation }) {
  return (
    <div className="flex flex-col gap-0.5">
      <p className="flex items-start gap-1.5 text-sm font-semibold break-words">
        <BookmarkCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span className="min-w-0">Prenotato da {recipientOf(reservation)}</span>
      </p>
      {reservation.active === false ? (
        <p className="text-muted-foreground pl-5.5 text-sm">{INACTIVE}</p>
      ) : null}
    </div>
  );
}

function StateLine({
  item,
  state,
  entry,
  reservation,
}: {
  item: GiftItem;
  state: DisplayState;
  entry: GiftReceived | undefined;
  reservation: GiftReservation | undefined;
}) {
  if (state === "received" && entry) {
    return (
      <>
        <p className="text-primary flex items-center gap-1.5 text-sm font-semibold">
          <CheckCircle2 aria-hidden className="size-4 shrink-0" />
          Ricevuto da {entry.giver}, il {formatShortDate(entry.receivedOn)}
        </p>
        {reservation ? <ReservedLine reservation={reservation} /> : null}
      </>
    );
  }
  if (state === "reserved" && reservation) return <ReservedLine reservation={reservation} />;
  if (state === "promised") {
    return (
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        <Hourglass aria-hidden className="size-4 shrink-0" />
        {item.promisedBy ? `Promesso da ${item.promisedBy}` : "Promesso"}
      </p>
    );
  }
  return (
    <p className="text-muted-foreground flex items-center gap-1.5 text-sm">
      <Gift aria-hidden className="size-4 shrink-0" />
      Da regalare
    </p>
  );
}

/**
 * One entry of the list (AC3-AC5): name, state as text and icon, price, external link, notes. The main
 * action is always visible; the rest sits in "Altre azioni" (320 px). The row takes the focus
 * programmatically (`tabIndex -1`) after an add, a delete or an undo.
 */
export function ItemRow(p: ItemRowProps) {
  const { item, state } = p;
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState(false);
  const [guestsOpen, setGuestsOpen] = useState(false);
  const isFund = item.kind === "fund";
  const choices = p.reservations ?? [];
  const reservation = isFund ? undefined : choices[0];
  const received = !isFund && state === "received";
  const entry = p.receivedEntry;
  const moreId = `more-${item.id}`;
  const link = item.url && isHttpUrl(item.url) ? item.url : null;
  const hasTextCommands =
    link !== null || (isFund && (choices.length > 0 || p.contributions.length > 0));

  const run = (fn: () => void) => () => {
    setMore(false);
    fn();
  };

  return (
    <li
      id={`item-${item.id}`}
      tabIndex={-1}
      data-testid="item-row"
      className={cn(LIST_ROW, "gap-1.5")}
    >
      <div className="flex items-baseline justify-between gap-x-3">
        <h3 className="min-w-0 text-base font-semibold break-words">{item.name}</h3>
        <span className="text-muted-foreground shrink-0 text-sm whitespace-nowrap tabular-nums">
          {isFund ? "Quota" : "Regalo"}
          {item.amountCents !== null && !(isFund && item.amountCents === 0)
            ? ` · ${formatEuroNb(item.amountCents)}`
            : ""}
        </span>
      </div>

      {isFund && p.progress ? (
        <>
          <p className="text-sm break-words tabular-nums">{fundText(p.progress)}</p>
          <FundProgress progress={p.progress} />
        </>
      ) : (
        <StateLine item={item} state={state} entry={entry} reservation={reservation} />
      )}
      {isFund && choices.length > 0 ? (
        <p className="text-sm font-semibold">Partecipano: {choices.length}</p>
      ) : null}

      {item.notes ? (
        <p className="text-muted-foreground text-sm break-words whitespace-pre-line">
          {item.notes}
        </p>
      ) : null}
      {/* 44 px to touch, but no taller than a line of text to look at: they overlap the gaps. */}
      {hasTextCommands ? (
        <div className="-my-2.5 flex flex-wrap gap-x-4">
          {isFund && choices.length > 0 ? (
            <button
              type="button"
              aria-expanded={guestsOpen}
              aria-controls={`guests-${item.id}`}
              onClick={() => setGuestsOpen((v) => !v)}
              className={TEXT_BUTTON}
            >
              Partecipanti ({choices.length})
            </button>
          ) : null}
          {isFund && p.contributions.length > 0 ? (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={`contrib-${item.id}`}
              onClick={() => setOpen((v) => !v)}
              className={TEXT_BUTTON}
            >
              Contributi ({p.contributions.length})
            </button>
          ) : null}
          {link ? (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(TEXT_BUTTON, "gap-1")}
            >
              Apri il link
              <ExternalLink aria-hidden className="size-4" />
              <span className="sr-only">(si apre in una nuova scheda)</span>
            </a>
          ) : null}
        </div>
      ) : null}
      {isFund && guestsOpen && choices.length > 0 ? (
        <ul id={`guests-${item.id}`} className="mt-2.5 flex flex-col gap-1 text-sm">
          {choices.map((c) => (
            <li
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-x-2 break-words"
            >
              <span className="min-w-0">
                {recipientOf(c)}
                {c.active === false ? ` · ${INACTIVE}` : ""}
              </span>
              {p.canWrite ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={p.busy}
                  aria-label={`Togli partecipazione: ${recipientOf(c)} · ${item.name}`}
                  onClick={() => p.onRemoveParticipation?.(c)}
                >
                  Togli partecipazione
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {isFund && open && p.contributions.length > 0 ? (
        <ul id={`contrib-${item.id}`} className="mt-2.5 flex flex-col gap-1 text-sm">
          {p.contributions.map((c) => (
            <li key={c.id} className="break-words tabular-nums">
              {c.giver} · {c.amountCents !== null ? formatEuroNb(c.amountCents) : "—"} ·{" "}
              {formatShortDate(c.receivedOn)}
            </li>
          ))}
        </ul>
      ) : null}

      {/* The one action; "⋯" ends on the same edge as the amount above (its box sticks out). */}
      {(received && entry) || p.canWrite ? (
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {received && entry ? (
            <Button
              type="button"
              variant="outline"
              className="lg:ml-auto"
              aria-label={`Vedi il regalo ricevuto: ${item.name}`}
              onClick={() => p.onShowReceived(entry.id)}
            >
              Vedi il regalo ricevuto
            </Button>
          ) : p.canWrite ? (
            <Button
              type="button"
              variant="outline"
              disabled={p.busy}
              aria-disabled={p.receivedAtLimit ? true : undefined}
              aria-describedby={p.receivedAtLimit ? `received-limit-${item.id}` : undefined}
              className={cn("lg:ml-auto", p.receivedAtLimit && "opacity-50")}
              aria-label={`Segna ricevuto: ${item.name}`}
              onClick={p.receivedAtLimit ? undefined : p.onMarkReceived}
            >
              Segna ricevuto
            </Button>
          ) : null}
          {p.canWrite ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="-mr-3 ml-auto lg:ml-0"
              aria-expanded={more}
              aria-controls={moreId}
              aria-label={`Altre azioni: ${item.name}`}
              onClick={() => setMore((v) => !v)}
            >
              <Ellipsis aria-hidden />
            </Button>
          ) : null}
          {p.canWrite && !received && p.receivedAtLimit ? (
            <p id={`received-limit-${item.id}`} className="text-muted-foreground w-full text-sm">
              Hai raggiunto il massimo di 1.000 regali ricevuti.
            </p>
          ) : null}
        </div>
      ) : null}

      {p.canWrite && more ? (
        <div id={moreId} className="flex flex-wrap gap-2 lg:justify-end">
          {!isFund && state === "to_give" ? (
            <Button type="button" variant="outline" disabled={p.busy} onClick={run(p.onPromise)}>
              Segna promesso
            </Button>
          ) : null}
          {reservation ? (
            <Button
              type="button"
              variant="outline"
              disabled={p.busy}
              aria-label={`Togli prenotazione: ${item.name}`}
              onClick={run(() => p.onRemoveReservation?.(reservation))}
            >
              Togli prenotazione
            </Button>
          ) : null}
          {!isFund && item.promised && state === "promised" ? (
            <Button type="button" variant="outline" disabled={p.busy} onClick={run(p.onUnpromise)}>
              Togli promesso
            </Button>
          ) : null}
          <Button type="button" variant="outline" disabled={p.busy} onClick={run(p.onEdit)}>
            Modifica
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={p.busy}
            className="text-destructive"
            onClick={run(p.onDelete)}
          >
            Elimina
          </Button>
        </div>
      ) : null}
    </li>
  );
}
