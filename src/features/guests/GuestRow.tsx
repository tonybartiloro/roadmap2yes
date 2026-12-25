"use client";

import { memo } from "react";
import { Heart } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import type { Presence } from "@/features/rsvp/view";
import { cn } from "@/lib/utils";
import { Avatar } from "./Avatar";
import type { GuestView } from "./data";
import { MarkLines, needsAction, useInviteRow } from "./InviteRowParts";
import type { GuestRsvp } from "./rsvp-model";
import { fullName, initials, sideText, typeText, type PartnerNames } from "./view";

/**
 * The columns follow the width of the LIST, not of the screen (container queries, design §3): initials,
 * Nome and Presenza always; Tavolo from 480 px; Tipo, Lato (and Gruppo, flat list) from 640 px.
 * The header and every row use these very tracks. Written out so Tailwind sees every class.
 */
export function rowColumns(withGroup: boolean, withTable: boolean, withPresence = false): string {
  const narrow =
    "grid-cols-[58px_minmax(0,1fr)_auto] @min-[400px]:grid-cols-[40px_minmax(0,1fr)_auto]";
  if (withPresence) {
    const mid = withTable
      ? "@min-[480px]:grid-cols-[40px_minmax(8rem,1fr)_minmax(0,7rem)_6.5rem]"
      : "@min-[480px]:grid-cols-[40px_minmax(8rem,1fr)_6.5rem]";
    const wide =
      withGroup && withTable
        ? "@min-[640px]:grid-cols-[40px_minmax(8rem,1.6fr)_4rem_6rem_minmax(0,1fr)_minmax(0,1fr)_6.5rem]"
        : withGroup || withTable
          ? "@min-[640px]:grid-cols-[40px_minmax(8rem,1.6fr)_4.5rem_6rem_minmax(0,1fr)_6.5rem]"
          : "@min-[640px]:grid-cols-[40px_minmax(8rem,1fr)_5rem_6.5rem_6.5rem]";
    return `${narrow} ${mid} ${wide}`;
  }
  const mid = withTable
    ? "@min-[480px]:grid-cols-[40px_minmax(8rem,1fr)_minmax(0,7rem)]"
    : "@min-[480px]:grid-cols-[40px_minmax(8rem,1fr)]";
  const wide =
    withGroup && withTable
      ? "@min-[640px]:grid-cols-[40px_minmax(8rem,1.6fr)_5rem_6rem_minmax(0,1fr)_minmax(0,1fr)]"
      : withGroup || withTable
        ? "@min-[640px]:grid-cols-[40px_minmax(8rem,1.6fr)_5rem_6rem_minmax(0,1fr)]"
        : "@min-[640px]:grid-cols-[40px_minmax(8rem,1fr)_5rem_6.5rem]";
  return `${narrow} ${mid} ${wide}`;
}

/** Gap and side padding of the header and of the rows. */
export const ROW_BOX = "gap-x-2.5 px-3 @min-[400px]:gap-x-3 @min-[400px]:px-5";

// Cells: wrap long text inside their column instead of cutting it (REV-61).
const CELL = "min-w-0 break-words @min-[640px]:row-start-1";

/** Written out so Tailwind sees every class. */
const COL_START = [
  "@min-[640px]:col-start-1",
  "@min-[640px]:col-start-2",
  "@min-[640px]:col-start-3",
  "@min-[640px]:col-start-4",
  "@min-[640px]:col-start-5",
  "@min-[640px]:col-start-6",
  "@min-[640px]:col-start-7",
] as const;

export const PRESENCE_VIEW = {
  yes: { text: "Viene", word: "text-primary", dot: "bg-success" },
  no: { text: "Non viene", word: "text-destructive", dot: "bg-destructive" },
  pending: { text: "In attesa", word: "text-gold-text", dot: "bg-gold" },
} as const;

/** A dot and the words, never colour alone. */
export function StateText({
  tone,
  text,
  className,
}: {
  tone: Presence;
  text: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap",
        PRESENCE_VIEW[tone].word,
        className,
      )}
    >
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", PRESENCE_VIEW[tone].dot)} />
      {text}
    </span>
  );
}

/**
 * The " · " between details stays in the DOM so the accessible name reads "Luca Rossi Bambino ·
 * Tito · Famiglia Rossi" (REV-60), also where the columns separate the cells.
 */
function Sep({ className }: { className: string }) {
  // The spaces are text nodes OUTSIDE the span, so the accessible name keeps "Bambino · Tito".
  return (
    <>
      {" "}
      <span className={cn("mx-1", className)}>·</span>{" "}
    </>
  );
}

/**
 * One person. Normally a button that opens the sheet (phone) or chooses the row (computer); in
 * selection mode a checkbox row. No aria-label: its name is its visible text in DOM order (name,
 * type, side, group, table, answer), so it always contains it (WCAG 2.5.3).
 */
