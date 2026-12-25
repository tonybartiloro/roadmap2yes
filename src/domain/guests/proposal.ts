/**
 * "Proponi i posti" (FEAT-2026-038, R-23): a proposal for the people without a table, at the
 * tables that already exist. Pure and deterministic: no clock, no random, no `localeCompare`, and
 * the order the data arrive in never changes the answer (AC9). Nothing is written here.
 */
import { normalizeText } from "./normalize";
import { seatable } from "./party";
import { liveTableOf, occupancy } from "./seating";
import type { Guest, GuestGroup, GuestTable } from "./types";

export type ProposalPresence = "yes" | "no" | "pending";

export type LeftOutReason = "no_room" | "too_big" | "few_adults" | "no_adult" | "witness";

export interface SeatProposal {
  /** Only tables that receive someone; people of a group one after the other (BR10). */
  tables: { tableId: string; people: string[] }[];
  /** Groups whose proposed people go to more than one table. */
  divided: { groupId: string; tableIds: string[] }[];
  /** Groups with mates already seated at tables where nobody of the proposal goes. */
  apart: { groupId: string; tableIds: string[] }[];
  leftOut: { ids: string[]; groupId: string | null; reason: LeftOutReason }[];
  unused: { full: string[]; noCapacity: string[] };
}

export interface ProposalInput {
  guests: readonly Guest[];
  groups: readonly GuestGroup[];
  tables: readonly GuestTable[];
  presenceOf: (id: string) => ProposalPresence;
}

export const EMPTY_PROPOSAL: SeatProposal = {
  tables: [],
  divided: [],
  apart: [],
  leftOut: [],
  unused: { full: [], noCapacity: [] },
};

type Side = "A" | "B";

/** A table that can receive people, as one run sees it. */
interface Slot {
  id: string;
  /** Position by name: the last tie break. */
  order: number;
  free: number;
  occupied: number;
  sides: Set<Side>;
  /** Groups with an adult at this table: the only ones whose children may come alone. */
  adultsOf: Set<string>;
  people: string[];
}

/** The people who must stay together: the ones to seat of a group, or one person on their own. */
interface Unit {
  groupId: string | null;
  people: Guest[];
  name: string;
  side: Side | null;
  /** Tables where mates of the group already sit. */
  mates: ReadonlySet<string>;
}

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** "Tavolo 2" before "Tavolo 10", without depending on the locale of the browser. */
const nameKey = (name: string): string =>
  normalizeText(name).replace(/\d+/g, (digits) => digits.padStart(6, "0"));

const lastNameKey = (g: Guest): string => normalizeText(g.lastName);
const personName = (g: Guest): string => `${lastNameKey(g)} ${normalizeText(g.firstName)}`;
const RANK = { adult: 0, child: 1, infant: 2 } as const;

/** Families next to each other, parents before their children. */
const comparePeople = (a: Guest, b: Guest): number =>
  compareText(lastNameKey(a), lastNameKey(b)) ||
  RANK[a.category] - RANK[b.category] ||
  compareText(normalizeText(a.firstName), normalizeText(b.firstName)) ||
  compareText(a.id, b.id);

const isAdult = (g: Guest): boolean => g.category === "adult";

const sideOf = (g: Guest): Side | null => (g.side === "A" || g.side === "B" ? g.side : null);

/** The side of a unit: only when everyone with a side has the same one. */
function unitSide(people: readonly Guest[]): Side | null {
  const sides = new Set(people.map(sideOf).filter((s) => s !== null));
  return sides.size === 1 ? [...sides][0]! : null;
}

function addTo(slot: Slot, people: readonly Guest[], groupId: string | null) {
  for (const g of people) {
    slot.people.push(g.id);
    const side = sideOf(g);
    if (side) slot.sides.add(side);
    if (groupId && isAdult(g)) slot.adultsOf.add(groupId);
  }
  slot.free -= people.length;
  slot.occupied += people.length;
}

/** Lower is better: with the mates, then the same side, then (groups) an empty table. */
function preference(unit: Unit, slot: Slot, useSides: boolean): number {
  if (unit.mates.has(slot.id)) return 0;
  const sameSide =
    useSides &&
    unit.side !== null &&
    slot.sides.has(unit.side) &&
    !slot.sides.has(unit.side === "A" ? "B" : "A");
  if (sameSide) return 1;
  const empty = slot.occupied === 0;
  // Someone on their own takes an empty table last (BR5); a group takes it first.
  if (unit.groupId === null) return empty ? 3 : 2;
  return empty ? 2 : 3;
}

