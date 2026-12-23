import type { GuestCategory } from "@/domain/guests";

/**
 * Names on an invitation (BR1): first names of every person of THAT invitation, never the group name.
 * ONE order everywhere (REV2-4): the one the server gives (`people_order`: the couple's moves first, then
 * adults, children, infants for people never moved). A person carries it as `position` (their index in
 * `people_order`); when every person has one that order is the truth, even with a child first. Without
 * positions (a sample family, an old database) it is adults, children, infants, each band as given.
 */

export type InvitePerson = Readonly<{
  firstName: string;
  category: GuestCategory;
  /** Index in `rsvp_status.people_order`; absent = the order is not known. */
  position?: number | null;
}>;

const BAND_RANK: Readonly<Record<GuestCategory, number>> = { adult: 0, child: 1, infant: 2 };

/** Spaces collapsed, edges trimmed, NFC so "Zoe\u0308" and "Zoë" are the same name. */
export function cleanName(raw: string): string {
  return raw.normalize("NFC").replace(/\s+/g, " ").trim();
}

/** The one rule of the order of names; stable, does not mutate the input. */
export function orderPeople<T extends InvitePerson>(people: readonly T[]): T[] {
  const known = people.every((p) => typeof p.position === "number");
  return people
    .map((person, index) => ({ person, index }))
    .sort((a, b) =>
      known
        ? a.person.position! - b.person.position! || a.index - b.index
        : BAND_RANK[a.person.category] - BAND_RANK[b.person.category] || a.index - b.index,
    )
    .map(({ person }) => person);
}

/** Cleaned, non-empty first names in invitation order. */
export function inviteNames(people: readonly InvitePerson[]): string[] {
  return orderPeople(people)
    .map((person) => cleanName(person.firstName))
    .filter((name) => name !== "");
}

/** "Marta", "Marta e Luca", "Marta, Luca, Sofia, Leo e Nina". */
export function joinNames(names: readonly string[]): string {
  if (names.length === 0) return "";
  if (names.length === 1) return names[0]!;
  return `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]!}`;
}

/** Which partner comes first; `1` is the first partner of the wedding, `2` the second. */
export type FirstPartner = 1 | 2;

/**
 * The couple in the chosen order. A partner without a name is left out: with one name the list has one
 * entry; with none there is no invitation (BR4).
 */
export function coupleNames(
  partner1: string | null | undefined,
  partner2: string | null | undefined,
  first: FirstPartner = 1,
): string[] {
  const ordered = first === 2 ? [partner2, partner1] : [partner1, partner2];
  return ordered.map((name) => cleanName(name ?? "")).filter((name) => name !== "");
}

/** "J&T": the initials on the seal. */
export function coupleMark(couple: readonly string[]): string {
  return couple.flatMap((name) => (name === "" ? [] : [[...name][0]!])).join("&");
}

/** "ti" for one person, "vi" for more (BR2). */
export function viWord(personCount: number): "ti" | "vi" {
  return personCount === 1 ? "ti" : "vi";
}
