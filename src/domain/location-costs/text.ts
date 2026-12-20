import { formatEuroNb, formatEuroBig, groupThousands } from "@/lib/money";
import type { Estimate, Line, LinePart } from "./estimate";
import {
  sizeOf,
  type CostItem,
  type EstimateSource,
  type Headcount,
  type People,
  type PerPersonPrices,
} from "./types";

const plural = (n: number, one: string, many: string): string =>
  `${groupThousands(String(n))} ${n === 1 ? one : many}`;

const WHO: Record<"adults" | "children" | "infants", readonly [string, string]> = {
  adults: ["adulto", "adulti"],
  children: ["bambino", "bambini"],
  infants: ["neonato", "neonati"],
};

/** Words of every people part of a row (main and party), one typed record. */
const PART_WORDS: Record<
  Exclude<LinePart["who"], "units" | "operators">,
  readonly [string, string]
> = {
  ...WHO,
  party_adults: WHO.adults,
  party_children: WHO.children,
  party_infants: WHO.infants,
};

/** "30 × € 40": the quantity names no unit (a plain number, grouped). */
export const unitsText = (quantity: number, unitCents: number): string =>
  `${groupThousands(String(quantity))} × ${formatEuroNb(unitCents)}`;

/** `inCost`: a part of a cost row says "25 adulti party × € 5"; "Party" rows keep "30 adulti × € 40". */
const partText = (p: LinePart, inCost = false): string => {
  if (p.who === "units") return unitsText(p.count, p.unitCents);
  // Operators: "5 × € 35", or "5 × gratis" at € 0.
  if (p.who === "operators") {
    return `${groupThousands(String(p.count))} × ${p.unitCents === 0 ? "gratis" : formatEuroNb(p.unitCents)}`;
  }
  // A party infant row exists even with no price: "2 neonati × gratis".
  const unit =
    p.who === "party_infants" && p.unitCents === 0 ? "gratis" : formatEuroNb(p.unitCents);
  const party = inCost && (p.who === "party_adults" || p.who === "party_children") ? " party" : "";
  return `${plural(p.count, ...PART_WORDS[p.who])}${party} × ${unit}`;
};

const isHeadcount = (p: People | Headcount): p is Headcount => "main" in p;

/**
 * "Incompleta: manca il prezzo a persona" / "… il prezzo party" / "… il prezzo operatori", and any
 * combination in one message (AC14, AC7): "mancano il prezzo a persona e il prezzo operatori",
 * "mancano il prezzo a persona, il prezzo party e il prezzo operatori".
 */
export function incompleteText(
  missing: "main" | "party" | "both" | null,
  missingOperators = false,
): string {
  const parts: string[] = [];
  if (missing === "main" || missing === "both") parts.push("il prezzo a persona");
  if (missing === "party" || missing === "both") parts.push("il prezzo party");
  if (missingOperators) parts.push("il prezzo operatori");
  // Nothing flagged: keep the historical default message.
  if (parts.length === 0) return "Incompleta: manca il prezzo a persona";
  if (parts.length === 1) return `Incompleta: manca ${parts[0]}`;
  const last = parts[parts.length - 1];
  return `Incompleta: mancano ${parts.slice(0, -1).join(", ")} e ${last}`;
}

/**
 * Alert of the cost form (AC6): shown when operators are counted or people come only to the party,
 * and the location has a "A quantità" cost that may count them again. `null` with neither.
 */
export function doubleCountText(operators: number, partyPeople: number): string | null {
  const ops = operators > 0;
  const party = partyPeople > 0;
  if (!ops && !party) return null;
  const subject = [
    party ? `${plural(partyPeople, "persona", "persone")} solo al party` : null,
    ops ? plural(operators, "operatore", "operatori") : null,
  ]
    .filter((s) => s !== null)
    .join(" e ");
  const single = ops !== party && (ops ? operators === 1 : partyPeople === 1);
  const rest = ops
    ? single
      ? "lo conta già, non contarlo"
      : "li conta già, non contarli"
    : single
      ? "la conta già, non contarla"
      : "le conta già, non contarle";
  return `Hai ${subject}. Se un costo a quantità ${rest} due volte.`;
}

/** Shown when the chosen number has 0 people (AC4); costs not tied to the number still count. */
export const NO_PEOPLE_MESSAGE =
  "Nessuna persona nel numero scelto: contano solo i costi che non dipendono dal numero.";

const countsText = (p: People): string =>
  [
    plural(p.adults, ...WHO.adults),
    plural(p.children, ...WHO.children),
    plural(p.infants, ...WHO.infants),
  ].join(", ");

