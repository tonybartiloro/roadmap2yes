"use client";

import { useState } from "react";
import { CheckCircle2, Clock, Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ReceivedView } from "@/domain/gifts";
import { formatEuro } from "@/lib/money";
import { formatShortDate } from "@/components/format";
import { cn } from "@/lib/utils";
import { LIST_ROW } from "./list-card";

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

  const moreButton = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      // ends on the same edge as the date above: the box of the icon sticks out
      className={cn("-mr-3 ml-auto", !thanked && "lg:ml-0")}
      aria-expanded={more}
      aria-controls={menuId}
      aria-label={`Altre azioni: ${r.giver}`}
      onClick={() => setMore((open) => !open)}
    >
      <Ellipsis aria-hidden />
    </Button>
  );

  return (
    <li data-received-id={r.id} tabIndex={-1} className={cn(LIST_ROW, "gap-1")}>
      <div className="flex items-baseline justify-between gap-x-3">
        <p className="min-w-0 font-semibold break-words">{r.giver}</p>
        <p className="text-muted-foreground shrink-0 text-sm tabular-nums">
          {formatShortDate(r.receivedOn)}
        </p>
      </div>
      <p className="text-sm break-words">
        {whatLabel}
        {offList ? <span className="text-muted-foreground"> · Fuori lista</span> : null}
        {r.amountCents !== null ? (
          <span className="whitespace-nowrap tabular-nums"> · {formatEuro(r.amountCents)}</span>
        ) : null}
      </p>
      {thanked ? (
        <div className="flex min-h-11 items-center gap-2">
          <p className="text-primary flex min-w-0 flex-1 items-center gap-1.5 text-sm font-semibold">
            <CheckCircle2 aria-hidden className="size-4 shrink-0" />
            Ringraziato il {formatShortDate(r.thankedOn as string)}
          </p>
          {canWrite ? moreButton : null}
        </div>
      ) : (
        // From 1024 px the state and the action share a line; they wrap only when they do not fit.
        <div className="flex flex-col gap-1 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-2">
          <p className="text-gold-text flex items-center gap-1.5 text-sm font-semibold">
            <Clock aria-hidden className="size-4 shrink-0" />
            Da ringraziare
          </p>
          {canWrite ? (
            <div className="mt-1 flex items-center gap-2 lg:mt-0 lg:ml-auto">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                aria-label={`Segna ringraziato: ${r.giver}`}
                onClick={onThank}
              >
                Segna ringraziato
              </Button>
              {moreButton}
            </div>
          ) : null}
        </div>
      )}
      {canWrite && more ? (
        <div id={menuId} className="flex flex-wrap gap-2 lg:justify-end">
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
