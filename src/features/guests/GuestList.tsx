"use client";

import { useId } from "react";
import { ArrowUpDown, Pencil, Plus, Trash2, UsersRound } from "lucide-react";
import { plural } from "@/components/format";
import { countGuests, partyCount } from "@/domain/guests";
import { useMediaQuery } from "@/features/timeline/use-media-query";
import { cn } from "@/lib/utils";
import { type OrderedPerson } from "@/features/rsvp/NameOrder";
import { groupAccessibleName, type Recipient } from "@/features/rsvp/view";
import type { GroupView, GuestView } from "./data";
import { GroupHeader } from "./GroupHeader";
import { GuestRow, ROW_BOX, rowColumns } from "./GuestRow";
import { InvitationRows } from "./InvitationRows";
import { useInviteRow } from "./InviteRowParts";
import { NO_RSVP, type GroupRsvp, type GuestRsvp } from "./rsvp-model";
import { ShowMore } from "./ShowMore";
import {
  categorySummary,
  groupAnswer,
  groupTableText,
  initials,
  PAGE_SIZE,
  type PartnerNames,
  type Section,
} from "./view";

export interface ListState {
  /** Rows shown per list key (default one page). */
  shown: Record<string, number>;
  /** Open/closed per group key; absent = the default (closed above 100 people). */
  open: Record<string, boolean>;
}

/** The couple-side RSVP data of the list; absent while the schema is not migrated. */
export interface RsvpListView {
  canWrite: boolean;
  guests: ReadonlyMap<string, GuestRsvp>;
  groups: ReadonlyMap<string, GroupRsvp>;
  /** Stable callbacks: the memoised rows must not re-render for them (REV-26). */
  onSend: (recipient: Recipient) => void;
  onMode: (group: GroupView) => void;
  /** "Dividi il gruppo" of a group in "Scegli tu". */
  onSplit: (group: GroupView) => void;
  /** "Sposta i nomi" of the invitation a group that answers together makes. */
  onNames?: (recipient: Recipient) => void;
}

export interface ListHandlers {
  rsvp?: RsvpListView;
  selecting: boolean;
  selected: ReadonlySet<string>;
  /** Live table id to its row label; `null` when there are no live tables (no table text at all). */
  tableLabels: ReadonlyMap<string, string> | null;
  onSelect: (id: string, selected: boolean) => void;
  onOpen: (guest: GuestView) => void;
  onShowMore: (key: string) => void;
  onToggle: (key: string, open: boolean) => void;
  onAddToGroup: (group: GroupView) => void;
  onRename: (group: GroupView) => void;
  onDeleteGroup: (group: GroupView) => void;
  /** Without the permission to write: no action on the groups. */
  readOnly?: boolean;
  /** The person shown in the right column. */
  currentId?: string | null;
}

const keyOf = (id: string | null) => id ?? "none";

/** Column titles of a wide list: decoration (`aria-hidden`), shown ONCE per list, not per group. */
function ColumnHeader({ handlers, withGroup }: { handlers: ListHandlers; withGroup: boolean }) {
  const withTable = handlers.tableLabels !== null;
  return (
    <div
      aria-hidden
      data-testid="column-header"
      className={cn(
        "text-muted-foreground border-border hidden border-y py-2 text-sm font-semibold @min-[400px]:grid",
        ROW_BOX,
        rowColumns(withGroup, withTable, Boolean(handlers.rsvp)),
      )}
    >
      <i />
      <span className="col-start-2">Nome</span>
      <span className="hidden @min-[640px]:block">Tipo</span>
      <span className="hidden @min-[640px]:block">Lato</span>
      {withGroup ? <span className="hidden @min-[640px]:block">Gruppo</span> : null}
      {withTable ? <span className="hidden @min-[480px]:block">Tavolo</span> : null}
      {handlers.rsvp ? <span>Presenza</span> : null}
    </div>
  );
}