/**
 * "80 adulti, 10 bambini, 2 neonati"; with a `Headcount` that has party people:
 * "80 adulti, 10 bambini, 2 neonati + 30 adulti, 0 bambini, 0 neonati solo al party".
 */
export function peopleText(p: People | Headcount): string {
  if (!isHeadcount(p)) return countsText(p);
  return sizeOf(p.party) > 0
    ? `${countsText(p.main)} + ${countsText(p.party)} solo al party`
    : countsText(p.main);
}

/**
 * "per 92 persone"; with party people "per 92 persone + 30 solo al party" (AC11); with counted
 * operators "… · 5 operatori" (AC6). `operators` 0 = identical to before (BR3).
 */
export function forPeopleText(p: People | Headcount, operators = 0): string {
  const suffix = operators > 0 ? ` · ${plural(operators, "operatore", "operatori")}` : "";
  if (!isHeadcount(p)) return `per ${plural(sizeOf(p), "persona", "persone")}${suffix}`;
  const base = `per ${plural(sizeOf(p.main), "persona", "persone")}`;
  return sizeOf(p.party) > 0
    ? `${base} + ${groupThousands(String(sizeOf(p.party)))} solo al party${suffix}`
    : `${base}${suffix}`;
}

export const SOURCE_TEXT: Record<EstimateSource, string> = {
  guest_list: "dalla lista invitati",
  rsvp_yes: "da chi ha detto sì",
  manual: "scritti a mano",
};

/** "80 adulti, 10 bambini, 2 neonati · dalla lista invitati". */
export const compositionText = (p: People | Headcount, source: EstimateSource): string =>
  `${peopleText(p)} · ${SOURCE_TEXT[source]}`;

/**
 * One calculation row (AC5): "80 adulti × € 95 = € 7.600",
 * "Open bar · 80 adulti × € 10 + 10 bambini × € 5 = € 850",
 * "Affitto sala · una volta sola · € 2.000",
 * "Ospiti solo al party · 30 × € 40 = € 1.200", "Fuochi · solo se lo vuoi · € 1.500".
 */
export function lineText(line: Line): string {
  const total = formatEuroBig(line.cents);
  // In a cost row the party parts say "25 adulti party × € 5"; the "Party" rows keep their own form.
  const calc = `${line.parts.map((p) => partText(p, line.kind === "per_person")).join(" + ")} = ${total}`;
  if (line.kind === "price") return calc;
  if (line.kind === "party") return `Party · ${calc}`;
  if (line.kind === "operators") return `Operatori · ${calc}`;
  const name = line.name ?? "";
  // D4: with party people around, a per-person row says it counts only those who come to everything.
  // R-17 (P3): with "also party" on, "92 persone a tutto + 30 solo al party: ".
  const scope =
    line.fullCount === undefined
      ? ""
      : `${plural(line.fullCount, "persona", "persone")} a tutto${
          line.partyCount === undefined
            ? ""
            : ` + ${groupThousands(String(line.partyCount))} solo al party`
        }: `;
  if (line.optional) {
    const detail =
      line.kind === "one_off"
        ? total
        : line.parts.length > 0
          ? `${scope}${calc}`
          : `a persona · ${total}`;
    return `${name} · solo se lo vuoi · ${detail}`;
  }
  if (line.kind === "one_off") return `${name} · una volta sola · ${total}`;
  return line.parts.length > 0 ? `${name} · ${scope}${calc}` : `${name} · a persona · ${total}`;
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
  // R-17: one single parenthesis, never a separate "yes/no" line.
  const notes = [
    item.childAmountCents === null ? null : `bambini ${formatEuroNb(item.childAmountCents)}`,
    item.alsoParty ? "anche solo al party" : null,
  ].filter((n) => n !== null);
  const child = notes.length === 0 ? "" : ` (${notes.join(", ")})`;
  return `${item.name} ${formatEuroNb(item.amountCents)} a persona${child}${optional}`;
}

/** Conflict summary: "3 costi: Open bar € 10 a persona (bambini € 5), …" (first three, then "…"). */
export function itemsSummary(items: readonly CostItem[]): string {
  if (items.length === 0) return "Nessun costo";
  const shown = items.slice(0, SUMMARY_ITEMS).map((item) => itemText(item));
  if (items.length > SUMMARY_ITEMS) shown.push("…");
  return `${plural(items.length, "costo", "costi")}: ${shown.join(", ")}`;
}
