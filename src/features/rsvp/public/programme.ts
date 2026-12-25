/**
 * The programme of the day as a guest receives it (FEAT-2026-037), pure and client-safe. The database has
 * already filtered it for the link; here it is only rebuilt key by key, so nothing else can reach a page.
 */
import type { Person } from "./state";

export type PublicMoment = {
  /** "HH:MM". */
  starts: string;
  title: string;
  /** null = the location of the wedding, already at the top of the page. */
  place: string | null;
  note: string | null;
  /** For whom, only on a link that covers both kinds of guests and a moment that is not for all (BR2). */
  for: "wedding" | "party" | null;
};

export type PublicProgramme = { moments: PublicMoment[] };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function pickMoment(raw: unknown): PublicMoment | null {
  if (!isObj(raw)) return null;
  const { starts, title, place, note } = raw;
  const whom = raw["for"];
  if (typeof starts !== "string" || !TIME.test(starts)) return null;
  if (typeof title !== "string" || title === "") return null;
  if (place !== null && typeof place !== "string") return null;
  if (note !== null && typeof note !== "string") return null;
  if (whom !== null && whom !== "wedding" && whom !== "party") return null;
  return { starts, title, place, note, for: whom };
}

/** Anything odd, and an empty list, is `null`: no section. */
export function pickProgramme(raw: unknown): PublicProgramme | null {
  if (!isObj(raw) || !Array.isArray(raw["moments"])) return null;
  const moments = raw["moments"].map(pickMoment);
  if (moments.length === 0 || !moments.every((m): m is PublicMoment => m !== null)) return null;
  return { moments };
}

/** A programme is drawn only for who has said yes (AC6). */
export function someoneComes(people: readonly Person[]): boolean {
  return people.some((person) => person.status === "yes");
}

const LIST = new Intl.ListFormat("it-IT", { style: "long", type: "conjunction" });

/** "Per Marta e Luca": the people of the link who said yes and read this moment; null = no line. */
export function namesFor(moment: PublicMoment, people: readonly Person[]): string | null {
  if (moment.for === null) return null;
  const partyOnly = moment.for === "party";
  const names = people
    .filter((p) => p.status === "yes" && (p.party_only === true) === partyOnly)
    .map((p) => p.first_name);
  return names.length === 0 ? null : `Per ${LIST.format(names)}`;
}
