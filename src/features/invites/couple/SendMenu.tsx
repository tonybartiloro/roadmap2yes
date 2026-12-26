"use client";

import { useId, useRef, useState } from "react";
import { ChevronDown, Mail, MessageCircle, Send } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { plural } from "@/components/format";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useMediaQuery } from "@/features/timeline/use-media-query";
import { cn } from "@/lib/utils";
import type { TabEmail, TabQueue } from "./InvitesTab";
import type { InviteCounts } from "./summary";

const LABEL = "Manda gli inviti";
/** One row of the menu, the same in the dropdown and in the sheet. */
const ITEM =
  "flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-[14px] px-3 py-2.5 text-left outline-none";

export type SendChoice = Readonly<{
  key: "email" | "chat";
  title: string;
  text: string;
  onSelect: () => void;
}>;

/**
 * The ways to send that can work now (AC4). Nothing at all for who only reads, with the links expired, or with nobody
 * to send to: to send, to send again, or an email still waiting.
 */
export function sendChoices({
  canWrite,
  counts,
  email,
  queue,
  withAddress,
}: {
  canWrite: boolean;
  counts: InviteCounts | null;
  email: TabEmail | undefined;
  queue: TabQueue;
  /** Guests of the invitations who have an email address. */
  withAddress: number;
}): SendChoice[] {
  if (!canWrite || queue === "expired") return [];
  const toAll = email?.service === "on" ? email.toAll : null;
  if ((counts ? counts.toSend + counts.resend : 0) + (toAll?.left ?? 0) === 0) return [];
  const choices: SendChoice[] = [];
  if (toAll && withAddress > 0 && toAll.left + toAll.others > 0) {
    choices.push({
      key: "email",
      title:
        toAll.started && toAll.left > 0
          ? `Riprendi (${plural(toAll.left, "rimasto", "rimasti")})`
          : "Manda a tutti per email",
      text:
        toAll.left === 0
          ? "Nessuno in attesa: potete includere chi l'ha già ricevuto."
          : plural(withAddress, "invitato ha un indirizzo", "invitati hanno un indirizzo"),
      onSelect: toAll.onOpen,
    });
  }
  if (queue) {
    choices.push({
      key: "chat",
      title: "In chat, uno alla volta",
      text: "WhatsApp o altro, dalla scheda Persone",
      onSelect: queue.onOpen,
    });
  }
  return choices;
}

function ChoiceText({ choice, id }: { choice: SendChoice; id: string }) {
  const Icon = choice.key === "email" ? Mail : MessageCircle;
  return (
    <>
      <Icon className="size-5 shrink-0" strokeWidth={1.8} aria-hidden />
      <span className="min-w-0">
        <span id={`${id}-title`} className="block font-semibold">
          {choice.title}
        </span>
        <span id={`${id}-text`} className="text-muted-foreground block text-sm leading-5">
          {choice.text}
        </span>
      </span>
    </>
  );
}

/** The one button of the summary: a menu on the computer, a sheet from the bottom on a phone; chat alone = no menu. */
export function SendMenu({
  choices,
  className,
}: {
  choices: readonly SendChoice[];
  className?: string;
}) {
  const id = useId();
  const desktop = useMediaQuery("(min-width: 768px)");
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const picked = useRef<(() => void) | null>(null);

  const [first] = choices;
  if (!first) return null;
  if (choices.length === 1 && first.key === "chat") {
    return (
      <Button type="button" className={cn("w-full md:w-auto", className)} onClick={first.onSelect}>
        <Send aria-hidden />
        Manda in chat
      </Button>
    );
  }

  // the menu closes first, with the focus back on its button: what opens then knows where to give it back
  function afterClose(event: Event) {
    event.preventDefault();
    trigger.current?.focus();
    const run = picked.current;
    picked.current = null;
    run?.();
  }
  const button = (
    <Button type="button" ref={trigger} className={cn("w-full md:w-auto", className)}>
      <Send aria-hidden />
      {LABEL}
      <ChevronDown className="-mr-1" aria-hidden />
    </Button>
  );
  const named = (key: string) => ({
    "aria-labelledby": `${id}-${key}-title`,
    "aria-describedby": `${id}-${key}-text`,
  });

  return desktop ? (
    <DropdownMenu.Root open={open} onOpenChange={setOpen}>
      <DropdownMenu.Trigger asChild>{button}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          collisionPadding={16}
          onCloseAutoFocus={afterClose}
          className="glass-sheet text-foreground z-50 w-[336px] rounded-[20px] p-2"
        >
          {choices.map((choice) => (
            <DropdownMenu.Item
              key={choice.key}
              {...named(choice.key)}
              className={cn(ITEM, "data-[highlighted]:bg-muted")}
              onSelect={() => {
                picked.current = choice.onSelect;
              }}
            >
              <ChoiceText choice={choice} id={`${id}-${choice.key}`} />
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  ) : (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{button}</SheetTrigger>
      <SheetContent
        className="gap-3 px-2 pb-[max(1rem,env(safe-area-inset-bottom))]"
        onCloseAutoFocus={afterClose}
      >
        <SheetHeader className="px-3">
          <SheetTitle>{LABEL}</SheetTitle>
          <SheetDescription className="sr-only">Scegli come mandarli</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-1">
          {choices.map((choice) => (
            <button
              key={choice.key}
              type="button"
              {...named(choice.key)}
              className={cn(ITEM, "hover:bg-muted focus-visible:ring-ring focus-visible:ring-2")}
              onClick={() => {
                picked.current = choice.onSelect;
                setOpen(false);
              }}
            >
              <ChoiceText choice={choice} id={`${id}-${choice.key}`} />
            </button>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