/** Cuts a unit into bundles that must not be separated. */
type Bundles = Guest[][];

/** One bundle per last name; children of a name without adults join the smallest family with one. */
function byLastName(people: readonly Guest[]): Bundles {
  const clusters = new Map<string, Guest[]>();
  for (const g of people) {
    // Without a last name there is no family to keep: each person counts alone.
    const key = lastNameKey(g) || `\u0000${g.id}`;
    const cluster = clusters.get(key);
    if (cluster) cluster.push(g);
    else clusters.set(key, [g]);
  }
  const all = [...clusters.values()];
  const withAdult = all.filter((c) => c.some(isAdult)).sort(compareBundles);
  if (withAdult.length === 0) return all;
  const children = all.filter((c) => !c.some(isAdult)).flat();
  // One child at a time to the smallest family with an adult, so no family grows too big.
  for (const child of children.sort(comparePeople)) {
    const target = withAdult.reduce((best, c) => (c.length < best.length ? c : best));
    target.push(child);
  }
  return withAdult;
}

/** Each cluster broken into single adults, its children shared among them. */
function byAdult(clusters: Bundles): Bundles {
  return clusters.flatMap((cluster) => {
    const bundles = cluster.filter(isAdult).map((adult) => [adult]);
    if (bundles.length === 0) return [cluster];
    cluster.filter((g) => !isAdult(g)).forEach((g, i) => bundles[i % bundles.length]!.push(g));
    return bundles;
  });
}

const compareBundles = (a: Guest[], b: Guest[]): number =>
  b.length - a.length || comparePeople(a[0]!, b[0]!);

/** Largest bundle first, to the table with the smallest part so far; `null` if one fits nowhere. */
function spread(bundles: Bundles, slots: readonly Slot[]): Guest[][] | null {
  const parts: Guest[][] = slots.map(() => []);
  for (const bundle of [...bundles].sort(compareBundles)) {
    let best = -1;
    slots.forEach((slot, i) => {
      const room = slot.free - parts[i]!.length;
      if (room < bundle.length) return;
      if (
        best < 0 ||
        parts[i]!.length < parts[best]!.length ||
        (parts[i]!.length === parts[best]!.length && room > slots[best]!.free - parts[best]!.length)
      )
        best = i;
    });
    if (best < 0) return null;
    parts[best]!.push(...bundle);
  }
  return parts;
}

/**
 * A group larger than the largest table: the fewest tables that hold it, starting from the most
 * free, with one more if needed. A part of one person only when nothing else works (BR8).
 */
function divide(unit: Unit, slots: readonly Slot[], useSides: boolean): boolean {
  const open = slots
    .filter((s) => s.free > 0)
    .sort(
      (a, b) =>
        b.free - a.free ||
        preference(unit, a, useSides) - preference(unit, b, useSides) ||
        a.order - b.order,
    );
  let fewest = 0;
  for (let room = 0; fewest < open.length && room < unit.people.length; fewest += 1)
    room += open[fewest]!.free;
  const clusters = byLastName(unit.people);
  type Plan = { parts: Guest[][]; slots: Slot[] };
  let fallback: Plan | null = null;
  let chosen: Plan | null = null;
  for (const count of [fewest, fewest + 1]) {
    if (count > open.length) break;
    for (const bundles of [clusters, byAdult(clusters)]) {
      const used = open.slice(0, count);
      const parts = spread(bundles, used);
      if (!parts) continue;
      const candidate = { parts, slots: used };
      if (parts.every((part) => part.length !== 1)) {
        chosen = candidate;
        break;
      }
      fallback ??= candidate;
    }
    if (chosen) break;
  }
  const result = chosen ?? fallback;
  if (!result) return false;
  result.parts.forEach((part, i) => {
    if (part.length > 0) addTo(result.slots[i]!, part.sort(comparePeople), unit.groupId);
  });
  return true;
}

