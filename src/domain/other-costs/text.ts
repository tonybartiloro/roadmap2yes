import { formatEuroBig } from "@/lib/money";
import type { Estimate } from "../location-costs/estimate";
import { incompleteText, lineText, NO_PEOPLE_MESSAGE } from "../location-costs/text";
import type { GrandTotal } from "./grand-total";
import { ROLE_MAX_LENGTH } from "./operators";
import type { CostRow } from "./total";
import type { SupplierOperators } from "./types";

export const NUMBER_UNAVAILABLE_TEXT = "Numero non disponibile";
export const LOCATION_UNAVAILABLE_TEXT = "Location non disponibile";
export const NO_LOCATION_TEXT = "Nessuna location ancora: conta solo gli altri costi";
export const OPTIONAL_TEXT = "Solo se lo vuoi";

/**
 * Calculation row of a cost (AC4): "Fotografo · una volta sola · € 2.500",
 * "Bomboniere · 80 adulti × € 6 + 10 bambini × € 4 = € 520", "Fiori ai tavoli · 12 × € 40 = € 480".
 * A per-person cost with no readable number says "Numero non disponibile" instead of a figure;
 * optional ones keep "solo se lo vuoi" in the text (never colour alone).
 */
export function costRowText(row: CostRow): string {
  if (row.line === null) return `${row.cost.name} · a persona · ${NUMBER_UNAVAILABLE_TEXT}`;
  return lineText(row.line);
}

/** Why there is no big figure (AC10, D8); `null` when there is one. */
export function grandReasonText(gt: GrandTotal, estimate: Estimate | null): string | null {
  switch (gt.state) {
    case "no_number":
      return NUMBER_UNAVAILABLE_TEXT;
    case "no_people":
      return NO_PEOPLE_MESSAGE;
    case "no_location_access":
      return LOCATION_UNAVAILABLE_TEXT;
    case "incomplete":
      if (estimate === null || estimate.state === "empty") {
        return "Incompleta: manca il prezzo a persona della location";
      }
      if (estimate.state === "no_people") return NO_PEOPLE_MESSAGE;
      // The operator price is named with the same wording as the location (AC7), alone or combined.
      if (estimate.missingOperators) return incompleteText(estimate.missing, true);
      return estimate.missing === "main" || estimate.missing === null
        ? "Incompleta: manca il prezzo a persona della location"
        : incompleteText(estimate.missing);
    default:
      return null;
  }
}

/**
 * "Totale stimato € 31.500", or `null` when the figure is withheld. With no location chosen it is
 * the other costs only, so it says so: "Altri costi € 9.500 (senza la location)" (REV-5).
 */
export const grandTotalText = (gt: GrandTotal): string | null => {
  if (gt.total === null) return null;
  return gt.state === "no_location"
    ? `Altri costi ${formatEuroBig(gt.total)} (senza la location)`
    : `Totale stimato ${formatEuroBig(gt.total)}`;
};

/** "Location Villa € 22.000 · Altri costi € 9.500", or `null` without both parts. */
export const grandBreakdownText = (gt: GrandTotal, locationName: string): string | null =>
  gt.locationCents === null || gt.othersCents === null
    ? null
    : `Location ${locationName} ${formatEuroBig(gt.locationCents)} · Altri costi ${formatEuroBig(gt.othersCents)}`;

/** "Con gli extra a scelta: € Y", or `null`. */
export const grandWithExtrasText = (gt: GrandTotal): string | null =>
  gt.withExtras === null ? null : `Con gli extra a scelta: ${formatEuroBig(gt.withExtras)}`;

/** The two messages of an invalid role (the one source: the sheet and the action schema import them). */
export const ROLE_EMPTY_TEXT = "Scrivi il ruolo.";
export const ROLE_TOO_LONG_TEXT = `Il ruolo può avere al massimo ${ROLE_MAX_LENGTH} caratteri.`;

export const NOT_COUNTED_TEXT = "non contati";
const ROLES_SHOWN = 3;

/** "1 operatore" / "5 operatori". */
export const operatorsCountText = (n: number): string =>
  `${n} ${n === 1 ? "operatore" : "operatori"}`;

/** "Hai già 99 operatori: il massimo è 99." (DES-P10, also the DB limit message). */
export const limitText = (n: number): string => `Hai già ${n} operatori: il massimo è 99.`;

/**
 * Row line of a cost: "Porta 2 operatori: Fotografo, Aiuto fotografo", first 3 roles then "e altri N",
 * " · non contati" for an optional cost. `null` with no live operators (no line).
 */
export function operatorsRowText(roles: readonly string[], included: boolean): string | null {
  if (roles.length === 0) return null;
  const tail = included ? "" : ` · ${NOT_COUNTED_TEXT}`;
  return `Porta ${operatorsCountText(roles.length)}: ${rolesShownText(roles)}${tail}`;
}

/** The first 3 roles, then "e altri N" ("Fotografo, DJ, Videomaker e altri 96"). */
export function rolesShownText(roles: readonly string[]): string {
  const shown = roles.slice(0, ROLES_SHOWN).join(", ");
  return roles.length > ROLES_SHOWN ? `${shown} e altri ${roles.length - ROLES_SHOWN}` : shown;
}

/** Suppliers listed in the Scelte summary before "e altri N fornitori". */
export const SUPPLIERS_SHOWN = 5;

/** Scelte summary list: "Fotografo: Fotografo, Aiuto fotografo · DJ: DJ", or `null` when empty. */
export function operatorsSummaryText(groups: readonly SupplierOperators[]): string | null {
  if (groups.length === 0) return null;
  return groups.map((g) => `${g.name}: ${rolesShownText(g.roles)}`).join(" · ");
}

/** Known parts when the total is withheld: "Una volta sola e a quantità € C". */
export const fixedPartText = (gt: GrandTotal): string =>
  `Una volta sola e a quantità ${formatEuroBig(gt.knownParts.fixedCents)}`;