export const GuestRow = memo(function GuestRow({
  guest,
  partners,
  groupLabel,
  withGroup = false,
  withTable = false,
  selecting,
  selected,
  current = false,
  onSelect,
  onOpen,
  tableLabel = null,
  extra,
  rsvp,
}: {
  guest: GuestView;
  partners: PartnerNames;
  /** Group name shown as a label in the flat list (search/filters), else `null`. */
  groupLabel: string | null;
  /** The list has a group column (flat list). */
  withGroup?: boolean;
  /** The list has a table column (there is at least one live table). */
  withTable?: boolean;
  selecting: boolean;
  selected: boolean;
  /** The person shown in the right column. */
  current?: boolean;
  /** Stable callbacks (the row binds its own id) so a memoised row skips needless renders. */
  onSelect: (id: string, selected: boolean) => void;
  onOpen: (guest: GuestView) => void;
  /** "Tavolo 3": only passed when tables exist (AC16). */
  tableLabel?: string | null;
  extra?: React.ReactNode;
  /** Presence and link state; absent while the RSVP data is not there (schema not migrated). */
  rsvp?: GuestRsvp;
}) {
  const name = fullName(guest);
  const type = typeText(guest.category);
  const side = sideText(guest.side, partners);
  const link = rsvp?.link ?? null;
  const invite = useInviteRow(link?.recipient);
  // the third line, only when there is something to do (design §3)
  const todo = link && (link.state.kind === "resend" || (invite !== null && needsAction(invite)));
  const tableCell = cn(
    "@min-[480px]:col-start-3 @min-[480px]:row-span-2 @min-[480px]:row-start-1 @min-[640px]:row-span-1",
    withGroup ? "@min-[640px]:col-start-6" : "@min-[640px]:col-start-5",
  );
  const last = 5 + Number(withGroup) + Number(withTable);
  const details = (
    <>
      {selecting ? (
        <span className="col-start-1 row-span-2 row-start-1 grid justify-center @min-[640px]:row-span-1">
          <Checkbox
            checked={selected}
            onCheckedChange={(next) => onSelect(guest.id, next === true)}
            aria-label={`Seleziona ${name}`}
          />
        </span>
      ) : (
        <Avatar
          text={initials(guest)}
          className={cn(
            "col-start-1 row-span-2 row-start-1 justify-self-center @min-[640px]:row-span-1",
            current && "bg-card",
          )}
        />
      )}
      <span className="col-start-2 row-start-1 min-w-0 font-semibold [overflow-wrap:anywhere]">
        {name}
        {guest.spouse ? (
          <span
            className={cn(
              "bg-muted ml-2 inline-flex items-center gap-1 align-middle relative -top-px rounded-full px-2 text-sm font-semibold whitespace-nowrap",
              current && "bg-card",
            )}
          >
            <Heart aria-hidden className="size-3.5 shrink-0" />
            Sposi
          </span>
        ) : guest.witness ? (
          <span
            className={cn(
              "bg-muted ml-2 inline-flex items-center align-middle relative -top-px rounded-full px-2 text-sm font-semibold whitespace-nowrap",
              current && "bg-card",
            )}
          >
            Testimone
          </span>
        ) : null}
      </span>{" "}
      <span className="text-muted-foreground col-start-2 row-start-2 flex min-w-0 flex-wrap text-sm @min-[480px]:contents">
        <span className="contents @min-[480px]:col-start-2 @min-[480px]:row-start-2 @min-[480px]:block @min-[640px]:contents">
          <span className={`${CELL} @min-[640px]:col-start-3`}>{type || "Adulto"}</span>
          <Sep className="sr-only @min-[400px]:not-sr-only @min-[400px]:mx-1 @min-[640px]:sr-only" />
          <span className={`${CELL} sr-only @min-[400px]:not-sr-only @min-[640px]:col-start-4`}>
            {side}
          </span>
          {withGroup && groupLabel ? (
            <>
              <Sep className="@min-[640px]:sr-only" />
              <span className={`${CELL} @min-[640px]:col-start-5`}>{groupLabel}</span>
            </>
          ) : null}
        </span>
        {withTable && tableLabel ? (
          <>
            <Sep className="@min-[480px]:sr-only" />
            <span
              className={`${CELL} ${tableCell}`}
            >
              {tableLabel}
            </span>
          </>
        ) : withTable && guest.partyOnly !== true ? (
          // a seat still to give; narrow lists say nothing new on their second line
          <>
            <Sep className="sr-only" />
            <span className={`${CELL} sr-only @min-[480px]:not-sr-only ${tableCell}`}>
              Senza tavolo
            </span>
          </>
        ) : withTable ? (
          <span aria-hidden className={`${CELL} hidden @min-[480px]:block ${tableCell}`}>
            —
          </span>
        ) : null}
      </span>
      {/* "Solo al party" in text under the name, before the answer (design §1.4). */}
      {guest.partyOnly === true ? (
        <span
          className="text-muted-foreground col-start-2 row-start-3 text-sm break-words"
          data-testid="party-badge"
        >
          Solo al party
        </span>
      ) : null}
      {rsvp ? (
        <>
          <Sep className="sr-only" />
          <StateText
            tone={rsvp.presence}
            text={PRESENCE_VIEW[rsvp.presence].text}
            className={cn(
              "col-start-3 row-span-2 row-start-1 justify-self-end @min-[480px]:justify-self-start @min-[640px]:row-span-1",
              withTable ? "@min-[480px]:col-start-4" : "@min-[480px]:col-start-3",
              COL_START[last - 1],
            )}
          />
        </>
      ) : null}
      {todo ? (
        <span className="col-span-2 col-start-2 row-start-4 text-sm">
          <MarkLines row={invite} state={link.state} />
        </span>
      ) : null}
      {extra}
    </>
  );
  const box = cn(
    // in the columns a name on three lines still fits a row of 80 px
    "grid min-h-[58px] w-full min-w-0 items-center py-2 text-left text-base @min-[640px]:py-[3px]",
    ROW_BOX,
    rowColumns(withGroup, withTable, Boolean(rsvp)),
  );
  return (
    <li className="border-border border-b last:border-b-0" data-testid="guest-row">
      {selecting ? (
        <label className={`${box} cursor-pointer`}>{details}</label>
      ) : (
        <button
          type="button"
          data-guest-id={guest.id}
          aria-current={current ? "true" : undefined}
          onClick={() => onOpen(guest)}
          className={cn(
            box,
            "hover:bg-muted focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
            current && "bg-muted shadow-[inset_3px_0_0_var(--primary)] forced-colors:outline-2",
          )}
        >
          {details}
        </button>
      )}
    </li>
  );
});
