"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { InviteContent } from "@/domain/invites";
import { LongNamesNotice } from "@/features/invites/couple/LongNamesNotice";
import {
  canShareText,
  COPY,
  phraseNote,
  StillPreview,
} from "@/features/invites/couple/SendInviteSheet";
import {
  guestLinkText,
  hasLongNames,
  MAX_MESSAGE,
  messageOf,
  namesCount,
  STILL_OPEN,
} from "@/features/invites/couple/send-invite";
import { useInviteSend } from "@/features/invites/couple/use-invite-send";
import type { VideoState } from "@/features/invites/files/runner";
import {
  canShareVideo,
  copyInTap,
  downloadVideo,
  SHARE_STILL_OPEN,
  shareText,
  shareVideo,
  type SendMark,
} from "@/features/invites/files/share";
import type { PlainDate } from "@/lib/dates/plain-date";
import type { SendPlan } from "./invite-send";
import { QueueMessage } from "./QueueMessage";
import { SendNotes, SendPreview } from "./SendPanel";
import { DATE_NOT_CHOSEN, WAITING_CLASS } from "./ShareActions";
import type { PreparedEntry } from "./use-queue-invites";
import { formatSharedDay, whatsappHref, whatsappText } from "./view";

export interface QueueTarget {
  id: string;
  linkId: string;
  name: string;
  isGroup: boolean;
  firstNames: readonly string[];
  /** The invitation as the page knows it: what is sent where the database has no archive. */
  plan: SendPlan;
}

const NEXT_VIDEO_NOTE = "L'animazione torna tra poco: preparo anche il prossimo video.";

const alertClass = "text-destructive text-base";
const noteClass = "border-border flex flex-col items-start rounded-md border p-3 text-base";

/**
 * One recipient of the queue: the send of `SendInviteSheet`, with the same marks, texts and words. `active` = on
 * screen, with the big buttons always at the bottom, in the same place for everybody. Afterwards it draws only its
 * line in `strips`, but it stays mounted: the send, its undo and a late answer are its own.
 */
