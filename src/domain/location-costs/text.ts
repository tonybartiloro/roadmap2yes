import { formatEuroNb, formatEuroBig, groupThousands } from "@/lib/money";
import type { Estimate, Line, LinePart } from "./estimate";
import type { CostItem, EstimateSource, People, PerPersonPrices } from "./types";

const plural = (n: number, one: string, many: string): string =>
  `${groupThousands(String(n))} ${n === 1 ? one : many}`;

const WHO: Record<Exclude<LinePart["who"], "units">, readonly [string, string]> = {
  adults: ["adulto", "adulti"],
  children: ["bambino", "bambini"],
  infants: ["neonato", "neonati"],
};

/** "30 × € 40": the quantity names no unit (a plain number, grouped). */
export const unitsText = (quantity: number, unitCents: number): string =>
  `${groupThousands(String(quantity))} × ${formatEuroNb(unitCents)}`;

const partText = (p: LinePart): string =>
  p.who === "units"
    ? unitsText(p.count, p.unitCents)
    : `${plural(p.count, ...WHO[p.who])} × ${formatEuroNb(p.unitCents)}`;

/** Shown when the chosen number has 0 people (AC4); costs not tied to the number still count. */
export const NO_PEOPLE_MESSAGE =
  "Nessuna persona nel numero scelto: contano solo i costi che non dipendono dal numero.";

/** "80 adulti, 10 bambini, 2 neonati". */
export function peopleText(p: People): string {
  return [
    plural(p.adults, ...WHO.adults),
    plural(p.children, ...WHO.children),
    plural(p.infants, ...WHO.infants),
  ].join(", ");
}

/** "per 92 persone". */
export function forPeopleText(p: People): string {
  return `per ${plural(p.adults + p.children + p.infants, "persona", "persone")}`;
}

export const SOURCE_TEXT: Record<EstimateSource, string> = {
  guest_list: "dalla lista invitati",
  rsvp_yes: "da chi ha detto sì",
  manual: "scritti a mano",
};

/** "80 adulti, 10 bambini, 2 neonati · dalla lista invitati". */
export const compositionText = (p: People, source: EstimateSource): string =>
  `${peopleText(p)} · ${SOURCE_TEXT[source]}`;

/**
 * One calculation row (AC5): "80 adulti × € 95 = € 7.600",
 * "Open bar · 80 adulti × € 10 + 10 bambini × € 5 = € 850",
 * "Affitto sala · una volta sola · € 2.000",
 * "Ospiti solo al party · 30 × € 40 = € 1.200", "Fuochi · solo se lo vuoi · € 1.500".
 */
export function lineText(line: Line): string {
  const total = formatEuroBig(line.cents);
  const calc = `${line.parts.map(partText).join(" + ")} = ${total}`;
  if (line.kind === "price") return calc;
  const name = line.name ?? "";
  if (line.optional) {
    const detail =
      line.kind === "one_off" ? total : line.parts.length > 0 ? calc : `a persona · ${total}`;
    return `${name} · solo se lo vuoi · ${detail}`;
  }
  if (line.kind === "one_off") return `${name} · una volta sola · ${total}`;
  return line.parts.length > 0 ? `${name} · ${calc}` : `${name} · a persona · ${total}`;
}

/** "Totale stimato € 9.600". */
export const totalText = (est: Estimate): string => `Totale stimato ${formatEuroBig(est.total)}`;

/** "Con gli extra a scelta: € 13.000", or `null` when there are none. */
export const withExtrasText = (est: Estimate): string | null =>
  est.withExtras === null ? null : `Con gli extra a scelta: ${formatEuroBig(est.withExtras)}`;

/** Conflict summary of the three prices: "Adulti € 95 · Bambini come gli adulti · Neonati gratis". */
export function pricesSummary(prices: PerPersonPrices): string {
  if (prices.adultCents === null && prices.childCents === null && prices.infantCents === null) {
    return "Nessun prezzo a persona";
  }
  const adults =
    prices.adultCents === null ? "Adulti da inserire" : `Adulti ${formatEuroNb(prices.adultCents)}`;
  const children =
    prices.childCents === null
      ? "Bambini come gli adulti"
      : `Bambini ${formatEuroNb(prices.childCents)}`;
  const infants =
    prices.infantCents === null ? "Neonati gratis" : `Neonati ${formatEuroNb(prices.infantCents)}`;
  return [adults, children, infants].join(" · ");
}

const SUMMARY_ITEMS = 3;

/**
 * One element of "Altri costi" as text, the single helper of the conflict dialog and "Confronta 2"
 * (DES-3). "summary": "Ospiti solo al party 30 × € 40"; "compare": "Ospiti solo al party · 30 × € 40"
 * (no "= total", D8). The other kinds read the same in both: "Open bar € 10 a persona (bambini € 5)".
 * An optional extra ends with " (solo se lo vuoi)".
 */
export function itemText(item: CostItem, style: "summary" | "compare" = "summary"): string {
  const optional = item.included ? "" : " (solo se lo vuoi)";
  if (item.kind === "per_unit") {
    const sep = style === "compare" ? " · " : " ";
    return `${item.name}${sep}${unitsText(item.quantity, item.amountCents)}${optional}`;
  }
  if (item.kind === "one_off")
    return `${item.name} ${formatEuroNb(item.amountCents)} una volta sola${optional}`;
  const child =
    item.childAmountCents === null ? "" : ` (bambini ${formatEuroNb(item.childAmountCents)})`;
  return `${item.name} ${formatEuroNb(item.amountCents)} a persona${child}${optional}`;
}

/** Conflict summary: "3 costi: Open bar € 10 a persona (bambini € 5), …" (first three, then "…"). */
export function itemsSummary(items: readonly CostItem[]): string {
  if (items.length === 0) return "Nessun costo";
  const shown = items.slice(0, SUMMARY_ITEMS).map((item) => itemText(item));
  if (items.length > SUMMARY_ITEMS) shown.push("…");
  return `${plural(items.length, "costo", "costi")}: ${shown.join(", ")}`;
}
