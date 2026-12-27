"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { InviteContent, InviteEvent, MusicId, PaletteNumber, StyleId } from "@/domain/invites";
import {
  checkSaveTheDateText,
  defaultSaveTheDateText,
  groupSentSaveTheDates,
  renderSaveTheDateText,
  SAVE_THE_DATE_BUTTONS,
  SAVE_THE_DATE_CHANGED_PREFIX,
  saveTheDateContent,
  saveTheDateVersions,
  startingSaveTheDateTexts,
  type SaveTheDateCard,
  type SaveTheDateChannel,
  type SaveTheDateField,
  type SaveTheDatePerson,
} from "@/domain/invites/save-the-date";
import { whatsappHref } from "@/features/rsvp/view";
import { PanelContent } from "@/features/timeline/PanelContent";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";
import { useFormDraft } from "@/lib/hooks/use-form-draft";
import { SaveError } from "../couple/Blocks";
import { InvitePreview } from "../couple/InvitePreview";
import { PhraseField } from "../couple/PhraseField";
import { canShareText, StillPreview } from "../couple/SendInviteSheet";
import { EventSwitch, StylePicker } from "../couple/StylePicker";
import type { Failed } from "../couple/useInvitesSave";
import { useVideo, VideoBlock } from "../couple/VideoBlock";
import { createVideoRunner } from "../files/runner";
import {
  canShareVideo,
  copyInTap,
  downloadVideo,
  SHARE_STILL_OPEN,
  shareText,
  shareVideo,
} from "../files/share";
import { MusicPicker } from "../music/MusicPicker";
import { changeLines, COPY, EVENT_NAME, missingWords, TEST_WORDS, textProblemWords } from "./copy";
import type { SaveTheDateData, SaveTheDateLook } from "./data";
import { SaveTheDateTestSheet } from "./SaveTheDateTestSheet";
import { Audience, SentList } from "./SentList";
import { StepProposal } from "./StepProposal";
import { draftName, parseEdit, type SaveTheDateSend, type TextEdit } from "./use-save-the-date";

export const VIDEO_FILE_NAME = "save-the-date.mp4";
/** How often the data are read again with the sheet open (BR4). */
export const RELOAD_MS = 30_000;

export type People = Readonly<Record<InviteEvent, readonly SaveTheDatePerson[]>>;

/** The music of the save the date: a choice of the Inviti tab, saved at once with the others. */
export type SaveTheDateMusic = Readonly<{
  value: MusicId | null;
  onChange: (next: MusicId | null) => void;
  failed: Failed | null;
  clearFailed: () => void;
}>;

export type SaveTheDateSheetProps = Readonly<{
  /** Null = not read yet, or not readable. */
  data: SaveTheDateData | null;
  /** The last read failed: what is on screen may be old. */
  failed: boolean;
  reload: () => Promise<void>;
  send: SaveTheDateSend;
  people: People;
  music: SaveTheDateMusic;
  canWrite: boolean;
  onOpenChange: (open: boolean) => void;
  /** Tests only. */
  createRunner?: typeof createVideoRunner;
}>;

/** "Save the date" (FEAT-2026-028): one card for everybody, made and sent from the phone. Mount it when open. */
export function SaveTheDateSheet({
  data,
  failed,
  reload,
  onOpenChange,
  ...rest
}: SaveTheDateSheetProps) {
  const title = useRef<HTMLHeadingElement>(null);
  const returnFocus = useFocusReturn(true, [COPY.open, COPY.view]);

  // BR4: read when it opens, when the page is back in view, and every 30 seconds
  useEffect(() => {
    void reload();
    const look = () => {
      if (!document.hidden) void reload();
    };
    const timer = setInterval(look, RELOAD_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [reload]);

  return (
    <Sheet open onOpenChange={onOpenChange}>
      <PanelContent
        className="lg:w-[56rem]"
        data-testid="save-the-date"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          title.current?.focus();
        }}
        onCloseAutoFocus={returnFocus}
      >
        <SheetHeader>
          <SheetTitle ref={title} tabIndex={-1} className="outline-none">
            {COPY.title}
          </SheetTitle>
          <SheetDescription>{`${COPY.optional}. ${COPY.sameForAll}`}</SheetDescription>
        </SheetHeader>
        {data ? (
          <Body data={data} failed={failed} reload={reload} {...rest} />
        ) : failed ? (
          <div className="flex flex-col items-start gap-3">
            <p role="alert" className="text-destructive text-base">
              {COPY.loadError}
            </p>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => void reload()}
            >
              Riprova
            </Button>
          </div>
        ) : (
          <div role="status" aria-label="Carico il save the date" className="flex flex-col gap-3">
            <div className="bg-muted h-64 animate-pulse rounded-md" />
            <div className="bg-muted h-11 animate-pulse rounded-md" />
          </div>
        )}
      </PanelContent>
    </Sheet>
  );
}

