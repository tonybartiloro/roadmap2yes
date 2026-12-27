import type { DateOffset } from "@/lib/dates/plain-date";

/**
 * Rites, aligned with `weddings.rite` (plan §3): the enum values stored by the DB are exactly these.
 * `unknown` = "Non lo so ancora" (AC63, D36). "religioso" = cattolico con effetti civili (D14).
 */
export const RITES = ["civile", "religioso", "simbolico", "unknown"] as const;
export type Rite = (typeof RITES)[number];

/** Task categories: the 11 budget categories of AC34 plus the task-only `organizzazione`. */
export const MILESTONE_CATEGORIES = [
  "organizzazione",
  "location",
  "catering",
  "abiti",
  "foto-video",
  "musica",
  "fiori-allestimento",
  "fedi",
  "partecipazioni",
  "viaggio-nozze",
  "burocrazia-varie",
  "imprevisti",
] as const;
export type MilestoneCategory = (typeof MILESTONE_CATEGORIES)[number];

export interface Milestone {
  /** Stable kebab-case id, copied to `tasks.template_key`. */
  readonly key: string;
  /** Copied to `tasks.template_version`. */
  readonly version: number;
  readonly title: string;
  readonly advice: string;
  readonly category: MilestoneCategory;
  /** Before the reference date (negative = after); `null` = independent of the date. */
  readonly offset: DateOffset | null;
  readonly rites: readonly Rite[];
  /** Lower = more important. */
  readonly priority: number;
  readonly highlightFirst: boolean;
  readonly bureaucratic: boolean;
}
