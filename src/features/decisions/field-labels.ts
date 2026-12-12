import type { FieldLabels } from "@/components/ConflictDialog";
import {
  itemsSummary,
  pricesSummary,
  type CostItem,
  type PartyPrices,
  type PerPersonPrices,
} from "@/domain/location-costs";
import { formatShortDate } from "@/components/format";
import { isPlainDate } from "@/lib/dates/plain-date";
import { formatEuro } from "@/lib/money";

/**
 * Field to Italian label for the edit-conflict dialog (design §4.1, DES-29). Only fields with a
 * label are compared; internal columns (`version`, ids) never appear.
 */
export const OPTION_FIELD_LABELS: FieldLabels = {
  title: "Nome",
  comune: "Comune",
  link: "Link",
  pricePerPerson: "Prezzi a persona",
  partyPricePerPerson: "Prezzo party a persona",
  operatorPriceCents: "Prezzo operatori",
  costItems: "Altri costi",
  pros: "Pro",
  cons: "Contro",
  notes: "Note",
};

/** The option row of a date: only the label and the notes live there. */
export const DATE_OPTION_FIELD_LABELS: FieldLabels = {
  title: "Etichetta",
  notes: "Note",
};

/** The scenario row of a date. */
export const SCENARIO_FIELD_LABELS: FieldLabels = {
  kind: "Tipo",
  dateFrom: "Data o inizio del periodo",
  dateTo: "Fine del periodo",
  locationOptionId: "Collegata a una location",
};

/** Labels of the fields listed in an `option_updated` event payload (DB column names). */
export const EVENT_FIELD_LABELS: Readonly<Record<string, string>> = {
  title: "nome",
  comune: "comune",
  link: "link",
  notes: "note",
  pros: "pro",
  cons: "contro",
  // Past events keep their old label; the new ones carry only the names of the fields (AC14).
  cost_cents: "costo indicativo",
  per_person_prices: "Prezzi a persona",
  // No amounts in the history: only the name of the field (AC16).
  party_prices: "Prezzo party a persona",
  operator_price: "Prezzo operatori",
  cost_items: "Altri costi",
  location_option_id: "location collegata",
  kind: "tipo",
  date_from: "data",
  date_to: "fine del periodo",
};

/**
 * The party price per person as text, "Adulti € 40 · Bambini come gli adulti · Neonati gratis";
 * `null` when no party price is filled in (the caller shows "—").
 */
export function partyPricesText(prices: PartyPrices): string | null {
  const { adultCents, childCents, infantCents } = prices;
  if (adultCents === null && childCents === null && infantCents === null) return null;
  return pricesSummary(prices);
}

/** Renders a value of the conflict table (euros, lists, dates). */
export function formatConflictValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (field === "partyPricePerPerson" && typeof value === "object" && !Array.isArray(value)) {
    const p = value as Partial<PartyPrices>;
    return (
      partyPricesText({
        adultCents: p.adultCents ?? null,
        childCents: p.childCents ?? null,
        infantCents: p.infantCents ?? null,
      }) ?? "Nessun prezzo party"
    );
  }
  if (field === "operatorPriceCents" && typeof value === "number") return formatEuro(value);
  if (field === "pricePerPerson" && typeof value === "object" && !Array.isArray(value)) {
    const p = value as Partial<PerPersonPrices>;
    return pricesSummary({
      adultCents: p.adultCents ?? null,
      childCents: p.childCents ?? null,
      infantCents: p.infantCents ?? null,
    });
  }
  if (field === "costItems" && Array.isArray(value)) return itemsSummary(value as CostItem[]);
  if ((field === "dateFrom" || field === "dateTo") && isPlainDate(value)) {
    return formatShortDate(value);
  }
  if (field === "kind") return value === "period" ? "Periodo" : "Data fissa";
  if (Array.isArray(value)) return value.length === 0 ? "—" : value.join("; ");
  return String(value);
}
