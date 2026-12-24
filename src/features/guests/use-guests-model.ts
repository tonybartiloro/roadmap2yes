"use client";

import { useCallback, useDeferredValue, useMemo } from "react";
import {
  countBySide,
  countGuests,
  countPeople,
  filterGuests,
  hasActiveFilters,
  isSpouse,
  occupancyByTable,
  overSummary,
  type GuestFilters,
} from "@/domain/guests";
import { saveTheDatePeople } from "@/domain/invites/save-the-date";
import { inviteRows, recipientKey } from "@/features/invites/couple/marks";
import { inviteCounts } from "@/features/invites/couple/summary";
import type { InviteSendSource } from "@/features/rsvp/invite-send";
import { deadlineRowText } from "@/features/rsvp/PresenceCard";
import { buildRsvpIndex, dietSummary, presenceCounts, rsvpLookup } from "@/features/rsvp/summary";
import { createAllTargets, dateNoticeCount, linkOf, type Recipient } from "@/features/rsvp/view";
import { todayInRome } from "@/lib/dates/plain-date";
import { hasPartyColumn, hasSpouseColumns } from "./data";
import type { GroupView, GuestView, GuestsSnapshot } from "./data";
import type { InvitesProps, RsvpProps } from "./GuestsScreen";
import { buildRsvpModel } from "./rsvp-model";
import { buildSections, compareNames, tableLabel } from "./view";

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

/** Everything the screen derives from the data, the filters and the invitations. No state of its own. */
export function useGuestsModel({
  snapshot,
  rsvp,
  invites,
  filters,
  queueOpen,
}: {
  snapshot: GuestsSnapshot;
  rsvp: RsvpProps | undefined;
  invites: InvitesProps | undefined;
  filters: GuestFilters;
  /** "Invia i link" is open: only then the queue is built. */
  queueOpen: boolean;
}) {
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
  const saveTheDateFor = useMemo(() => saveTheDatePeople(live, groups), [live, groups]);
  const rsvpNow = useMemo(() => (rsvp ? new Date(rsvp.now) : null), [rsvp]);
  const rsvpModel = useMemo(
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
  // AC12, AC16: the one mark of each recipient, from the last sends and the data of now.
  const marks = useMemo(
    () =>
      invites && invites.state !== "error" && sentBook && rsvp && rsvpNow && rsvpModel
        ? inviteRows({
            recipients: rsvpModel.recipients,
            snapshot: rsvp.snapshot,
            now: rsvpNow,
            guests: live,
            data: invites.state,
            latest: sentBook.latest,
          })
        : null,
    [invites, sentBook, rsvp, rsvpNow, rsvpModel, live],
  );
  const isResend = useCallback(
    (recipient: Recipient) => marks?.get(recipientKey(recipient))?.mark.kind === "resend",
    [marks],
  );
  const inviteTotals = useMemo(
    () =>
      rsvp && rsvpModel
        ? inviteCounts(rsvpModel.recipients, rsvp.snapshot, openLinks, isResend)
        : null,
    [rsvp, rsvpModel, openLinks, isResend],
  );
  // R-07: one index per person feeds the Presenze card, the dietary summary and the RSVP filters.
  const rsvpIndex = useMemo(
    () =>
      rsvp && rsvpNow && rsvpModel ? buildRsvpIndex(rsvp.snapshot, rsvpModel, rsvpNow, live) : null,
    [rsvp, rsvpNow, rsvpModel, live],
  );
  // The filter "Link: Da rimandare" finds the mark "Da rimandare". Who had a link that stopped working has no link
  // to use, so is found with "Nessun link".
  const canFilterToSend = Boolean(rsvp && invites && invites.state !== "error");
  const lookup = useMemo(() => {
    if (!rsvpIndex || !rsvpModel) return null;
    const base = rsvpLookup(rsvpIndex);
    const resend = new Set(rsvpModel.recipients.filter(isResend).flatMap((r) => r.memberIds));
    // the same invitations as "Da mandare" and "Da rimandare" of the Inviti tab
    const sending = canFilterToSend
      ? new Set(
          rsvpModel.recipients
            .filter((r) => {
              const link = linkOf(r, rsvp!.snapshot.links);
              return isResend(r) || !(link?.working && openLinks.has(link.id));
            })
            .flatMap((r) => r.memberIds),
        )
      : null;
    return {
      ...base,
      ...(sending ? { toSend: (id: string) => sending.has(id) } : {}),
      link: (id: string) => {
        if (resend.has(id)) return "resend" as const;
        const kind = base.link(id);
        return kind === "resend" ? ("none" as const) : kind;
      },
    };
  }, [rsvpIndex, rsvpModel, isResend, canFilterToSend, rsvp, openLinks]);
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
  const queue = useMemo(() => {
    if (!queueOpen || !rsvpModel) return null;
    const byId = new Map(live.map((g) => [g.id, g.firstName]));
    return {
      recipients: queueOrder(rsvpModel.recipients, live, groups),
      firstNamesOf: (recipient: Recipient) =>
        recipient.memberIds.map((id) => byId.get(id)).filter((n): n is string => n !== undefined),
    };
  }, [queueOpen, rsvpModel, live, groups]);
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
    rsvp && rsvpNow && rsvpModel
      ? createAllTargets(rsvpModel.recipients, rsvp.snapshot, rsvpNow)
      : null;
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
  // "Viene a" exists only on a database that has the column (m3); below it nothing of it shows (AC10).
  const partyReady = hasPartyColumn(snapshot.schemaLevel ?? "m2");
  const shownParty = useMemo(() => countPeople(filtered).partyOnly, [filtered]);
  // Old schema (no `splits` / `people_order` in `rsvp_status`): no "Scegli tu", "Dividi il gruppo" or
  // "Sposta i nomi", only the two ways of before.
  const splitReady = rsvp?.snapshot.splits !== undefined && rsvp.snapshot.peopleOrder !== undefined;
  const roomReady = hasSpouseColumns(snapshot.schemaLevel ?? "m2");

  return {
    guests,
    groups,
    tables,
    live,
    liveTables,
    hasTables,
    visible,
    effective,
    occupancies,
    overLine,
    tableLabels,
    saveTheDateFor,
    rsvpNow,
    rsvpModel,
    sentBook,
    marks,
    inviteTotals,
    counts,
    diet,
    filtered,
    partyNoTable,
    queue,
    sendSource,
    filtering,
    byRecipient,
    total,
    shownCounts,
    flat,
    bySide,
    sections,
    groupNames,
    deletedCount,
    createAll,
    queueExpired,
    writesReady,
    canWriteRsvp,
    canSetDeadline,
    deadlineRow,
    noticeCount,
    spouseIds,
    liveIds,
    partyReady,
    shownParty,
    splitReady,
    roomReady,
    canFilterToSend,
  };
}

export type GuestsModel = ReturnType<typeof useGuestsModel>;
