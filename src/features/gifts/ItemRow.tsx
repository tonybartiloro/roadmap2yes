"use client";

import { useState } from "react";
import { BookmarkCheck, CheckCircle2, ExternalLink, Gift, Hourglass } from "lucide-react";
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
import { FundProgress } from "./FundProgress";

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

/** Who a choice belongs to; without `guests/read` the name is hidden (P3). */
export const recipientOf = (r: GiftReservation): string => r.label?.trim() || "un invitato";

const INACTIVE = "non più tra i link attivi";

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
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <CheckCircle2 aria-hidden className="text-primary size-4 shrink-0" />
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

  const run = (fn: () => void) => () => {
    setMore(false);
    fn();
  };

  return (
    <li
      id={`item-${item.id}`}
      tabIndex={-1}
      data-testid="item-row"
      className="border-border bg-card flex flex-col gap-2 rounded-lg border p-3 focus-visible:ring-2 focus-visible:outline-none"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-base font-semibold break-words">{item.name}</h3>
        <span className="text-muted-foreground text-sm tabular-nums">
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
        <div>
          <p className="text-sm font-semibold">Partecipano: {choices.length}</p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={guestsOpen}
            aria-controls={`guests-${item.id}`}
            onClick={() => setGuestsOpen((v) => !v)}
          >
            Partecipanti ({choices.length})
          </Button>
          {guestsOpen ? (
            <ul id={`guests-${item.id}`} className="flex flex-col gap-1 text-sm">
              {choices.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-2 break-words">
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
        </div>
      ) : null}

      {item.notes ? (
        <p className="text-muted-foreground text-sm break-words whitespace-pre-line">
          {item.notes}
        </p>
      ) : null}
      {item.url && isHttpUrl(item.url) ? (
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary inline-flex min-h-11 items-center gap-1 self-start underline"
        >
          Apri il link
          <ExternalLink aria-hidden className="size-4" />
          <span className="sr-only">(si apre in una nuova scheda)</span>
        </a>
      ) : null}

      {isFund && p.contributions.length > 0 ? (
        <div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={open}
            aria-controls={`contrib-${item.id}`}
            onClick={() => setOpen((v) => !v)}
          >
            Contributi ({p.contributions.length})
          </Button>
          {open ? (
            <ul id={`contrib-${item.id}`} className="flex flex-col gap-1 text-sm">
              {p.contributions.map((c) => (
                <li key={c.id} className="break-words tabular-nums">
                  {c.giver} · {c.amountCents !== null ? formatEuroNb(c.amountCents) : "—"} ·{" "}
                  {formatShortDate(c.receivedOn)}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {received && entry ? (
          <Button
            type="button"
            variant="outline"
            aria-label={`Vedi il regalo ricevuto: ${item.name}`}
            onClick={() => p.onShowReceived(entry.id)}
          >
            Vedi il regalo ricevuto
          </Button>
        ) : p.canWrite ? (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={p.busy}
              aria-disabled={p.receivedAtLimit ? true : undefined}
              aria-describedby={p.receivedAtLimit ? `received-limit-${item.id}` : undefined}
              className={p.receivedAtLimit ? "opacity-50" : undefined}
              aria-label={`Segna ricevuto: ${item.name}`}
              onClick={p.receivedAtLimit ? undefined : p.onMarkReceived}
            >
              Segna ricevuto
            </Button>
            {p.receivedAtLimit ? (
              <p id={`received-limit-${item.id}`} className="text-muted-foreground w-full text-sm">
                Hai raggiunto il massimo di 1.000 regali ricevuti.
              </p>
            ) : null}
          </>
        ) : null}
        {p.canWrite ? (
          <Button
            type="button"
            variant="ghost"
            aria-expanded={more}
            aria-controls={moreId}
            aria-label={`Altre azioni: ${item.name}`}
            onClick={() => setMore((v) => !v)}
          >
            Altre azioni
          </Button>
        ) : null}
      </div>

      {p.canWrite && more ? (
        <div id={moreId} className="flex flex-wrap gap-2">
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
