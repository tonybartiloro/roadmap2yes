import { formatEuroBig } from "@/lib/money";
import type { Estimate } from "../location-costs/estimate";
import { incompleteText, lineText, NO_PEOPLE_MESSAGE } from "../location-costs/text";
import type { GrandTotal } from "./grand-total";
import type { CostRow } from "./total";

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

/** Known parts when the total is withheld: "Una volta sola e a quantità € C". */
export const fixedPartText = (gt: GrandTotal): string =>
  `Una volta sola e a quantità ${formatEuroBig(gt.knownParts.fixedCents)}`;
