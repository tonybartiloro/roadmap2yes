"use client";

import {
  lazy,
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  CalendarClock,
  CheckSquare,
  History,
  Link2,
  Send,
  TriangleAlert,
  UserPlus,
  UsersRound,
} from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { plural } from "@/components/format";
import { AddButton } from "@/components/AddButton";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  countBySide,
  countGuests,
  countPeople,
  filterGuests,
  guestsBesidesSpouses,
  hasActiveFilters,
  isEmptyList,
  isSpouse,
  NO_FILTERS,
  occupancyByTable,
  overSummary,
  partyCount,
  planPartyChange,
  type GuestFilters,
} from "@/domain/guests";
import { saveTheDatePeople } from "@/domain/invites/save-the-date";
import type { SaveTheDateState } from "@/features/invites/save-the-date/use-save-the-date";
import { CreateAllDialog } from "@/features/rsvp/CreateAllDialog";
import { GroupModeDialog } from "@/features/rsvp/GroupModeDialog";
import {
  divisionOf,
  modeChangeDetail,
  modeChangeImpact,
  type SplitItem,
} from "@/features/rsvp/division";
import { SplitGroupSheet } from "@/features/rsvp/SplitGroupSheet";
import { NameOrderSheet, type OrderedPerson } from "@/features/rsvp/NameOrder";
import { DietSummary } from "@/features/rsvp/DietSummary";
import { DateNotice } from "@/features/rsvp/DateNotice";
import { DeadlineSheet } from "@/features/rsvp/DeadlineSheet";
import type { InviteSendSource } from "@/features/rsvp/invite-send";
import { LinkSheet } from "@/features/rsvp/LinkSheet";
import { MarkPresenceDialog } from "@/features/rsvp/MarkPresenceDialog";
import { deadlineRowLabel, deadlineRowText, PresenceCard } from "@/features/rsvp/PresenceCard";
import { QueueSheet } from "@/features/rsvp/QueueSheet";
import { buildRsvpIndex, dietSummary, presenceCounts, rsvpLookup } from "@/features/rsvp/summary";
import { todayInRome } from "@/lib/dates/plain-date";
import { useEarlyInput } from "@/lib/hooks/use-early-input";
import {
  createAllTargets,
  dateNoticeCount,
  effectiveDeadline,
  linkOf,
  linkState,
  linkStateText,
  resendNames,
  type Recipient,
  type RsvpSnapshot,
} from "@/features/rsvp/view";
import { PanelContent } from "@/features/timeline/PanelContent";
import type { InvitesData } from "@/features/invites/data";
import dynamic from "next/dynamic";
import { inviteRows, markText, recipientKey, type SentBook } from "@/features/invites/couple/marks";
import { inviteCounts } from "@/features/invites/couple/summary";
import { EmailOffer, type EmailService } from "@/features/invites/couple/EmailOffer";
import { hadLink, recipientEmails } from "@/features/invites/couple/email-plan";
import { InvitesSkeleton } from "@/features/invites/couple/InvitesSkeleton";
import { useInvitesDraft } from "@/features/invites/couple/use-invites-draft";
import { coupleNames } from "@/domain/invites";
import { VideoBusy } from "@/features/invites/couple/video-busy";
import { hasPartyColumn, hasSpouseColumns } from "./data";
import type { GroupView, GuestView, GuestsSnapshot, TableView } from "./data";
import { FamilySheet } from "./FamilySheet";
import { FilterChips, FiltersSheet } from "./FiltersSheet";
import { ActionMenu, type MenuAction } from "./GroupHeader";
import { buildRsvpModel } from "./rsvp-model";
import {
  FlatList,
  GroupedList,
  type ListHandlers,
  type ListState,
  type RsvpListView,
} from "./GuestList";
import { GuestSheet, type GuestSheetRsvp } from "./GuestSheet";
import {
  archiveLabel,
  emailLabel,
  InviteListContext,
  sendLabel,
  type InviteList,
} from "./InviteRowParts";
import { RecentlyDeleted, ConfirmDialog, type ConfirmRequest } from "./RecentlyDeleted";
import { RenameGroupSheet } from "./RenameGroupSheet";
import {
  buildItems,
  createTouchTracker,
  RoomView,
  type TouchHit,
  touchingPairsOf,
  useVista,
  VistaSwitch,
  type MoveRequest,
} from "./RoomView";
import { SelectionBar } from "./SelectionBar";
import { Summary } from "./Summary";
import { TablesTab } from "./TablesTab";
import { TableSheet } from "./TableSheet";
import { useGuestActions } from "./use-guest-actions";
import { useGuestEmails } from "./use-guest-emails";
import { WitnessesSwitch } from "./WitnessesSwitch";
import {
  buildSections,
  COLLAPSE_ABOVE,
  compareNames,
  fullName,
  PAGE_SIZE,
  tableLabel,
  type PartnerNames,
} from "./view";

const MENU_ID = "guests-menu";

/** The recipients in the order of the list on screen (groups by name, then loose people). */
function queueOrder(
  recipients: readonly Recipient[],
  live: readonly GuestView[],
  groups: readonly GroupView[],
): Recipient[] {
  const byId = new Map(recipients.map((r) => [`${r.kind}:${r.id}`, r]));
  const out: Recipient[] = [];
  for (const section of buildSections(live, groups, false)) {
    const group = section.id ? byId.get(`group:${section.id}`) : undefined;
    if (group) out.push(group);
    // the invitations of a group in "Scegli tu", in their order, before the people on their own
    for (const r of recipients) if (r.kind === "split" && r.groupId === section.id) out.push(r);
    for (const member of section.members) {
      const own = byId.get(`guest:${member.id}`);
      if (own) out.push(own);
    }
  }
  return out;
}