function run(
  units: readonly Unit[],
  base: readonly Slot[],
  largest: number,
  /** Groups with a coming adult already at a table, full ones and the couple's included. */
  seatedAdults: ReadonlySet<string>,
  useSides: boolean,
): { slots: Slot[]; leftOut: SeatProposal["leftOut"]; missing: number } {
  const slots = base.map((s) => ({
    ...s,
    sides: new Set(s.sides),
    adultsOf: new Set(s.adultsOf),
    people: [] as string[],
  }));
  const leftOut: SeatProposal["leftOut"] = [];
  let missing = 0;
  const leave = (unit: Unit, reason: LeftOutReason) => {
    leftOut.push({ ids: unit.people.map((g) => g.id), groupId: unit.groupId, reason });
    missing += unit.people.length;
  };
  for (const unit of units) {
    const size = unit.people.length;
    // Children without an adult of their group only join one who is already at a table (BR6).
    const alone = !unit.people.some(isAdult);
    const allowed = alone
      ? slots.filter((s) => unit.groupId !== null && s.adultsOf.has(unit.groupId))
      : slots;
    if (alone && allowed.length === 0) {
      // their adult may sit where nobody else can go: then what is missing is the seat, not the adult
      const adultThere = unit.groupId !== null && seatedAdults.has(unit.groupId);
      leave(unit, adultThere ? "no_room" : "no_adult");
      continue;
    }
    const fitting = allowed.filter((s) => s.free >= size);
    if (fitting.length > 0) {
      const best = fitting.reduce((a, b) => {
        const order =
          preference(unit, a, useSides) - preference(unit, b, useSides) ||
          a.free - b.free ||
          a.order - b.order;
        return order <= 0 ? a : b;
      });
      addTo(best, unit.people, unit.groupId);
    } else if (!alone && unit.groupId !== null && largest > 0 && size > largest) {
      // one adult and their share of the children may already be more than any table holds
      const seats = slots.reduce((n, s) => n + s.free, 0);
      if (seats >= size && byAdult(byLastName(unit.people)).some((b) => b.length > largest))
        leave(unit, "few_adults");
      else if (!divide(unit, slots, useSides)) leave(unit, "too_big");
    } else {
      leave(unit, "no_room");
    }
  }
  return { slots, leftOut, missing };
}

