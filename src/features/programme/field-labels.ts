import type { FieldLabels } from "@/components/ConflictDialog";
import type { Audience } from "./types";

/** Field to Italian label for the edit-conflict dialog. Keys match the `current` row of `data.ts`. */
export const MOMENT_FIELD_LABELS: FieldLabels = {
  starts: "Ora",
  title: "Titolo",
  audience: "Chi lo vede",
  place: "Luogo",
  note: "Nota",
};

/** The three choices of "Chi lo vede", in the order of the sheet. */
export const AUDIENCE_LABELS: Readonly<Record<Audience, string>> = {
  all: "Tutti",
  wedding: "Solo matrimonio",
  party: "Solo party",
};

/** Readable value of the conflict table; the time is written as in the invitations ("16.30"). */
export function formatMomentConflictValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (field === "starts") return String(value).replace(":", ".");
  if (field === "audience") return AUDIENCE_LABELS[value as Audience] ?? String(value);
  return String(value);
}
