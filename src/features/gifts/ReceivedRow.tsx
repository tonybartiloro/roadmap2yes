"use client";

import { useState } from "react";
import { CheckCircle2, Clock, Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ReceivedView } from "@/domain/gifts";
import { formatEuro } from "@/lib/money";
import { formatShortDate } from "@/components/format";

export interface ReceivedRowProps {
  view: ReceivedView;
  canWrite: boolean;
  /** A thanks write is in flight for this row. */
  busy?: boolean;
  onThank: () => void;
  onChangeDate: () => void;
  onUnthank: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

/**
 * One received gift (AC7): date, giver, what, amount and the thanks state as icon + text. The main
 * action ("Segna ringraziato") is always visible; the rest sits in "Altre azioni" (a disclosure:
 * 44 px targets, no extra dependency). The `li` takes the focus when a flow ends on this row.
 */
export function ReceivedRow({
  view,
  canWrite,
  busy = false,
  onThank,
  onChangeDate,
  onUnthank,
  onEdit,
  onDelete,
}: ReceivedRowProps) {
  const { received: r, offList, whatLabel } = view;
  const [more, setMore] = useState(false);
  const thanked = r.thankedOn !== null;
  const menuId = `received-more-${r.id}`;
  const act = (fn: () => void) => () => {
    setMore(false);
    fn();
  };

  return (
    <li
      data-received-id={r.id}
      tabIndex={-1}
      className="border-border bg-card flex flex-col gap-2 rounded-lg border p-3 focus-visible:ring-2 focus-visible:outline-none"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 break-words">
        <p className="font-semibold">{r.giver}</p>
        <p className="text-muted-foreground text-sm tabular-nums">
          {formatShortDate(r.receivedOn)}
        </p>
      </div>
      <p className="break-words">
        {whatLabel}
        {offList ? <span className="text-muted-foreground text-sm"> · Fuori lista</span> : null}
        {r.amountCents !== null ? (
          <span className="tabular-nums"> · {formatEuro(r.amountCents)}</span>
        ) : null}
      </p>
      <p className="flex items-center gap-1.5 text-sm">
        {thanked ? (
          <CheckCircle2 aria-hidden className="size-4 shrink-0" />
        ) : (
          <Clock aria-hidden className="size-4 shrink-0" />
        )}
        {thanked ? `Ringraziato il ${formatShortDate(r.thankedOn as string)}` : "Da ringraziare"}
      </p>
      {canWrite ? (
        <div className="flex flex-wrap items-center gap-2">
          {thanked ? null : (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              aria-label={`Segna ringraziato: ${r.giver}`}
              onClick={onThank}
            >
              Segna ringraziato
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            aria-expanded={more}
            aria-controls={menuId}
            aria-label={`Altre azioni: ${r.giver}`}
            onClick={() => setMore((open) => !open)}
          >
            <Ellipsis aria-hidden className="size-4" /> Altre azioni
          </Button>
        </div>
      ) : null}
      {canWrite && more ? (
        <div id={menuId} className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={act(onEdit)}>
            Modifica
          </Button>
          {thanked ? (
            <>
              <Button type="button" variant="outline" onClick={act(onChangeDate)}>
                Cambia data
              </Button>
              <Button type="button" variant="outline" onClick={act(onUnthank)}>
                Togli ringraziato
              </Button>
            </>
          ) : null}
          <Button type="button" variant="outline" onClick={act(onDelete)}>
            Elimina
          </Button>
        </div>
      ) : null}
    </li>
  );
}
