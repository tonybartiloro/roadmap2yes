"use client";

import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  groupSentSaveTheDates,
  renderSaveTheDateText,
  sameCardKey,
  saveTheDateContent,
  sentPeriodText,
  type SaveTheDateGroup,
  type SaveTheDatePerson,
  type SentSaveTheDate,
} from "@/domain/invites/save-the-date";
import type { InviteEvent } from "@/domain/invites";
import { InviteCard } from "../public/InviteCard";
import { COPY, countWords, EVENT_NAME } from "./copy";
import type { SaveTheDateSend } from "./use-save-the-date";

/** "A chi mandarlo" (AC7): names and groups of the people a version is for. A list only. */
export function Audience({
  event,
  people,
}: {
  event: InviteEvent;
  people: readonly SaveTheDatePerson[];
}) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const heading = useId();
  return (
    <section
      aria-labelledby={heading}
      className="flex min-w-0 flex-col gap-2"
      data-testid="std-audience"
    >
      <h3 id={heading} className="text-base font-medium">
        A chi mandarlo
      </h3>
      <p className="text-base">{countWords(event, people.length)}</p>
      {people.length > 0 ? (
        <>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 self-start"
            aria-expanded={open}
            aria-controls={panel}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? "Nascondi i nomi" : "Vedi i nomi"}
          </Button>
          <ul id={panel} hidden={!open} className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
            {people.map((person) => (
              <li key={person.id} className="min-w-0 text-base break-words">
                {person.name}
                {person.group ? (
                  <span className="text-muted-foreground">{` · ${person.group}`}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <p className="text-muted-foreground text-sm">{COPY.unknownReach}</p>
    </section>
  );
}

/** "Com'era": the card and the message as they left, whatever changed since. */
function Sent({ card }: { card: SentSaveTheDate }) {
  const content = saveTheDateContent(card);
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="std-sent-copy">
      {content ? (
        // as tall as the card: date and town are read without scrolling inside a box (QA-2)
        <div className="relative mx-auto w-full max-w-72 overflow-hidden rounded-lg border">
          <InviteCard content={content} />
        </div>
      ) : null}
      <p className="bg-muted rounded-md p-3 text-base break-words whitespace-pre-line">
        {renderSaveTheDateText(card.message, card).text}
      </p>
      <p className="text-muted-foreground text-sm">
        {card.channel === "video" ? "Mandato con il video." : "Mandato solo il messaggio."}
      </p>
    </div>
  );
}

/** "Save the date mandati" (AC9): identical cards in one row, with "Com'era" and "Annulla" (the last send only). */
export function SentList({
  cards,
  senders,
  canWrite,
  send,
}: {
  cards: readonly SentSaveTheDate[];
  senders: Readonly<Record<string, string>>;
  canWrite: boolean;
  send: SaveTheDateSend;
}) {
  const [shown, setShown] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const heading = useId();
  const groups = groupSentSaveTheDates(cards);

  async function undo(group: SaveTheDateGroup) {
    // the sheet starts from the last card of a version: taking that one back must not lose its texts
    const isLast = groups.find((g) => g.card.event === group.card.event) === group;
    if (await send.remove(group.card, isLast)) title.current?.focus(); // the button may be gone
  }

  return (
    <section
      aria-labelledby={heading}
      className="flex min-w-0 flex-col gap-2"
      data-testid="std-sent"
    >
      <h3 id={heading} ref={title} tabIndex={-1} className="text-base font-medium outline-none">
        Save the date mandati
      </h3>
      {groups.length === 0 ? (
        <p className="text-muted-foreground text-base">Ancora nessuno.</p>
      ) : null}
      <ul className="flex flex-col gap-2">
        {groups.map((group) => {
          const { card } = group;
          const when = sentPeriodText(group);
          const name = `${EVENT_NAME[card.event]}, ${when}`;
          const sender = senders[card.sentBy];
          // the key of the group, not of the send: it stays open while a send of it is undone
          const key = sameCardKey(card);
          const open = shown === key;
          return (
            <li
              key={key}
              className="bg-card shadow-card dark:border-border flex min-w-0 flex-col gap-2 rounded-lg p-3 dark:border"
              data-testid="std-sent-row"
            >
              <p className="text-base break-words">
                <span className="font-medium">{EVENT_NAME[card.event]}</span>
                {` · ${when}${sender ? ` · da ${sender}` : ""}`}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  aria-expanded={open}
                  aria-label={`Com'era: ${name}`}
                  onClick={() => setShown(open ? null : key)}
                >
                  Com&apos;era
                </Button>
                {canWrite ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    aria-label={`Annulla l'invio: ${name}`}
                    disabled={send.undoing}
                    onClick={() => void undo(group)}
                  >
                    Annulla
                  </Button>
                ) : null}
              </div>
              {send.undoFailed?.id === card.id ? (
                <p role="alert" className="text-destructive text-base">
                  {send.undoFailed.message}
                </p>
              ) : null}
              {open ? <Sent card={card} /> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
