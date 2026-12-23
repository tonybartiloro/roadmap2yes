"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Maximize2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { joinNames, type InviteContent, type Placeholder } from "@/domain/invites";
import { SendNotes, SendPreview } from "@/features/rsvp/SendPanel";
import { WAITING_CLASS } from "@/features/rsvp/ShareActions";
import { formatSharedDay, whatsappHref, whatsappText } from "@/features/rsvp/view";
import { PanelContent } from "@/features/timeline/PanelContent";
import type { PlainDate } from "@/lib/dates/plain-date";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";
import { createVideoRunner, type VideoRunner, type VideoState } from "../files/runner";
import {
  canShareVideo,
  copyInTap,
  downloadVideo,
  SHARE_STILL_OPEN,
  shareText,
  shareVideo,
  type SendMark,
} from "../files/share";
import { inviteFonts } from "../fonts";
import { InviteCard } from "../public/InviteCard";
import { prepareInviteAction } from "../send-actions";
import { LongNamesNotice } from "./LongNamesNotice";
import {
  guestLinkText,
  hasLongNames,
  MAX_MESSAGE,
  messageOf,
  namesCount,
  planPrepared,
  STILL_OPEN,
  type PreparedInvite,
  type SheetPlan,
} from "./send-invite";
import { useInviteSend } from "./use-invite-send";
import { VideoBusy } from "./video-busy";

/** Words of design 2.4 and, where it has none, of the same tone. The queue says the same ones. */
export const COPY = {
  noDate: "Senza data non posso fare il video. Scegli la data, oppure manda solo il messaggio.",
  slow: "Ci sta mettendo troppo. Puoi mandare solo il messaggio.",
  unsupported:
    "Questo browser non riesce a creare il video. Il messaggio con il link apre comunque l'invito animato.",
  videoFailed:
    "Non sono riuscito a creare il video. Riprova, oppure manda solo il messaggio: il link apre comunque l'invito animato.",
  stopped: "Video annullato.",
  shareFailed: "Non è partito. Riprova o scarica il video.",
  messageFailed: "Non è partito. Riprova, oppure usa Copia messaggio.",
  pasteBefore:
    "Se sotto il video manca il testo, incollalo: lo copio quando tocchi Manda l'invito.",
  pasteAfter: "Se sotto il video manca il testo, incollalo: è già copiato.",
  pasteByHand: "Se sotto il video manca il testo, tocca Copia messaggio e incollalo.",
  downloaded: "Manda il video in chat con il testo, che è già copiato. Poi tocca L'ho mandato.",
  downloadedByHand:
    "Manda il video in chat, poi tocca Copia messaggio e incolla il testo. Alla fine tocca L'ho mandato.",
  copied: "Copiato.",
  copyCounts: "Anche Copia messaggio conta come invio: da quel momento il link apre l'invito.",
  copyFailed: "Non sono riuscito a copiare. Selezionalo e copialo da qui.",
  /** Under the text to be selected by hand, when nothing was sent from here. */
  copyNotCounted:
    "Copiato così non conta come invio: finché non lo mandi da qui, il link non apre l'invito.",
  stillPreview: "L'animazione torna quando il video è pronto.",
  loadError: "Non sono riuscito a preparare l'invito. Riprova.",
} as const;

const NOUN: Record<Placeholder, string> = {
  "{nomi}": "i nomi",
  "{vi}": "ti o vi",
  "{sposi}": "il nome degli sposi",
  "{data}": "la data",
  "{ora}": "l'ora",
  "{luogo}": "il luogo",
};
export const phraseNote = (missing: readonly Placeholder[]) =>
  `La frase dell'invito usa ${joinNames(missing.map((token) => NOUN[token]))}, che non c'è ancora: senza non posso fare il video. Puoi mandare solo il messaggio.`;

const IDLE: VideoState = { phase: "idle" };
const STARTING: VideoState = { phase: "preparing", percent: 0 };
export const canShareText = () =>
  typeof navigator !== "undefined" && typeof navigator.share === "function";

