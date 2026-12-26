"use client";

import { useContext, useId, useState } from "react";
import { ChevronDown, ChevronRight, Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { markText, type InviteRow } from "@/features/invites/couple/marks";
import { PanelContent } from "@/features/timeline/PanelContent";
import { plural } from "@/components/format";
import type { Recipient } from "@/features/rsvp/view";
import { cn } from "@/lib/utils";
import { Avatar } from "./Avatar";
import { StateText } from "./GuestRow";
import {
  inviteChoices,
  InviteListContext,
  MarkLines,
  markSuffix,
  needsAction,
} from "./InviteRowParts";
import type { GroupAnswer } from "./view";

export interface MenuAction {
  label: string;
  /** Accessible name when it says more than the text. */
  name?: string;
  icon?: React.ReactNode;
  destructive?: boolean;
  /** Off, with the reason in `description`. */
  disabled?: boolean;
  /** Always-visible text under the button (not part of its name). */
  description?: string;
  onSelect: () => void;
}

/**
 * A small menu as a sheet of full-width buttons (44 px each, keyboard and screen reader friendly,
 * no hover or swipe). Used by the group header and by the toolbar "Altro".
 */
export function ActionMenu({
  title,
  triggerLabel,
  actions,
  className,
  id,
  children,
}: {
  id?: string;
  /** The face of the trigger, instead of "…". */
  children?: React.ReactNode;
  title: string;
  triggerLabel: string;
  actions: readonly MenuAction[];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="icon"
        {...(id ? { id } : {})}
        aria-label={triggerLabel}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        {...(className ? { className } : {})}
      >
        {children ?? <Ellipsis aria-hidden />}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <PanelContent aria-describedby={undefined}>
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription className="sr-only">Scegli un&apos;azione</SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-2">
            {actions.map((action, index) => (
              <div key={action.label} className="flex flex-col gap-1">
                <Button
                  type="button"
                  variant="outline"
                  disabled={action.disabled ?? false}
                  {...(action.name ? { "aria-label": action.name } : {})}
                  {...(action.description ? { "aria-describedby": `${menuId}-${index}` } : {})}
                  className={`justify-start ${action.destructive ? "text-destructive" : ""}`}
                  onClick={() => {
                    setOpen(false);
                    action.onSelect();
                  }}
                >
                  {action.icon}
                  {action.label}
                </Button>
                {action.description ? (
                  <p id={`${menuId}-${index}`} className="text-muted-foreground px-1 text-sm">
                    {action.description}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </PanelContent>
      </Sheet>
    </>
  );
}

/**
 * Header of a group: an `h2` with the open/close button and, beside or under it, the state of the
 * invitation, one button and the menu "Azioni". In a narrow list (phone) it is a row with two
 * initials, the answer in words and the buttons only once open; from 400 px of list a band with a
 * chevron. "Senza gruppo" has no menu.
 */
export function GroupHeader({
  name,
  summary,
  open,
  onToggle,
  controlsId,
  actions,
  rsvp,
  partyOnly = 0,
  avatars = [],
  table = null,
  invitations = 0,
  answer = null,
  loose = false,
}: {
  name: string;
  /** "4 persone". */
  summary: string;
  /** Live members "Solo al party": "Famiglia Rossi · 5 persone · 3 solo al party" (0 = nothing). */
  partyOnly?: number;
  open: boolean;
  onToggle: () => void;
  controlsId: string;
  actions: readonly MenuAction[];
  /** One letter for each of the first two people. */
  avatars?: readonly string[];
  /** "Tavolo 2", only said where the rows are closed (phone). */
  table?: string | null;
  /** Invitations of a group in "Scegli tu". */
  invitations?: number;
  answer?: GroupAnswer | null;
  /** "Senza gruppo". */
  loose?: boolean;
  rsvp?: {
    /** "Famiglia Rossi, 2 sì, 1 in attesa, link condiviso il 12 marzo". */
    accessibleName: string;
    /** "Condiviso il 12 marzo" / "Risponde ognuno per sé". */
    line: string;
    /** Opens the sheet of the link; null without the permission or without a recipient. */
    onSend: (() => void) | null;
    recipient?: Recipient | null;
    /** The invitation of the group (mark, reason, what can be sent); null without the archive. */
    invite?: InviteRow | null;
    /** The link they had stopped working: the button makes a new one. */
    dead?: boolean;
  };
}) {
  const titleId = useId();
  const list = useContext(InviteListContext);
  const invite = rsvp?.invite ?? null;
  const readName = rsvp
    ? `${rsvp.accessibleName}${markSuffix(invite)}${table ? `, ${table}` : ""}`
    : null;
  const [first, ...rest] = rsvp?.recipient
    ? inviteChoices({
        recipient: rsvp.recipient,
        row: invite,
        list,
        dead: rsvp.dead === true,
        onLink: rsvp.onSend,
      })
    : [];
  const todo = invite && needsAction(invite) ? markText(invite.mark) : null;
  // on a phone the line and the buttons come only with the open group
  const shut = open ? "" : "@max-[400px]:hidden";
  const menu: MenuAction[] = [
    ...rest.map((c) => ({ label: c.text, name: c.label, onSelect: c.onSelect })),
    ...actions,
  ];
  return (
    <div className="@min-[400px]:bg-muted/60 grid grid-cols-[minmax(0,1fr)_auto] items-center @min-[400px]:min-h-[52px] @min-[400px]:py-1.5 @min-[400px]:pr-3">
      <h2
        id={titleId}
        // from 400 px the invitation line sits in the padding of the button: name and line 22 px apart
        className={cn(
          "col-span-2 min-w-0 text-base font-semibold @min-[400px]:col-span-1",
          rsvp && "@min-[400px]:-mb-5",
          open && !loose && "@max-[400px]:bg-muted",
        )}
      >
        <button
          type="button"
          aria-expanded={open}
          aria-controls={controlsId}
          onClick={onToggle}
          className={cn(
            "focus-visible:ring-ring relative grid min-h-11 w-full grid-cols-[58px_minmax(0,1fr)_auto_auto] items-center gap-x-2.5 px-3 text-left focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset @min-[400px]:grid-cols-[40px_minmax(0,1fr)] @min-[400px]:gap-x-3 @min-[400px]:px-5",
            !loose && "@max-[400px]:py-2.5",
            rsvp && "@min-[400px]:pb-5",
          )}
        >
          {/* The read name: not an aria-label, the small print on screen differs by width (axe, 2.5.3) */}
          {readName ? <span className="sr-only">{readName}</span> : null}
          <span
            aria-hidden
            className={cn(
              "flex justify-center @max-[400px]:justify-start",
              rsvp && "@min-[400px]:translate-y-2.5",
            )}
          >
            <span className={cn("flex @min-[400px]:hidden", loose && "hidden")}>
              {avatars.map((letter, i) => (
                <Avatar
                  key={i}
                  text={letter}
                  className={cn(
                    "border-surface size-[34px] border-2",
                    i === 0 ? (open ? "bg-surface" : "bg-muted") : "-ml-2.5",
                    open && "border-muted",
                  )}
                />
              ))}
            </span>
            <ChevronDown
              className={cn("size-5 shrink-0 @max-[400px]:hidden", !open && "-rotate-90")}
            />
          </span>
          <span
            aria-hidden={rsvp ? true : undefined}
            className={cn(
              "min-w-0 break-words",
              loose && "@max-[400px]:col-span-2 @max-[400px]:col-start-1",
            )}
          >
            {/* side by side, the "·" of a summary that goes to its own line is cut off */}
            <span className="block overflow-hidden">
              <span
                className={cn(
                  "flex flex-wrap items-baseline",
                  loose ? "-ml-4" : "@max-[400px]:flex-col @min-[400px]:-ml-4",
                )}
              >
                <span className={cn("max-w-full", loose ? "pl-4" : "@min-[400px]:pl-4")}>
                  {name}
                </span>{" "}
                <span
                  className={cn(
                    "text-muted-foreground relative text-sm font-normal",
                    loose ? "pl-4" : "@min-[400px]:pl-4",
                  )}
                >
                  <span
                    className={
                      loose
                        ? "absolute left-0 w-4 text-center"
                        : "@max-[400px]:sr-only @min-[400px]:absolute @min-[400px]:left-0 @min-[400px]:w-4 @min-[400px]:text-center"
                    }
                  >
                    ·{" "}
                  </span>
                  <span className="whitespace-nowrap">{summary}</span>
                  {table ? <span className="@min-[400px]:hidden"> · {table}</span> : null}
                  {partyOnly > 0 ? <span> · {partyOnly} solo al party</span> : null}
                  {invitations > 0 ? (
                    <span> · {plural(invitations, "invito", "inviti")}</span>
                  ) : null}
                </span>
              </span>
            </span>
            {todo && !open ? (
              <span className="block text-sm font-bold @min-[400px]:hidden">{todo}</span>
            ) : null}
          </span>
          {loose ? null : (
            <>
              <span aria-hidden={rsvp ? true : undefined} className="@min-[400px]:hidden">
                {answer ? <StateText tone={answer.tone} text={answer.text} /> : null}
              </span>
              <ChevronRight
                aria-hidden
                className={cn("size-4 shrink-0 @min-[400px]:hidden", open && "rotate-90")}
              />
            </>
          )}
        </button>
      </h2>
      {rsvp ? (
        <p
          className={cn(
            "text-muted-foreground border-border col-span-2 min-w-0 px-3 text-sm @max-[400px]:border-t @max-[400px]:pt-2.5 @min-[400px]:col-span-1 @min-[400px]:col-start-1 @min-[400px]:row-start-2 @min-[400px]:pr-0 @min-[400px]:pl-[72px]",
            shut,
          )}
        >
          <MarkLines row={invite} state={rsvp.line} />
        </p>
      ) : null}
      {first || menu.length > 0 ? (
        <div
          className={cn(
            "col-span-2 flex flex-wrap items-center gap-2 px-3 py-1.5 @min-[400px]:col-span-1 @min-[400px]:col-start-2 @min-[400px]:row-span-2 @min-[400px]:row-start-1 @min-[400px]:justify-end @min-[400px]:p-0",
            shut,
          )}
        >
          {first ? (
            <Button
              type="button"
              variant="outline"
              className="@min-[400px]:text-primary min-h-11 shrink-0 px-3 @min-[400px]:border-transparent @min-[400px]:bg-transparent"
              aria-label={first.label}
              onClick={first.onSelect}
            >
              {first.text}
            </Button>
          ) : null}
          {menu.length > 0 ? (
            <ActionMenu
              title={name}
              triggerLabel={`Azioni del gruppo ${name}`}
              actions={menu}
              className="text-primary @min-[400px]:text-foreground shrink-0 border-transparent bg-transparent @max-[400px]:w-auto @max-[400px]:px-3"
            >
              <Ellipsis aria-hidden className="@max-[400px]:hidden" />
              <span className="@min-[400px]:hidden">Azioni</span>
            </ActionMenu>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