export function proposeSeats({ guests, groups, tables, presenceOf }: ProposalInput): SeatProposal {
  const live = tables
    .filter((t) => !t.deletedAt)
    .sort((a, b) => compareText(nameKey(a.name), nameKey(b.name)) || compareText(a.id, b.id));
  const everyone = [...guests].sort(comparePeople);
  const witnessesAway = live.some((t) => t.spouses === true && t.seatWitnesses === true);
  const liveGroups = new Map(groups.filter((g) => !g.deletedAt).map((g) => [g.id, g]));

  const full: string[] = [];
  const noCapacity: string[] = [];
  const slots: Slot[] = [];
  let largest = 0;
  for (const [order, table] of live.entries()) {
    // Who sits with the couple is their choice alone (D4).
    if (table.spouses) continue;
    if (table.capacity === null) {
      noCapacity.push(table.id);
      continue;
    }
    largest = Math.max(largest, table.capacity);
    const free = table.capacity - occupancy(table, guests).seated;
    if (free <= 0) {
      full.push(table.id);
      continue;
    }
    const there = everyone.filter((g) => !g.deletedAt && g.tableId === table.id);
    // who said no keeps the seat but is not there to look after a child
    const adults = there.filter((g) => isAdult(g) && presenceOf(g.id) !== "no");
    slots.push({
      id: table.id,
      order,
      free,
      occupied: there.length,
      sides: new Set(there.map(sideOf).filter((s) => s !== null)),
      adultsOf: new Set(adults.flatMap((g) => (g.groupId ? [g.groupId] : []))),
      people: [],
    });
  }

  const mates = new Map<string, Set<string>>();
  const toSeat: Guest[] = [];
  const witnesses: Guest[] = [];
  for (const g of everyone) {
    if (g.deletedAt) continue;
    const table = liveTableOf(g, live);
    if (table) {
      if (g.groupId) mates.set(g.groupId, (mates.get(g.groupId) ?? new Set()).add(table.id));
    } else if (seatable(g) && presenceOf(g.id) !== "no") {
      (witnessesAway && g.witness === true ? witnesses : toSeat).push(g);
    }
  }

  const seatedAdults = new Set(
    everyone.flatMap((g) =>
      !g.deletedAt &&
      !g.partyOnly &&
      g.groupId &&
      isAdult(g) &&
      presenceOf(g.id) !== "no" &&
      liveTableOf(g, live)
        ? [g.groupId]
        : [],
    ),
  );

  const byGroup = new Map<string, Guest[]>();
  const units: Unit[] = [];
  const unit = (groupId: string | null, people: Guest[], name: string): Unit => ({
    groupId,
    people,
    name: normalizeText(name),
    side: unitSide(people),
    mates: (groupId && mates.get(groupId)) || new Set(),
  });
  for (const g of toSeat) {
    if (g.groupId && liveGroups.has(g.groupId)) {
      const members = byGroup.get(g.groupId);
      if (members) members.push(g);
      else byGroup.set(g.groupId, [g]);
    } else {
      units.push(unit(null, [g], personName(g)));
    }
  }
  for (const [groupId, members] of byGroup)
    units.push(unit(groupId, members, liveGroups.get(groupId)!.name));
  // Groups with mates already seated, then the larger ones, then people on their own.
  units.sort(
    (a, b) =>
      Number(a.groupId === null) - Number(b.groupId === null) ||
      Number(b.mates.size > 0) - Number(a.mates.size > 0) ||
      b.people.length - a.people.length ||
      compareText(a.name, b.name) ||
      compareText(a.people[0]!.id, b.people[0]!.id),
  );

  const sided = run(units, slots, largest, seatedAdults, true);
  const plain = run(units, slots, largest, seatedAdults, false);
  const best = plain.missing < sided.missing ? plain : sided;

  const used = best.slots.filter((s) => s.people.length > 0);
  const groupOf = new Map(toSeat.map((g) => [g.id, g.groupId]));
  const tablesOfGroup = new Map<string, string[]>();
  for (const slot of used) {
    for (const id of slot.people) {
      const groupId = groupOf.get(id);
      if (!groupId || !liveGroups.has(groupId)) continue;
      const list = tablesOfGroup.get(groupId) ?? [];
      if (!list.includes(slot.id)) tablesOfGroup.set(groupId, [...list, slot.id]);
    }
  }
  const divided: SeatProposal["divided"] = [];
  const apart: SeatProposal["apart"] = [];
  for (const [groupId, tableIds] of tablesOfGroup) {
    if (tableIds.length > 1) divided.push({ groupId, tableIds });
    const elsewhere = live
      .filter((t) => mates.get(groupId)?.has(t.id) && !tableIds.includes(t.id))
      .map((t) => t.id);
    if (elsewhere.length > 0) apart.push({ groupId, tableIds: elsewhere });
  }

  return {
    tables: used.map((s) => ({ tableId: s.id, people: s.people })),
    divided,
    apart,
    leftOut: [
      ...best.leftOut,
      ...witnesses.map((g) => ({
        ids: [g.id],
        groupId: g.groupId,
        reason: "witness" as const,
      })),
    ],
    unused: { full, noCapacity },
  };
}

/**
 * The proposed children who, with these ticks, would sit without an adult of their group: they are
 * not written (BR6 holds for a partial acceptance too).
 */
export function heldBack(
  proposal: SeatProposal,
  off: ReadonlySet<string>,
  guests: readonly Guest[],
  presenceOf: (id: string) => ProposalPresence,
): Set<string> {
  const byId = new Map(guests.map((g) => [g.id, g]));
  const held = new Set<string>();
  for (const { tableId, people } of proposal.tables) {
    const adults = new Set(
      guests.flatMap((g) => {
        const comes = people.includes(g.id)
          ? !off.has(g.id)
          : g.tableId === tableId && !g.deletedAt && !g.partyOnly && presenceOf(g.id) !== "no";
        return comes && isAdult(g) && g.groupId ? [g.groupId] : [];
      }),
    );
    for (const id of people) {
      const g = byId.get(id)!;
      if (!isAdult(g) && !(g.groupId && adults.has(g.groupId))) held.add(id);
    }
  }
  return held;
}

/** What "Fai sedere" writes: the people still ticked, in seating order. */
export function proposalItems(
  proposal: SeatProposal,
  off: ReadonlySet<string>,
): { id: string; table_id: string }[] {
  return proposal.tables.flatMap((t) =>
    t.people.filter((id) => !off.has(id)).map((id) => ({ id, table_id: t.tableId })),
  );
}

/** People left out only for lack of seats: how many more are needed. */
export function seatsMissing(proposal: SeatProposal): number {
  return proposal.leftOut.reduce(
    (n, l) => (l.reason === "no_room" || l.reason === "too_big" ? n + l.ids.length : n),
    0,
  );
}