/** Same size and controls as `InvitePreview`, without its scene: the video needs the phone for itself. */
export function StillPreview({
  content,
  heading,
  note = COPY.stillPreview,
}: {
  content: InviteContent;
  heading: string;
  note?: string;
}) {
  return (
    <section aria-label="Anteprima dell'invito" className="flex min-w-0 flex-col gap-2">
      <h3 className="text-base font-medium">{heading}</h3>
      <div
        className="relative mx-auto overflow-hidden rounded-lg border"
        style={{ aspectRatio: "4 / 5", width: "min(100%, calc(60dvh * 0.8))" }}
        data-testid="invite-preview-still"
      >
        <div className="absolute inset-0 overflow-y-auto">
          <InviteCard content={content} />
        </div>
      </div>
      <p className="text-muted-foreground min-h-5 text-sm">{note}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-11" disabled>
          <RotateCcw aria-hidden className="size-4" /> Rivedi
        </Button>
        <Button type="button" variant="outline" className="min-h-11" disabled>
          <Maximize2 aria-hidden className="size-4" /> A tutto schermo
        </Button>
      </div>
    </section>
  );
}

const stillPreview = (content: InviteContent) => (
  <StillPreview content={content} heading={`Anteprima per ${content.namesText}`} />
);

/** The video of the invitation on screen; `wanted` null = none can be made. */
function useVideo(wanted: InviteContent | null, createRunner: typeof createVideoRunner) {
  const runner = useRef<VideoRunner | null>(null);
  const [video, setVideo] = useState<VideoState>(IDLE);
  /** "Annulla". Without it, idle is only the moment before the work starts. */
  const [stopped, setStopped] = useState(false);
  useEffect(() => {
    const mine = createRunner({ fonts: inviteFonts });
    runner.current = mine;
    const off = mine.subscribe(() => setVideo(mine.state()));
    return () => {
      off();
      mine.dispose();
      runner.current = null;
    };
  }, [createRunner]);
  useEffect(() => {
    if (wanted) runner.current?.open(wanted);
    else runner.current?.cancel();
  }, [wanted, createRunner]);
  return {
    video: wanted && video.phase === "idle" && !stopped ? STARTING : video,
    again: () => {
      setStopped(false);
      if (wanted) runner.current?.open(wanted);
    },
    cancel: () => {
      setStopped(true);
      runner.current?.cancel();
    },
  };
}

export type SendInviteSheetProps = {
  /** The working link of the recipient (one link sent = one copy). */
  linkId: string;
  /** First names of its people, in their order: the line under the title while the invitation is read. */
  firstNames: readonly string[];
  /** `effectiveDeadline(snapshot)?.on`, null when there is none or answers are closed. */
  deadline?: PlainDate | null;
  /** The instant the deadline is judged at; default: when it opens. */
  now?: Date;
  /** False: the sheet does not exist (read-only people see only "Inviti mandati"). */
  canWrite: boolean;
  /** "Dividi il gruppo" of the notice over 12 names: the caller swaps this sheet for the division. */
  onSplitGroup?: (() => void) | undefined;
  onOpenChange: (open: boolean) => void;
  /** Labels to look for when the button that opened it is gone (`useFocusReturn`). */
  returnLabels?: readonly string[];
  /** "Inviti mandati" of the recipient, at the bottom. */
  archive?: ReactNode;
  /** The same invitation by email (`EmailOffer`): its own sheet takes the place of this one. */
  email?: ReactNode;
  /** Tests only. */
  createRunner?: typeof createVideoRunner;
};

/**
 * "Manda l'invito" (design 2.4): the exact preview, the video made here, and one tap that sends video, text and link
 * in one message. Everything on screen comes from `invite_prepare`, and the same data go back with the mark, so the
 * archive says what left. Mount it when open, with `key={linkId}`.
 */
export function SendInviteSheet(props: SendInviteSheetProps) {
  return props.canWrite ? <OpenSheet {...props} /> : null;
}

