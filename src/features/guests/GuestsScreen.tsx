"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { CalendarClock, CheckSquare, History, Search, Link2, Send } from "lucide-react";
import { AddButton } from "@/components/AddButton";
import { deferred, deferredView, useLatch, usePreload } from "@/components/deferred";
import { plural } from "@/components/format";
import { PageHeader } from "@/components/PageHeader";
import { isWideNow, useWide } from "@/components/SideColumn";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PhotosTabLink, TABS_LIST } from "@/features/photos/couple/PhotoTabs";
import { cn } from "@/lib/utils";
import {
  isEmptyList,
  NO_FILTERS,
  partyCount,
  planPartyChange,
  type GuestFilters,
} from "@/domain/guests";
import { coupleNames } from "@/domain/invites";
import type { SaveTheDateState } from "@/features/invites/save-the-date/use-save-the-date";
import type { ProgrammeSummary } from "@/features/programme/types";
import type { InvitesData } from "@/features/invites/data";
import dynamic from "next/dynamic";
import { markText, recipientKey, type SentBook } from "@/features/invites/couple/marks";
import type { EmailService } from "@/features/invites/couple/EmailOffer";
import { InvitesSkeleton } from "@/features/invites/couple/InvitesSkeleton";
import { useInvitesDraft } from "@/features/invites/couple/use-invites-draft";
import { VideoBusy } from "@/features/invites/couple/video-busy";
import { useEarlyInput } from "@/lib/hooks/use-early-input";
import { linkStateText, type Recipient, type RsvpSnapshot } from "@/features/rsvp/view";
import type { GroupView, GuestView, GuestsSnapshot, TableView } from "./data";
import type { MenuAction } from "./GroupHeader";
import { inviteChoices } from "./InviteRowParts";
import { sendChoices } from "@/features/invites/couple/SendMenu";
import type { TabQueue } from "@/features/invites/couple/InvitesTab";
import type { ListHandlers, ListState, RsvpListView } from "./GuestList";
import type { GuestSheetRsvp } from "./GuestSheet";
import { InviteListContext, type InviteList } from "./InviteRowParts";
import { MENU_ID, PeoplePane } from "./PeoplePane";
import type { ConfirmRequest } from "./RecentlyDeleted";
import {
  buildItems,
  createTouchTracker,
  type TouchHit,
  touchingPairsOf,
  useVista,
  VistaSwitch,
  type MoveRequest,
} from "./room-basics";
import type { ScreenSheet } from "./screen-types";
import type { BarSheet } from "./SelectionBar";
import { useColumnPerson } from "./use-column-person";
import { useColumnPresence } from "./use-column-presence";
import { useGuestActions } from "./use-guest-actions";
import { useGuestEmails } from "./use-guest-emails";
import { useGuestsModel } from "./use-guests-model";
import { fullName, PAGE_SIZE, type PartnerNames } from "./view";

/** Every sheet and confirmation of the screen is one chunk of its own: downloaded when idle or at the first opening. */
const GuestsSheets = deferred(
  () => import("./GuestsSheets").then((m) => m.GuestsSheets),
  (props) => props.confirm ?? props.sheet,
);

/** The Tavoli tab with its room: still drawn by the server when the address asks for it. */
const TablesPane = deferredView(() => import("./TablesPane").then((m) => m.TablesPane));
const SelectionBar = deferred(
  () => import("./SelectionBar").then((m) => m.SelectionBar),
  (props) => props.selectedCount,
);

/** The "Cerca" button of a phone: closing the search gives the focus back to it. */
const SEARCH_ID = "guests-search-open";

/** What the couple-side RSVP needs from the page; absent while the schema is not migrated. */
export interface RsvpProps {
  snapshot: RsvpSnapshot;
  /** ISO instant of the request: one `now` for server and client (no hydration drift). */
  now: string;
  /** The partners' first names (those that exist), for the WhatsApp message. */
  couple: string[];
  /** `guests/write`: without it states stay visible and the actions are hidden. */
  canWrite: boolean;
}

/**
 * The Inviti tab is its own chunk (fonts, preview): the list and the room never download it. While it comes,
 * the three blocks show as a skeleton (design 2.1, "Caricamento").
 */