function Rows({
  id,
  guests,
  state,
  partners,
  groupNames,
  handlers,
}: {
  id: string;
  guests: readonly GuestView[];
  state: ListState;
  partners: PartnerNames;
  /** Group label per guest (flat list only). */
  groupNames: ReadonlyMap<string, string> | null;
  handlers: ListHandlers;
}) {
  const count = state.shown[id] ?? PAGE_SIZE;
  const withGroup = groupNames !== null;
  const withTable = handlers.tableLabels !== null;
  const rsvp = handlers.rsvp;
  return (
    <>
      <ul id={`list-${id}`} className="flex flex-col">
        {guests.slice(0, count).map((guest) => {
          const entry = rsvp ? (rsvp.guests.get(guest.id) ?? NO_RSVP) : null;
          return (
            <GuestRow
              key={guest.id}
              guest={guest}
              partners={partners}
              groupLabel={groupNames?.get(guest.id) ?? null}
              withGroup={withGroup}
              withTable={withTable}
              tableLabel={guest.tableId ? (handlers.tableLabels?.get(guest.tableId) ?? null) : null}
              selecting={handlers.selecting}
              selected={handlers.selected.has(guest.id)}
              onSelect={handlers.onSelect}
              current={handlers.currentId === guest.id}
              onOpen={handlers.onOpen}
              {...(entry ? { rsvp: entry } : {})}
            />
          );
        })}
      </ul>
      {guests.length > count ? (
        <div className="p-2">
          <ShowMore remaining={guests.length - count} onClick={() => handlers.onShowMore(id)} />
        </div>
      ) : null}
    </>
  );
}

/** Flat alphabetical list, used while a search or a filter is active (group as a label). */
export function FlatList({
  guests,
  groupNames,
  state,
  partners,
  handlers,
}: {
  guests: readonly GuestView[];
  groupNames: ReadonlyMap<string, string>;
  state: ListState;
  partners: PartnerNames;
  handlers: ListHandlers;
}) {
  return (
    <div className={`${PHONE_CARD} md:overflow-visible`} data-testid="guest-list-flat">
      <ColumnHeader handlers={handlers} withGroup />
      <Rows
        id="flat"
        guests={guests}
        state={state}
        partners={partners}
        groupNames={groupNames}
        handlers={handlers}
      />
    </div>
  );
}

/** A list is a card of its own on a phone; from 768 px the pane around it is the card. */
const PHONE_CARD = "max-md:bg-card max-md:shadow-card max-md:overflow-hidden max-md:rounded-[24px]";

