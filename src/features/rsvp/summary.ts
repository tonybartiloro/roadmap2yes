import { isPartyOnly, isSpouse, type RsvpLookup, type SpouseAware } from "@/domain/guests";
import type { GuestView } from "@/features/guests/data";
import { DIET_OPTIONS } from "./constants";
import {
  fullName,
  linkState,
  responsesById,
  type LinkState,
  type Presence,
  type Recipient,
  type RsvpSnapshot,
} from "./view";

/**
 * Derived, pure data of the couple's tools (R-07 PR1): one index per person, the Presenze counts and
 * the dietary summary. Everything is computed on the whole non-deleted list (D3), never on the
 * filtered one. Dietary data is health data of third parties (BR2): it stays in memory, nothing here
 * logs or stores it.
 */

/** One person's RSVP, ready to look up. */
export interface RsvpIndexEntry {
  presence: Presence;
  /** Diet values, only for a "yes" (BR: preferences exist only with Sì). */
  diet: readonly string[];
  /** "Allergie o altro", trimmed; `null` when empty or not a "yes". */
  dietNote: string | null;
  /** Kind of the state of the link of the person's recipient (AC3). */
  link: LinkState["kind"];
}

export type RsvpIndex = ReadonlyMap<string, RsvpIndexEntry>;

/** `isSpouse` takes a weak type: this keeps a full guest assignable to it. */
const isSpouseGuest = (g: SpouseAware): boolean => isSpouse(g);
const spousesOf = <G extends SpouseAware>(guests: readonly G[]): G[] =>
  guests.filter((g) => g.deletedAt === null && isSpouseGuest(g));

/** A person with a preference: at least one diet value or a note (the filter uses the same rule). */
export const hasPreferences = (e: RsvpIndexEntry): boolean =>
  e.presence === "yes" && (e.diet.length > 0 || e.dietNote !== null);

/**
 * Index of the live people, O(n): presence and preferences from the responses, link state from the
 * recipient that covers them (a group's members share its state). `model.recipients` is what
 * `buildRsvpModel` returns; people no recipient covers (deleted ones) are not in the index.
 */
export function buildRsvpIndex(
  snapshot: RsvpSnapshot,
  model: { recipients: readonly Recipient[] },
  now: Date,
  guests: readonly (SpouseAware & { id: string })[],
): RsvpIndex {
  const responses = responsesById(snapshot.responses);
  const index = new Map<string, RsvpIndexEntry>();
  // The spouses are in no recipient (no link, AC17) but their answer is always "yes": presence and
  // preferences come from the saved response, the link is "none".
  for (const spouse of spousesOf(guests)) {
    const r = responses.get(spouse.id);
    const yes = !r || r.status === "yes";
    index.set(spouse.id, {
      presence: r?.status ?? "yes",
      diet: yes && r ? r.diet : [],
      dietNote: yes && r ? (r.dietNote ?? "").trim() || null : null,
      link: "none",
    });
  }
  for (const recipient of model.recipients) {
    const link = linkState(recipient, snapshot, now).kind;
    for (const id of recipient.memberIds) {
      const r = responses.get(id);
      const yes = r?.status === "yes";
      index.set(id, {
        presence: r?.status ?? "pending",
        diet: yes ? r.diet : [],
        dietNote: yes ? (r.dietNote ?? "").trim() || null : null,
        link,
      });
    }
  }
  return index;
}

/** The lookups the domain filters take (`GuestFilters` context `rsvp`). */
export function rsvpLookup(index: RsvpIndex): RsvpLookup {
  return {
    presence: (id) => index.get(id)?.presence ?? "pending",
    hasDiet: (id) => {
      const e = index.get(id);
      return e ? hasPreferences(e) : false;
    },
    link: (id) => index.get(id)?.link ?? "none",
  };
}

export interface PresenceCounts {
  yes: number;
  no: number;
  pending: number;
  yesAdults: number;
  yesChildren: number;
  yesInfants: number;
  /** Of the "yes", how many come only to the party (0 on an old schema). */
  yesParty: number;
  /** Seats: the "yes" of full guests, infants included (BR10); party-only people have none (BR4). */
  seats: number;
}

/** Sì / No / In attesa over `live` (Sì + No + In attesa = live people). */
export function presenceCounts(live: readonly GuestView[], index: RsvpIndex): PresenceCounts {
  const c: PresenceCounts = {
    yes: 0,
    no: 0,
    pending: 0,
    yesAdults: 0,
    yesChildren: 0,
    yesInfants: 0,
    yesParty: 0,
    seats: 0,
  };
  for (const g of live) {
    if (g.deletedAt !== null) continue;
    // A spouse is always "yes", even for an index built without them (AC17).
    const presence = index.get(g.id)?.presence ?? (isSpouseGuest(g) ? "yes" : "pending");
    if (presence === "yes") {
      c.yes += 1;
      if (g.category === "adult") c.yesAdults += 1;
      else if (g.category === "child") c.yesChildren += 1;
      else c.yesInfants += 1;
      if (isPartyOnly(g)) c.yesParty += 1;
    } else if (presence === "no") c.no += 1;
    else c.pending += 1;
  }
  // Infants take a seat like everyone (BR10); party-only people take none (BR4).
  c.seats = c.yes - c.yesParty;
  return c;
}

export interface DietSummary {
  /** People who said Sì, infants included. */
  yesCount: number;
  /** Of those, how many have at least one preference. */
  withPrefs: number;
  /** One row per diet value, in `DIET_OPTIONS` order (0 stays as a row); a person is in each of theirs. */
  byDiet: {
    value: string;
    label: string;
    names: string[];
    /** Parallel to `names`: that person comes only to the party. */
    party: boolean[];
    /** How many of `names` are party-only. */
    partyCount: number;
  }[];
  /** "Allergie o altro": name and text, in list order. */
  notes: { name: string; text: string; party?: boolean }[];
}

/** Dietary summary of the "yes" among `live` (the R-03 notes are not read: they stay apart). */
export function dietSummary(live: readonly GuestView[], index: RsvpIndex): DietSummary {
  const byDiet = DIET_OPTIONS.map((o) => ({
    value: o.value,
    label: o.label,
    names: [] as string[],
    party: [] as boolean[],
    partyCount: 0,
  }));
  const rows = new Map(byDiet.map((row) => [row.value as string, row]));
  const out: DietSummary = { yesCount: 0, withPrefs: 0, byDiet, notes: [] };
  for (const g of live) {
    const e = index.get(g.id);
    if (g.deletedAt !== null || e?.presence !== "yes") continue;
    out.yesCount += 1;
    if (!hasPreferences(e)) continue;
    out.withPrefs += 1;
    const name = fullName(g);
    const party = isPartyOnly(g);
    for (const value of new Set(e.diet)) {
      const row = rows.get(value);
      if (!row) continue;
      row.names.push(name);
      row.party.push(party);
      if (party) row.partyCount += 1;
    }
    if (e.dietNote !== null) out.notes.push({ name, text: e.dietNote, party });
  }
  return out;
}
