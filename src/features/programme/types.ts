export type { ActionResult, VersionedResult } from "@/features/decisions/types";
export type { Db } from "@/features/guests/data";

/** Who reads a moment: everybody, only who is invited to everything, only who is invited to the party only. */
export type Audience = "all" | "wedding" | "party";

/** What the sheet sends for one moment. `place` and `note`: `null` = not written. */
export interface MomentInput {
  /** `HH:MM`. */
  starts: string;
  title: string;
  audience: Audience;
  place: string | null;
  note: string | null;
}

/** A live moment as the page holds it: what was written plus what update, delete and restore need. */
export interface Moment extends MomentInput {
  readonly id: string;
  readonly version: number;
}

/** Everything the page needs, plain JSON. */
export interface ProgrammeData {
  /** Live moments, already in the order the guests read them (after midnight last). */
  moments: Moment[];
  /** The switch "Mostra il programma agli invitati". */
  visible: boolean;
  canWrite: boolean;
  /** Somebody on the list is invited to the party only. */
  partyGuests: boolean;
  /** `YYYY-MM-DD` of the chosen date; `null` when none, only a period, or not readable. */
  day: string | null;
  /** The chosen location, "Nome, Comune"; `null` when none or not readable. */
  place: string | null;
  /** `HH:MM` of the invitations (Inviti → Ora), proposed while the programme is empty. */
  times: { ceremony: string | null; party: string | null };
}

/** `off` = the database has no programme yet (release in progress). */
export type ProgrammeLoad =
  | { status: "off" }
  | { status: "error" }
  | ({ status: "ready" } & ProgrammeData);

/** For the box in Inviti. `null` = no box; `count: null` = the read failed. */
export type ProgrammeSummary = {
  count: number | null;
  visible: boolean;
  canWrite: boolean;
} | null;
