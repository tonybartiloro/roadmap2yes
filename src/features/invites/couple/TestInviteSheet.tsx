"use client";

import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, ChevronDown, Clock, Copy, Info, Mail, MessageCircle, Send, Video, type LucideIcon } from "lucide-react";
import { RadioGroup as RadioPrimitive } from "radix-ui";
import { Button } from "@/components/ui/button";
import { Sheet, SheetTitle } from "@/components/ui/sheet";
import { STYLES, type InviteEvent } from "@/domain/invites";
import { telegramHref, whatsappHref } from "@/features/rsvp/view";
import { PanelContent } from "@/features/timeline/PanelContent";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";
import { cn } from "@/lib/utils";
import { createVideoRunner, type createGifRunner } from "../files/runner";
import { canShareVideo } from "../files/share";
import { InviteCard } from "../public/InviteCard";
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
const ICONS: Readonly<Record<ChannelId, LucideIcon>> = {
  email: Mail,
  video: Video,
  copy: Copy,
  whatsapp: MessageCircle,
  telegram: Send,
};

const LABEL = "text-sm leading-5 font-semibold";
const FIELD = "border-input bg-card focus-visible:ring-ring h-11 w-full min-w-0 rounded-[14px] border px-3.5 text-base focus-visible:ring-2 focus-visible:outline-none";
const BOX = "bg-background flex min-w-0 flex-col gap-1.5 rounded-[14px] px-4 py-3 text-sm leading-5";
const FOCUS = "focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2";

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
  const title = useRef<HTMLHeadingElement | null>(null);
  const returnFocus = useFocusReturn(true, [WORDS.title]);
  const id = useId();
  const [event, setEvent] = useState(start.event);
  /** Kept when the other event does not have it: going back finds it again. */
  const [wanted, setWanted] = useState(start.optionId);
  const [picked, setPicked] = useState<ChannelId | null>(null);
  /** null = not written here: the address of who is signed in is proposed. */
  const [typed, setTyped] = useState<string | null>(null);

  const options = optionsOf(event);
  const optionId = wanted === SAMPLE ? SAMPLE : (options.find((o) => o.id === wanted)?.id ?? options[0]?.id ?? SAMPLE);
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
      noDate || chatBlocked !== null || (emailBlocked?.why === "text" && emailBlocked.field === "phrase"),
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

  const palette = STYLES[screen.style].palettes[screen.palette - 1]?.name;

  return (
    <Sheet
      open
      onOpenChange={(next) => {
        // closing now would lose whether the email left
        if (next || !invite.leaving) onOpenChange(next);
      }}
    >
      <PanelContent
        aria-describedby={undefined}
        data-testid="test-invite"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          title.current?.focus();
        }}
        onCloseAutoFocus={returnFocus}
        style={inset > 0 ? { bottom: inset } : undefined}
        className={cn(
          "top-8 max-h-none gap-0 overflow-hidden rounded-t-[24px] border-t-0 p-0 md:w-[30rem] md:rounded-none md:border-l-0 md:p-0",
          "[&>button:last-child]:bg-card [&>button:last-child]:shadow-card [&>button:last-child]:right-4 [&>button:last-child]:top-3 md:[&>button:last-child]:right-6 md:[&>button:last-child]:top-4",
        )}
      >
        <div className="shrink-0 px-4 pt-3 pr-16 pb-1 md:px-6 md:pt-4 md:pr-[4.5rem] md:pb-2">
          <div className="flex min-h-11 items-center">
            <SheetTitle ref={title} tabIndex={-1} className="text-[28px] leading-8 outline-none">
              {WORDS.title}
            </SheetTitle>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 pt-2 pb-4 md:gap-4 md:px-6 [&>*]:shrink-0">
          <div className="grid grid-cols-[72px_minmax(0,1fr)] items-start gap-3 md:grid-cols-[96px_minmax(0,1fr)] md:gap-4">
            <span
              aria-hidden
              data-testid="test-invite-card"
              className={cn("relative block aspect-[4/5] w-full overflow-hidden rounded-[10px] border", !test && "bg-muted")}
            >
              {test ? (
                <span className="pointer-events-none absolute inset-0 block overflow-hidden" inert>
                  <InviteCard content={test.content} />
                </span>
              ) : null}
            </span>
            <div className="flex min-w-0 flex-col gap-2.5">
              <RadioPrimitive.Root
                aria-label={WORDS.eventGroup}
                value={event}
                disabled={busy}
                onValueChange={(next) => change(() => setEvent(next as InviteEvent))}
                className="bg-muted grid grid-cols-2 rounded-[14px] p-1"
              >
                {EVENTS.map((e) => (
                  <RadioPrimitive.Item
                    key={e.id}
                    value={e.id}
                    className={cn(
                      "text-muted-foreground data-[state=checked]:bg-card data-[state=checked]:text-foreground relative h-9 min-w-0 rounded-[10px] text-sm font-semibold before:absolute before:inset-x-0 before:-inset-y-1",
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
                  <ChevronDown aria-hidden className="pointer-events-none absolute top-3 right-3 size-5" />
                </div>
              </div>
              <p className="text-muted-foreground text-sm leading-5">{`${STYLES[screen.style].name}, ${palette}`}</p>
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span aria-hidden className={LABEL}>
              {WORDS.where}
            </span>
            <RadioPrimitive.Root
              aria-label={WORDS.whereGroup}
              value={channel ?? ""}
              disabled={busy}
              onValueChange={(next) => change(() => setPicked(next as ChannelId))}
              className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2"
            >
              {CHANNELS.map((c) => {
                const Icon = ICONS[c.id];
                return (
                  <RadioPrimitive.Item
                    key={c.id}
                    value={c.id}
                    disabled={off[c.id]}
                    className={cn(
                      "group data-[state=checked]:bg-muted flex min-h-14 min-w-0 items-center gap-3 rounded-[14px] px-3 py-2 text-left text-sm leading-5 shadow-[inset_0_0_0_1px_var(--input)] data-[state=checked]:shadow-[inset_0_0_0_2px_var(--primary)] disabled:cursor-not-allowed disabled:opacity-50",
                      c.id === "email" && "col-span-2",
                      FOCUS,
                    )}
                  >
                    <Icon aria-hidden className="group-data-[state=checked]:text-primary size-5 shrink-0" />
                    <span className="min-w-0">
                      <span className="group-data-[state=checked]:text-primary block font-semibold break-words">{c.name}</span>
                      <span className="text-muted-foreground block break-words">{c.detail}</span>
                    </span>
                  </RadioPrimitive.Item>
                );
              })}
            </RadioPrimitive.Root>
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

          {invite.byHand && test?.chat.ok ? (
            <div className="flex flex-col gap-1.5">
              <p role="alert" className="text-sm">
                {WORDS.copyFailed}
              </p>
              <textarea
                readOnly
                aria-label={WORDS.textToCopy}
                value={test.chat.text}
                rows={4}
                onFocus={(e) => e.currentTarget.select()}
                className="border-input bg-card w-full rounded-[14px] border p-3 text-base"
              />
            </div>
          ) : null}
        </div>

        <div className="border-border flex shrink-0 flex-col gap-2.5 border-t px-4 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] md:px-6 md:pt-3">
          {/* always there: what is announced must be in the page before its words */}
          <div data-testid="test-invite-result">
            {channel === "video" && test && video.video.phase !== "ready" ? (
              <VideoBlock video={video.video} words={VIDEO_WORDS} onCancel={video.cancel} onAgain={video.again} />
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
            <div className="flex items-start gap-2.5 text-sm leading-5">
              <Info aria-hidden className="size-5 shrink-0" />
              <p>
                <span className="font-semibold">{WORDS.testOnly}</span> {WORDS.testOnlyRest}
              </p>
            </div>
          )}
          {action()}
        </div>
      </PanelContent>
    </Sheet>
  );

  /** The one button: it says the channel. */
  function action(): ReactNode {
    const button = (label: string, onClick?: () => void, outline = false) => (
      <Button
        type="button"
        variant={outline ? "outline" : "default"}
        className="h-auto min-h-11 w-full shrink-0 py-2 whitespace-normal"
        disabled={!onClick}
        onClick={onClick}
      >
        <Send aria-hidden /> {label}
      </Button>
    );
    if (failure) {
      return PREPARE_FAILURES[failure].again ? button(WORDS.retry, invite.again) : button(WORDS.send);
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
          channel === "whatsapp" ? whatsappHref(test.chat.text) : telegramHref(test.url, test.chat.words);
        return (
          <Button asChild className="h-auto min-h-11 w-full shrink-0 py-2 whitespace-normal">
            <a href={href} target="_blank" rel="noopener noreferrer" onClick={() => invite.say(openedNote(app))}>
              <Send aria-hidden /> {channel === "whatsapp" ? WORDS.openWhatsApp : WORDS.openTelegram}
            </a>
          </Button>
        );
      }
    }
  }
}

/** The message as it leaves; the link, long, on one line of its own. */
function ChatText({ text, url, note }: { text: string; url: string; note: string }) {
  const at = text.indexOf(url);
  const before = (at < 0 ? text : text.slice(0, at)).trim();
  const after = at < 0 ? "" : text.slice(at + url.length).trim();
  return (
    <>
      {before ? <p className="whitespace-pre-line [overflow-wrap:anywhere]">{before}</p> : null}
      {at < 0 ? null : <p className="text-primary truncate underline">{url}</p>}
      {after ? <p className="whitespace-pre-line [overflow-wrap:anywhere]">{after}</p> : null}
      <p className="text-muted-foreground">{note}</p>
    </>
  );
}

const TONES: Readonly<Record<Note["tone"], { box: string; icon: string; Icon: LucideIcon }>> = {
  ok: { box: "bg-[color-mix(in_srgb,var(--success)_12%,var(--card))]", icon: "text-success", Icon: Check },
  bad: { box: "bg-wine-soft", icon: "text-destructive", Icon: Info },
  wait: { box: "bg-gold-soft", icon: "text-gold-text", Icon: Clock },
  draft: { box: "bg-gold-soft", icon: "text-gold-text", Icon: Info },
};

function Outcome({ note }: { note: Note }) {
  const { box, icon, Icon } = TONES[note.tone];
  return (
    <div className={cn("flex items-start gap-2.5 rounded-[14px] px-4 py-3 text-sm leading-5", box)}>
      <Icon aria-hidden className={cn("size-5 shrink-0", icon)} />
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className="font-semibold">{note.title}</p>
        {note.body ? <p>{note.body}</p> : null}
        {note.link ? (
          <Link href={note.link.href} className="text-primary inline-flex min-h-11 items-center underline underline-offset-4">
            {note.link.label}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