const TabSkeleton = () => <InvitesSkeleton busy />;
const InvitesTab = dynamic(
  () => import("@/features/invites/couple/InvitesTab").then((m) => m.InvitesTab),
  {
    loading: TabSkeleton,
  },
);
const InvitesTabError = dynamic(
  () => import("@/features/invites/couple/InvitesTab").then((m) => m.InvitesTabError),
  { loading: TabSkeleton },
);
/** What the Inviti tab needs from the page: the choices (or `"error"`), and the real first names by slot. */
export interface InvitesProps {
  state: InvitesData | "error";
  partnerA: string | null;
  partnerB: string | null;
  /** The invitations sent; absent on a database without the archive or after a failed read: no marks, as before. */
  sent?: SentBook;
  /** False = the database has no archive (the code is ahead of its migration), not a read that failed. */
  archive?: boolean;
  /** The email service as the page read it; absent on a database that cannot send emails to guests yet. */
  email?: EmailService;
  /** The save the date; absent on a database without its archive: no entry point. */
  saveTheDate?: SaveTheDateState;
  /** The box of the programme of the day; absent on a database without its tables: no box. */
  programme?: NonNullable<ProgrammeSummary>;
  /** The box of the wedding page; absent on a database without its tables. */
  weddingPage?: true;
}

/**
 * Persone (design §2.1): header with "Aiuto", summary and "Per lato", search, filters with chips,
 * the list by groups (flat while filtering), multiple selection and "Eliminati di recente".
 * `menuActions` and `emptyExtra` are extension points of the Altro menu and the empty state.
 */
