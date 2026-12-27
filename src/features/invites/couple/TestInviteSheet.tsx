"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { RadioGroup as RadioPrimitive } from "radix-ui";
import { STYLES, resolveStyle, type InviteEvent } from "@/domain/invites";
import { telegramHref, whatsappHref } from "@/features/rsvp/view";
import { cn } from "@/lib/utils";
import { createVideoRunner, type createGifRunner } from "../files/runner";
import { canShareVideo } from "../files/share";
import type { TestScreen } from "../test/contract";
import {
  CHANNELS,
  DRAFT_NOTE,
  LIMIT_NOTE,
  openedNote,
  PREPARE_FAILURES,
  VIDEO_WORDS,
  WORDS,
  type ChannelId,
  type Note,
} from "../test/copy";
import { COPY } from "./copy";
import type { EmailService } from "./EmailOffer";
import { TroubleText } from "./EmailPreviewBox";
import { EMAIL_OFF, EMAIL_UNKNOWN, type Trouble } from "./email-words";
import type { PreviewOption } from "./summary";
import {
  BOX,
  ChannelTiles,
  ChatText,
  CopyByHand,
  FOCUS,
  LABEL,
  Outcome,
  SendButton,
  SendLink,
  TestCard,
  TestOnly,
  TestSheetFrame,
} from "./test-sheet-parts";
import type { SentTest } from "./use-invites-draft";
import { useKeyboardInset, useTestInvite } from "./use-test-invite";
import { useVideo, VideoBlock } from "./VideoBlock";

export type TestInviteSheetProps = Readonly<{
  /** `optionId` "sample" = the sample names. */
  start: { event: InviteEvent; optionId: string };
  optionsOf: (event: InviteEvent) => readonly PreviewOption[];
  screenOf: (event: InviteEvent, optionId: string) => TestScreen;
  unsaved: (event: InviteEvent) => boolean;
  /** null = the emails are not available. */
  service: EmailService | null;
  onOpenChange: (open: boolean) => void;
  /** The last email that left, kept by the tab so that it outlives the sheet. */
  last?: SentTest | null;
  onSent?: (sent: SentTest) => void;
}>;

type Props = TestInviteSheetProps &
  Readonly<{
    /** Tests only. */
    createRunner?: typeof createVideoRunner;
    createGif?: typeof createGifRunner;
  }>;

const SAMPLE = "sample";
const EVENTS: readonly Readonly<{ id: InviteEvent; name: string }>[] = [
  { id: "wedding", name: "Matrimonio" },
  { id: "party", name: "Party" },
];
const FIELD =
  "border-input bg-surface focus-visible:ring-ring h-11 w-full min-w-0 rounded-[14px] border px-3.5 text-base focus-visible:ring-2 focus-visible:outline-none";

/**
 * "Manda una prova" (FEAT-2026-030, design 4): what is on screen, drafts included, sent by the channel chosen here.
 * Mount it when open. Nothing in it saves anything, and the address written here is kept nowhere. Its picture of the
 * invitation is the still card: whoever opens it keeps the preview behind still too.
 */
