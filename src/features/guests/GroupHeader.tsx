"use client";

import { useId, useState } from "react";
import { ChevronDown, ChevronRight, Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { InviteRow } from "@/features/invites/couple/marks";
import { PanelContent } from "@/features/timeline/PanelContent";
import { InviteButton, linkButton, MarkLines, markSuffix } from "./InviteRowParts";

export interface MenuAction {
  label: string;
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
}: {
  id?: string;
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
        <Ellipsis aria-hidden />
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
 * Header of a group: an `h2` with the open/close button, the member summary and the group menu
 * (Aggiungi persona, Rinomina, Elimina gruppo). "Senza gruppo" has no menu.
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
}: {
  name: string;
  summary: string;
  /** Live members "Solo al party": "Famiglia Rossi · 5 persone · 3 solo al party" (0 = nothing). */
  partyOnly?: number;
  open: boolean;
  onToggle: () => void;
  controlsId: string;
  actions: readonly MenuAction[];
  /** Second line of the title: link state and "Invia" (design §1.2). */
  rsvp?: {
    /** "Famiglia Rossi, 2 sì, 1 in attesa, link condiviso il 12 marzo". */
    accessibleName: string;
    /** "Condiviso il 12 marzo" / "Risponde ognuno per sé". */
    line: string;
    onSend: (() => void) | null;
    /** The invitation of the group (mark, reason, what can be sent); null without the archive. */
    invite?: InviteRow | null;
    /** The link they had stopped working: the button makes a new one. */
    dead?: boolean;
  };
}) {
  const titleId = useId();
  const invite = rsvp?.invite ?? null;
  const button = linkButton(name, invite, rsvp?.dead === true);
  return (
    // Phone: title and menu, then state and buttons. From 768 px the state goes under the title and
    // every button on one line at the far end, centred on the two.
    <div
      className={`bg-muted/50 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 p-2 pl-0 md:grid-cols-[minmax(0,1fr)_auto_auto] md:gap-y-0 ${open ? "rounded-t-lg" : "rounded-lg"}`}
    >
      <h2 id={titleId} className="col-start-1 row-start-1 min-w-0 text-base font-semibold">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={controlsId}
          {...(rsvp ? { "aria-label": `${rsvp.accessibleName}${markSuffix(invite)}` } : {})}
          onClick={onToggle}
          className="focus-visible:ring-ring flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-left focus-visible:ring-2 focus-visible:outline-none"
        >
          {open ? (
            <ChevronDown aria-hidden className="size-5 shrink-0" />
          ) : (
            <ChevronRight aria-hidden className="size-5 shrink-0" />
          )}
          <span className="min-w-0 break-words">
            {name} <span className="text-muted-foreground font-normal">· {summary}</span>
            {partyOnly > 0 ? (
              <span className="text-muted-foreground font-normal">
                {" "}
                · {partyOnly} solo al party
              </span>
            ) : null}
          </span>
        </button>
      </h2>
      {rsvp ? (
        // with two buttons they go under the text on a phone
        <div className="col-span-2 row-start-2 flex flex-wrap items-center justify-between gap-2 pl-10 md:contents">
          <p className="text-muted-foreground min-w-0 flex-1 basis-32 text-sm md:col-start-1 md:row-start-2 md:pl-10">
            <MarkLines row={invite} state={rsvp.line} />
          </p>
          <div className="flex max-w-full flex-wrap gap-2 md:col-start-2 md:row-span-2 md:row-start-1">
            <InviteButton row={invite} />
            {rsvp.onSend ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 shrink-0 px-3"
                aria-label={button.label}
                onClick={rsvp.onSend}
              >
                {button.text}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {/* last, as it is drawn from 768 px: the focus goes along the line (WCAG 2.4.3) */}
      {actions.length > 0 ? (
        <ActionMenu
          title={name}
          triggerLabel={`Azioni del gruppo ${name}`}
          actions={actions}
          className="col-start-2 row-start-1 md:col-start-3 md:row-span-2"
        />
      ) : null}
    </div>
  );
}
