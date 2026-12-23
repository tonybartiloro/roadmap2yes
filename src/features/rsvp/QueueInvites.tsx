"use client";

import { useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import type { InviteContent } from "@/domain/invites";
import type { createVideoRunner } from "@/features/invites/files/runner";
import type { PlainDate } from "@/lib/dates/plain-date";
import { QueueSlot, type QueueTarget } from "./QueueSlot";
import { usePreparedInvites, useQueueVideo, videoContent } from "./use-queue-invites";

/**
 * A tap meant for the person of before: the second half of a double tap lands on the one who has just come in the same
 * place. Judged by when the finger came down (`timeStamp`), because a busy phone hands the tap over late.
 */
export const JUST_SHOWN_MS = 350;
export const DOUBLE_TAP_MS = 600;
/** After this long nobody is held back any more, however fast they tap (REV3-13). */
export const GUARD_MS = 1_500;
/** The clock of the taps, read now. */
const tapClock = () => new Event("now").timeStamp;

/**
 * The invitations of "Invia i link" (FEAT-2026-026, T22), under the name that `QueueSheet` shows. One slot for the
 * recipient on screen and one, almost invisible, for everybody a send was started for: their mark, its "Annulla" and
 * an answer that comes late live there, so the next one never waits for them. Loaded only when needed: it brings
 * the video and the fonts.
 */
export function QueueInvites({
  current,
  next,
  live,
  marked,
  last,
  strips,
  withVideo,
  archive,
  dateChosen,
  couple,
  deadline,
  now,
  onBegin,
  onSent,
  onUndone,
  onUnsent,
  onShared,
  onStale,
  onSkip,
  onNoVideo,
  onSplit,
  createRunner,
}: {
  current: QueueTarget | null;
  next: QueueTarget | null;
  /** The current card as the page's data make it now, as JSON. */
  live: string | null;
  /** Who counts as sent. */
  marked: (id: string) => boolean;
  /** Who "Appena segnato" is about. */
  last: string | null;
  /** Where "Appena segnato" goes, above the name. */
  strips: HTMLElement | null;
  withVideo: boolean;
  /** False: a database without "Inviti mandati": the send of release 2, never a video. */
  archive: boolean;
  dateChosen: boolean;
  couple: readonly string[];
  deadline: PlainDate | null;
  now: Date;
  onBegin: (id: string) => void;
  onSent: (target: QueueTarget) => void;
  onUndone: (id: string) => void;
  /** The phone said late that it had not left. `stillOpen`: the link opens the invitation all the same. */
  onUnsent: (target: QueueTarget, stillOpen: boolean) => void;
  /** Somebody else has sent it meanwhile. */
  onShared: (target: QueueTarget) => void;
  /** The link does not work any more. */
  onStale: (target: QueueTarget) => void;
  onSkip: () => void;
  onNoVideo: () => void;
  onSplit?: ((id: string) => void) | undefined;
  createRunner?: typeof createVideoRunner | undefined;
}) {
  const [begun, setBegun] = useState<readonly QueueTarget[]>([]);
  /** The card this browser was found out on: the reason is said there, once. */
  const [noVideoOn, setNoVideoOn] = useState<InviteContent | null>(null);
  const { entries, reload } = usePreparedInvites({
    current: current?.linkId ?? null,
    next: next?.linkId ?? null,
    live,
    archive,
  });
  const entry = current ? entries[current.linkId] : undefined;
  const nextEntry = next ? entries[next.linkId] : undefined;
  const card = videoContent(entry);
  const nextCard = videoContent(nextEntry);
  const video = useQueueVideo({
    current: withVideo ? card : null,
    next: withVideo ? nextCard : null,
    onUnsupported: (content) => {
      setNoVideoOn(content);
      onNoVideo();
    },
    ...(createRunner ? { createRunner } : {}),
  });
  /** Whose message is on the clipboard: "è già copiato" is said only of that one. */
  const [copied, setCopied] = useState<string | null>(null);
  /** When the one on screen took the place of another; the first of all took nobody's. */
  const shown = useRef<{ on: string | null; at: number }>({ on: null, at: -Infinity });
  const lastTap = useRef<{ on: string; at: number } | null>(null);
  const on = current?.linkId ?? null;
  useLayoutEffect(() => {
    if (!on || shown.current.on === on) return;
    shown.current = { on, at: shown.current.on ? tapClock() : -Infinity };
  }, [on]);
  /** Before any button hears of it: a tap for the one of before sends, copies and skips nothing. */
  function guard(event: MouseEvent) {
    if (!on) return;
    // "Appena segnato" and its Annulla are about the one of before, and are not where a double tap falls (QA4-1)
    if (event.target instanceof Element && event.target.closest("[data-just-sent]")) return;
    const at = event.timeStamp;
    const before = lastTap.current;
    const since = at - shown.current.at;
    const second =
      since < GUARD_MS && before !== null && before.on !== on && at - before.at < DOUBLE_TAP_MS;
    if (!second && since >= JUST_SHOWN_MS) {
      lastTap.current = { on, at };
      return;
    }
    if (before) lastTap.current = { on: before.on, at }; // a third one in a hurry is for the one before too
    event.preventDefault();
    event.stopPropagation();
  }
  // about to draw the next one: the live preview would start only to stop again
  const soon = withVideo && next !== null && nextEntry === undefined;
  const slots =
    current && !begun.some((t) => t.linkId === current.linkId) ? [...begun, current] : begun;
  const spoken =
    current && withVideo && card
      ? video.video.phase === "ready"
        ? `Video pronto per ${current.name}.`
        : video.video.phase === "preparing" && video.video.slow
          ? "Ci sta mettendo troppo. Puoi mandare solo il messaggio."
          : ""
      : "";

  return (
    <div className="flex flex-col gap-3 empty:hidden" onClickCapture={guard}>
      {/* once per recipient, never at every percent (design 6); it stays mounted, or nothing would be read */}
      <p role="status" className="sr-only">
        {spoken}
      </p>
      {slots.map((slot) => {
        const active = slot.linkId === on;
        const target = active && current ? current : slot; // as the page knows it now
        return (
          <QueueSlot
            key={target.linkId}
            target={target}
            active={active}
            marked={marked(target.id)}
            strip={last === target.id}
            strips={strips}
            entry={entries[target.linkId]}
            video={active && withVideo && card ? video : null}
            still={soon || video.working}
            withVideo={withVideo}
            noVideo={active && card !== null && noVideoOn === card}
            dateChosen={dateChosen}
            couple={couple}
            deadline={deadline}
            now={now}
            onReload={() => reload(target.linkId)}
            onBegin={() => {
              setBegun((all) =>
                all.some((t) => t.linkId === target.linkId) ? all : [...all, target],
              );
              onBegin(target.id);
            }}
            onSent={() => onSent(target)}
            onUndone={() => onUndone(target.id)}
            copiedElsewhere={copied !== null && copied !== target.linkId}
            onCopied={() => setCopied(target.linkId)}
            onUnsent={(stillOpen) => onUnsent(target, stillOpen)}
            onShared={() => onShared(target)}
            onStale={() => onStale(target)}
            onSkip={onSkip}
            onSplit={onSplit && target.isGroup ? () => onSplit(target.id) : undefined}
          />
        );
      })}
    </div>
  );
}