function OpenSheet({
  linkId,
  firstNames,
  deadline = null,
  now: nowProp,
  onSplitGroup,
  onOpenChange,
  returnLabels = [],
  archive,
  email,
  createRunner = createVideoRunner,
}: SendInviteSheetProps) {
  const router = useRouter();
  const [now] = useState(() => nowProp ?? new Date());
  const title = useRef<HTMLHeadingElement | null>(null);
  const returnFocus = useFocusReturn(true, returnLabels);
  const [turn, setTurn] = useState(0);
  const [prepared, setPrepared] = useState<PreparedInvite | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** The text by hand, for the message it was written over: drawn again with other data, it starts again. */
  const [edited, setEdited] = useState<{ over: string; text: string } | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [paste, setPaste] = useState<boolean | null>(null);
  const [downloaded, setDownloaded] = useState<boolean | null>(null);
  const [failed, setFailed] = useState<"video" | "message" | "open" | null>(null);
  const [copy, setCopy] = useState<"copied" | "failed" | null>(null);

  const send = useInviteSend({ linkId, onChanged: () => setTurn((n) => n + 1) });
  const { sync } = send;
  const synced = useRef(sync);
  useEffect(() => {
    synced.current = sync;
  });

  useEffect(() => {
    let live = true;
    prepareInviteAction({ linkId })
      .catch(() => ({ ok: false as const, code: "network", message: COPY.loadError }))
      .then((result) => {
        if (!live) return;
        if (!result.ok) {
          setPrepared(null);
          setLoadError(result.message);
          if (result.code.startsWith("link_")) router.refresh();
          return;
        }
        setLoadError(null);
        setPrepared(result.data);
        synced.current(result.data);
      });
    return () => {
      live = false;
    };
  }, [linkId, turn, router]);

  const sheet: SheetPlan | null = useMemo(
    () => (prepared ? planPrepared(prepared) : null),
    [prepared],
  );
  const plan = sheet?.plan ?? null;
  const invite = plan?.kind === "invite" ? plan : null;
  const noDate = invite !== null && !invite.content.dateKnown;
  const badPhrase = invite !== null && !noDate && (sheet?.phraseMissing.length ?? 0) > 0;
  const wanted = invite && !noDate && !badPhrase ? invite.content : null;
  const { video, again, cancel } = useVideo(wanted, createRunner);
  const file = wanted && video.phase === "ready" ? video.file : null;
  const making = wanted !== null && video.phase === "preparing";
  const slow = video.phase === "preparing" && video.slow === true;

  const starting = !prepared
    ? ""
    : invite
      ? invite.chat
      : whatsappText({ firstNames, couple: [], url: prepared.url, deadline, now });
  const body = edited?.over === starting ? edited.text : starting;
  const message =
    prepared && sheet && invite
      ? messageOf({
          chat: invite.chat,
          template: sheet.template,
          body,
          url: prepared.url,
          deadline,
          now,
        })
      : null;
  const text = message?.text ?? body;
  const guestLink = invite === null ? null : guestLinkText(body, sheet?.drawn);
  const count = plan ? namesCount(plan) : 0;
  const waiting = hasLongNames(count) && !accepted;
  const blocked = plan === null || plan.kind === "blocked";
  const off = send.busy || waiting || guestLink !== null || blocked;
  /**
   * "Copia messaggio" carries the link: it is a send, like "Copia link" (AC19). Once something left from here, or the
   * file was saved and "L'ho mandato" will count it, it only copies again: the way to paste a missing caption.
   */
  const copyCounts = !send.sentHere && downloaded === null;
  const shareable = canShareVideo(...(file ? [file] : []));
  /** The message alone is the way out: it gets the strong button. */
  const messageFirst = !wanted || slow || video.phase === "failed" || video.phase === "idle";

  function begin(channel: "video" | "message"): SendMark | null {
    if (plan?.kind === "plain") return send.beginPlain();
    if (!sheet || !message) return null;
    return send.begin({ channel, drawn: sheet.drawn, archived: message.archived });
  }

  function clean() {
    setFailed(null);
    setCopy(null);
  }

  /** Everything up to the share happens in the tap, with no `await` (plan section 4). */
  function sendVideo() {
    if (!file) return;
    clean();
    const share = shareVideo({ file, text, begin: () => begin("video") });
    if (!share) return setFailed("open");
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
    void share.outcome.then((outcome) => {
      if (outcome === "failed") setFailed("message");
    });
  }

  function download() {
    if (!file || !sheet || !message) return;
    clean();
    // first: whoever gets the video may open the link at once
    send.open({ channel: "video", drawn: sheet.drawn, archived: message.archived });
    setDownloaded(downloadVideo(file, text));
  }

  function confirmSent() {
    clean();
    void send.confirm().then(() => setDownloaded(null));
  }

  /** Never while a send or its undo is open: the text has the link, and nothing would say that it left (QA5-2). */
  async function copyMessage() {
    if (send.busy) return;
    setCopy(null);
    const counts = copyCounts;
    if (copyInTap(text)) {
      setCopy("copied");
      if (counts) await begin("message")?.done();
      else send.touch(message?.archived);
      return;
    }
    if (!navigator.clipboard) return setCopy("failed");
    // the mark leaves in the tap here too, and goes back if the copy is refused
    const mark = counts ? begin("message") : null;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setCopy("failed"); // the text is shown below, to be selected by hand
      await mark?.cancel();
      return;
    }
    setCopy("copied");
    if (counts) await mark?.done();
    else send.touch(message?.archived);
  }

  const names = joinNames([...firstNames]);
  const percent = video.phase === "preparing" ? video.percent : 0;
  /** Said out loud every quarter, not at every percent (design 6). */
  const spoken = file
    ? "Video pronto"
    : making
      ? percent < 25
        ? "Preparo il video"
        : `Preparo il video: ${Math.floor(percent / 25) * 25}%`
      : "";
  const alertClass = "text-destructive text-base";
  const note = "border-border flex flex-col items-start rounded-md border p-3 text-base";

  return (
    <Sheet open onOpenChange={onOpenChange}>
      <PanelContent
        aria-describedby="send-invite-names"
        data-testid="send-invite"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          title.current?.focus();
        }}
        onCloseAutoFocus={returnFocus}
      >
        <SheetHeader>
          <SheetTitle ref={title} tabIndex={-1} className="outline-none">
            Manda l&apos;invito
          </SheetTitle>
          <SheetDescription id="send-invite-names">{names}</SheetDescription>
        </SheetHeader>

        {!prepared && !loadError ? (
          <div role="status" aria-label="Preparo l'invito" className="flex flex-col gap-3">
            <div className="bg-muted h-64 animate-pulse rounded-md" />
            <div className="bg-muted h-11 animate-pulse rounded-md" />
          </div>
        ) : null}
        {loadError ? (
          <div className="flex flex-col gap-3">
            <p role="alert" className={alertClass}>
              {loadError}
            </p>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 self-start"
              onClick={() => {
                setLoadError(null);
                setTurn((n) => n + 1);
              }}
            >
              Riprova
            </Button>
          </div>
        ) : null}

        {plan && prepared ? (
          <>
            <SendNotes plan={plan} oldLink={prepared.oldLink && send.sent === null} />
            {noDate ? (
              <div role="note" className={note}>
                <p>{COPY.noDate}</p>
                <Link
                  href="/scelte/date"
                  className="text-primary inline-flex min-h-11 items-center underline underline-offset-4"
                >
                  Vai a Scelte
                </Link>
              </div>
            ) : null}
            {badPhrase ? (
              <p role="note" className={note}>
                {phraseNote(sheet?.phraseMissing ?? [])}
              </p>
            ) : null}

            <SendPreview plan={plan} {...(making ? { still: stillPreview } : {})} />

            {wanted ? (
              // as tall as the progress: the big button does not move when the video is ready
              <div className="flex min-h-24 flex-col gap-2">
                <p role="status" className={file ? "text-base font-medium" : "sr-only"}>
                  {spoken}
                </p>
                {making ? (
                  <>
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-base">{`Preparo il video… ${percent}%`}</p>
                      <Button type="button" variant="outline" className="min-h-11" onClick={cancel}>
                        Annulla
                      </Button>
                    </div>
                    <Progress value={percent} aria-label="Preparo il video" />
                    <p className="text-muted-foreground text-sm">Tieni aperta questa pagina.</p>
                    {slow ? (
                      <p role="status" className="text-base">
                        {COPY.slow}
                      </p>
                    ) : null}
                  </>
                ) : null}
                {video.phase === "failed" ? (
                  <p role="alert" className="text-base">
                    {video.reason === "unsupported"
                      ? COPY.unsupported
                      : video.reason === "too-slow"
                        ? COPY.slow
                        : COPY.videoFailed}
                  </p>
                ) : null}
                {video.phase === "idle" ? <p className="text-base">{COPY.stopped}</p> : null}
                {video.phase === "idle" ||
                (video.phase === "failed" && video.reason !== "unsupported") ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 self-start"
                    onClick={again}
                  >
                    {video.phase === "idle" ? "Prepara il video" : "Riprova"}
                  </Button>
                ) : null}
              </div>
            ) : null}

            {blocked ? null : (
              <>
                <div className="flex flex-col gap-2">
                  <label htmlFor="send-invite-message" className="text-base font-medium">
                    Messaggio
                  </label>
                  <textarea
                    id="send-invite-message"
                    aria-describedby="send-invite-help"
                    value={body}
                    rows={4}
                    maxLength={MAX_MESSAGE}
                    spellCheck={false}
                    autoComplete="off"
                    disabled={send.busy}
                    onChange={(event) => setEdited({ over: starting, text: event.target.value })}
                    className="border-input bg-background min-h-24 w-full rounded-md border p-3 text-base"
                  />
                  {invite ? (
                    <p className="text-muted-foreground text-sm break-all">
                      {`Dopo il testo l'app aggiunge il link: ${prepared.url}`}
                    </p>
                  ) : null}
                  <p id="send-invite-help" className="text-muted-foreground text-sm">
                    Qui lo cambi solo per questo invio; il testo di tutti si cambia in Messaggi.
                    {invite && copyCounts ? ` ${COPY.copyCounts}` : ""}
                  </p>
                  {guestLink ? (
                    <p role="alert" className={alertClass}>
                      {guestLink}
                    </p>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    className={`min-h-11 self-start ${WAITING_CLASS}`}
                    disabled={copyCounts && off && !send.busy}
                    aria-disabled={send.busy || undefined}
                    onClick={() => void copyMessage()}
                  >
                    Copia messaggio
                  </Button>
                  <p role="status" className="text-sm empty:hidden">
                    {copy === "copied" ? COPY.copied : ""}
                  </p>
                  {copy === "failed" ? (
                    <>
                      <p role="alert" className={alertClass}>
                        {COPY.copyFailed}
                      </p>
                      {invite && copyCounts ? (
                        <p className="text-base">{COPY.copyNotCounted}</p>
                      ) : null}
                      <textarea
                        readOnly
                        aria-label="Messaggio da copiare"
                        value={text}
                        rows={4}
                        onFocus={(event) => event.currentTarget.select()}
                        className="border-input bg-background w-full rounded-md border p-3 text-base"
                      />
                    </>
                  ) : null}
                </div>

                {waiting ? (
                  <LongNamesNotice
                    count={count}
                    onSplit={onSplitGroup}
                    onSendAnyway={() => setAccepted(true)}
                  />
                ) : null}

                <div className="flex flex-col gap-2">
                  {wanted ? (
                    <Button
                      type="button"
                      variant={messageFirst ? "outline" : "default"}
                      className="min-h-12"
                      disabled={off || !file}
                      onClick={shareable ? sendVideo : download}
                    >
                      {send.busy ? "Un attimo…" : shareable ? "Manda l'invito" : "Scarica il video"}
                    </Button>
                  ) : null}
                  {wanted && shareable ? (
                    <p className="text-muted-foreground text-sm">
                      {paste === null ? COPY.pasteBefore : paste ? COPY.pasteAfter : COPY.pasteByHand}
                    </p>
                  ) : null}
                  {downloaded !== null ? (
                    <>
                      <p role="status" className="text-base">
                        {downloaded ? COPY.downloaded : COPY.downloadedByHand}
                      </p>
                      <Button
                        type="button"
                        className="min-h-11"
                        disabled={off}
                        onClick={confirmSent}
                      >
                        L&apos;ho mandato
                      </Button>
                    </>
                  ) : null}
                  {off || canShareText() ? (
                    <Button
                      type="button"
                      variant={messageFirst ? "default" : "outline"}
                      className="min-h-11"
                      disabled={off}
                      onClick={sendMessage}
                    >
                      {send.busy && !wanted ? "Un attimo…" : "Manda solo il messaggio"}
                    </Button>
                  ) : (
                    <Button
                      asChild
                      variant={messageFirst ? "default" : "outline"}
                      className="min-h-11"
                    >
                      {/* no share on this browser: WhatsApp, which counts at the tap as in the link sheet */}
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
                  )}
                </div>
              </>
            )}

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
          </>
        ) : null}

        {send.problem ? (
          <div className="flex flex-col gap-2">
            <p role="alert" className={alertClass}>
              {send.problem.text}
            </p>
            {send.problem.retry ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 self-start"
                disabled={send.busy}
                onClick={send.problem.retry}
              >
                Riprova
              </Button>
            ) : null}
          </div>
        ) : null}
        {send.sent ? (
          <div
            role="status"
            className="bg-muted flex items-center justify-between gap-2 rounded-md p-2 pl-3"
          >
            <span className="min-w-0 text-base">
              {`Condiviso il ${formatSharedDay(send.sent.at)}`}
            </span>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 shrink-0"
              aria-label="Annulla l'invio"
              disabled={send.busy}
              onClick={() => {
                clean(); // "Copiato." was about the send that goes away
                setPaste(null);
                setDownloaded(null);
                title.current?.focus(); // this button goes away
                void send.undo();
              }}
            >
              Annulla
            </Button>
          </div>
        ) : null}
        {send.stillOpen ? (
          <p role="status" className="text-base">
            {STILL_OPEN}
          </p>
        ) : null}
        {email ? (
          // never away from here while a send in chat waits for its answer
          <fieldset disabled={send.busy} className="contents">
            {email}
          </fieldset>
        ) : null}
        <VideoBusy value={making}>{archive}</VideoBusy>
      </PanelContent>
    </Sheet>
  );
}
