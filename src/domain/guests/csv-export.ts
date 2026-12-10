import { toCsv } from "../export/csv";
import { DIET_OPTIONS } from "./diet";
import { normalizeText } from "./normalize";
import { guestsBesidesSpouses } from "./spouses";
import type { Guest, GuestCategory, GuestGroup } from "./types";

/**
 * CSV of the guests (AC21): the SAME columns, in the same order, that the import reads, so an
 * exported file can be imported back and gives the same data. Text cells go through `toCsv`
 * (`;`, BOM, CRLF, formulas neutralised with a leading `'`, which the import removes again).
 */
export const GUEST_CSV_COLUMNS = [
  "nome",
  "cognome",
  "tipo",
  "lato",
  "gruppo",
  "telefono",
  "email",
  "note",
  "invito",
] as const;

/** Words of the `invito` column (AC8): `tutto` (also empty on import) or `party` (party only). */
export const INVITO_ALL_WORD = "tutto";
export const INVITO_PARTY_WORD = "party";

/**
 * Optional columns after the nine (AC12): present only when RSVP data is given (P10). The import
 * reads and IGNORES them (the answers are changed from the app, not from a file).
 */
export const RSVP_CSV_COLUMNS = ["presenza", "preferenze alimentari"] as const;

/** Menu / Opzioni sentences (AC12, PO-2): what the file holds, or why it has no answers. */
export const RSVP_INCLUDED = "Include presenze e preferenze alimentari: custodiscilo con cura.";
export const RSVP_UNAVAILABLE = "Presenze non disponibili ora: il file avrà solo l'anagrafica.";

/** One guest's answer, as `guestsToCsv` needs it. Health data: never log it. */
export interface GuestRsvp {
  status: "yes" | "no";
  diet: readonly string[];
  dietNote: string | null;
}

const DIET_LABEL = new Map<string, string>(DIET_OPTIONS.map((o) => [o.value, o.label]));
const PRESENCE_WORD: Readonly<Record<GuestRsvp["status"], string>> = { yes: "sì", no: "no" };

/** "presenza" cell: sì / no / empty (= pending). */
function presenceCell(rsvp: GuestRsvp | undefined): string {
  return rsvp ? PRESENCE_WORD[rsvp.status] : "";
}

/**
 * "preferenze alimentari" cell: the labels separated by commas, then the free note after "; ".
 * Only for a "yes" (a "no" has none). The text goes through `toCsv` like any note (quotes,
 * line breaks, formula guard at the start of the cell).
 */
function dietCell(rsvp: GuestRsvp | undefined): string | null {
  if (!rsvp || rsvp.status !== "yes") return null;
  const labels = rsvp.diet.map((value) => DIET_LABEL.get(value) ?? value).join(", ");
  const note = rsvp.dietNote?.trim() ?? "";
  const text = [labels, note].filter((part) => part !== "").join("; ");
  return text === "" ? null : text;
}

/** Words of the `tipo` column (import accepts these, case-insensitive; empty = adult). */
export const CATEGORY_WORDS: Record<GuestCategory, string> = {
  adult: "adulto",
  child: "bambino",
  infant: "neonato",
};

/** Word of the `lato` column for "both" (import also accepts it in any case). */
export const SIDE_BOTH_WORD = "entrambi";

/** First names of the two partners as the app shows them; `null` = not set. */
export interface PartnerNames {
  a: string | null;
  b: string | null;
}

/** Words that already mean something in the `lato` column: a partner called like this is ambiguous. */
const RESERVED_SIDE_WORDS: ReadonlySet<string> = new Set(["a", "b", "both", SIDE_BOTH_WORD]);

/**
 * The partner names usable in the `lato` column. A name is usable only if it exists, differs from
 * the other partner's (accents and case ignored) and is not a reserved word. Otherwise that side is
 * written as its letter, so the round trip stays exact (plan: "lettera se il nome è ambiguo").
 */
export function usableSideNames(partners: PartnerNames): { a: string | null; b: string | null } {
  const a = normalizeText(partners.a);
  const b = normalizeText(partners.b);
  const clear = (key: string) => key !== "" && !RESERVED_SIDE_WORDS.has(key);
  const same = a === b;
  return {
    a: clear(a) && !same ? (partners.a ?? "").trim() : null,
    b: clear(b) && !same ? (partners.b ?? "").trim() : null,
  };
}

/**
 * All LIVE guests except the spouses, whatever filters the screen has, never the deleted ones. A guest in a deleted
 * group is written without a group ("Senza gruppo"). Order is the order given.
 * With `rsvp` (guest id to answer) two columns follow; without it the file stays at 9 columns.
 */
export function guestsToCsv(
  guests: readonly Guest[],
  groups: readonly GuestGroup[],
  partners: PartnerNames,
  rsvp?: ReadonlyMap<string, GuestRsvp>,
): string {
  const liveGroups = new Map(groups.filter((g) => !g.deletedAt).map((g) => [g.id, g.name]));
  const names = usableSideNames(partners);
  const side = (guest: Guest): string => {
    if (guest.side === "both") return SIDE_BOTH_WORD;
    if (guest.side === "A") return names.a ?? "A";
    if (guest.side === "B") return names.b ?? "B";
    return "";
  };
  // The spouses are not in the file (AC14, AC17): they exist from the start and are not "invited".
  const rows = guestsBesidesSpouses(guests).map((guest) => [
    guest.firstName,
    guest.lastName,
    CATEGORY_WORDS[guest.category],
    side(guest),
    guest.groupId ? (liveGroups.get(guest.groupId) ?? null) : null,
    guest.phone,
    guest.email,
    guest.notes,
    guest.partyOnly === true ? INVITO_PARTY_WORD : INVITO_ALL_WORD,
    ...(rsvp ? [presenceCell(rsvp.get(guest.id)), dietCell(rsvp.get(guest.id))] : []),
  ]);
  return toCsv(rsvp ? [...GUEST_CSV_COLUMNS, ...RSVP_CSV_COLUMNS] : GUEST_CSV_COLUMNS, rows);
}
