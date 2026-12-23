import { buildInviteContent, type InviteContent, type InviteInput } from "./content";
import type { InvitePerson } from "./names";
import type { InviteEvent } from "./styles";

/** Sample data, declared as such in the preview when a couple has no recipients yet (AC2). Fake names only. */

export const SAMPLE_COUPLE = { partner1: "Jolanda", partner2: "Tito" } as const;

export const SAMPLE_PEOPLE: readonly InvitePerson[] = [
  { firstName: "Anna", category: "adult" },
  { firstName: "Luca", category: "adult" },
  { firstName: "Marta", category: "adult" },
  { firstName: "Paolo", category: "adult" },
  { firstName: "Sofia", category: "child" },
  { firstName: "Leo", category: "child" },
  { firstName: "Nina", category: "infant" },
];

/** "Marta, Luca, Sofia, Leo e Nina" */
export const SAMPLE_FAMILY: readonly InvitePerson[] = [
  { firstName: "Marta", category: "adult" },
  { firstName: "Luca", category: "adult" },
  { firstName: "Sofia", category: "child" },
  { firstName: "Leo", category: "child" },
  { firstName: "Nina", category: "infant" },
];

export const SAMPLE_PLACE = "Villa dei Cipressi, Fiesole";

export function sampleInput(event: InviteEvent, overrides: Partial<InviteInput> = {}): InviteInput {
  return {
    event,
    people: SAMPLE_FAMILY,
    ...SAMPLE_COUPLE,
    date: event === "wedding" ? "2027-06-12" : "2027-06-13",
    time: event === "wedding" ? "16:30" : "21:30",
    place: SAMPLE_PLACE,
    style: null,
    palette: null,
    ...overrides,
  };
}

export function sampleContent(event: InviteEvent, overrides: Partial<InviteInput> = {}): InviteContent {
  return buildInviteContent(sampleInput(event, overrides))!;
}
