/** Limits and the group name rule, without zod: the screens import them, `schemas.ts` too. */
import { LIMITS } from "@/domain/guests";

/**
 * Cap on the people of ONE action (a transport bound, NOT a cap on the guests of a wedding): the
 * undo payload is the largest, ~140 bytes per entry, so 5000 entries (~0.7 MB) stay safely under
 * the 1 MB Server Action body. `serverActions.bodySizeLimit` is not raised (it is global).
 */
export const MAX_SELECTION = 5_000;
export const SELECTION_TOO_LARGE =
  "Puoi selezionare al massimo 5.000 persone alla volta: dividi la selezione.";
/** A family, not an import (the database says `too_many_rows` above 100). */
export const MAX_FAMILY = 100;

export const GROUP_NAME_REQUIRED = "Scrivi il nome del gruppo.";
export const groupNameTooLong = `Il nome del gruppo può avere al massimo ${LIMITS.name} caratteri.`;

/** Message for a group name, or null when valid. Same limit as the person's name. */
export function validateGroupName(value: string | null | undefined): string | null {
  const v = (value ?? "").trim();
  if (v === "") return GROUP_NAME_REQUIRED;
  return v.length > LIMITS.name ? groupNameTooLong : null;
}