export function QueueSlot({
  target,
  active,
  marked,
  strip,
  strips,
  entry,
  video,
  still,
  withVideo,
  noVideo,
  dateChosen,
  couple,
  deadline,
  now,
  copiedElsewhere,
  onCopied,
  onReload,
  onBegin,
  onSent,
  onUndone,
  onUnsent,
  onShared,
  onStale,
  onSkip,
  onSplit,
}: {
  target: QueueTarget;
  active: boolean;
  /** The queue counts it as sent. */
  marked: boolean;
  /** "Appena segnato" is about this one. */
  strip: boolean;
  strips: HTMLElement | null;
  entry: PreparedEntry | undefined;
  /** Null: no video for this one (switched off, or it cannot be made), or not on screen. */
  video: { video: VideoState; again: () => void; cancel: () => void } | null;
  still: boolean;
  withVideo: boolean;
  /** Found out here that this browser makes none. */
  noVideo: boolean;
  dateChosen: boolean;
  couple: readonly string[];
  deadline: PlainDate | null;
  now: Date;
  /** The clipboard has the message of somebody else by now. */
  copiedElsewhere: boolean;
  onCopied: () => void;
  onReload: () => void;
  onBegin: () => void;
  onSent: () => void;
  onUndone: () => void;
  onUnsent: (stillOpen: boolean) => void;
  onShared: () => void;
  onStale: () => void;
  onSkip: () => void;
  onSplit: (() => void) | undefined;
}) {
  const { linkId, name } = target;
  const send = useInviteSend({ linkId, onChanged: onReload });
  /** The text by hand, for the message it was written over. */
  const [edited, setEdited] = useState<{ over: string; text: string } | null>(null);
  const [accepted, setAccepted] = useState(false);
  /** After a share with the video: was the text copied too? */
  const [paste, setPaste] = useState<boolean | null>(null);
  const [downloaded, setDownloaded] = useState<boolean | null>(null);
  const [failed, setFailed] = useState<"video" | "message" | "open" | null>(null);
  const [copy, setCopy] = useState<"copied" | "failed" | null>(null);
  /** The message went out, as far as anybody can tell: only then a mark moves the queue on. */
  const left = useRef(false);
  const undoing = useRef(false);
  const begun = useRef(false);

  const latest = useRef({ sync: send.sync, onSent, onUndone, onUnsent, onShared, onStale });
  useEffect(() => {
    latest.current = { sync: send.sync, onSent, onUndone, onUnsent, onShared, onStale };
  });

  const data = entry?.kind === "ready" ? entry.data : null;
  useEffect(() => {
    if (!data) return;
    latest.current.sync(data);
    if (data.last?.current && !begun.current) latest.current.onShared();
  }, [data]);

  const gone = entry?.kind === "error" && entry.gone;
  useEffect(() => {
    if (gone) latest.current.onStale();
  }, [gone]);

  const { busy, sent, sentHere, stillOpen } = send;
  // before the paint: "Condiviso" must not flash while the queue moves on
  useLayoutEffect(() => {
    if (busy) return;
    if (!marked) {
      if (left.current && sentHere && sent) latest.current.onSent();
    } else if (sentHere) undoing.current = false;
    else {
      const asked = undoing.current;
      undoing.current = false;
      left.current = false;
      if (asked) latest.current.onUndone();
      else latest.current.onUnsent(stillOpen);
    }
  }, [busy, sent, sentHere, stillOpen, marked]);

  const ready = entry?.kind === "ready" ? entry : null;
  const sheet = ready?.sheet ?? null;
  const plan = ready ? (sheet?.plan ?? target.plan) : null;
  const invite = plan?.kind === "invite" ? plan : null;
  const state = video?.video ?? null;
  const file = state?.phase === "ready" ? state.file : null;
  const making = state?.phase === "preparing";
  const slow = state?.phase === "preparing" && state.slow === true;
  const shareable = canShareVideo(...(file ? [file] : []));
  /** The message alone is the way out: it gets the strong button. */
  const messageFirst = !state || slow || state.phase === "failed" || state.phase === "idle";

  const starting = !ready
    ? ""
    : invite
      ? invite.chat
      : whatsappText({ firstNames: target.firstNames, couple, url: ready.url, deadline, now });
  const body = edited?.over === starting ? edited.text : starting;
  const message =
    ready && invite
      ? messageOf({
          chat: invite.chat,
          template: sheet?.template ?? "",
          body,
          url: ready.url,
          deadline,
          now,
        })
      : null;
  const text = message?.text ?? body;
  const guestLink = invite === null ? null : guestLinkText(body, sheet?.drawn);
  const count = plan ? namesCount(plan) : 0;
  const waiting = hasLongNames(count) && !accepted;
  const blocked = plan === null || plan.kind === "blocked";
  const off = busy || waiting || guestLink !== null || blocked;
  /** As in the sheet: it carries the link, so it is a send, unless something left from here already. */
  const copyCounts = !sentHere && downloaded === null;

  function begin(channel: "video" | "message"): SendMark | null {
    const mark =
      plan?.kind === "plain"
        ? send.beginPlain()
        : !message
          ? null
          : sheet
            ? send.begin({ channel, drawn: sheet.drawn, archived: message.archived })
            : send.beginUnarchived();
    if (!mark) return null;
    begun.current = true;
    onBegin();
    return {
      ...mark,
      done: () => {
        left.current = true;
        return mark.done();
      },
      cancel: () => {
        left.current = false;
        return mark.cancel();
      },
    };
  }

  function clean() {
    setFailed(null);
    setCopy(null);
    setPaste(null);
  }

  /** Everything up to the share happens in the tap, with no `await` (plan section 4). */
  function sendVideo() {
    if (!file) return;
    clean();
    const share = shareVideo({ file, text, begin: () => begin("video") });
    if (!share) return setFailed("open");
    if (share.copied) onCopied();
    setPaste(share.copied);
    void share.outcome.then((outcome) => {
      if (outcome === "cancelled" || outcome === "failed") setPaste(null);
      if (outcome === "failed") setFailed("video");
    });
  }

  function sendMessage() {
    clean();
    const share = shareText({ text, begin: () => begin("message") });
    if (!share) return setFailed("open");
    if (share.copied) onCopied();
    void share.outcome.then((outcome) => {
      if (outcome === "failed") setFailed("message");
    });
  }

  function download() {
    if (!file || !sheet || !message) return;
    clean();
    begun.current = true;
    onBegin();
    // first: whoever gets the video may open the link at once
    send.open({ channel: "video", drawn: sheet.drawn, archived: message.archived });
    const copied = downloadVideo(file, text);
    if (copied) onCopied();
    setDownloaded(copied);
  }

  function confirmSent() {
    clean();
    left.current = true;
    // what was in the file and in the text copied with it, not what is on screen by now
    void send.confirm().then(() => setDownloaded(null));
  }

  /** Never while a send or its undo is open: the text has the link, and nothing would say that it left (QA5-2). */
  async function copyMessage() {
    if (busy) return;
    clean();
    const counts = copyCounts;
    const done = () => {
      setCopy("copied");
      onCopied();
      if (!counts) send.touch(message?.archived);
    };
    if (copyInTap(text)) {
      done();
      if (counts) await begin("message")?.done();
      return;
    }
    if (!navigator.clipboard) return setCopy("failed");
    // the mark leaves in the tap here too, and goes back if the copy is refused
    const mark = counts ? begin("message") : null;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setCopy("failed");
      await mark?.cancel();
      return;
    }
    done();
    await mark?.done();
  }

  function undo() {
    undoing.current = true;
    // only once it is gone: until then the way to paste a missing text is still needed (REV4-18)
    void send.undo().then((gone) => {
      if (gone) clean();
    });
  }

  const copyByHand =
    copy === "failed" ? (
      <>
        <p role="alert" className={alertClass}>
          {COPY.copyFailed}
        </p>
        {invite && copyCounts ? <p className="text-base">{COPY.copyNotCounted}</p> : null}
        <textarea
          readOnly
          aria-label="Messaggio da copiare"
          value={text}
          rows={4}
          onFocus={(event) => event.currentTarget.select()}
          className="border-input bg-background w-full rounded-md border p-3 text-base"
        />
      </>
    ) : null;
  const undoButton = (
    <Button
      type="button"
      variant="outline"
      className="min-h-11 shrink-0"
      aria-label={`Annulla l'invio di ${name}`}
      disabled={busy}
      onClick={undo}
    >
      {busy ? "Un attimo…" : "Annulla"}
    </Button>
  );
  const problem = send.problem ? (
    <div className="flex flex-col gap-2">
      <p role="alert" className={alertClass}>
        {active ? send.problem.text : `${name}: ${send.problem.text}`}
      </p>
      {send.problem.retry ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11 self-start"
          disabled={busy}
          onClick={send.problem.retry}
        >
          Riprova
        </Button>
      ) : null}
    </div>
  ) : null;

  const alreadyCopied = paste === true && !copiedElsewhere;
  const line =
    strip || (!active && problem) ? (
      <div className="flex flex-col gap-2">
        {strip ? (
          <div
            data-just-sent
            className="bg-muted flex items-center justify-between gap-2 rounded-md p-2 pl-3"
          >
            <div className="min-w-0">
              <p className="text-base">{`Appena segnato: ${name}`}</p>
              {alreadyCopied ? <p className="text-sm">{COPY.pasteAfter}</p> : null}
              {copy === "copied" && !copiedElsewhere ? (
                <p className="text-sm">{COPY.copied}</p>
              ) : null}
              {paste !== null && !alreadyCopied ? (
                <>
                  <p className="text-sm">{COPY.pasteByHand}</p>
                  <Button
                    type="button"
                    variant="outline"
                    className={`mt-1 min-h-11 ${WAITING_CLASS}`}
                    aria-disabled={busy || undefined}
                    aria-label={`Copia messaggio di ${name}`}
                    onClick={() => void copyMessage()}
                  >
                    Copia messaggio
                  </Button>
                </>
              ) : null}
            </div>
            {undoButton}
          </div>
        ) : null}
        {strip && !active ? copyByHand : null}
        {active ? null : problem}
      </div>
    ) : null;

  const stillPreview = (content: InviteContent) => (
    <StillPreview
      content={content}
      heading={`Anteprima per ${content.namesText}`}
      {...(making ? {} : { note: NEXT_VIDEO_NOTE })}
    />
  );
  const skip = (
    <Button type="button" variant="outline" className="min-h-11 grow px-2" onClick={onSkip}>
      Salta
    </Button>
  );
  const onlyMessage = messageFirst ? "default" : "outline";
  const messageClass = state ? "min-h-11 grow px-2" : "min-h-12";
  const messageButton =
    off || canShareText() ? (
      <Button
        type="button"
        variant={onlyMessage}
        className={messageClass}
        disabled={off}
        onClick={sendMessage}
      >
        {busy && !state ? "Un attimo…" : "Manda solo il messaggio"}
      </Button>
    ) : (
      <Button asChild variant={onlyMessage} className={messageClass}>
        {/* no share on this browser: WhatsApp, which counts at the tap as in the sheet */}
        <a
          href={whatsappHref(text)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(event) => {
            clean();
            const mark = begin("message");
            if (mark) void mark.done();
            else event.preventDefault();
          }}
        >
          Manda solo il messaggio
        </a>
      </Button>
    );

  return (
    <>
      {strips && line ? createPortal(line, strips) : null}
      {active ? (
        <div className="flex flex-col gap-3" data-testid="queue-invite">
          {entry === undefined ? (
            <div role="status" aria-label="Preparo l'invito" className="flex flex-col gap-3">
              <div className="bg-muted h-64 animate-pulse rounded-md" />
              <div className="bg-muted h-11 animate-pulse rounded-md" />
            </div>
          ) : null}
          {entry?.kind === "error" && !gone ? (
            <div className="flex flex-col gap-2">
              <p role="alert" className={alertClass}>
                {`Non riesco a preparare l'invito di ${name}.`}
              </p>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 self-start"
                onClick={onReload}
              >
                Riprova
              </Button>
            </div>
          ) : null}

          {plan && ready ? (
            <>
              <SendNotes plan={plan} oldLink={data?.oldLink === true && sent === null} />
              {invite && !invite.content.dateKnown ? (
                withVideo ? (
                  <div role="note" className={noteClass}>
                    <p>{COPY.noDate}</p>
                    <Link
                      href="/scelte/date"
                      className="text-primary inline-flex min-h-11 items-center underline underline-offset-4"
                    >
                      Vai a Data e location
                    </Link>
                  </div>
                ) : dateChosen ? null : (
                  <p role="note" className={noteClass}>
                    {DATE_NOT_CHOSEN}
                  </p>
                )
              ) : null}
              {withVideo && invite?.content.dateKnown && sheet && sheet.phraseMissing.length > 0 ? (
                <p role="note" className={noteClass}>
                  {phraseNote(sheet.phraseMissing)}
                </p>
              ) : null}

              <SendPreview plan={plan} {...(making || still ? { still: stillPreview } : {})} />

              {noVideo ? (
                <p role="alert" className="text-base">
                  {COPY.unsupported}
                </p>
              ) : null}
              {state ? (
                <div className="flex min-h-24 flex-col gap-2">
                  {file ? <p className="text-base font-medium">Video pronto</p> : null}
                  {state.phase === "preparing" ? (
                    <>
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-base">{`Preparo il video… ${state.percent}%`}</p>
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11"
                          onClick={video?.cancel}
                        >
                          Annulla
                        </Button>
                      </div>
                      <Progress value={state.percent} aria-label="Preparo il video" />
                      <p className="text-muted-foreground text-sm">Tieni aperta questa pagina.</p>
                      {slow ? <p className="text-base">{COPY.slow}</p> : null}
                    </>
                  ) : null}
                  {state.phase === "failed" ? (
                    <p role="alert" className="text-base">
                      {state.reason === "too-slow" ? COPY.slow : COPY.videoFailed}
                    </p>
                  ) : null}
                  {state.phase === "idle" ? <p className="text-base">{COPY.stopped}</p> : null}
                  {state.phase === "idle" || state.phase === "failed" ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11 self-start"
                      onClick={video?.again}
                    >
                      {state.phase === "idle" ? "Prepara il video" : "Riprova"}
                    </Button>
                  ) : null}
                </div>
              ) : null}

              {blocked ? null : (
                <div className="flex flex-col gap-2">
                  <QueueMessage
                    message={body}
                    maxLength={MAX_MESSAGE}
                    disabled={busy}
                    onChange={(value) => setEdited({ over: starting, text: value })}
                  />
                  {invite ? (
                    <p
                      data-testid="invite-link-line"
                      className="text-muted-foreground text-sm break-all"
                    >
                      {`Dopo il testo l'app aggiunge il link: ${ready.url}`}
                    </p>
                  ) : null}
                  {guestLink ? (
                    <p role="alert" className={alertClass}>
                      {guestLink}
                    </p>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    className={`min-h-11 self-start ${WAITING_CLASS}`}
                    disabled={copyCounts && off && !busy}
                    aria-disabled={busy || undefined}
                    onClick={() => void copyMessage()}
                  >
                    Copia messaggio
                  </Button>
                  {invite && copyCounts ? (
                    <p className="text-muted-foreground text-sm">{COPY.copyCounts}</p>
                  ) : null}
                  <p role="status" className="text-sm empty:hidden">
                    {copy === "copied" ? COPY.copied : ""}
                  </p>
                  {copyByHand}
                </div>
              )}
              {state && shareable ? (
                <p className="text-muted-foreground text-sm">
                  {paste === null ? COPY.pasteBefore : paste ? COPY.pasteAfter : COPY.pasteByHand}
                </p>
              ) : null}
            </>
          ) : null}

          {/* always at the bottom, in the same place for every recipient; what says why is just above */}
          <div className="bg-card border-border -bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-10 -mx-6 -mb-[max(1.5rem,env(safe-area-inset-bottom))] flex flex-col gap-2 border-t px-6 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] [@media(min-height:30rem)]:sticky">
            {waiting && !blocked ? (
              <LongNamesNotice
                count={count}
                onSplit={onSplit}
                onSendAnyway={() => setAccepted(true)}
              />
            ) : null}
            {failed ? (
              <div className="flex flex-col gap-2">
                <p role="alert" className={alertClass}>
                  {failed === "open"
                    ? SHARE_STILL_OPEN
                    : failed === "video"
                      ? COPY.shareFailed
                      : COPY.messageFailed}
                </p>
                {failed === "video" && file ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 self-start"
                    disabled={off}
                    onClick={download}
                  >
                    Scarica il video
                  </Button>
                ) : null}
              </div>
            ) : null}
            {problem}
            {stillOpen ? (
              <p role="status" className="text-base">
                {STILL_OPEN}
              </p>
            ) : null}
            {sent && sentHere && !busy && !marked ? (
              <div
                role="status"
                className="bg-muted flex items-center justify-between gap-2 rounded-md p-2 pl-3"
              >
                <span className="min-w-0 text-base">
                  {`Condiviso il ${formatSharedDay(sent.at)}`}
                </span>
                {undoButton}
              </div>
            ) : null}
            {downloaded !== null ? (
              <>
                <p role="status" className="text-base">
                  {downloaded ? COPY.downloaded : COPY.downloadedByHand}
                </p>
                <Button type="button" className="min-h-11" disabled={off} onClick={confirmSent}>
                  L&apos;ho mandato
                </Button>
              </>
            ) : null}
            {blocked ? (
              skip
            ) : state ? (
              <>
                <Button
                  type="button"
                  variant={messageFirst || downloaded !== null ? "outline" : "default"}
                  className="min-h-12"
                  disabled={off || !file}
                  onClick={shareable ? sendVideo : download}
                >
                  {busy ? "Un attimo…" : shareable ? "Manda l'invito" : "Scarica il video"}
                </Button>
                <div className="flex flex-wrap gap-2">
                  {messageButton}
                  {skip}
                </div>
              </>
            ) : (
              <>
                {messageButton}
                {skip}
              </>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
