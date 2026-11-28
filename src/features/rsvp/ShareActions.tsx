"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { todayInRome, type PlainDate } from "@/lib/dates/plain-date";
import { withArticle } from "./public/format";
import { formatDayMonth, whatsappHref } from "./view";

/** Shown while the wedding date is not chosen (BR8); the link sheet and the queue say it the same way. */
export const DATE_NOT_CHOSEN =
  'La data non è ancora decisa: chi apre il link vedrà "Data da confermare".';

/** D9, shown at the top of the queue once answers are closed. */
export const ANSWERS_CLOSED = "Le risposte sono chiuse: chi apre il link vede solo le risposte.";

/** "Le risposte si chiudono il 12 giugno." ("stasera alle 23:59" on the day itself); null if past. */
export function deadlineLine(deadline: PlainDate | null | undefined, now: Date): string | null {
  if (!deadline) return null;
  const today = todayInRome(now);
  if (today > deadline) return null;
  return today === deadline
    ? "Le risposte si chiudono stasera alle 23:59."
    : `Le risposte si chiudono ${withArticle(formatDayMonth(deadline))}.`;
}

/**
 * Copia link, Condividi and WhatsApp for one link (shared by `LinkSheet` and `QueueSheet`).
 * `onShared(how)` runs only after an action that really went through (a copy, a completed share, or
 * the WhatsApp tap: never on AbortError or a refused clipboard, QA-12). It is called straight from
 * the tap: no `await` sits between the tap and `share`/`writeText`, so iOS keeps the gesture.
 * `onError` carries the messages the host shows (null clears); the selectable-URL fallback of a
 * refused clipboard is shown here. `whatsappFirst` puts WhatsApp first (the queue's order, design
 * §2); the link sheet keeps Copia link first.
 */
export function ShareActions({
  url,
  message,
  onShared,
  onError,
  whatsappFirst = false,
}: {
  url: string;
  message: string;
  onShared: (how: string) => Promise<void> | void;
  onError: (message: string | null) => void;
  whatsappFirst?: boolean;
}) {
  const [copyFailed, setCopyFailed] = useState(false);
  const canShare = typeof navigator !== "undefined" && "share" in navigator;

  async function copy() {
    onError(null);
    setCopyFailed(false);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      setCopyFailed(true); // the URL stays in a selectable field; nothing is marked
      return;
    }
    await onShared("Link copiato");
  }

  async function share() {
    onError(null);
    try {
      await navigator.share({ text: message });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        onError("Non sono riuscito ad aprire la condivisione. Prova con Copia link.");
      }
      return;
    }
    await onShared("Link condiviso");
  }

  const copyButton = (
    <Button key="copy" type="button" className="min-h-11" onClick={() => void copy()}>
      Copia link
    </Button>
  );
  const shareButton = canShare ? (
    <Button
      key="share"
      type="button"
      variant="outline"
      className="min-h-11"
      onClick={() => void share()}
    >
      Condividi
    </Button>
  ) : null;
  const whatsappButton = (
    <Button key="whatsapp" asChild variant="outline" className="min-h-11">
      <a
        href={whatsappHref(message)}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => void onShared("Aperto in WhatsApp")}
      >
        WhatsApp
      </a>
    </Button>
  );

  return (
    <>
      <div className="flex flex-col gap-2">
        {whatsappFirst
          ? [whatsappButton, shareButton, copyButton]
          : [copyButton, shareButton, whatsappButton]}
      </div>
      {copyFailed ? (
        <div className="flex flex-col gap-2">
          <p role="alert" className="text-destructive text-base">
            Non sono riuscito a copiare. Selezionalo e copialo da qui.
          </p>
          <input
            readOnly
            aria-label="Indirizzo del link"
            value={url}
            spellCheck={false}
            autoComplete="off"
            onFocus={(event) => event.currentTarget.select()}
            className="border-input bg-background w-full rounded-md border p-3 text-base"
          />
        </div>
      ) : null}
    </>
  );
}
