/**
 * "Foglio per il catering" (FEAT-2026-039): what the people who cook need to know, already counted and worded.
 * Pure: the screen, the print, the PDF and the copied text all show what comes out of here. The answers are the
 * index of "Presenze", so the numbers are the same. The private notes of the guests are not part of the input.
 * Dietary data is health data of third parties: it stays in memory, nothing here logs or stores it.
 */
import { isPartyOnly, isSpouse, seatCount, type Guest, type GuestTable } from "../guests";
import { DIET_OPTIONS } from "../guests/diet";

export type CateringGuest = Pick<
  Guest,
  | "id"
  | "firstName"
  | "lastName"
  | "category"
  | "tableId"
  | "seat"
  | "spouse"
  | "partyOnly"
  | "deletedAt"
>;
export type CateringTable = Pick<GuestTable, "id" | "name" | "capacity" | "spouses" | "deletedAt">;

/** The part of `RsvpIndex` that the sheet reads. */
export interface CateringAnswer {
  presence: "yes" | "no" | "pending";
  diet: readonly string[];
  dietNote: string | null;
}
export type CateringAnswers = ReadonlyMap<string, CateringAnswer>;

export interface CateringOptions {
  /** "Conta anche chi non ha risposto". */
  includePending: boolean;
  /** "Scrivi i nomi". */
  names: boolean;
}

export interface Counts {
  people: number;
  adults: number;
  children: number;
  infants: number;
}

/** "Vegetariano", how many, and where they sit (empty when there is nothing to say). */
export interface DietLine {
  label: string;
  count: number;
  who: string;
}

export interface SheetBlock extends Counts {
  key: string;
  title: string;
  /** Of `people`, how many have not answered yet. */
  waiting: number;
  /** Where the ones who have not answered sit; empty when there is nothing to say. */
  waitingWho: string;
  diets: DietLine[];
  /** "Allergie o altro", one per person: "noci (posto 4)". */
  notes: string[];
}

export interface CateringSheet {
  /** Everybody who sits at a table (the party-only people are not in it). */
  total: SheetBlock;
  /** The wedding-party table first, then by name ("Tavolo 2" before "Tavolo 10"); empty tables left out. */
  tables: SheetBlock[];
  unseated: SheetBlock | null;
  party: SheetBlock | null;
  /** The "Sì" and "In attesa" of "Presenze". */
  confirmed: number;
  pending: number;
  /** The "Sì" besides the couple: with none, nobody invited has confirmed yet. */
  confirmedGuests: number;
  /** People who said no and still have a place at a table (for the screen only, never on the sheet). */
  noWithSeat: number;
  /** People on the sheet with a diet or a note. */
  sensitive: number;
}

interface Person {
  guest: CateringGuest;
  name: string;
  /** A real seat of the table, `null` without one. */
  seat: number | null;
  waiting: boolean;
  diet: string[];
  note: string | null;
}

/** A written text stays on its line: it must not pass for a line of the sheet ("Tavolo 99: 50 persone"). */
const oneLine = (text: string): string => text.replace(/[\s\u0085]+/g, " ").trim();

const nameOf = (g: CateringGuest): string =>
  oneLine([g.firstName, g.lastName].filter(Boolean).join(" "));