function SectionBlock({
  section,
  collapsed,
  state,
  partners,
  handlers,
}: {
  section: Section;
  collapsed: boolean;
  state: ListState;
  partners: PartnerNames;
  handlers: ListHandlers;
}) {
  const key = keyOf(section.id);
  const group = section.group;
  const rsvp = group ? handlers.rsvp?.groups.get(group.id) : undefined;
  const invite = useInviteRow(rsvp?.recipient);
  const wide = useMediaQuery("(min-width: 768px)");
  // Never touched: closed above 100 people; else open from 768 px and, for a group, closed on a phone
  // (the CSS does it, so the page does not jump).
  const chosen = state.open[key];
  const open = chosen ?? (!collapsed && (wide || group === null));
  const mounted = chosen ?? !collapsed;
  const summary = plural(section.members.length, "persona", "persone");
  const spoken = [categorySummary(countGuests(section.members)), rsvp?.summary]
    .filter(Boolean)
    .join(" · ");
  const party = partyCount(section.members);
  const sendable = handlers.rsvp?.canWrite && rsvp?.recipient;
  // "Scegli tu": one row per invitation above the people (a person on their own keeps their own row).
  const invitations = rsvp?.invitations.filter((i) => i.recipient.kind === "split") ?? [];
  const orderedPeople = new Map<string, OrderedPerson>();
  if (invitations.length > 0) {
    for (const g of section.members) {
      orderedPeople.set(g.id, { id: g.id, label: g.firstName });
    }
  }
  const view = handlers.rsvp;
  const answer = view
    ? groupAnswer(section.members.map((m) => view.guests.get(m.id)?.presence ?? "pending"))
    : null;
  const actions = group && !handlers.readOnly
    ? [
        {
          label: "Aggiungi persona",
          icon: <Plus aria-hidden />,
          onSelect: () => handlers.onAddToGroup(group),
        },
        {
          label: "Rinomina",
          icon: <Pencil aria-hidden />,
          onSelect: () => handlers.onRename(group),
        },
        ...(handlers.rsvp?.canWrite
          ? [
              {
                label: "Come rispondono",
                icon: <UsersRound aria-hidden />,
                onSelect: () => handlers.rsvp?.onMode(group),
              },
            ]
          : []),
        ...(handlers.rsvp?.canWrite &&
        handlers.rsvp.onNames &&
        rsvp?.recipient &&
        rsvp.recipient.memberIds.length > 1
          ? [
              {
                label: "Sposta i nomi",
                icon: <ArrowUpDown aria-hidden />,
                onSelect: () => rsvp.recipient && handlers.rsvp?.onNames?.(rsvp.recipient),
              },
            ]
          : []),
        {
          label: "Elimina gruppo",
          icon: <Trash2 aria-hidden />,
          destructive: true,
          onSelect: () => handlers.onDeleteGroup(group),
        },
      ]
    : [];
  return (
    <section
      data-open={group && open ? "" : undefined}
      // narrow list: an open group is a tinted block, and a strip parts it from a closed one after it,
      // so its last person is not read as part of the next group
      className={cn(
        "border-border",
        group
          ? open
            ? "@max-[400px]:bg-muted/50"
            : "@max-[400px]:[[data-open]+&]:border-t-muted @max-[400px]:[[data-open]+&]:border-t-8"
          : "max-md:mt-3 max-md:first:mt-0",
      )}
      data-testid="guest-group"
    >
      <GroupHeader
        name={section.name}
        summary={summary}
        partyOnly={party}
        open={open}
        onToggle={() => handlers.onToggle(key, !open)}
        controlsId={`list-${key}`}
        actions={actions}
        loose={group === null}
        avatars={group ? section.members.slice(0, 2).map((m) => initials(m).charAt(0)) : []}
        table={group ? groupTableText(section.members, handlers.tableLabels) : null}
        invitations={invitations.length}
        answer={answer}
        {...(rsvp?.line
          ? {
              rsvp: {
                accessibleName: groupAccessibleName(section.name, spoken, rsvp.state, party),
                line: rsvp.line,
                invite,
                recipient: rsvp.recipient,
                dead: rsvp.state?.kind === "resend",
                onSend: sendable && handlers.rsvp ? () => handlers.rsvp?.onSend(sendable) : null,
              },
            }
          : {})}
      />
      {mounted ? (
        <div
          className={cn(
            chosen === undefined && group && "hidden md:block",
            !group && PHONE_CARD,
            "border-border max-md:border-t",
            !group && "max-md:border-t-0",
          )}
        >
          {section.members.length === 0 ? (
            <p id={`list-${key}`} className="text-muted-foreground px-5 py-3">
              Nessuno qui: aggiungi persone.
            </p>
          ) : (
            <>
              {invitations.length > 0 && handlers.rsvp ? (
                <>
                  <h3 className="px-3 pt-3 text-sm font-semibold">Inviti di questo gruppo</h3>
                  <InvitationRows
                    invitations={invitations}
                    people={orderedPeople}
                    canWrite={handlers.rsvp.canWrite}
                    onSend={handlers.rsvp.onSend}
                    {...(handlers.rsvp.canWrite && group
                      ? { onSplit: () => handlers.rsvp?.onSplit(group) }
                      : {})}
                  />
                </>
              ) : null}
              <Rows
                id={key}
                guests={section.members}
                state={state}
                partners={partners}
                groupNames={null}
                handlers={handlers}
              />
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** The list by groups ("Senza gruppo" last). Groups start closed above 100 people (AC5, AC12). */
export function GroupedList({
  sections,
  collapsed,
  state,
  partners,
  handlers,
}: {
  sections: readonly Section[];
  collapsed: boolean;
  state: ListState;
  partners: PartnerNames;
  handlers: ListHandlers;
}) {
  const listId = useId();
  const block = (section: Section) => (
    <SectionBlock
      key={keyOf(section.id)}
      section={section}
      collapsed={collapsed}
      state={state}
      partners={partners}
      handlers={handlers}
    />
  );
  const groups = sections.filter((s) => s.group);
  return (
    <div className="flex flex-col" data-testid="guest-list" id={listId}>
      <ColumnHeader handlers={handlers} withGroup={false} />
      {groups.length > 0 ? (
        <div className={`divide-border flex flex-col divide-y ${PHONE_CARD}`}>
          {groups.map(block)}
        </div>
      ) : null}
      {sections.filter((s) => !s.group).map(block)}
    </div>
  );
}
