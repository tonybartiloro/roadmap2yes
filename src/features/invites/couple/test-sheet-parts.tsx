"use client";

import { useRef, type ReactNode } from "react";
import Link from "next/link";
import {
  Check,
  Clock,
  Copy,
  Info,
  Mail,
  MessageCircle,
  Send,
  Video,
  type LucideIcon,
} from "lucide-react";
import { RadioGroup as RadioPrimitive } from "radix-ui";
import { Button } from "@/components/ui/button";
import { Sheet, SheetTitle } from "@/components/ui/sheet";
import type { InviteContent } from "@/domain/invites";
import { PanelContent } from "@/features/timeline/PanelContent";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";
import { cn } from "@/lib/utils";
import { InviteCard } from "../public/InviteCard";
import { WORDS, type Channel, type ChannelId, type Note } from "../test/copy";

/** What the two sheets "Manda una prova" have in common: the one of the invitations and the one of the save the date. */

export const LABEL = "text-sm leading-5 font-semibold";
export const BOX =
  "bg-background flex min-w-0 flex-col gap-1.5 rounded-[14px] px-4 py-3 text-sm leading-5";
export const FOCUS =
  "focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2";

/** Title, what scrolls, and the bottom that stays. Mount it when open: the focus goes to the title, then back. */
export function TestSheetFrame({
  testId,
  inset = 0,
  footer,
  onOpenChange,
  children,
}: {
  testId: string;
  /** What a phone keyboard covers. */
  inset?: number;
  footer: ReactNode;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const title = useRef<HTMLHeadingElement | null>(null);
  const returnFocus = useFocusReturn(true, [WORDS.title]);
  return (
    <Sheet open onOpenChange={onOpenChange}>
      <PanelContent
        aria-describedby={undefined}
        data-testid={testId}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          title.current?.focus();
        }}
        onCloseAutoFocus={returnFocus}
        style={inset > 0 ? { bottom: inset } : undefined}
        className={cn(
          "top-8 max-h-none gap-0 overflow-hidden rounded-t-[24px] border-t-0 p-0 md:w-[30rem] md:rounded-none md:border-l-0 md:p-0",
          "[&>button:last-child]:bg-card [&>button:last-child]:shadow-card [&>button:last-child]:top-3 [&>button:last-child]:right-4 md:[&>button:last-child]:top-4 md:[&>button:last-child]:right-6",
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
          {children}
        </div>
        <div className="border-border flex shrink-0 flex-col gap-2.5 border-t px-4 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] md:px-6 md:pt-3">
          {footer}
        </div>
      </PanelContent>
    </Sheet>
  );
}

/** The still card, small; null = not ready yet. */
export function TestCard({ content }: { content: InviteContent | null }) {
  return (
    <span
      aria-hidden
      data-testid="test-invite-card"
      className={cn(
        "relative block aspect-[4/5] w-full overflow-hidden rounded-[10px] border",
        !content && "bg-muted",
      )}
    >
      {content ? (
        <span className="pointer-events-none absolute inset-0 block overflow-hidden" inert>
          <InviteCard content={content} />
        </span>
      ) : null}
    </span>
  );
}

const ICONS: Readonly<Record<ChannelId, LucideIcon>> = {
  email: Mail,
  video: Video,
  copy: Copy,
  whatsapp: MessageCircle,
  telegram: Send,
};

/** "Dove": one tile for a channel, two in a row; `wide` takes a row of its own. */
export function ChannelTiles<Id extends ChannelId>({
  channels,
  wide,
  value,
  off,
  disabled = false,
  onChange,
}: {
  channels: readonly Channel<Id>[];
  wide: Id;
  value: Id | null;
  off?: Readonly<Record<Id, boolean>>;
  disabled?: boolean;
  onChange: (channel: Id) => void;
}) {
  return (
    <>
      <span aria-hidden className={LABEL}>
        {WORDS.where}
      </span>
      <RadioPrimitive.Root
        aria-label={WORDS.whereGroup}
        value={value ?? ""}
        disabled={disabled}
        onValueChange={(next) => onChange(next as Id)}
        className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2"
      >
        {channels.map((c) => {
          const Icon: LucideIcon = ICONS[c.id];
          return (
            <RadioPrimitive.Item
              key={c.id}
              value={c.id}
              disabled={off?.[c.id] ?? false}
              className={cn(
                "group data-[state=checked]:bg-muted flex min-h-14 min-w-0 items-center gap-3 rounded-[14px] px-3 py-2 text-left text-sm leading-5 shadow-[inset_0_0_0_1px_var(--input)] disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:shadow-[inset_0_0_0_2px_var(--primary)]",
                c.id === wide && "col-span-2",
                FOCUS,
              )}
            >
              <Icon
                aria-hidden
                className="group-data-[state=checked]:text-primary size-5 shrink-0"
              />
              <span className="min-w-0">
                <span className="group-data-[state=checked]:text-primary block font-semibold break-words">
                  {c.name}
                </span>
                <span className="text-muted-foreground block break-words">{c.detail}</span>
              </span>
            </RadioPrimitive.Item>
          );
        })}
      </RadioPrimitive.Root>
    </>
  );
}

const SEND = "h-auto min-h-11 w-full shrink-0 py-2 whitespace-normal";

/** The one button of the bottom; without `onClick` it waits. */
export function SendButton({
  label,
  onClick,
  outline = false,
}: {
  label: string;
  onClick?: (() => void) | undefined;
  outline?: boolean;
}) {
  return (
    <Button
      type="button"
      variant={outline ? "outline" : "default"}
      className={SEND}
      disabled={!onClick}
      onClick={onClick}
    >
      <Send aria-hidden /> {label}
    </Button>
  );
}

/** The same, for the channels that are an address to open. */
export function SendLink({
  label,
  href,
  onClick,
}: {
  label: string;
  href: string;
  onClick: () => void;
}) {
  return (
    <Button asChild className={SEND}>
      <a href={href} target="_blank" rel="noopener noreferrer" onClick={onClick}>
        <Send aria-hidden /> {label}
      </a>
    </Button>
  );
}

/** "È solo una prova." and what that means here. */
export function TestOnly({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 text-sm leading-5">
      <Info aria-hidden className="size-5 shrink-0" />
      <p>
        <span className="font-semibold">{WORDS.testOnly}</span> {children}
      </p>
    </div>
  );
}

/** The browser refused to copy: the text to take by hand. */
export function CopyByHand({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p role="alert" className="text-sm">
        {WORDS.copyFailed}
      </p>
      <textarea
        readOnly
        aria-label={WORDS.textToCopy}
        value={text}
        rows={4}
        onFocus={(e) => e.currentTarget.select()}
        className="border-input bg-surface w-full rounded-[14px] border p-3 text-base"
      />
    </div>
  );
}

/** The message as it leaves; the link, long and not always there, on one line of its own. */
export function ChatText({ text, url, note }: { text: string; url?: string; note: string }) {
  const at = url ? text.indexOf(url) : -1;
  const before = (at < 0 ? text : text.slice(0, at)).trim();
  const after = at < 0 ? "" : text.slice(at + (url?.length ?? 0)).trim();
  return (
    <>
      {before ? <p className="[overflow-wrap:anywhere] whitespace-pre-line">{before}</p> : null}
      {at < 0 ? null : <p className="text-primary truncate underline">{url}</p>}
      {after ? <p className="[overflow-wrap:anywhere] whitespace-pre-line">{after}</p> : null}
      <p className="text-muted-foreground">{note}</p>
    </>
  );
}

const TONES: Readonly<Record<Note["tone"], { box: string; icon: string; Icon: LucideIcon }>> = {
  ok: {
    box: "bg-[color-mix(in_srgb,var(--success)_12%,var(--card))]",
    icon: "text-success",
    Icon: Check,
  },
  bad: { box: "bg-wine-soft", icon: "text-destructive", Icon: Info },
  wait: { box: "bg-gold-soft", icon: "text-gold-text", Icon: Clock },
  draft: { box: "bg-gold-soft", icon: "text-gold-text", Icon: Info },
};

export function Outcome({ note }: { note: Note }) {
  const { box, icon, Icon } = TONES[note.tone];
  return (
    <div className={cn("flex items-start gap-2.5 rounded-[14px] px-4 py-3 text-sm leading-5", box)}>
      <Icon aria-hidden className={cn("size-5 shrink-0", icon)} />
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className="font-semibold">{note.title}</p>
        {note.body ? <p>{note.body}</p> : null}
        {note.link ? (
          <Link
            href={note.link.href}
            className="text-primary inline-flex min-h-11 items-center underline underline-offset-4"
          >
            {note.link.label}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
