"use client";

import { lazy, Suspense, useMemo } from "react";
import { useRouter } from "next/navigation";
import { UserPlus, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { guestsBesidesSpouses } from "@/domain/guests";
import { EmailOffer } from "@/features/invites/couple/EmailOffer";
import { hadLink, recipientEmails } from "@/features/invites/couple/email-plan";
import { recipientKey } from "@/features/invites/couple/marks";
import { CreateAllDialog } from "@/features/rsvp/CreateAllDialog";
import { DeadlineSheet } from "@/features/rsvp/DeadlineSheet";
import {
  divisionOf,
  modeChangeDetail,
  modeChangeImpact,
  type SplitItem,
} from "@/features/rsvp/division";
import { GroupModeDialog } from "@/features/rsvp/GroupModeDialog";
import { LinkSheet } from "@/features/rsvp/LinkSheet";
import { MarkPresenceDialog } from "@/features/rsvp/MarkPresenceDialog";
import { NameOrderSheet, type OrderedPerson } from "@/features/rsvp/NameOrder";
import { deadlineRowLabel } from "@/features/rsvp/PresenceCard";
import { QueueSheet } from "@/features/rsvp/QueueSheet";
import { SplitGroupSheet } from "@/features/rsvp/SplitGroupSheet";
import {
  answersClosedText,
  effectiveDeadline,
  linkOf,
  linkState,
  resendNames,
  type Recipient,
} from "@/features/rsvp/view";
import { todayInRome } from "@/lib/dates/plain-date";
import { PanelContent } from "@/features/timeline/PanelContent";
import type { GuestView, TableView } from "./data";
import { FamilySheet } from "./FamilySheet";
import { GuestSheet, type GuestSheetRsvp } from "./GuestSheet";
import type { RsvpProps } from "./GuestsScreen";
import { archiveLabel, emailLabel, sendLabel } from "./InviteRowParts";
import { ConfirmDialog, RecentlyDeleted, type ConfirmRequest } from "./RecentlyDeleted";
import { RenameGroupSheet } from "./RenameGroupSheet";
import type { ScreenSheet } from "./screen-types";
import { TableSheet } from "./TableSheet";
import type { useGuestActions } from "./use-guest-actions";
import type { useGuestEmails } from "./use-guest-emails";
import type { GuestsModel } from "./use-guests-model";
import type { PartnerNames } from "./view";
import { WitnessesSwitch } from "./WitnessesSwitch";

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
/** Every sheet and confirmation of the screen; which one is open is the screen's state. */
export function GuestsSheets({
  model,
  sheet,
  openSheet,
  confirm,
  onConfirmClose,
  actions,
  partners,
  canWrite,
  rsvp,
  emails,
  guestSheetRsvp,
  selectedIds,
  onSelectionDone,
  busy,
  run,
  onStartMove,
  onDeleteTable,
  onDeleteGuest,
  onGuestAdded,
  onTableCreated,
  onTableSaved,
  onTableClosed,
}: {
  model: GuestsModel;
  sheet: ScreenSheet;
  openSheet: (sheet: ScreenSheet) => void;
  confirm: ConfirmRequest | null;
  onConfirmClose: () => void;
  actions: ReturnType<typeof useGuestActions>;
  partners: PartnerNames;
  canWrite: boolean;
  rsvp: RsvpProps | undefined;
  emails: ReturnType<typeof useGuestEmails>;
  guestSheetRsvp: (guest: GuestView | null) => GuestSheetRsvp | undefined;
  selectedIds: readonly string[];
  onSelectionDone: () => void;
  busy: boolean;
  run: <T>(work: () => Promise<T>) => Promise<T>;
  onStartMove: (id: string) => void;
  onDeleteTable: (table: TableView) => void;
  onDeleteGuest: (guest: GuestView) => void;
  onGuestAdded: (guestId: string) => void;
  /** A table created from the room. */
  onTableCreated: (id: string) => void;
  onTableSaved: (id: string) => void;
  /** The table sheet closed; `id` is null after "Crea tavolo". */
  onTableClosed: (id: string | null) => void;
}) {
  const router = useRouter();
  const {
    guests,
    groups,
    tables,
    live,
    liveTables,
    occupancies,
    rsvpNow,
    rsvpModel,
    sentBook,
    marks,
    queue,
    sendSource,
    createAll,
    deadlineRow,
    canWriteRsvp,
    canSetDeadline,
    spouseIds,
    partyReady,
    splitReady,
    roomReady,
  } = model;
  const canWriteTables = canWrite;
  const canSendInvites = rsvp?.canWrite === true;
  const { last: lastEmails } = emails;
  const onNames = (recipient: Recipient) =>
    openSheet({ kind: "names", recipient: { kind: recipient.kind, id: recipient.id } });
  /** From an email to the person it needs an address of. */
  const openGuest = (guestId: string) => {
    const guest = live.find((g) => g.id === guestId);
    if (guest) openSheet({ kind: "guest", guest, groupId: null });
  };

  const namesTarget = sheet?.kind === "names" ? sheet.recipient : null;
  const namesRecipient = namesTarget
    ? rsvpModel?.recipients.find((r) => r.kind === namesTarget.kind && r.id === namesTarget.id)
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
    ? rsvpModel?.recipients.find((r) => r.kind === linkTarget.kind && r.id === linkTarget.id)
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
            closedText: answersClosedText(snapshot),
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
        onOpen={() => openSheet({ kind: "email", recipient: linkRecipient })}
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
      ? { onSplitGroup: () => openSheet({ kind: "split", groupId: splitGroupId }) }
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
          onChooseSplit: () => openSheet({ kind: "split", groupId: modeGroup.id }),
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
    if (!open) openSheet(null);
  };
  const stale = () => router.refresh();

  return (
    <>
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
              onClick={() => openSheet({ kind: "guest", guest: null, groupId: null })}
            >
              <UserPlus aria-hidden />
              Una persona
            </Button>
            <Button
              type="button"
              variant="outline"
              className="justify-start"
              onClick={() => openSheet({ kind: "family" })}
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
          onDelete={onDeleteGuest}
          onAdded={onGuestAdded}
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
            onTableClosed(sheet.table?.id ?? null);
          }}
          onDelete={onDeleteTable}
          onStale={stale}
          readOnly={!canWriteTables}
          {...(sheet.fromRoom ? { placeOnCreate: true } : {})}
          onCreated={onTableCreated}
          {...(sheet.formOnly ? { formOnly: true } : {})}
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
          {...(canWriteTables && roomReady
            ? { onMove: (table: TableView) => onStartMove(table.id) }
            : {})}
          onTableSaved={onTableSaved}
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
              ? { onSplitGroup: () => openSheet({ kind: "split", groupId: emailSplitId }) }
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
          onDone={onSelectionDone}
        />
      ) : null}
      {rsvp && rsvpNow && canSetDeadline && sheet?.kind === "deadline" ? (
        <DeadlineSheet
          responsesUntil={rsvp.snapshot.responsesUntil ?? null}
          version={rsvp.snapshot.deadlineVersion ?? 0}
          weddingDate={rsvp.snapshot.weddingDate ?? null}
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
                  if (groupId) openSheet({ kind: "split", groupId });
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
        readOnly={!canWrite}
        onRestore={(item) => void run(() => actions.restore(item))}
        onPurge={(item) => void run(() => actions.purge(item))}
        onEmpty={(scope) => void run(() => actions.empty(scope))}
      />
      <ConfirmDialog request={confirm} onClose={() => onConfirmClose()} />
    </>
  );
}