export function TestInviteSheet({
  start,
  optionsOf,
  screenOf,
  unsaved,
  service,
  onOpenChange,
  last = null,
  onSent,
  createRunner = createVideoRunner,
  createGif,
}: Props) {
  const id = useId();
  const [event, setEvent] = useState(start.event);
  /** Kept when the other event does not have it: going back finds it again. */
  const [wanted, setWanted] = useState(start.optionId);
  const [picked, setPicked] = useState<ChannelId | null>(null);
  /** null = not written here: the address of who is signed in is proposed. */
  const [typed, setTyped] = useState<string | null>(null);

  const options = optionsOf(event);
  const optionId =
    wanted === SAMPLE
      ? SAMPLE
      : (options.find((o) => o.id === wanted)?.id ?? options[0]?.id ?? SAMPLE);
  const screen = screenOf(event, optionId);
  const invite = useTestInvite(screen, { createGif, last, onSent });
  const { test, failure, said, busy, restored } = invite;
  const inset = useKeyboardInset();

  const noDate = test !== null && !test.content.dateKnown;
  const emailBlocked = test && !test.email.ok ? test.email.blocked : null;
  const chatBlocked = test && !test.chat.ok ? test.chat.blocked : null;
  const off: Readonly<Record<ChannelId, boolean>> = {
    email: service !== "on" || noDate || emailBlocked !== null,
    // a phrase that cannot be sent is not the one on the card: no video of it
    video:
      noDate ||
      chatBlocked !== null ||
      (emailBlocked?.why === "text" && emailBlocked.field === "phrase"),
    copy: chatBlocked !== null,
    whatsapp: chatBlocked !== null,
    telegram: chatBlocked !== null,
  };
  const usable = CHANNELS.filter((c) => !off[c.id]).map((c) => c.id);
  const channel = picked && !off[picked] ? picked : (usable[0] ?? null);
  const inChat = channel !== null && channel !== "email";

  const video = useVideo(channel === "video" && test ? test.content : null, createRunner);
  const file = video.video.phase === "ready" ? video.video.file : null;
  const shareable = canShareVideo(...(file ? [file] : []));
  const to = typed ?? test?.ownEmail ?? "";

  const reasons = useMemo(() => {
    const out: Trouble[] = [];
    const add = (trouble: Trouble) => {
      if (!out.some((t) => t.text === trouble.text)) out.push(trouble);
    };
    if (service !== "on") add(service === "off" ? EMAIL_OFF : EMAIL_UNKNOWN);
    if (noDate) add({ text: WORDS.noDate, fix: { href: "/scelte/date", label: WORDS.noDateLink } });
    for (const blocked of [emailBlocked, chatBlocked]) {
      if (blocked?.why === "text") add({ text: blocked.message });
    }
    return out;
  }, [service, noDate, emailBlocked, chatBlocked]);

  const limited = invite.limited && channel === "email";
  // an email that left is never hidden by what happened to the page afterwards
  const draftNote = unsaved(event) ? DRAFT_NOTE : null;
  // what left from a sheet closed since: only beside the very test that was sent, and never instead of other lines
  const before = channel === "email" && !said ? restored : null;
  const note: Note | null = said?.emailed
    ? said.note
    : failure
      ? PREPARE_FAILURES[failure].note
      : limited
        ? LIMIT_NOTE
        : (said?.note ?? before ?? draftNote);

  const change = (apply: () => void) => {
    invite.clear();
    apply();
  };

  const palette = resolveStyle(STYLES[screen.style].event, screen.style, screen.palette).def.name;

  return (
    <TestSheetFrame
      testId="test-invite"
      inset={inset}
      onOpenChange={(next) => {
        // closing now would lose whether the email left
        if (next || !invite.leaving) onOpenChange(next);
      }}
      footer={
        <>
          {/* always there: what is announced must be in the page before its words */}
          <div data-testid="test-invite-result">
            {channel === "video" && test && video.video.phase !== "ready" ? (
              <VideoBlock
                video={video.video}
                words={VIDEO_WORDS}
                onCancel={video.cancel}
                onAgain={video.again}
              />
            ) : null}
            <div role="status">
              {/* the block above goes away when the video is ready: it is said from here */}
              {channel === "video" && test && file ? <p className="sr-only">Video pronto</p> : null}
              {note && note.tone !== "bad" ? <Outcome note={note} /> : null}
              {before && note === before && draftNote ? <Outcome note={draftNote} /> : null}
            </div>
            {note?.tone === "bad" ? (
              <div role="alert">
                <Outcome note={note} />
              </div>
            ) : null}
          </div>
          {said?.note.tone === "ok" && !failure && !limited ? null : (
            <TestOnly>{WORDS.testOnlyRest}</TestOnly>
          )}
          {action()}
        </>
      }
    >
      <div className="grid grid-cols-[72px_minmax(0,1fr)] items-start gap-3 md:grid-cols-[96px_minmax(0,1fr)] md:gap-4">
        <TestCard content={test?.content ?? null} />
        <div className="flex min-w-0 flex-col gap-2.5">
          <RadioPrimitive.Root
            aria-label={WORDS.eventGroup}
            value={event}
            disabled={busy}
            onValueChange={(next) => change(() => setEvent(next as InviteEvent))}
            className="tint grid grid-cols-2 rounded-full p-1"
          >
            {EVENTS.map((e) => (
              <RadioPrimitive.Item
                key={e.id}
                value={e.id}
                className={cn(
                  "text-foreground data-[state=checked]:bg-pill relative h-9 min-w-0 rounded-full text-sm font-semibold before:absolute before:inset-x-0 before:-inset-y-1",
                  FOCUS,
                )}
              >
                {e.name}
              </RadioPrimitive.Item>
            ))}
          </RadioPrimitive.Root>
          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor={`${id}names`} className={LABEL}>
              {WORDS.names}
            </label>
            <div className="relative">
              <select
                id={`${id}names`}
                value={optionId}
                disabled={busy}
                onChange={(e) => change(() => setWanted(e.target.value))}
                className={cn(FIELD, "appearance-none truncate pr-10")}
              >
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
                <option value={SAMPLE}>{COPY.sample}</option>
              </select>
              <ChevronDown
                aria-hidden
                className="pointer-events-none absolute top-3 right-3 size-5"
              />
            </div>
          </div>
          <p className="text-muted-foreground text-sm leading-5">{`${STYLES[screen.style].name}, ${palette}`}</p>
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-1.5">
        <ChannelTiles
          channels={CHANNELS}
          wide="email"
          value={channel}
          off={off}
          disabled={busy}
          onChange={(next) => change(() => setPicked(next))}
        />
        {reasons.map((reason) => (
          <TroubleText key={reason.text} role="note" trouble={reason} />
        ))}
      </div>

      {channel === "email" ? (
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={`${id}to`} className={LABEL}>
            {WORDS.address}
          </label>
          <input
            id={`${id}to`}
            type="email"
            inputMode="email"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={to}
            disabled={busy}
            onChange={(e) => change(() => setTyped(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !invite.limited) void invite.email(to);
            }}
            className={FIELD}
          />
        </div>
      ) : null}

      {failure || (test && channel === null) ? null : (
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className={LABEL}>{WORDS.arrives}</span>
          <div className={BOX} data-testid="test-invite-arrives">
            {!test ? (
              <p role="status">{WORDS.wait}</p>
            ) : channel === "email" && test.email.ok ? (
              <>
                <p className="font-semibold [overflow-wrap:anywhere]">{test.email.subject}</p>
                <p>
                  {WORDS.emailBody} <span className="font-semibold">{WORDS.emailButton}</span>.
                </p>
              </>
            ) : inChat && test.chat.ok ? (
              <ChatText
                // Telegram takes the words and the link apart: the deadline is among the words
                text={channel === "telegram" ? `${test.chat.words}\n${test.url}` : test.chat.text}
                url={test.url}
                note={
                  channel === "video"
                    ? shareable
                      ? WORDS.videoShare
                      : WORDS.videoDownload
                    : channel === "copy"
                      ? WORDS.copyNote
                      : WORDS.noLinkOnly
                }
              />
            ) : null}
          </div>
        </div>
      )}

      {test?.pageHint && !failure ? (
        <TroubleText
          role="note"
          trouble={{
            text: test.pageHint,
            fix: { href: "/invitati/pagina", label: "Pagina del matrimonio" },
          }}
        />
      ) : null}

      {invite.byHand && test?.chat.ok ? <CopyByHand text={test.chat.text} /> : null}
    </TestSheetFrame>
  );

  /** The one button: it says the channel. */
  function action(): ReactNode {
    const button = (label: string, onClick?: () => void, outline = false) => (
      <SendButton label={label} onClick={onClick} outline={outline} />
    );
    if (failure) {
      return PREPARE_FAILURES[failure].again
        ? button(WORDS.retry, invite.again)
        : button(WORDS.send);
    }
    if (!test) return button(WORDS.wait);
    if (busy) return button(WORDS.wait);
    switch (channel) {
      case null:
        return button(WORDS.send);
      case "email": {
        if (limited) return button(WORDS.send);
        const send = () => void invite.email(to);
        if (said?.emailed || before) return button(WORDS.sendAnother, send, true);
        return button(said?.note.tone === "bad" ? WORDS.retry : WORDS.send, send);
      }
      case "video":
        return button(
          shareable ? WORDS.share : WORDS.download,
          file ? () => (shareable ? invite.share(file) : invite.download(file)) : undefined,
        );
      case "copy":
        return button(WORDS.copy, () => void invite.copy());
      case "whatsapp":
      case "telegram": {
        if (!test.chat.ok) return button(WORDS.send);
        const app = channel === "whatsapp" ? "WhatsApp" : "Telegram";
        const href =
          channel === "whatsapp"
            ? whatsappHref(test.chat.text)
            : telegramHref(test.url, test.chat.words);
        return (
          <SendLink
            href={href}
            label={channel === "whatsapp" ? WORDS.openWhatsApp : WORDS.openTelegram}
            onClick={() => invite.say(openedNote(app))}
          />
        );
      }
    }
  }
}