type Sheet_ =
  | { kind: "guest"; guest: GuestView | null; groupId: string | null }
  | { kind: "family" }
  | { kind: "rename"; group: GroupView }
  | { kind: "add" }
  | { kind: "deleted" }
  | { kind: "table"; table: TableView | null; fromRoom?: boolean }
  /** `invite`: "Manda l'invito"; `archive`: only its "Inviti mandati". */
  | { kind: "link" | "invite" | "archive"; recipient: { kind: Recipient["kind"]; id: string } }
  /** "Manda per email", from the row or from the sheet of one person. */
  | { kind: "email"; recipient: { kind: Recipient["kind"]; id: string }; guestId?: string }
  | { kind: "emailAll" }
  | { kind: "mode"; groupId: string }
  | { kind: "split"; groupId: string }
  | { kind: "names"; recipient: { kind: Recipient["kind"]; id: string } }
  | { kind: "createAll" }
  | { kind: "queue" }
  | { kind: "markPresence" }
  | { kind: "deadline" }
  | null;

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

/** The sheets that draw an invitation (preview, fonts, video) come only when they are opened. */
const SendInviteSheet = lazy(() =>
  import("@/features/invites/couple/SendInviteSheet").then((m) => ({ default: m.SendInviteSheet })),
);
const SentInvites = lazy(() =>
  import("@/features/invites/couple/SentInvites").then((m) => ({ default: m.SentInvites })),
);
const SentInvitesSheet = lazy(() =>
  import("@/features/invites/couple/SentInvites").then((m) => ({ default: m.SentInvitesSheet })),
);