export function GuestsScreen({
  snapshot,
  partners,
  menuActions = [],
  emptyExtra,
  rsvp,
  invites,
  canWrite,
  initialVista = "lista",
  openInvites = false,
  openTables = false,
  photos = false,
  openSaveTheDate = false,
}: {
  snapshot: GuestsSnapshot;
  /** `guests/write` of the caller, read on the server by the page (the server decides anyway). */
  canWrite: boolean;
  /** `?vista` as the server saw it, so the first render already shows the right view (REV-39). */
  initialVista?: "lista" | "sala";
  /** `?vista=inviti` (the tile of Home): the Inviti tab first. */
  openInvites?: boolean;
  /** `?vista=tavoli` (from the photos page): the Tavoli tab. */
  openTables?: boolean;
  /** The "Foto" tab; absent while the database has no photos. */
  photos?: boolean;
  /** `?scheda=save-the-date`: the Inviti tab opens with the sheet of the save the date. */
  openSaveTheDate?: boolean;
  rsvp?: RsvpProps;
  /** The Inviti tab; absent while the database has no invitation tables (the tab is not shown). */
  invites?: InvitesProps;
  partners: PartnerNames;
  menuActions?: readonly MenuAction[];
  emptyExtra?: React.ReactNode;
}) {
  const focusChosenRef = useRef<string | null>(null);
  const [barSheet, setBarSheet] = useState<BarSheet>(null);
  const [filters, setFiltersState] = useState<GuestFilters>(NO_FILTERS);
  useEarlyInput("guest-search", filters.query, (query) =>
    setFiltersState((current) => ({ ...current, query })),
  );
  const [list, setList] = useState<ListState>({ shown: {}, open: {} });
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [sheet, setSheet] = useState<ScreenSheet>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [tableId, setTableId] = useState<string | null>(null);
  // a table just created from Elenco, chosen as soon as the screen has read it
  const [createdTable, setCreatedTable] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const wide = useWide();

  const model = useGuestsModel({
    snapshot,
    rsvp,
    invites,
    filters,
    queueOpen: sheet?.kind === "queue",
  });
  const {
    groups,
    tables,
    live,
    liveTables,
    occupancies,
    tableLabels,
    saveTheDateFor,
    rsvpNow,
    rsvpModel,
    marks,
    inviteTotals,
    filtered,
    filtering,
    createAll,
    queueExpired,
    canWriteRsvp,
    writesReady,
    canSetDeadline,
    deletedCount,
    spouseIds,
    liveIds,
    partyReady,
    splitReady,
    roomReady,
  } = model;
  if (createdTable && tables.some((t) => t.id === createdTable)) {
    setCreatedTable(null);
    setTableId(createdTable);
  }
  const [tab, setTab] = useState<"people" | "tables" | "invites">(
    (openInvites || openSaveTheDate) && invites ? "invites" : openTables ? "tables" : "people",
  );
  // asked by the address, once: closing the sheet takes it out, and coming back to the tab does not open it again
  const [askedSaveTheDate, setAskedSaveTheDate] = useState(openSaveTheDate);
  function closeSaveTheDate() {
    setAskedSaveTheDate(false);
    if (new URLSearchParams(window.location.search).has("scheda")) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }
  // `?vista=sala` opens Tavoli with the room (AC1); any other value is the list.
  const [vista, setVista] = useVista(initialVista);
  const shownTab = vista === "sala" ? "tables" : tab;
  usePreload(GuestsSheets, SelectionBar, TablesPane);
  // mounted from the first opening on: closing gives the focus back as before
  const sheetsAsked = useLatch(sheet !== null || confirm !== null);
  const column = useColumnPerson({
    // the filters the list is drawn with: the typed search reaches it one render later
    filters: model.effective,
    live,
    order:
      model.filtering && !model.byRecipient ? model.flat : model.sections.flatMap((s) => s.members),
    active: shownTab === "people",
  });
  const { choose } = column;
  const actions = useGuestActions({ onRestored: choose });
  const presence = useColumnPresence({ data: rsvp?.snapshot, onWrite: column.pin });
  // one "Elimina" per person and version, however fast or late the clicks: a restore is a new version
  const deleting = useRef(new Set<string>());
  const canWriteTables = canWrite;
  const [focusRequest, setFocusRequest] = useState<MoveRequest | null>(null);
  const [moveRequest, setMoveRequest] = useState<MoveRequest | null>(null);
  const moveCount = useRef(0);
  const formOpener = useRef<HTMLElement | null>(null);
  const touchTracker = useRef(createTouchTracker());
  // held here, above the tab: drafts and "Per chi" survive Persone and Tavoli (AC7)
  const invitesDraft = useInvitesDraft(
    invites && invites.state !== "error" ? invites.state : null,
    coupleNames(invites?.partnerA ?? null, invites?.partnerB ?? null, 1).length,
  );
  const selectedIds = [...selected].filter((id) => liveIds.has(id));
  const selectedGuests = live.filter((g) => selected.has(g.id));

  // A selection never outlives its filter: "Elimina" must only act on people that are in view.
  function setFilters(next: GuestFilters) {
    setFiltersState(next);
    setList((current) => ({ ...current, shown: {} }));
    setSelected((current) => (current.size === 0 ? current : new Set()));
  }

  const onSelect = useCallback((id: string, on: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const onOpen = useCallback(
    (guest: GuestView) => {
      if (isWideNow()) choose(guest.id);
      else setSheet({ kind: "guest", guest, groupId: null });
    },
    [choose],
  );

  const onSend = useCallback((recipient: Recipient) => setSheet({ kind: "link", recipient }), []);
  const canSendInvites = rsvp?.canWrite === true;
  const onSendAll = useCallback(() => setSheet({ kind: "emailAll" }), []);
  const emails = useGuestEmails({
    rsvp,
    rsvpNow,
    recipients: rsvpModel?.recipients,
    invites,
    live,
    onSendAll,
  });
  const { canEmail } = emails;
  const inviteList = useMemo<InviteList | null>(
    () =>
      marks
        ? {
            rows: marks,
            canWrite: canSendInvites,
            email: canEmail,
            onOpen: (kind, recipient) => setSheet({ kind, recipient }),
          }
        : null,
    [marks, canSendInvites, canEmail],
  );
  const onMode = useCallback(
    (group: GroupView) => setSheet({ kind: "mode", groupId: group.id }),
    [],
  );
  const onNames = useCallback(
    (recipient: Recipient) =>
      setSheet({ kind: "names", recipient: { kind: recipient.kind, id: recipient.id } }),
    [],
  );
  const onSplit = useCallback(
    (group: GroupView) => setSheet({ kind: "split", groupId: group.id }),
    [],
  );

  async function run<T>(work: () => Promise<T>): Promise<T> {
    setBusy(true);
    try {
      return await work();
    } finally {
      setBusy(false);
    }
  }

  const rsvpView: RsvpListView | undefined =
    rsvp && rsvpModel
      ? {
          canWrite: rsvp.canWrite,
          guests: rsvpModel.guests,
          groups: rsvpModel.groups,
          onSend,
          onMode,
          onSplit,
          ...(splitReady ? { onNames } : {}),
        }
      : undefined;

  const handlers: ListHandlers = {
    ...(rsvpView ? { rsvp: rsvpView } : {}),
    selecting,
    selected,
    tableLabels,
    readOnly: !canWrite,
    onSelect,
    onOpen,
    onShowMore: (key) =>
      setList((c) => ({
        ...c,
        shown: { ...c.shown, [key]: (c.shown[key] ?? PAGE_SIZE) + PAGE_SIZE },
      })),
    onToggle: (key, open) => setList((c) => ({ ...c, open: { ...c.open, [key]: open } })),
    onAddToGroup: (group) => setSheet({ kind: "guest", guest: null, groupId: group.id }),
    onRename: (group) => setSheet({ kind: "rename", group }),
    onDeleteGroup: (group) => {
      const n = live.filter((g) => g.groupId === group.id).length;
      setConfirm({
        title: `Elimini il gruppo «${group.name}»?`,
        description:
          n === 0
            ? "Il gruppo è vuoto. Lo ritrovi in Eliminati di recente."
            : `${n === 1 ? "La persona resta" : `Le ${n} persone restano`}, senza gruppo. Se ripristini il gruppo, rientrano.`,
        confirmLabel: "Elimina gruppo",
        // The menu sheet that opened it is closed by then: back to its "…" button, or to the
        // toolbar "Altro" when the group (and its header) was just deleted.
        returnFocusTo: [`Azioni del gruppo ${group.name}`, "Altro"],
        onConfirm: () =>
          void actions.remove(
            { kind: "group", id: group.id, version: group.version },
            `Gruppo «${group.name}»`,
          ),
      });
    },
  };

  const stopSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
    setBarSheet(null);
    // The bar (and its focus) disappears: send the focus to the menu that started the selection.
    queueMicrotask(() => document.getElementById(MENU_ID)?.focus());
  };

  const menu: MenuAction[] = [
    ...(canWrite
      ? [
          {
            label: selecting ? "Fine selezione" : "Seleziona",
            icon: <CheckSquare aria-hidden />,
            onSelect: () => (selecting ? stopSelecting() : setSelecting(true)),
          },
        ]
      : []),
    {
      label: deletedCount > 0 ? `Eliminati di recente (${deletedCount})` : "Eliminati di recente",
      icon: <History aria-hidden />,
      onSelect: () => setSheet({ kind: "deleted" }),
    },
    ...(rsvp?.canWrite && createAll
      ? [
          {
            label: `Crea link per tutti (${createAll.recipients.length})`,
            icon: <Link2 aria-hidden />,
            disabled: createAll.disabled || createAll.recipients.length === 0,
            ...(createAll.disabled
              ? { description: "I link sono scaduti: sposta la data per riattivarli." }
              : createAll.recipients.length === 0
                ? { description: "Tutti hanno già un link." }
                : {}),
            onSelect: () => setSheet({ kind: "createAll" }),
          },
          {
            label: "Invia i link",
            icon: <Send aria-hidden />,
            disabled: queueExpired,
            ...(queueExpired
              ? { description: "I link sono scaduti: sposta la data per riattivarli." }
              : {}),
            onSelect: () => setSheet({ kind: "queue" }),
          },
        ]
      : []),
    ...(canSetDeadline
      ? [
          {
            label: "Scadenza delle risposte",
            icon: <CalendarClock aria-hidden />,
            onSelect: () => setSheet({ kind: "deadline" }),
          },
        ]
      : []),
    ...menuActions,
  ];

  function guestSheetRsvp(guest: GuestView | null): GuestSheetRsvp | undefined {
    const entry = guest ? rsvpModel?.guests.get(guest.id) : undefined;
    if (!guest || !rsvp || !entry) return undefined;
    const group = guest.groupId ? rsvpModel?.groups.get(guest.groupId) : undefined;
    const groupName = groups.find((g) => g.id === guest.groupId)?.name;
    const choices = (recipient: Recipient, dead: boolean) =>
      inviteChoices({
        recipient,
        row: marks?.get(recipientKey(recipient)) ?? null,
        list: inviteList,
        dead,
        onLink: canSendInvites ? onSend : null,
      });
    let invite: GuestSheetRsvp["invite"] = null;
    if (entry.link) {
      const mark = marks?.get(recipientKey(entry.link.recipient))?.mark;
      invite = {
        text:
          entry.link.state.kind === "resend"
            ? "Invito: il link personale non funziona più"
            : `Invito: link personale, ${(mark ? markText(mark) : linkStateText(entry.link.state)).toLowerCase()}`,
        choices: choices(entry.link.recipient, entry.link.state.kind === "resend"),
      };
    } else if (group?.recipient && groupName) {
      invite = {
        text: `Invito: risponde con il gruppo ${groupName}`,
        choices: choices(group.recipient, group.state?.kind === "resend"),
      };
    } else {
      // "Scegli tu": the invitation the person is in (the group's name is never in an invitation)
      const own = group?.invitations.find(
        (i) => i.recipient.kind === "split" && i.recipient.memberIds.includes(guest.id),
      );
      if (own)
        invite = {
          text: `Invito: risponde con ${own.recipient.name}`,
          choices: choices(own.recipient, own.state.kind === "resend"),
        };
    }
    const mail = emails.ofGuest(guest);
    const mailTo = mail?.recipient;
    return {
      presence: entry.presence,
      response: rsvp.snapshot.responses.find((r) => r.guestId === guest.id) ?? null,
      invite,
      email: mail && {
        text: mail.text,
        onOpen: mailTo
          ? () => setSheet({ kind: "email", recipient: mailTo, guestId: guest.id })
          : null,
      },
      canWrite: rsvp.canWrite,
      writesReady,
    };
  }

  function deleteGuest(guest: GuestView) {
    setSheet(null);
    // the row of whoever takes their place in the column gets the focus
    if (isWideNow()) focusChosenRef.current = guest.id;
    const once = `${guest.id}:${guest.version}`;
    if (deleting.current.has(once)) return;
    deleting.current.add(once);
    const failed = () => deleting.current.delete(once);
    void actions
      .remove({ kind: "guest", id: guest.id, version: guest.version }, fullName(guest))
      .then((done) => (done ? null : failed()), failed);
  }

  // the same choices and the same queue as the Inviti tab
  const queue: TabQueue =
    !rsvp?.canWrite || !createAll
      ? null
      : queueExpired
        ? "expired"
        : {
            onOpen: () => {
              changeTab("people");
              setSheet({ kind: "queue" });
            },
          };
  const invited = new Set(rsvpModel?.recipients.flatMap((r) => r.memberIds) ?? []);
  const send = invites
    ? sendChoices({
        canWrite,
        counts: inviteTotals,
        email: emails.tab,
        queue,
        withAddress: live.filter((g) => invited.has(g.id) && g.email?.trim()).length,
      })
    : [];

  function openSearch() {
    flushSync(() => setSearchOpen(true));
    document.getElementById("guest-search")?.focus();
  }

  function changeTab(next: string) {
    if (next === "people" || next === "tables" || (next === "invites" && invites)) {
      if (next !== "people" && selecting) stopSelecting();
      // the address names the view it opened (`sala`, `inviti`): it goes when another tab takes its place
      const asked = new URLSearchParams(window.location.search).get("vista");
      if (asked && asked !== (next === "invites" ? "inviti" : next === "tables" ? "sala" : null)) {
        setVista("lista", "replace");
      }
      setTab(next);
    }
  }

  /** "Da rimandare" of the summary: Persone with that filter only, and the focus on it, just above the list. */
  function showResend() {
    setFilters({ ...NO_FILTERS, link: "resend" });
    changeTab("people");
    setTimeout(() => {
      const chip = document.querySelector<HTMLElement>('[data-testid="filter-chips"] button');
      chip?.focus();
      chip?.scrollIntoView?.({ block: "start" }); // the list is right under it
    }, 50);
  }

  function changeVista(next: "lista" | "sala") {
    setTab("tables");
    setVista(next);
  }

  /** "Sposta" (panel, banner, toast): the room opens with the bar on that table. */
  function startMove(id: string) {
    setSheet(null);
    setTab("tables");
    if (vista !== "sala") setVista("sala");
    moveCount.current += 1;
    setMoveRequest({ id, n: moveCount.current });
  }

  function refocusTable(id: string) {
    const opener = formOpener.current;
    formOpener.current = null;
    // After the sheet's own focus return (it runs first), and only if that found nowhere to go. A
    // form opened from the column goes back to its button, else to the table on the map.
    setTimeout(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      if (opener?.isConnected) return opener.focus();
      document.querySelector<HTMLElement>(`[data-table-id="${id}"]`)?.focus();
    }, 50);
  }

  // D26: after "Salva" of a table, if it now touches a table it did not touch in the snapshot
  // before, say so. "Before" is the previous snapshot, kept here, so the order in which the save
  // result and the new data arrive does not matter (REV-39).
  function sayTouching(hit: TouchHit | null) {
    if (!hit) return;
    toast(`Il ${hit.mine.label} ora tocca il ${hit.other.label}.`, {
      action: { label: "Sposta", onClick: () => startMove(hit.mine.id) },
    });
  }
  useEffect(() => {
    const pairs = touchingPairsOf(buildItems(tables, live)).map(([a, b]) => ({
      a: { id: a.table.id, label: a.label },
      b: { id: b.table.id, label: b.label },
    }));
    sayTouching(touchTracker.current.snapshot(pairs));
    // reads only the new data; `startMove` is stable enough for a toast action
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tables, live]);

  function askDeleteTable(table: TableView) {
    const n = live.filter((g) => g.tableId === table.id).length;
    setConfirm({
      title: `Elimini il tavolo «${table.name}»?`,
      description:
        n === 0
          ? "Il tavolo è vuoto. Lo ritrovi in Eliminati di recente."
          : `${n === 1 ? "La persona resta" : `Le ${n} persone restano`}, senza tavolo. Se ripristini il tavolo, rientrano.`,
      confirmLabel: "Elimina il tavolo",
      onConfirm: () => {
        setSheet(null);
        void actions.remove(
          { kind: "table", id: table.id, version: table.version },
          `Tavolo «${table.name}»`,
        );
      },
    });
  }

  const selectionBar = selecting ? (
    <SelectionBar
      vertical={wide}
      sheet={barSheet}
      onSheet={setBarSheet}
      {...(canWriteRsvp ? { onMarkPresence: () => setSheet({ kind: "markPresence" }) } : {})}
      tables={liveTables}
      onAssignTable={(tableId) =>
        run(async () => {
          const name = tables.find((t) => t.id === tableId)?.name ?? "il tavolo";
          const ok = await actions.bulk(
            "assign_table",
            selectedIds,
            (n) => `${plural(n, "persona", "persone")} al tavolo «${name}».`,
            tableId,
          );
          if (ok) stopSelecting();
          return ok;
        })
      }
      selectedCount={selectedIds.length}
      skippedSpouses={selectedIds.filter((id) => spouseIds.has(id)).length}
      skippedParty={partyCount(selectedGuests)}
      {...(canWrite && partyReady
        ? {
            partyPlan: (value: boolean) => planPartyChange(selectedGuests, value, tables),
            onSetParty: (value: boolean) =>
              run(async () => {
                const ok = await actions.setParty(selectedIds, value);
                if (ok) stopSelecting();
                return ok;
              }),
          }
        : {})}
      onlySpouses={selectedIds.length > 0 && selectedIds.every((id) => spouseIds.has(id))}
      filteredCount={filtered.length}
      filtering={filtering}
      groups={groups}
      busy={busy}
      onSelectAll={() => setSelected(new Set(filtered.map((g) => g.id)))}
      onClear={() => setSelected(new Set())}
      onDone={stopSelecting}
      onAssignGroup={(groupId) =>
        run(async () => {
          const name = groups.find((g) => g.id === groupId)?.name ?? "il gruppo";
          const ok = await actions.bulk(
            "assign_group",
            selectedIds,
            (n) => `${plural(n, "persona", "persone")} in «${name}».`,
            groupId,
          );
          if (ok) stopSelecting();
          return ok;
        })
      }
      onDelete={() =>
        void run(async () => {
          const ok = await actions.bulk(
            "delete",
            selectedIds,
            (n) => `${plural(n, "persona eliminata", "persone eliminate")}.`,
          );
          if (ok) stopSelecting();
        })
      }
    />
  ) : null;

  return (
    <div className="flex flex-col gap-4 pb-4" data-testid="guests-screen" data-wide="">
      {/* from 1024 px title and sections share one row: the header and the tabs give their children to this box */}
      <div className="flex flex-col gap-3 md:gap-4 lg:not-print:flex-row lg:not-print:flex-wrap lg:not-print:items-center [&>header>h1]:lg:order-1 [&>header>h1]:lg:flex-none [&>header>h1+*]:lg:ml-auto [&>header>h1~*]:lg:order-3">
        <PageHeader
          title="Invitati"
          help={
            vista === "sala"
              ? "/invitati?vista=sala"
              : shownTab === "invites"
                ? "/invitati?vista=inviti"
                : "/invitati"
          }
          action={
            shownTab === "people" ? (
              <div className="flex gap-2.5">
                {isEmptyList(live) ? null : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="glass-bead rounded-full md:hidden"
                    aria-label="Cerca"
                    id={SEARCH_ID}
                    onClick={openSearch}
                  >
                    <Search aria-hidden />
                  </Button>
                )}
                {canWrite && !selecting ? (
                  <AddButton label="Aggiungi" onClick={() => setSheet({ kind: "add" })} />
                ) : null}
              </div>
            ) : null
          }
          // only the lens of the phone is left
          actionClassName={selecting || !canWrite ? "md:hidden" : undefined}
          className="mb-0 md:mb-0 lg:not-print:contents print:hidden"
        />

        <Tabs value={shownTab} onValueChange={changeTab} className="lg:not-print:contents">
          <TabsList aria-label="Sezioni" className={cn(TABS_LIST, "print:hidden")}>
            <TabsTrigger value="people" className="h-11 flex-1 md:flex-none">
              Persone
            </TabsTrigger>
            <TabsTrigger value="tables" className="h-11 flex-1 md:flex-none">
              Tavoli
            </TabsTrigger>
            {invites ? (
              <TabsTrigger value="invites" className="h-11 flex-1 md:flex-none">
                Inviti
              </TabsTrigger>
            ) : null}
            {photos ? <PhotosTabLink /> : null}
          </TabsList>
          {shownTab === "tables" ? (
            // under the tabs on a phone, beside them from 1024 px: CSS only, so nothing moves (AC3)
            <div className="lg:order-2 print:hidden">
              <VistaSwitch vista={vista} onChange={changeVista} />
            </div>
          ) : null}
          <TabsContent value="people" className="flex flex-col gap-4 lg:order-4 lg:w-full">
            <InviteListContext value={inviteList}>
              <PeoplePane
                model={model}
                partners={partners}
                canWrite={canWrite}
                rsvp={rsvp}
                filters={filters}
                onFilters={setFilters}
                list={list}
                handlers={handlers}
                column={column}
                presenceOf={presence.of}
                focusChosenRef={focusChosenRef}
                personRsvp={guestSheetRsvp}
                searchOpen={searchOpen}
                onCloseSearch={() => {
                  flushSync(() => {
                    setSearchOpen(false);
                    // a change of the filters empties the selection: not when nothing was typed
                    if (filters.query !== "") setFilters({ ...filters, query: "" });
                  });
                  document.getElementById(SEARCH_ID)?.focus();
                }}
                menu={menu}
                send={send}
                selection={selectionBar}
                openSheet={setSheet}
                askDelete={deleteGuest}
                emptyExtra={emptyExtra}
              />
            </InviteListContext>
          </TabsContent>
          <TabsContent value="tables" className="lg:order-4 lg:w-full">
            <TablesPane
              tables={tables}
              guests={live}
              groups={groups}
              occupancies={occupancies}
              presence={rsvpModel?.guests ?? null}
              canWrite={canWriteTables}
              roomReady={roomReady}
              actions={actions}
              vista={vista}
              tableId={tableId}
              onTable={setTableId}
              onOpen={(table) =>
                isWideNow() ? setTableId(table.id) : setSheet({ kind: "table", table })
              }
              onForm={(table) => {
                formOpener.current =
                  table && document.activeElement instanceof HTMLElement
                    ? document.activeElement
                    : null;
                setSheet(
                  table
                    ? { kind: "table", table, formOnly: true }
                    : { kind: "table", table: null, fromRoom: vista === "sala" },
                );
              }}
              onDelete={askDeleteTable}
              onMove={startMove}
              focusRequest={focusRequest}
              moveRequest={moveRequest}
              onFocusHandled={() => setFocusRequest(null)}
              onMoveHandled={() => setMoveRequest(null)}
            />
          </TabsContent>
          {invites ? (
            <TabsContent value="invites" className="mt-1 md:mt-2 lg:order-4 lg:mt-0 lg:w-full">
              {invites.state === "error" || !invitesDraft ? (
                <InvitesTabError />
              ) : (
                // the animations of the emails need the phone for themselves: the preview behind stays still
                <VideoBusy value={sheet?.kind === "emailAll"}>
                  <InvitesTab
                    data={invites.state}
                    draft={invitesDraft}
                    queue={queue}
                    partnerA={invites.partnerA}
                    partnerB={invites.partnerB}
                    recipients={rsvpModel?.recipients ?? []}
                    guests={live}
                    counts={inviteTotals}
                    onShowResend={showResend}
                    email={emails.tab}
                    canWrite={canWrite}
                    saveTheDate={
                      invites.saveTheDate
                        ? {
                            data: invites.saveTheDate,
                            people: saveTheDateFor,
                            openOnMount: askedSaveTheDate,
                            onClose: closeSaveTheDate,
                          }
                        : undefined
                    }
                    programme={invites.programme}
                    weddingPage={invites.weddingPage}
                  />
                </VideoBusy>
              )}
            </TabsContent>
          ) : null}
        </Tabs>
      </div>

      {shownTab !== "invites" && isEmptyList(live) && deletedCount > 0 ? (
        <Button type="button" variant="outline" onClick={() => setSheet({ kind: "deleted" })}>
          Eliminati di recente ({deletedCount})
        </Button>
      ) : null}

      {presence.dialogs}

      {sheetsAsked ? (
        <GuestsSheets
          onGuestAdded={choose}
          model={model}
          sheet={sheet}
          openSheet={setSheet}
          confirm={confirm}
          onConfirmClose={() => setConfirm(null)}
          actions={actions}
          partners={partners}
          canWrite={canWrite}
          rsvp={rsvp}
          emails={emails}
          guestSheetRsvp={guestSheetRsvp}
          selectedIds={selectedIds}
          onSelectionDone={stopSelecting}
          busy={busy}
          run={run}
          onStartMove={startMove}
          onDeleteTable={askDeleteTable}
          onDeleteGuest={deleteGuest}
          onTableCreated={(id) => {
            // from Elenco it is only chosen; from the Sala it also takes the focus on the map
            if (vista !== "sala") return setCreatedTable(id);
            moveCount.current += 1;
            setFocusRequest({ id, n: moveCount.current });
          }}
          onTableSaved={(id) => sayTouching(touchTracker.current.saved(id))}
          onTableClosed={(id) => {
            // The panel gives the focus back to the table that opened it (the map redraws, so by id).
            setSheet(null);
            if (id) refocusTable(id);
          }}
        />
      ) : null}
    </div>
  );
}
