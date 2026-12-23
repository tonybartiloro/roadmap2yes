"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { shareText, type SendMark } from "@/features/invites/files/share";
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
 * One send, from the tap on. The host starts it in `onSend` (an invitation writes its mark THERE, before
 * anything leaves, BR16) and learns the outcome through exactly one of the two.
 */
export type SendHandle = SendMark;

/**
 * Copia link, Condividi and WhatsApp for one link (shared by `LinkSheet` and `QueueSheet`).
 * Every action begins with `onSend(how)` straight from the tap: no `await` sits between the tap and
 * `share`/`writeText`, so iOS keeps the gesture. `null` = a send is already running: the tap is ignored.
 * Then the host's handle gets `done()` only after an action that really went through (a copy, a completed
 * share, or the WhatsApp tap), `cancel()` on AbortError, a failed share or a refused clipboard (QA-12).
 * `copyFirst` = an invitation: Condividi is the one of "Manda l'invito" (`shareText`), which also copies the whole
 * message in the tap and is not held by a share that never answers.
 * `onError` carries the messages the host shows (null clears); the selectable-URL fallback of a
 * refused clipboard is shown here. `whatsappFirst` puts WhatsApp first (the queue's order, design
 * §2); the link sheet keeps Copia link first.
 */
export function ShareActions({
  url,
  message,
  onSend,
  onError,
  whatsappFirst = false,
  copyFirst = false,
}: {
  url: string;
  message: string;
  /** `what`: only the address, or the whole message. */
  onSend: (how: string, what: "link" | "message") => SendHandle | null;
  onError: (message: string | null) => void;
  whatsappFirst?: boolean;
  copyFirst?: boolean;
}) {
  const [copyFailed, setCopyFailed] = useState(false);
  const canShare = typeof navigator !== "undefined" && "share" in navigator;

  function copy() {
    onError(null);
    setCopyFailed(false);
    const send = onSend("Link copiato", "link");
    if (!send) return;
    void (async () => {
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        setCopyFailed(true); // the URL stays in a selectable field; nothing stays marked
        await send.cancel();
        return;
      }
      await send.done();
    })();
  }

  function share() {
    onError(null);
    const failed = () =>
      onError("Non sono riuscito ad aprire la condivisione. Prova con Copia link.");
    if (copyFirst) {
      const begin = () => onSend("Link condiviso", "message");
      void shareText({ text: message, begin })?.outcome.then((o) => o === "failed" && failed());
      return;
    }
    const send = onSend("Link condiviso", "message");
    if (!send) return;
    void (async () => {
      try {
        await navigator.share({ text: message });
      } catch (e) {
        if (!(e instanceof DOMException && e.name === "AbortError")) failed();
        await send.cancel();
        return;
      }
      await send.done();
    })();
  }

  const copyButton = (
    <Button key="copy" type="button" className="min-h-11" onClick={copy}>
      Copia link
    </Button>
  );
  const shareButton = canShare ? (
    <Button key="share" type="button" variant="outline" className="min-h-11" onClick={share}>
      Condividi
    </Button>
  ) : null;
  const whatsappButton = (
    <Button key="whatsapp" asChild variant="outline" className="min-h-11">
      <a
        href={whatsappHref(message)}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(event) => {
          const send = onSend("Aperto in WhatsApp", "message");
          if (send) void send.done();
          else event.preventDefault(); // another send is running: nothing leaves without its mark
        }}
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