const EmailSheet = lazy(() =>
  import("@/features/invites/couple/EmailStatus").then((m) => ({ default: m.EmailSheet })),
);
const EmailAllDialog = lazy(() =>
  import("@/features/invites/couple/EmailAllDialog").then((m) => ({ default: m.EmailAllDialog })),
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
  openSaveTheDate = false,
}: {
  snapshot: GuestsSnapshot;
  /** `guests/write` of the caller, read on the server by the page (the server decides anyway). */
  canWrite: boolean;
  /** `?vista` as the server saw it, so the first render already shows the right view (REV-39). */
  initialVista?: "lista" | "sala";
  /** `?scheda=save-the-date`: the Inviti tab opens with the sheet of the save the date. */
  openSaveTheDate?: boolean;
  rsvp?: RsvpProps;
  /** The Inviti tab; absent while the database has no invitation tables (the tab is not shown). */
  invites?: InvitesProps;
  partners: PartnerNames;
  menuActions?: readonly MenuAction[];
  emptyExtra?: React.ReactNode;
}) {
  const router = useRouter();
  const actions = useGuestActions();
  const filtersButton = useRef<HTMLButtonElement>(null);
  const presenceTitleRef = useRef<HTMLHeadingElement>(null);
  const [filters, setFiltersState] = useState<GuestFilters>(NO_FILTERS);
  useEarlyInput("guest-search", filters.query, (query) =>
    setFiltersState((current) => ({ ...current, query })),
  );
  const [list, setList] = useState<ListState>({ shown: {}, open: {} });
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [sheet, setSheet] = useState<Sheet_>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [busy, setBusy] = useState(false);

  const { guests, groups, tables } = snapshot;
  const live = useMemo(() => guests.filter((g) => !g.deletedAt), [guests]);
  // The box stays responsive while the (large) list catches up; the count is announced once.
  const deferredQuery = useDeferredValue(filters.query);
  const liveTables = useMemo(() => tables.filter((t) => !t.deletedAt), [tables]);
  const hasTables = liveTables.length > 0;
  // Without a live table there is no table filter at all, even if one was set before (AC16).
  const visible = useMemo(
    () => (!hasTables && filters.tableId !== null ? { ...filters, tableId: null } : filters),
    [filters, hasTables],
  );
  const effective = useMemo(() => ({ ...visible, query: deferredQuery }), [visible, deferredQuery]);
  const occupancies = useMemo(() => occupancyByTable(tables, live), [tables, live]);
  const overLine = overSummary(occupancies.values());
  const tableLabels = useMemo(
    () => (hasTables ? new Map(liveTables.map((t) => [t.id, tableLabel(t.name)])) : null),
    [hasTables, liveTables],
  );
  const [tab, setTab] = useState<"people" | "tables" | "invites">(
    openSaveTheDate && invites ? "invites" : "people",
  );
  // asked by the address, once: closing the sheet takes it out, and coming back to the tab does not open it again
  const [askedSaveTheDate, setAskedSaveTheDate] = useState(openSaveTheDate);
  function closeSaveTheDate() {
    setAskedSaveTheDate(false);
    if (new URLSearchParams(window.location.search).has("scheda")) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }
  const saveTheDateFor = useMemo(() => saveTheDatePeople(live, groups), [live, groups]);
  // `?vista=sala` opens Tavoli with the room (AC1); any other value is the list.
  const [vista, setVista] = useVista(initialVista);
  const shownTab = vista === "sala" ? "tables" : tab;
  const canWriteTables = canWrite;
  const [focusRequest, setFocusRequest] = useState<MoveRequest | null>(null);
  const [moveRequest, setMoveRequest] = useState<MoveRequest | null>(null);
  const moveCount = useRef(0);
  const touchTracker = useRef(createTouchTracker());
  const rsvpNow = useMemo(() => (rsvp ? new Date(rsvp.now) : null), [rsvp]);
  const model = useMemo(
    () => (rsvp && rsvpNow ? buildRsvpModel(live, groups, rsvp.snapshot, rsvpNow) : null),
    [rsvp, rsvpNow, live, groups],
  );
  // Riepilogo of the Inviti tab: one count per invitation; none while the RSVP schema is missing.
  const openLinks = useMemo(
    () => new Set(invites && invites.state !== "error" ? invites.state.openLinkIds : []),
    [invites],
  );
  const sentBook = invites && invites.state !== "error" ? invites.sent : undefined;
  // held here, above the tab: drafts and "Per chi" survive Persone and Tavoli (AC7)
  const invitesDraft = useInvitesDraft(
    invites && invites.state !== "error" ? invites.state : null,
    coupleNames(invites?.partnerA ?? null, invites?.partnerB ?? null, 1).length,
  );
  // AC12, AC16: the one mark of each recipient, from the last sends and the data of now.
  const marks = useMemo(
    () =>
      invites && invites.state !== "error" && sentBook && rsvp && rsvpNow && model
        ? inviteRows({
            recipients: model.recipients,
            snapshot: rsvp.snapshot,
            now: rsvpNow,
            guests: live,
            data: invites.state,
            latest: sentBook.latest,
          })
        : null,
    [invites, sentBook, rsvp, rsvpNow, model, live],
  );
  const isResend = useCallback(
    (recipient: Recipient) => marks?.get(recipientKey(recipient))?.mark.kind === "resend",
    [marks],
  );
  const inviteTotals = useMemo(
    () =>
      rsvp && model ? inviteCounts(model.recipients, rsvp.snapshot, openLinks, isResend) : null,
    [rsvp, model, openLinks, isResend],
  );
  // R-07: one index per person feeds the Presenze card, the dietary summary and the RSVP filters.
  const rsvpIndex = useMemo(
    () => (rsvp && rsvpNow && model ? buildRsvpIndex(rsvp.snapshot, model, rsvpNow, live) : null),
    [rsvp, rsvpNow, model, live],
  );
  // The filter "Link: Da rimandare" finds the mark "Da rimandare". Who had a link that stopped working has no link
  // to use, so is found with "Nessun link".
  const lookup = useMemo(() => {
    if (!rsvpIndex || !model) return null;
    const base = rsvpLookup(rsvpIndex);
    const resend = new Set(model.recipients.filter(isResend).flatMap((r) => r.memberIds));
    return {
      ...base,
      link: (id: string) => {
        if (resend.has(id)) return "resend" as const;
        const kind = base.link(id);
        return kind === "resend" ? ("none" as const) : kind;
      },
    };
  }, [rsvpIndex, model, isResend]);
  const counts = useMemo(
    () => (rsvpIndex ? presenceCounts(live, rsvpIndex) : null),
    [live, rsvpIndex],
  );
  const diet = useMemo(() => (rsvpIndex ? dietSummary(live, rsvpIndex) : null), [live, rsvpIndex]);
  const context = useMemo(
    () => ({ groups, tables, ...(lookup ? { rsvp: lookup } : {}) }),
    [groups, tables, lookup],
  );
  const filtered = useMemo(
    () => filterGuests(live, effective, context),
    [live, effective, context],
  );
  // "Senza tavolo" does not list who comes only to the party (the filter leaves them out, AC6): the
  // line says how many they are, among the people the other filters let through.
  const partyNoTable = useMemo(
    () =>
      effective.tableId === "none"
        ? filterGuests(
            live.filter((g) => g.partyOnly === true),
            { ...effective, tableId: null },
            context,
          ).length
        : 0,
    [live, effective, context],
  );
  // The queue's order and first names: built once while the queue is open, never per render.
  const queueOpen = sheet?.kind === "queue";
  const queue = useMemo(() => {
    if (!queueOpen || !model) return null;
    const byId = new Map(live.map((g) => [g.id, g.firstName]));
    return {
      recipients: queueOrder(model.recipients, live, groups),
      firstNamesOf: (recipient: Recipient) =>
        recipient.memberIds.map((id) => byId.get(id)).filter((n): n is string => n !== undefined),
    };
  }, [queueOpen, model, live, groups]);
  // What a send of the invitation needs (AC19); absent while the invitations are not there or did not load.
  const sendSource = useMemo<InviteSendSource | undefined>(
    () =>
      invites && invites.state !== "error"
        ? {
            data: invites.state,
            partnerA: invites.partnerA,
            partnerB: invites.partnerB,
            guests: live,
            archive: invites.archive !== false,
          }
        : undefined,
    [invites, live],
  );
  const filtering = hasActiveFilters(effective, rsvp !== undefined);
  // "Da rimandare" alone: the list stays by groups, because the mark, the reason and "Manda l'invito" are on the
  // recipient, and a group is one.
  const byRecipient =
    effective.link === "resend" &&
    !hasActiveFilters({ ...effective, link: null }, rsvp !== undefined);
  const total = useMemo(() => countGuests(live), [live]);
  const shownCounts = useMemo(() => countGuests(filtered), [filtered]);
  // The flat list (search or filters) is alphabetical like the groups, not in query order (DES-01).
  const flat = useMemo(() => filtered.toSorted(compareNames), [filtered]);
  const bySide = useMemo(() => countBySide(live), [live]);
  const sections = useMemo(
    () => buildSections(filtered, groups, !filtering),
    [filtered, groups, filtering],
  );
  const groupNames = useMemo(() => {
    const liveGroups = new Map(groups.filter((g) => !g.deletedAt).map((g) => [g.id, g.name]));
    const names = new Map<string, string>();
    for (const g of filtered) {
      const name = g.groupId ? liveGroups.get(g.groupId) : undefined;
      if (name) names.set(g.id, name);
    }
    return names;
  }, [filtered, groups]);
  const deletedCount =
    guests.filter((g) => g.deletedAt).length +
    groups.filter((g) => g.deletedAt).length +
    tables.filter((t) => t.deletedAt).length;
  const createAll =
    rsvp && rsvpNow && model ? createAllTargets(model.recipients, rsvp.snapshot, rsvpNow) : null;
  const queueExpired = createAll?.disabled ?? false;
  // R-07 PR2: the couple-side writes need `guests/write` and a migrated schema (P12).
  const writesReady = rsvp?.snapshot.writesReady === true;
  const canWriteRsvp = Boolean(rsvp?.canWrite) && writesReady;
  const canSetDeadline = canWriteRsvp;
  const deadlineRow =
    rsvp && writesReady && rsvpNow
      ? deadlineRowText(rsvp.snapshot, todayInRome(rsvpNow), canSetDeadline)
      : null;
  const noticeCount = useMemo(
    () => (rsvp ? dateNoticeCount(rsvp.snapshot, live) : 0),
    [rsvp, live],
  );
  const spouseIds = useMemo(() => new Set(live.filter(isSpouse).map((g) => g.id)), [live]);
  const liveIds = useMemo(() => new Set(live.map((g) => g.id)), [live]);
  const selectedIds = [...selected].filter((id) => liveIds.has(id));
  // "Viene a" exists only on a database that has the column (m3); below it nothing of it shows (AC10).
  const partyReady = hasPartyColumn(snapshot.schemaLevel ?? "m2");
  const selectedGuests = live.filter((g) => selected.has(g.id));
  const shownParty = useMemo(() => countPeople(filtered).partyOnly, [filtered]);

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
    (guest: GuestView) => setSheet({ kind: "guest", guest, groupId: null }),
    [],
  );

  const onSend = useCallback((recipient: Recipient) => setSheet({ kind: "link", recipient }), []);
  const canSendInvites = rsvp?.canWrite === true;
  const onSendAll = useCallback(() => setSheet({ kind: "emailAll" }), []);
  const emails = useGuestEmails({
    rsvp,
    rsvpNow,
    recipients: model?.recipients,
    invites,
    live,
    onSendAll,
  });
  const { canEmail, last: lastEmails } = emails;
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
  /** From an email to the person it needs an address of. */
  const openGuest = (guestId: string) => {
    const guest = live.find((g) => g.id === guestId);
    if (guest) setSheet({ kind: "guest", guest, groupId: null });
  };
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

  // Old schema (no `splits` / `people_order` in `rsvp_status`): no "Scegli tu", "Dividi il gruppo" or
  // "Sposta i nomi", only the two ways of before.
  const splitReady = rsvp?.snapshot.splits !== undefined && rsvp.snapshot.peopleOrder !== undefined;
  const rsvpView: RsvpListView | undefined =
    rsvp && model
      ? {
          canWrite: rsvp.canWrite,
          guests: model.guests,
          groups: model.groups,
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
    // The bar (and its focus) disappears: send the focus to the menu that started the selection.
    queueMicrotask(() => document.getElementById(MENU_ID)?.focus());
  };

  const menu: MenuAction[] = [
    {
      label: selecting ? "Fine selezione" : "Seleziona",
      icon: <CheckSquare aria-hidden />,
      onSelect: () => (selecting ? stopSelecting() : setSelecting(true)),
    },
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
    const entry = guest ? model?.guests.get(guest.id) : undefined;
    if (!guest || !rsvp || !entry) return undefined;
    const group = guest.groupId ? model?.groups.get(guest.groupId) : undefined;
    const groupName = groups.find((g) => g.id === guest.groupId)?.name;
    const open = (r: Recipient) => () => setSheet({ kind: "link", recipient: r });
    let invite: GuestSheetRsvp["invite"] = null;
    if (entry.link) {
      const mark = marks?.get(recipientKey(entry.link.recipient))?.mark;
      invite = {
        text:
          entry.link.state.kind === "resend"
            ? "Invito: il link personale non funziona più"
            : `Invito: link personale, ${(mark ? markText(mark) : linkStateText(entry.link.state)).toLowerCase()}`,
        onOpen: open(entry.link.recipient),
      };
    } else if (group?.recipient && groupName) {
      invite = {
        text: `Invito: risponde con il gruppo ${groupName}`,
        onOpen: open(group.recipient),
      };
    } else {
      // "Scegli tu": the invitation the person is in (the group's name is never in an invitation)
      const own = group?.invitations.find(
        (i) => i.recipient.kind === "split" && i.recipient.memberIds.includes(guest.id),
      );
      if (own)
        invite = {
          text: `Invito: risponde con ${own.recipient.name}`,
          onOpen: open(own.recipient),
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

  const namesTarget = sheet?.kind === "names" ? sheet.recipient : null;
  const namesRecipient = namesTarget
    ? model?.recipients.find((r) => r.kind === namesTarget.kind && r.id === namesTarget.id)
    : undefined;
  const namesPeople = new Map<string, OrderedPerson>(
    (namesRecipient ? live.filter((g) => namesRecipient.memberIds.includes(g.id)) : []).map((g) => [
      g.id,
      { id: g.id, label: g.firstName },
    ]),
  );
  const linkTarget =
    sheet?.kind === "link" || sheet?.kind === "invite" || sheet?.kind === "archive"
      ? sheet.recipient
      : null;
  const linkRecipient = linkTarget
    ? model?.recipients.find((r) => r.kind === linkTarget.kind && r.id === linkTarget.id)
    : undefined;
  const modeGroup = sheet?.kind === "mode" ? groups.find((g) => g.id === sheet.groupId) : undefined;

  // Props of the link sheet and of the mode dialog (the state is computed once, here).
  const linkSheet =
    rsvp && rsvpNow && linkRecipient
      ? (() => {
          const { snapshot } = rsvp;
          const state =
            marks?.get(recipientKey(linkRecipient))?.state ??
            linkState(linkRecipient, snapshot, rsvpNow);
          return {
            recipient: linkRecipient,
            link: linkOf(linkRecipient, snapshot.links),
            hadLink: hadLink(linkRecipient, snapshot.links),
            state,
            expiresOn: snapshot.expiresOn,
            dateChosen: snapshot.expiresOn !== null,
            // in the order of the names of the invitation
            firstNames: linkRecipient.memberIds.flatMap((id) => {
              const person = live.find((g) => g.id === id);
              return person ? [person.firstName] : [];
            }),
            couple: rsvp.couple,
            resendNames: state.kind === "resend" ? resendNames(state.guestIds, live) : [],
            canWrite: rsvp.canWrite,
            // The day answers close (null: no deadline, or already closed).
            closed: snapshot.deadlineClosed === true,
            now: rsvpNow,
            deadline: snapshot.deadlineClosed ? null : (effectiveDeadline(snapshot)?.on ?? null),
          };
        })()
      : null;
  const linkRow = linkRecipient ? marks?.get(recipientKey(linkRecipient)) : undefined;
  // "Manda l'invito" needs a link that works: if it stopped meanwhile, the sheet of the link says so. Without marks (that
  // one read failed on a refresh) the state of the link decides: a sheet at work must not go away.
  const linkWorks = linkSheet?.state.kind === "shared" || linkSheet?.state.kind === "to_share";
  const inviteLink =
    sheet?.kind === "invite" && (linkRow ? linkRow.sendable : linkWorks)
      ? (linkSheet?.link ?? null)
      : null;
  const archive =
    linkSheet && sentBook
      ? {
          guestIds: linkSheet.recipient.memberIds,
          sentAt: linkRow?.sent ? (linkSheet.link?.sharedAt ?? null) : null,
          open: Boolean(linkSheet.link?.working && linkSheet.link.inviteAt),
          senders: sentBook.senders,
          version: linkSheet.recipient.memberIds
            .map((id) => sentBook.latest.byGuest[id] ?? "")
            // an email that did not leave, or whose outcome came later, is news too
            .concat(
              linkSheet.recipient.memberIds.flatMap((id) => {
                const emailId = sentBook.latest.emails?.byGuest[id];
                const copy = sentBook.latest.emails?.copies.find((c) => c.id === emailId);
                return copy?.email ? [`${copy.id}:${copy.email.status}`] : [];
              }),
            )
            .join(),
        }
      : null;
  const offered = emails.offerFor(linkRecipient);
  /** "Manda per email" in "Manda l'invito", or why it is not there. */
  const emailOffer =
    offered && linkRecipient ? (
      <EmailOffer
        {...offered}
        onOpen={() => setSheet({ kind: "email", recipient: linkRecipient })}
        onOpenGuest={openGuest}
      />
    ) : null;
  const emailTarget = sheet?.kind === "email" ? sheet : null;
  const emailRecipient = emailTarget
    ? lastEmails?.recipients.find(
        (r) => r.kind === emailTarget.recipient.kind && r.id === emailTarget.recipient.id,
      )
    : undefined;
  const emailSplitId =
    emailRecipient?.kind === "group" ? emailRecipient.id : emailRecipient?.groupId;
  /** "Inviti mandati" at the bottom of "Manda l'invito", from the row and from the sheet of the link. */
  const archiveBlock = archive ? (
    <Suspense fallback={null}>
      <SentInvites {...archive} disclosure />
    </Suspense>
  ) : null;
  const splitGroupId =
    linkRecipient?.kind === "group" ? linkRecipient.id : (linkRecipient?.groupId ?? null);
  /** "Dividi il gruppo" over 12 names: the division takes the place of the sheet. */
  const splitProps =
    splitReady && canSendInvites && splitGroupId
      ? { onSplitGroup: () => setSheet({ kind: "split", groupId: splitGroupId }) }
      : {};
  // "Come rispondono" and "Dividi il gruppo": the numbers of the confirmation come from the same
  // rule as the database (`modeChangeImpact`), computed on what is on screen.
  const splitGroup =
    sheet?.kind === "split" ? groups.find((g) => g.id === sheet.groupId) : undefined;
  const divisionGroup = modeGroup ?? splitGroup;
  const divisionPeople = useMemo(() => {
    if (!divisionGroup || !rsvp) return [];
    const rank = new Map((rsvp.snapshot.peopleOrder ?? []).map((id, i) => [id, i]));
    return guestsBesidesSpouses(live)
      .filter((g) => g.groupId === divisionGroup.id)
      .toSorted((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity));
  }, [divisionGroup, rsvp, live]);
  const modeDialog =
    rsvp && modeGroup
      ? {
          groupId: modeGroup.id,
          groupName: modeGroup.name,
          version: modeGroup.version,
          mode: modeGroup.rsvpMode ?? ("together" as const),
          impactOf: (to: "together" | "separate") =>
            modeChangeImpact({ groupId: modeGroup.id, to }, live, groups, rsvp.snapshot),
          onChooseSplit: () => setSheet({ kind: "split", groupId: modeGroup.id }),
        }
      : null;
  const splitSheet =
    rsvp && splitGroup
      ? {
          groupId: splitGroup.id,
          groupName: splitGroup.name,
          version: splitGroup.version,
          people: divisionPeople,
          division: divisionOf(
            splitGroup.id,
            divisionPeople.map((g) => g.id),
            rsvp.snapshot,
          ),
          links: rsvp.snapshot.links,
          impactOf: (splits: SplitItem[]) =>
            modeChangeDetail(
              { groupId: splitGroup.id, to: "custom", splits },
              live,
              groups,
              rsvp.snapshot,
            ),
        }
      : null;

  const closeSheet = (open: boolean) => {
    if (!open) setSheet(null);
  };
  const stale = () => router.refresh();

  function changeTab(next: string) {
    if (next === "people" || next === "tables" || (next === "invites" && invites)) {
      if (next !== "people" && selecting) stopSelecting();
      if (next === "people" && vista === "sala") setVista("lista", "replace");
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
    // After the sheet's own focus return (it runs first), only if the table is still there.
    setTimeout(() => {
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

  return (
    <div className="flex flex-col gap-4 pb-4" data-testid="guests-screen">
      {/* from 1024 px title and sections share one row: the header and the tabs give their children to this box */}
      <div className="lg:not-print:flex-row lg:not-print:flex-wrap lg:not-print:items-center flex flex-col gap-4 [&>header>h1]:lg:order-1 [&>header>h1]:lg:flex-none [&>header>h1+*]:lg:ml-auto [&>header>h1~*]:lg:order-3">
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
          shownTab === "people" && !selecting ? (
            <AddButton label="Aggiungi" onClick={() => setSheet({ kind: "add" })} />
          ) : null
        }
        className="lg:not-print:contents mb-0 md:mb-0 print:hidden"
      />

      <Tabs value={shownTab} onValueChange={changeTab} className="lg:not-print:contents">
        <TabsList aria-label="Sezioni" className="h-14 w-full md:w-fit lg:order-2 lg:h-12 lg:p-0.5 print:hidden">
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
        </TabsList>
        <TabsContent value="people" className="flex flex-col gap-4 lg:order-4 lg:w-full">
          {isEmptyList(live) ? (
            <EmptyState
              icon={<UsersRound className="size-8" />}
              title="Ancora nessun invitato"
              description="Aggiungili uno alla volta."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    type="button"
                    onClick={() => setSheet({ kind: "guest", guest: null, groupId: null })}
                  >
                    Aggiungi invitato
                  </Button>
                  {emptyExtra}
                </div>
              }
            />
          ) : (
            <>
              <Summary
                total={total}
                shown={shownCounts}
                bySide={bySide}
                partners={partners}
                partyOnly={shownParty}
                extra={
                  overLine ? (
                    <p className="text-destructive flex items-center gap-1.5 text-base font-semibold">
                      <TriangleAlert aria-hidden className="size-4 shrink-0" />
                      {overLine}
                    </p>
                  ) : null
                }
              />
              {counts && rsvp ? (
                <PresenceCard
                  counts={counts}
                  hasLinks={rsvp.snapshot.links.some((l) => l.revokedAt === null)}
                  presence={visible.presence}
                  onPresenceChange={(presence) => setFilters({ ...filters, presence })}
                  {...(rsvp.canWrite ? { onSendLinks: () => setSheet({ kind: "queue" }) } : {})}
                  {...(deadlineRow ? { deadline: deadlineRow } : {})}
                  titleRef={presenceTitleRef}
                  {...(canSetDeadline ? { onDeadline: () => setSheet({ kind: "deadline" }) } : {})}
                />
              ) : null}
              {rsvp ? (
                <DateNotice
                  count={noticeCount}
                  chosenAt={rsvp.snapshot.dateChosenAt ?? null}
                  canWrite={canWriteRsvp}
                  onFocusTarget={() => presenceTitleRef.current?.focus()}
                />
              ) : null}
              {diet ? (
                <DietSummary
                  summary={diet}
                  onShowInList={() => setFilters({ ...filters, withDiet: true })}
                  inList={filters.withDiet}
                />
              ) : null}
              {rsvp && !rsvp.canWrite ? (
                <p className="text-muted-foreground text-base">Serve il permesso di modifica.</p>
              ) : null}
              <div className="flex items-center gap-2">
                <div role="search" className="min-w-0 flex-1">
                  <Label htmlFor="guest-search" className="sr-only">
                    Cerca per nome
                  </Label>
                  <Input
                    id="guest-search"
                    type="search"
                    placeholder="Cerca"
                    autoComplete="off"
                    value={filters.query}
                    onChange={(event) => setFilters({ ...filters, query: event.target.value })}
                  />
                </div>
                <FiltersSheet
                  filters={visible}
                  onChange={setFilters}
                  groups={groups}
                  tables={liveTables}
                  partners={partners}
                  matchCount={filtered.length}
                  rsvp={rsvp !== undefined}
                  triggerRef={filtersButton}
                  partyReady={partyReady}
                />
                <ActionMenu id={MENU_ID} title="Altro" triggerLabel="Altro" actions={menu} />
              </div>
              <FilterChips
                filters={visible}
                groups={groups}
                tables={liveTables}
                partners={partners}
                onChange={setFilters}
                returnFocus={filtersButton}
              />

              {partyNoTable > 0 ? (
                <p className="text-muted-foreground text-base" data-testid="party-no-table">
                  {partyNoTable === 1
                    ? "1 persona solo al party non ha tavolo."
                    : `${partyNoTable} persone solo al party non hanno tavolo.`}
                </p>
              ) : null}
              {filtered.length === 0 && visible.party === "party" && partyCount(live) === 0 ? (
                <EmptyState
                  title="Nessuno viene solo al party."
                  action={
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setFilters({ ...filters, party: "all" })}
                    >
                      Togli il filtro
                    </Button>
                  }
                />
              ) : filtered.length === 0 ? (
                <EmptyState
                  title="Nessun invitato con questi filtri"
                  action={
                    <Button type="button" variant="outline" onClick={() => setFilters(NO_FILTERS)}>
                      Azzera filtri
                    </Button>
                  }
                />
              ) : (
                <InviteListContext value={inviteList}>
                  {filtering && !byRecipient ? (
                    <FlatList
                      guests={flat}
                      groupNames={groupNames}
                      state={list}
                      partners={partners}
                      handlers={handlers}
                    />
                  ) : (
                    <GroupedList
                      sections={sections}
                      collapsed={live.length > COLLAPSE_ABOVE && !byRecipient}
                      state={list}
                      partners={partners}
                      handlers={handlers}
                    />
                  )}
                </InviteListContext>
              )}
            </>
          )}
        </TabsContent>
        <TabsContent value="tables" className="lg:order-4 lg:w-full">
          <div className="flex flex-col gap-4">
            <VistaSwitch vista={vista} onChange={changeVista} />
            {vista === "sala" ? (
              <RoomView
                tables={tables}
                guests={live}
                canWrite={canWriteTables}
                ready={hasSpouseColumns(snapshot.schemaLevel ?? "m2")}
                onOpen={(table) => setSheet({ kind: "table", table })}
                onCreate={() => setSheet({ kind: "table", table: null, fromRoom: true })}
                focusRequest={focusRequest}
                onFocusHandled={() => setFocusRequest(null)}
                moveRequest={moveRequest}
                onMoveHandled={() => setMoveRequest(null)}
              />
            ) : (
              <TablesTab
                tables={tables}
                occupancies={occupancies}
                readOnly={!canWriteTables}
                onCreate={() => setSheet({ kind: "table", table: null })}
                onOpen={(table) => setSheet({ kind: "table", table })}
              />
            )}
          </div>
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
                  queue={
                    !rsvp?.canWrite || !createAll
                      ? null
                      : queueExpired
                        ? "expired"
                        : {
                            onOpen: () => {
                              changeTab("people");
                              setSheet({ kind: "queue" });
                            },
                          }
                  }
                  partnerA={invites.partnerA}
                  partnerB={invites.partnerB}
                  recipients={model?.recipients ?? []}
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

      {shownTab !== "people" ? null : selecting ? (
        <SelectionBar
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
      ) : null}

      {sheet?.kind === "add" ? (
        <Sheet open onOpenChange={closeSheet}>
          <PanelContent aria-describedby="add-hint">
            <SheetHeader>
              <SheetTitle>Aggiungi</SheetTitle>
              <SheetDescription id="add-hint">Una persona o un gruppo intero.</SheetDescription>
            </SheetHeader>
            <Button
              type="button"
              variant="outline"
              className="justify-start"
              onClick={() => setSheet({ kind: "guest", guest: null, groupId: null })}
            >
              <UserPlus aria-hidden />
              Una persona
            </Button>
            <Button
              type="button"
              variant="outline"
              className="justify-start"
              onClick={() => setSheet({ kind: "family" })}
            >
              <UsersRound aria-hidden />
              Un gruppo
            </Button>
          </PanelContent>
        </Sheet>
      ) : null}
      {sheet?.kind === "guest" ? (
        <GuestSheet
          key={sheet.guest?.id ?? `new-${sheet.groupId ?? ""}`}
          open
          onOpenChange={closeSheet}
          guest={sheet.guest}
          groupId={sheet.groupId}
          groups={groups}
          tables={liveTables}
          guests={live}
          partners={partners}
          rsvp={guestSheetRsvp(sheet.guest)}
          canWrite={canWrite}
          partyReady={partyReady}
          onStale={stale}
          onDelete={(guest) => {
            setSheet(null);
            void actions.remove(
              { kind: "guest", id: guest.id, version: guest.version },
              fullName(guest),
            );
          }}
        />
      ) : null}
      {sheet?.kind === "family" ? (
        <FamilySheet
          open
          onOpenChange={closeSheet}
          partners={partners}
          partyReady={partyReady && canWrite}
        />
      ) : null}
      {sheet?.kind === "rename" ? (
        <RenameGroupSheet
          key={sheet.group.id}
          group={sheet.group}
          onOpenChange={closeSheet}
          onStale={stale}
        />
      ) : null}
      {sheet?.kind === "table" ? (
        <TableSheet
          key={sheet.table?.id ?? "new-table"}
          table={sheet.table}
          occupancy={sheet.table ? (occupancies.get(sheet.table.id) ?? null) : null}
          tables={tables}
          members={sheet.table ? live.filter((g) => g.tableId === sheet.table?.id) : []}
          guests={live}
          groups={groups}
          actions={actions}
          onClose={() => {
            // The panel gives the focus back to the table that opened it (the map redraws, so by id).
            const id = sheet.table?.id;
            setSheet(null);
            if (id) refocusTable(id);
          }}
          onDelete={askDeleteTable}
          onStale={stale}
          readOnly={!canWriteTables}
          {...(sheet.fromRoom
            ? {
                placeOnCreate: true,
                onCreated: (id: string) => {
                  moveCount.current += 1;
                  setFocusRequest({ id, n: moveCount.current });
                },
              }
            : {})}
          witnesses={
            sheet.table ? (
              <WitnessesSwitch
                table={sheet.table}
                guests={live}
                canEdit={canWriteTables}
                onStale={stale}
              />
            ) : undefined
          }
          {...(canWriteTables && hasSpouseColumns(snapshot.schemaLevel ?? "m2")
            ? { onMove: (table: TableView) => startMove(table.id) }
            : {})}
          onTableSaved={(id) => {
            sayTouching(touchTracker.current.saved(id));
          }}
        />
      ) : null}
      {linkSheet && inviteLink ? (
        <Suspense fallback={null}>
          <SendInviteSheet
            key={inviteLink.id}
            linkId={inviteLink.id}
            firstNames={linkSheet.firstNames}
            deadline={linkSheet.deadline}
            now={linkSheet.now}
            canWrite={linkSheet.canWrite}
            {...splitProps}
            onOpenChange={closeSheet}
            returnLabels={[sendLabel(linkSheet.recipient.name), "Altro"]}
            archive={archiveBlock}
            email={emailOffer}
          />
        </Suspense>
      ) : linkSheet && archive && sheet?.kind === "archive" ? (
        <Suspense fallback={null}>
          <SentInvitesSheet
            key={linkSheet.recipient.id}
            {...archive}
            firstNames={linkSheet.firstNames}
            returnLabels={[archiveLabel(linkSheet.recipient.name), "Altro"]}
            onOpenChange={closeSheet}
          />
        </Suspense>
      ) : linkSheet ? (
        <LinkSheet
          key={linkSheet.recipient.id}
          {...linkSheet}
          {...(sendSource ? { invite: sendSource } : {})}
          {...splitProps}
          archive={archiveBlock}
          {...(splitReady ? { onMoveNames: () => onNames(linkSheet.recipient) } : {})}
          onOpenChange={closeSheet}
        />
      ) : null}
      {emailTarget && emailRecipient && lastEmails ? (
        <Suspense fallback={null}>
          <EmailSheet
            key={`${emailRecipient.id}:${emailTarget.guestId ?? ""}`}
            firstNames={emailRecipient.memberIds.flatMap(
              (id) => live.find((g) => g.id === id)?.firstName ?? [],
            )}
            {...recipientEmails(emailRecipient, lastEmails.context)}
            guestId={emailTarget.guestId}
            latest={lastEmails.context.latest}
            placeKnown={lastEmails.context.data.place !== null}
            {...(splitReady && emailSplitId
              ? { onSplitGroup: () => setSheet({ kind: "split", groupId: emailSplitId }) }
              : {})}
            onOpenGuest={openGuest}
            onOpenChange={closeSheet}
            returnLabels={[
              emailLabel(emailRecipient.name),
              sendLabel(emailRecipient.name),
              "Altro",
            ]}
          />
        </Suspense>
      ) : null}
      {sheet?.kind === "emailAll" && lastEmails ? (
        <Suspense fallback={null}>
          <EmailAllDialog
            recipients={lastEmails.recipients}
            context={lastEmails.context}
            onOpenChange={closeSheet}
            returnLabels={[]}
          />
        </Suspense>
      ) : null}
      {rsvp?.canWrite && splitReady && namesRecipient ? (
        <NameOrderSheet
          key={namesRecipient.id}
          title={namesRecipient.name}
          ids={namesRecipient.memberIds}
          people={namesPeople}
          returnFocusLabels={[
            `Azioni del gruppo ${groups.find((g) => g.id === namesRecipient.groupId)?.name ?? ""}`,
            `Invia il link di ${namesRecipient.name}`,
            "Altro",
          ]}
          onOpenChange={closeSheet}
        />
      ) : null}
      {rsvp && canWriteRsvp && sheet?.kind === "markPresence" ? (
        <MarkPresenceDialog
          ids={selectedIds}
          spouseIds={spouseIds}
          responses={rsvp.snapshot.responses}
          onOpenChange={closeSheet}
          onDone={stopSelecting}
        />
      ) : null}
      {rsvp && rsvpNow && canSetDeadline && sheet?.kind === "deadline" ? (
        <DeadlineSheet
          responsesUntil={rsvp.snapshot.responsesUntil ?? null}
          version={rsvp.snapshot.deadlineVersion ?? 0}
          weddingDate={rsvp.snapshot.weddingDate ?? null}
          expiresOn={rsvp.snapshot.expiresOn}
          today={todayInRome(rsvpNow)}
          returnFocusLabels={[...(deadlineRow ? [deadlineRowLabel(deadlineRow)] : []), "Altro"]}
          onOpenChange={closeSheet}
        />
      ) : null}
      {rsvp && queue ? (
        <QueueSheet
          recipients={queue.recipients}
          snapshot={rsvp.snapshot}
          dateChosen={rsvp.snapshot.expiresOn !== null}
          couple={rsvp.couple}
          firstNamesOf={queue.firstNamesOf}
          {...(sendSource ? { invite: sendSource } : {})}
          {...(rsvpNow ? { now: rsvpNow } : {})}
          {...(splitReady && canSendInvites
            ? {
                onSplitGroup: (recipient: Recipient) => {
                  const groupId = recipient.kind === "group" ? recipient.id : recipient.groupId;
                  if (groupId) setSheet({ kind: "split", groupId });
                },
              }
            : {})}
          onOpenChange={closeSheet}
        />
      ) : null}
      {modeDialog && modeGroup ? (
        <GroupModeDialog
          key={modeGroup.id}
          {...modeDialog}
          splitReady={splitReady}
          onOpenChange={closeSheet}
        />
      ) : null}
      {splitSheet && splitGroup ? (
        <SplitGroupSheet key={splitGroup.id} {...splitSheet} onOpenChange={closeSheet} />
      ) : null}
      {rsvp && createAll && sheet?.kind === "createAll" ? (
        <CreateAllDialog
          recipients={createAll.recipients}
          skippedSpouses={
            new Set(
              createAll.recipients.flatMap((r) => r.memberIds.filter((id) => spouseIds.has(id))),
            ).size
          }
          dateChosen={rsvp.snapshot.expiresOn !== null}
          onOpenChange={closeSheet}
        />
      ) : null}
      <RecentlyDeleted
        open={sheet?.kind === "deleted"}
        onOpenChange={closeSheet}
        guests={guests}
        groups={groups}
        tables={tables}
        busy={busy}
        onRestore={(item) => void run(() => actions.restore(item))}
        onPurge={(item) => void run(() => actions.purge(item))}
        onEmpty={(scope) => void run(() => actions.empty(scope))}
      />
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}