/** The unfinished texts of one version, kept on the phone (plan P3). */
function useTextDraft(scope: string, event: InviteEvent, removed: SaveTheDateSend["removed"]) {
  const { draft, ready, save, clear } = useFormDraft<TextEdit>(draftName(event), {
    scope,
    parse: parseEdit,
  });
  const [edit, setEdit] = useState<TextEdit>({});
  // a send taken back while the sheet is open: its texts come back, what was typed since stays
  const [seen, setSeen] = useState(removed);
  if (removed !== seen) {
    setSeen(removed);
    if (removed?.event === event) setEdit((typed) => ({ ...removed.texts, ...typed }));
  }
  // applied once, as soon as the phone storage has been read (adjusting state while rendering)
  const [applied, setApplied] = useState(false);
  if (ready && !applied) {
    setApplied(true);
    if (draft) setEdit((typed) => ({ ...draft, ...typed }));
  }
  return {
    edit,
    change(field: SaveTheDateField, value: string | null) {
      const next = { ...edit, [field]: value };
      setEdit(next);
      // nothing typed left: nothing to keep
      if (Object.values(next).every((v) => v === null)) clear();
      else save(next);
    },
    forget() {
      setEdit({});
      clear();
    },
  };
}

function Body({
  data,
  failed,
  reload,
  send,
  people,
  music,
  canWrite,
  createRunner = createVideoRunner,
}: Omit<SaveTheDateSheetProps, "data" | "onOpenChange"> & { data: SaveTheDateData }) {
  const { couple, date, town, cards } = data;
  const now = { date, town };
  const versions = saveTheDateVersions(people);
  // the version that has something to say first; afterwards it never changes by itself
  const [chosen, setChosen] = useState<InviteEvent>(
    () => changeLines(cards, versions, now)[0]?.event ?? versions[0]!,
  );
  const event = versions.includes(chosen) ? chosen : versions[0]!;
  const changed = changeLines(cards, versions, now);

  const last = groupSentSaveTheDates(cards).find((g) => g.card.event === event)?.card ?? null;

  // ---- look: chosen here, else of the last card of the version, else of the invitations (AC3, AC4)
  const [looks, setLooks] = useState<Partial<Record<InviteEvent, SaveTheDateLook>>>({});
  const [remembered, setRemembered] = useState<Partial<Record<StyleId, PaletteNumber>>>(() => ({
    [data.looks.wedding.style]: data.looks.wedding.palette,
    [data.looks.party.style]: data.looks.party.palette,
  }));
  const { style, palette } =
    looks[event] ?? (last ? { style: last.style, palette: last.palette } : data.looks[event]);

  // ---- texts
  const wedding = useTextDraft(data.scope, "wedding", send.removed);
  const party = useTextDraft(data.scope, "party", send.removed);
  const draft = event === "wedding" ? wedding : party;
  /** A warning message left from here: the next chats get it too, though the warning is over. */
  const [warned, setWarned] = useState<ReadonlySet<InviteEvent>>(new Set());
  const starts = { town, changed: changed.some((c) => c.event === event) || warned.has(event) };
  const starting = startingSaveTheDateTexts(event, last, starts);
  const usual = startingSaveTheDateTexts(event, null, starts);
  const valueOf = (field: SaveTheDateField) => {
    const typed = draft.edit[field];
    return typed === undefined ? starting[field] : (typed ?? usual[field]);
  };

  function check(field: SaveTheDateField) {
    const result = checkSaveTheDateText(field, valueOf(field));
    const template =
      (result.ok ? result.value : null) ?? defaultSaveTheDateText(event, field, town);
    const rendered = renderSaveTheDateText(template, { couple, date, town });
    // a missing date or couple is said once, above the texts
    const missing = rendered.missing.filter(
      (t) => !(t === "{data}" && !date) && !(t === "{sposi}" && couple.length === 0),
    );
    const problem = !result.ok
      ? textProblemWords(result, field)
      : missing.length > 0
        ? missingWords(missing, field)
        : undefined;
    return { template, text: rendered.text, problem };
  }
  const phrase = check("phrase");
  const message = check("message");

  // ---- the card
  const content = saveTheDateContent({
    event,
    style,
    palette,
    couple,
    town,
    date,
    music: music.value,
    phrase: phrase.problem ? defaultSaveTheDateText(event, "phrase", town) : phrase.template,
  });
  /** The thumbnails of the styles: this card, with the default phrase (they do not follow the typing). */
  const tileCard = useCallback(
    (tileStyle: StyleId, tilePalette: PaletteNumber) =>
      saveTheDateContent({
        event,
        style: tileStyle,
        palette: tilePalette,
        couple,
        date,
        town,
        phrase: defaultSaveTheDateText(event, "phrase", town),
      }),
    [event, couple, date, town],
  );
  const contentKey = JSON.stringify(content);
  // the video runner wants the same object while the card is the same
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stable: InviteContent | null = useMemo(() => content, [contentKey]);
  const ready = couple.length > 0 && date !== null;
  const sendable = ready && !phrase.problem && !message.problem;

  // ---- video: asked for with "Prepara il video"; a change of the person drops it, a change of the data makes it again
  const [asked, setAsked] = useState(false);
  const wanted = asked && canWrite && ready && !phrase.problem ? stable : null;
  const { video, again, cancel } = useVideo(wanted, createRunner, VIDEO_FILE_NAME);
  const file = wanted && video.phase === "ready" ? video.file : null;
  const making = wanted !== null && video.phase === "preparing";
  /** "Manda una prova" is open: it uses this same video. */
  const [testing, setTesting] = useState(false);
  /** The card changed under the test and cannot be sent: the test is closed, not hidden, or it would open again alone. */
  const [testClosed, setTestClosed] = useState(false);
  if (testing && !sendable) {
    setTesting(false);
    setTestClosed(true);
  }
  if (testClosed && sendable) setTestClosed(false);
  const testClosedLine = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!testClosed) return;
    // after the closed sheet has given the focus back, which it also does one task later
    const timer = setTimeout(() => testClosedLine.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [testClosed]);
  const videoArea = useRef<HTMLDivElement>(null);
  const markedLine = useRef<HTMLParagraphElement>(null);

  const [paste, setPaste] = useState<boolean | null>(null);
  /** "Scarica il video": what "L'ho mandato" will write, with its id. */
  const [downloaded, setDownloaded] = useState<{
    id: string;
    card: SaveTheDateCard;
    copied: boolean;
    key: string;
  } | null>(null);
  const [trouble, setTrouble] = useState<"video" | "message" | "open" | null>(null);
  const [copy, setCopy] = useState<"copied" | "failed" | null>(null);
  /** The send just recorded from here: the line about it lasts as long as its row. */
  const [marked, setMarked] = useState<{ id: string; opened: boolean } | null>(null);
  const markedText =
    marked && cards.some((c) => c.id === marked.id)
      ? marked.opened
        ? COPY.markedOpened
        : COPY.marked
      : "";
  /** A button tapped goes away: the focus goes where its effect shows, once that is drawn. */
  const focusNext = useRef<"video" | "marked" | null>(null);
  useEffect(() => {
    const target =
      focusNext.current === "video"
        ? videoArea
        : focusNext.current === "marked"
          ? markedLine
          : null;
    if (!target) return;
    focusNext.current = null;
    target.current?.focus();
  });

  function clean() {
    setTrouble(null);
    setCopy(null);
    setMarked(null);
  }
  /** Another card on screen: what was said about the one before goes. */
  function another() {
    clean();
    setAsked(false);
    setPaste(null);
  }

  const cardOf = (channel: SaveTheDateChannel): SaveTheDateCard => ({
    channel,
    event,
    style,
    palette,
    couple,
    date: date!,
    town,
    phrase: phrase.template,
    message: message.template,
  });

  /** `opened`: only WhatsApp was opened, so whether it left is not known. */
  const sentOf =
    (card: SaveTheDateCard, id: string, opened = false) =>
    () => {
      (card.event === "wedding" ? wedding : party).forget();
      if (card.message.startsWith(SAVE_THE_DATE_CHANGED_PREFIX))
        setWarned((set) => new Set(set).add(card.event));
      setMarked({ id, opened });
    };
  /** One send, one id, made in the tap. */
  function markOf(card: SaveTheDateCard, opened = false) {
    const id = crypto.randomUUID();
    return send.mark(card, sentOf(card, id, opened), id);
  }

  /** Everything up to the share happens in the tap, with no `await`. */
  function sendVideo() {
    if (!file) return;
    clean();
    const card = cardOf("video");
    const share = shareVideo({ file, text: message.text, begin: () => markOf(card) });
    if (!share) return setTrouble("open");
    setPaste(share.copied);
    void share.outcome.then((outcome) => {
      if (outcome === "cancelled" || outcome === "failed") setPaste(null);
      if (outcome === "failed") setTrouble("video");
    });
  }

  function sendMessage() {
    clean();
    const card = cardOf("message");
    const share = shareText({ text: message.text, begin: () => markOf(card) });
    if (!share) return setTrouble("open");
    void share.outcome.then((outcome) => {
      if (outcome === "failed") setTrouble("message");
    });
  }

  function download() {
    if (!file) return;
    clean();
    const copied = downloadVideo(file, message.text);
    setDownloaded({ id: crypto.randomUUID(), card: cardOf("video"), copied, key: contentKey });
  }

  async function confirmSent() {
    if (!downloaded) return;
    clean();
    if (!(await send.write(downloaded))) return;
    focusNext.current = "marked";
    setDownloaded(null);
    sentOf(downloaded.card, downloaded.id)();
  }

  /** The text alone: never a send. */
  async function copyMessage() {
    setCopy(null);
    if (copyInTap(message.text)) return setCopy("copied");
    try {
      await navigator.clipboard.writeText(message.text);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  const shareable = canShareVideo(...(file ? [file] : []));
  const messageFirst =
    !ready ||
    (asked && (video.phase === "failed" || (video.phase === "preparing" && video.slow === true)));
  const heading = `Anteprima: ${EVENT_NAME[event]}`;
  const note = "bg-muted flex flex-col items-start gap-1 rounded-md p-3 text-base";
  const fix = "text-primary inline-flex min-h-11 items-center underline underline-offset-4";
  const alert = "text-destructive text-base";

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {changed.map((line) => (
        <p key={line.event} role="note" className={note} data-testid="std-changed">
          {`${line.text}. ${canWrite ? "Mandatene uno nuovo." : ""}`}
        </p>
      ))}
      {failed ? (
        <p role="status" className="text-base">
          {COPY.stale}{" "}
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => void reload()}
          >
            Riprova
          </Button>
        </p>
      ) : null}
      {couple.length === 0 ? (
        <div role="note" className={note}>
          <p>{COPY.noCouple}</p>
          <Link href="/altro/profili" className={fix}>
            Vai a Opzioni
          </Link>
        </div>
      ) : null}
      {date === null ? (
        <div role="note" className={note}>
          <p>{data.datePeriod ? COPY.periodDate : COPY.noDate}</p>
          <Link href="/scelte/date" className={fix}>
            Vai a Data e location
          </Link>
        </div>
      ) : null}
      {town === null ? (
        <div role="note" className={note}>
          <p>{COPY.noTown}</p>
          <Link href="/scelte/location" className={fix}>
            Vai a Data e location
          </Link>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          {versions.length > 1 ? (
            <EventSwitch
              label="Save the date per"
              event={event}
              onChange={(next) => {
                another();
                setDownloaded(null);
                setChosen(next);
              }}
            />
          ) : (
            <p className="text-base font-medium">{`Save the date per: ${EVENT_NAME[event]}`}</p>
          )}
          {event === "wedding" && versions.includes("party") ? (
            <p className="text-sm">{COPY.notTheParty}</p>
          ) : null}
          {content ? (
            making || testing ? (
              <StillPreview
                content={content}
                heading={heading}
                label="Anteprima del save the date"
              />
            ) : (
              <InvitePreview
                content={content}
                heading={heading}
                label="Anteprima del save the date"
              />
            )
          ) : null}
          {canWrite ? (
            <div className="flex flex-col gap-2 text-center">
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={!sendable}
                onClick={() => {
                  clean();
                  setAsked(true);
                  setTesting(true);
                }}
              >
                <FlaskConical aria-hidden /> {TEST_WORDS.open}
              </Button>
              {testClosed ? (
                <p ref={testClosedLine} tabIndex={-1} className="text-base outline-none">
                  {TEST_WORDS.closed}
                </p>
              ) : (
                <p className="text-muted-foreground text-sm">{TEST_WORDS.hint}</p>
              )}
            </div>
          ) : null}
          {testing && stable ? (
            <SaveTheDateTestSheet
              content={stable}
              text={message.text}
              video={{ state: video, file, again, cancel }}
              onVideo={() => setAsked(true)}
              onOpenChange={setTesting}
            />
          ) : null}
          {canWrite ? (
            <StylePicker
              event={event}
              style={style}
              palette={palette}
              remembered={remembered}
              cardOf={tileCard}
              note="Vale solo per il save the date: gli inviti non cambiano."
              onChange={(next, nextPalette) => {
                another();
                setRemembered((r) => ({ ...r, [next]: nextPalette }));
                setLooks((l) => ({ ...l, [event]: { style: next, palette: nextPalette } }));
              }}
            />
          ) : null}
          {canWrite ? (
            <div className="flex min-w-0 flex-col gap-2">
              <p id="std-music" className="text-base font-medium">
                Musica
              </p>
              <MusicPicker
                labelledBy="std-music"
                value={music.value}
                onChange={(next) => {
                  another();
                  music.onChange(next);
                }}
              />
              <p className="text-muted-foreground text-sm">{COPY.music}</p>
              <SaveError failed={music.failed} onClear={music.clearFailed} />
            </div>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          {canWrite ? (
            <>
              <PhraseField
                key={`${event}-phrase`}
                field="phrase"
                label="Frase sulla cartolina"
                value={valueOf("phrase")}
                error={phrase.problem}
                readOnly={false}
                placeholders={SAVE_THE_DATE_BUTTONS}
                onChange={(next) => {
                  another();
                  draft.change("phrase", next);
                }}
                onReset={() => {
                  another();
                  draft.change("phrase", null);
                }}
              />
              <PhraseField
                key={`${event}-message`}
                field="chat"
                label="Messaggio in chat"
                multiline
                value={valueOf("message")}
                error={message.problem}
                readOnly={false}
                placeholders={SAVE_THE_DATE_BUTTONS}
                onChange={(next) => {
                  clean();
                  draft.change("message", next);
                }}
                onReset={() => {
                  clean();
                  draft.change("message", null);
                }}
              />
            </>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <h3 className="text-base font-medium">Messaggio che partirà</h3>
            {ready && !message.problem ? (
              <p
                className="bg-muted rounded-md p-3 text-base break-words whitespace-pre-line"
                data-testid="std-message"
              >
                {message.text}
              </p>
            ) : (
              <p className="text-muted-foreground text-base">
                Comparirà quando non manca più nulla.
              </p>
            )}
          </div>

          {canWrite ? (
            <div className="flex flex-col gap-3">
              <div ref={videoArea} tabIndex={-1} className="outline-none empty:hidden">
                {wanted ? (
                  <VideoBlock
                    video={video}
                    words={{
                      slow: COPY.slow,
                      unsupported: COPY.unsupported,
                      failed: COPY.videoFailed,
                      stopped: COPY.stopped,
                    }}
                    onCancel={cancel}
                    onAgain={again}
                  />
                ) : null}
              </div>
              {!wanted ? (
                <Button
                  type="button"
                  className="min-h-12"
                  disabled={!ready || Boolean(phrase.problem)}
                  onClick={() => {
                    clean();
                    focusNext.current = "video";
                    setAsked(true);
                  }}
                >
                  Prepara il video
                </Button>
              ) : (
                <Button
                  type="button"
                  variant={messageFirst ? "outline" : "default"}
                  className="min-h-12"
                  disabled={!file || !sendable || send.writing}
                  onClick={shareable ? sendVideo : download}
                >
                  {send.writing ? "Un attimo…" : shareable ? "Manda in chat" : "Scarica il video"}
                </Button>
              )}
              {wanted && shareable ? (
                <p className="text-muted-foreground text-sm">
                  {paste === null ? COPY.pasteBefore : paste ? COPY.pasteAfter : COPY.pasteByHand}
                </p>
              ) : null}
              {downloaded ? (
                <>
                  <p role="status" className="text-base">
                    {downloaded.copied ? COPY.downloaded : COPY.downloadedByHand}
                  </p>
                  {downloaded.key !== contentKey ? (
                    <p role="status" className="text-base">
                      La cartolina è cambiata: se non l&apos;hai ancora mandata, scarica il video
                      nuovo.
                    </p>
                  ) : null}
                  <Button
                    type="button"
                    className="min-h-11"
                    disabled={send.writing}
                    onClick={() => void confirmSent()}
                  >
                    {send.writing ? "Un attimo…" : "L'ho mandato"}
                  </Button>
                </>
              ) : null}

              {/* the link is never swapped while its tap is being followed: a removed link opens nothing */}
              {!sendable || canShareText() ? (
                <Button
                  type="button"
                  variant={messageFirst ? "default" : "outline"}
                  className="min-h-11"
                  disabled={!sendable || send.writing}
                  onClick={sendMessage}
                >
                  Manda solo il messaggio
                </Button>
              ) : (
                <Button asChild variant={messageFirst ? "default" : "outline"} className="min-h-11">
                  {/* no share on this browser: WhatsApp, which counts at the tap */}
                  <a
                    href={whatsappHref(message.text)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      clean();
                      void markOf(cardOf("message"), true).done();
                    }}
                  >
                    Manda solo il messaggio
                  </a>
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                className="min-h-11 self-start"
                disabled={!sendable}
                onClick={() => void copyMessage()}
              >
                Copia messaggio
              </Button>
              {!sendable && ready ? <p className="text-base">{COPY.fix}</p> : null}
              <p role="status" className="text-sm empty:hidden">
                {copy === "copied" ? `${COPY.copied} ${COPY.copyNotCounted}` : ""}
              </p>
              {copy === "failed" ? (
                <>
                  <p role="alert" className={alert}>
                    {COPY.copyFailed}
                  </p>
                  <textarea
                    readOnly
                    aria-label="Messaggio da copiare"
                    value={message.text}
                    rows={4}
                    onFocus={(e) => e.currentTarget.select()}
                    className="border-input bg-surface w-full rounded-md border p-3 text-base"
                  />
                </>
              ) : null}
              {trouble ? (
                <div className="flex flex-col items-start gap-2">
                  <p role="alert" className={alert}>
                    {trouble === "open"
                      ? SHARE_STILL_OPEN
                      : trouble === "video"
                        ? COPY.shareFailed
                        : COPY.messageFailed}
                  </p>
                  {trouble === "video" && file ? (
                    <Button type="button" variant="outline" className="min-h-11" onClick={download}>
                      Scarica il video
                    </Button>
                  ) : null}
                </div>
              ) : null}
              {send.unsaved.map((pending) => (
                <div key={pending.id} className="flex flex-col items-start gap-2">
                  <p role="alert" className={alert}>
                    {pending.message}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      onClick={() =>
                        void send
                          .write(pending)
                          .then((ok) => ok && sentOf(pending.card, pending.id)())
                      }
                    >
                      Riprova a segnare l&apos;invio
                    </Button>
                    {pending.final ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-11"
                        onClick={(e) => {
                          // the button goes away: the focus stays in the sheet
                          e.currentTarget.closest<HTMLElement>('[role="dialog"]')?.focus();
                          send.dismiss(pending.id);
                        }}
                      >
                        Lascia perdere
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
              <p
                ref={markedLine}
                tabIndex={-1}
                role="status"
                className="text-base outline-none empty:hidden"
              >
                {markedText}
              </p>
            </div>
          ) : null}
        </div>
      </div>

      <StepProposal step={data.step} sent={cards.length > 0} onChanged={() => void reload()} />
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <SentList cards={cards} senders={data.senders} canWrite={canWrite} send={send} />
        <Audience event={event} people={people[event]} />
      </div>
    </div>
  );
}