/** "a", "a e b", "a, b e c". */
const joined = (words: readonly string[]): string =>
  words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} e ${words.at(-1)}`;

/** One row per combination, so that everybody is counted once: single diets first, in their order. */
function dietLines(
  people: readonly Person[],
  who: (group: readonly Person[]) => string,
): DietLine[] {
  const groups = new Map<string, { rank: number[]; people: Person[] }>();
  for (const p of people) {
    const rank = DIET_OPTIONS.flatMap((o, i) => (p.diet.includes(o.value) ? [i] : []));
    if (rank.length === 0) continue;
    const key = rank.join("+");
    const group = groups.get(key) ?? { rank, people: [] };
    group.people.push(p);
    groups.set(key, group);
  }
  return [...groups.values()]
    .sort(
      (a, b) =>
        a.rank.length - b.rank.length ||
        a.rank.join().localeCompare(b.rank.join(), "en", { numeric: true }),
    )
    .map((group) => {
      const words = group.rank.map((i, at) => {
        const label = DIET_OPTIONS[i]!.label;
        return at === 0 ? label : label.toLowerCase();
      });
      return { label: joined(words), count: group.people.length, who: who(group.people) };
    });
}

/** How a block says who: `table` has seats, the others do not. */
function wording(names: boolean, table: boolean) {
  const one = (p: Person): string => {
    const seat = table ? (p.seat === null ? "senza posto" : `posto ${p.seat}`) : "";
    return names ? [p.name, seat].filter(Boolean).join(", ") : seat;
  };
  const many = (group: readonly Person[]): string => {
    if (names) return group.map(one).join("; ");
    if (!table) return "";
    const seats = group.flatMap((p) => (p.seat === null ? [] : [`posto ${p.seat}`]));
    const without = group.length - seats.length;
    return [...seats, ...(without > 0 ? [`${without} senza posto`] : [])].join(", ");
  };
  return { one, many };
}

function block(
  key: string,
  title: string,
  people: readonly Person[],
  names: boolean,
  table: boolean,
): SheetBlock {
  const say = wording(names, table);
  const sorted = people.toSorted(
    (a, b) =>
      (a.seat ?? Number.MAX_SAFE_INTEGER) - (b.seat ?? Number.MAX_SAFE_INTEGER) ||
      a.name.localeCompare(b.name, "it"),
  );
  const waiting = sorted.filter((p) => p.waiting);
  const of = (category: CateringGuest["category"]) =>
    sorted.filter((p) => p.guest.category === category).length;
  return {
    key,
    title,
    people: sorted.length,
    adults: of("adult"),
    children: of("child"),
    infants: of("infant"),
    waiting: waiting.length,
    waitingWho: say.many(waiting),
    diets: dietLines(sorted, say.many),
    notes: sorted.flatMap((p) => {
      if (p.note === null) return [];
      const who = say.one(p);
      return [who ? `${p.note} (${who})` : p.note];
    }),
  };
}

export function cateringSheet(
  guests: readonly CateringGuest[],
  tables: readonly CateringTable[],
  answers: CateringAnswers,
  { includePending, names }: CateringOptions,
): CateringSheet {
  const live = guests.filter((g) => g.deletedAt === null);
  const liveTables = tables
    .filter((t) => t.deletedAt === null)
    .toSorted(
      (a, b) =>
        Number(b.spouses === true) - Number(a.spouses === true) ||
        a.name.localeCompare(b.name, "it", { numeric: true, sensitivity: "base" }),
    );
  const seats = new Map(
    liveTables.map((t) => [
      t.id,
      seatCount(
        t,
        live.filter((g) => g.tableId === t.id).map((g) => ({ id: g.id, seat: g.seat ?? null })),
      ),
    ]),
  );

  let confirmed = 0;
  let pending = 0;
  let confirmedGuests = 0;
  let noWithSeat = 0;
  const atTable: Person[] = [];
  const atParty: Person[] = [];
  for (const g of live) {
    const answer = answers.get(g.id);
    // As in "Presenze": a spouse is always "yes".
    const presence = answer?.presence ?? (isSpouse(g) ? "yes" : "pending");
    const count = seats.get(g.tableId ?? "");
    if (presence === "no") {
      if (count !== undefined) noWithSeat += 1;
      continue;
    }
    const waiting = presence === "pending";
    if (waiting) pending += 1;
    else {
      confirmed += 1;
      if (!isSpouse(g)) confirmedGuests += 1;
    }
    if (waiting && !includePending) continue;
    const seat = g.seat ?? null;
    const person: Person = {
      guest: g,
      name: nameOf(g),
      seat: count !== undefined && seat !== null && seat >= 1 && seat <= count ? seat : null,
      waiting,
      diet: waiting ? [] : [...(answer?.diet ?? [])],
      note: waiting ? null : oneLine(answer?.dietNote ?? "") || null,
    };
    (isPartyOnly(g) ? atParty : atTable).push(person);
  }

  const seated = liveTables.flatMap((t) => {
    const people = atTable.filter((p) => p.guest.tableId === t.id);
    return people.length === 0 ? [] : [block(t.id, oneLine(t.name), people, names, true)];
  });
  const unseated = atTable.filter((p) => !seats.has(p.guest.tableId ?? ""));
  const total = block("total", "Totale a tavola", atTable, false, false);
  // The total says how many, the tables say where.
  total.notes = [];
  return {
    total,
    tables: seated,
    unseated: unseated.length ? block("unseated", "Senza tavolo", unseated, names, false) : null,
    party: atParty.length ? block("party", "Solo al party", atParty, names, false) : null,
    confirmed,
    pending,
    confirmedGuests,
    noWithSeat,
    sensitive: [...atTable, ...atParty].filter((p) => p.diet.length > 0 || p.note !== null).length,
  };
}

export const SHEET_TITLE = "Foglio per il catering";
/** The total last, at the right edge, where the counts of the diets stand too. */
export const COLUMN_HEADS = ["Adulti", "Bambini", "Neonati", "Persone"] as const;
export const PARTY_NOTE = "Fuori dal totale a tavola";

export const countsOf = (b: Counts): readonly number[] => [
  b.adults,
  b.children,
  b.infants,
  b.people,
];

/** "In attesa: 2 (posto 3, posto 7)"; `null` with nobody waiting. */
export const waitingText = (b: SheetBlock): string | null =>
  b.waiting === 0 ? null : `In attesa: ${b.waiting}${b.waitingWho ? ` (${b.waitingWho})` : ""}`;

/** "Vegetariano: posto 2, posto 5". */
export const dietText = (d: DietLine): string => (d.who ? `${d.label}: ${d.who}` : d.label);

export const notesText = (b: SheetBlock): string | null =>
  b.notes.length === 0 ? null : `Allergie o altro: ${b.notes.join("; ")}`;

export interface SheetHead {
  title: string;
  /** Couple, date and place, the ones that are known. */
  lines: string[];
  updated: string;
  /** "Mancano 12 risposte"; `null` when everybody has answered. */
  missing: string | null;
}

export function sheetHead(input: {
  couple: string | null;
  date: string | null;
  place: string | null;
  updated: string;
  pending: number;
  includePending: boolean;
}): SheetHead {
  const { pending, includePending } = input;
  const one = pending === 1;
  const missing =
    pending === 0
      ? null
      : includePending
        ? one
          ? "1 persona non ha ancora risposto: è contata, in attesa"
          : `${pending} persone non hanno ancora risposto: sono contate, in attesa`
        : one
          ? "Manca 1 risposta"
          : `Mancano ${pending} risposte`;
  return {
    title: SHEET_TITLE,
    lines: [input.couple, input.date, input.place].filter((l): l is string => Boolean(l)),
    updated: `Aggiornato al ${input.updated}`,
    missing,
  };
}

const counted = (b: Counts): string => {
  const parts = [
    b.adults === 0 ? "" : `${b.adults} ${b.adults === 1 ? "adulto" : "adulti"}`,
    b.children === 0 ? "" : `${b.children} ${b.children === 1 ? "bambino" : "bambini"}`,
    b.infants === 0 ? "" : `${b.infants} ${b.infants === 1 ? "neonato" : "neonati"}`,
  ].filter(Boolean);
  const people = `${b.people} ${b.people === 1 ? "persona" : "persone"}`;
  return parts.length ? `${people} (${parts.join(", ")})` : people;
};

/** The same sheet as plain text, for "Copia il testo". */
export function cateringText(head: SheetHead, sheet: CateringSheet): string {
  const blockLines = (b: SheetBlock) => [
    `${b.title}: ${counted(b)}`,
    ...b.diets.map((d) => `  ${d.label}: ${d.count}${d.who ? ` (${d.who})` : ""}`),
    ...[notesText(b), waitingText(b)].flatMap((line) => (line ? [`  ${line}`] : [])),
  ];
  return [
    head.title,
    ...head.lines,
    head.updated,
    ...(head.missing ? [head.missing] : []),
    "",
    ...blockLines(sheet.total),
    ...[...sheet.tables, ...(sheet.unseated ? [sheet.unseated] : [])].flatMap((b) => [
      "",
      ...blockLines(b),
    ]),
    ...(sheet.party ? ["", PARTY_NOTE.toUpperCase(), ...blockLines(sheet.party)] : []),
  ].join("\n");
}
