import { guestsBesidesSpouses } from "@/domain/guests";
import type { GroupView, GuestView, RsvpMode } from "@/features/guests/data";
import { linkOf, recipientsOf, type RsvpSnapshot, type RsvpSplit } from "./view";

/**
 * Pure rules of dividing a group into invitations (AC17, BR15, ADR-0011): who is in which invitation,
 * which personal link a new invitation keeps, and the two numbers of the confirmation before a
 * change ("{n} link già mandati smettono di funzionare e ne servono {m} nuovi"). No I/O, no clock.
 */

/** One invitation as `rsvp_set_split` takes it: `id` null = new. */
export interface SplitItem {
  id: string | null;
  originGuestId: string | null;
  guestIds: string[];
}

export interface GroupDivision {
  /** The invitations that exist, in order, live people only. */
  invitations: RsvpSplit[];
  /** Live people of the group in no invitation ("a sé", or new: "non è ancora in un invito"). */
  alone: string[];
}

/** The division of one group as the snapshot has it; `memberIds` = its live people. */
export function divisionOf(
  groupId: string,
  memberIds: readonly string[],
  snapshot: Pick<RsvpSnapshot, "splits" | "peopleOrder">,
): GroupDivision {
  const live = new Set(memberIds);
  const placed = new Set<string>();
  const invitations: RsvpSplit[] = [];
  for (const split of snapshot.splits ?? []) {
    if (split.groupId !== groupId) continue;
    const guestIds = split.guestIds.filter((id) => live.has(id));
    if (guestIds.length === 0) continue;
    guestIds.forEach((id) => placed.add(id));
    invitations.push({ ...split, guestIds });
  }
  const rank = new Map((snapshot.peopleOrder ?? []).map((id, i) => [id, i]));
  const alone = memberIds
    .filter((id) => !placed.has(id))
    .sort((a, b) => (rank.get(a) ?? Infinity) - (rank.get(b) ?? Infinity));
  return { invitations, alone };
}

/**
 * The `origin_guest_id` of a NEW invitation (id null, two or more people): the first person, in the
 * invitation order, who is on their own now and has a link of their own that is not revoked. That
 * link goes on serving the invitation, so it is not switched off (BR15). `null` = needs a new link.
 */
export function originFor(
  guestIds: readonly string[],
  division: GroupDivision,
  snapshot: Pick<RsvpSnapshot, "links">,
): string | null {
  const alone = new Set(division.alone);
  const withLink = new Set(
    snapshot.links.filter((l) => l.revokedAt === null && l.guestId !== null).map((l) => l.guestId),
  );
  return guestIds.find((id) => alone.has(id) && withLink.has(id)) ?? null;
}

export interface ModeChange {
  groupId: string;
  to: RsvpMode;
  /** Only with `custom`: the division being saved; absent/null = the stored one stays. */
  splits?: readonly SplitItem[] | null;
}

export interface ModeImpact {
  /** Links already sent (shared, working) that stop working. */
  stop: number;
  /** Links the group needs afterwards that do not exist yet (not counting revoked ones). */
  needed: number;
}

/** What `rsvp_set_split` will do to the saved division, as the snapshot after the call will say. */
function proposedSplits(
  change: ModeChange,
  memberIds: ReadonlySet<string>,
  stored: ReadonlyMap<string, RsvpSplit>,
): RsvpSplit[] {
  return (change.splits ?? []).flatMap((item, i) => {
    // a new invitation of one person is "a sé"; one that already exists stays even with one person
    if (item.id === null && item.guestIds.length < 2) return [];
    const guestIds = item.guestIds.filter((id) => memberIds.has(id));
    // A personal link follows its person (SEC2-2): an invitation that exists keeps the person whose
    // link it uses while that person is in it; moved out to another place of the group, it needs a link
    // of its own. A person only in the trash (not live in the group) does not count as moved: the
    // database keeps her link working for the others.
    const kept = item.id === null ? undefined : stored.get(item.id)?.originGuestId;
    const keeps =
      kept !== undefined && kept !== null && (guestIds.includes(kept) || !memberIds.has(kept));
    return [
      {
        id: item.id ?? `new:${i}`,
        groupId: change.groupId,
        originGuestId: item.id === null ? item.originGuestId : keeps ? kept : null,
        guestIds,
      },
    ];
  });
}

/**
 * The numbers of the confirmation of a change of mode or division (design §3.4): which links already
 * sent stop working and how many the group needs. Same rule as `rsvp_cover` (compared in the tests):
 * a link works while its recipient exists; going back to a mode finds its links again; an invitation
 * that keeps the personal link of its origin keeps it working.
 */
export function modeChangeImpact(
  change: ModeChange,
  guests: readonly GuestView[],
  groups: readonly GroupView[],
  snapshot: RsvpSnapshot,
): ModeImpact {
  const { stop, needed } = modeChangeDetail(change, guests, groups, snapshot);
  return { stop, needed };
}

/** `modeChangeImpact` plus `changed`: sent links that go on working but open fewer people. */
export function modeChangeDetail(
  change: ModeChange,
  guests: readonly GuestView[],
  groups: readonly GroupView[],
  snapshot: RsvpSnapshot,
): ModeImpact & { changed: number } {
  const members = new Set(
    guestsBesidesSpouses(guests)
      .filter((g) => g.groupId === change.groupId)
      .map((g) => g.id),
  );
  const own = (recipients: ReturnType<typeof recipientsOf>) =>
    recipients.filter((r) => r.memberIds.length > 0 && r.memberIds.every((id) => members.has(id)));
  const before = own(recipientsOf(guests, groups, snapshot));
  const keep = change.to === "custom" && change.splits !== undefined && change.splits !== null;
  const splits =
    change.to !== "custom"
      ? (snapshot.splits ?? [])
      : [
          ...(snapshot.splits ?? []).filter((s) => s.groupId !== change.groupId),
          ...(keep
            ? proposedSplits(
                change,
                members,
                new Map((snapshot.splits ?? []).map((s) => [s.id, s])),
              )
            : (snapshot.splits ?? []).filter((s) => s.groupId === change.groupId)),
        ];
  const after = own(
    recipientsOf(
      guests,
      groups.map((g) => (g.id === change.groupId ? { ...g, rsvpMode: change.to } : g)),
      { ...snapshot, splits },
    ),
  );
  // Who each link opens afterwards. A link already sent STOPS when it opens nobody any more (the
  // database's cover). One that goes on but no longer opens everyone it served (a person moved out of
  // its invitation) is `changed`: it works, yet the couple must know before saving. A link that opens
  // MORE people (somebody joined) goes on unchanged.
  const opens = new Map<string, Set<string>>();
  for (const r of after) {
    const link = linkOf(r, snapshot.links);
    if (link) opens.set(link.id, new Set(r.memberIds));
  }
  let stop = 0;
  let changed = 0;
  for (const r of before) {
    const link = linkOf(r, snapshot.links);
    if (link === null || !link.working || link.sharedAt === null) continue;
    const still = opens.get(link.id);
    if (!still) stop += 1;
    else if (!r.memberIds.every((id) => still.has(id))) changed += 1; // SEC2-8: it goes on, for fewer people
  }
  const needed = after.filter((r) => linkOf(r, snapshot.links) === null).length;
  return { stop, needed, changed };
}
