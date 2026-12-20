import {
  MAX_COST_ITEMS,
  MAX_COST_NAME_LENGTH,
  MAX_QUANTITY,
  NO_PEOPLE_MESSAGE,
  costNameLength,
  forPeopleText,
  hasTotal,
  incompleteText,
  isQuantity,
  normalizeCostName,
  totalText,
  unitsText,
  validateCostItems,
  withExtrasText,
  type CostItem,
  type CostKind,
  type Estimate,
  type Headcount,
  type PartyPrices,
  type People,
  type PerPersonPrices,
} from "@/domain/location-costs";
import { NO_PARTY_PRICES } from "./types";
import { MONEY_ERROR_MESSAGE, formatCents, formatEuroBig, parseEuroToCents } from "@/lib/money";

/** What the "Costi" section holds while the partner types: text as typed, one row per cost. */
export interface CostRowForm {
  id: string;
  name: string;
  /** `""` = not chosen yet (nothing is preselected, AC2). */
  kind: "" | CostKind;
  amount: string;
  childAmount: string;
  /** Only for "A quantità": digits as typed. */
  quantity: string;
  included: boolean;
  /** Only for "A persona": "Conta anche chi viene solo al party" (R-17). Off by default. */
  alsoParty: boolean;
}

export interface CostsFormState {
  adult: string;
  child: string;
  infant: string;
  /** The party price per person ("solo al party"), same text rules as the main prices; absent = "". */
  partyAdult?: string;
  partyChild?: string;
  partyInfant?: string;
  /** The per-operator price, same text rules as the other prices (0 ≠ empty); absent = "". */
  operator?: string;
  rows: CostRowForm[];
}

export type RowField = "name" | "kind" | "amount" | "childAmount" | "quantity";
export type PriceField =
  "adult" | "child" | "infant" | "partyAdult" | "partyChild" | "partyInfant" | "operator";

export interface CostsErrors {
  prices: Partial<Record<PriceField, string>>;
  rows: Record<string, Partial<Record<RowField, string>>>;
  /** Not tied to a field (e.g. the list is not valid as a whole). */
  general?: string;
}

export const EMPTY_COSTS: CostsFormState = {
  adult: "",
  child: "",
  infant: "",
  partyAdult: "",
  partyChild: "",
  partyInfant: "",
  operator: "",
  rows: [],
};

const centsText = (cents: number | null): string => (cents === null ? "" : formatCents(cents));

export function costsToFormState(
  prices: PerPersonPrices,
  items: readonly CostItem[],
  partyPrices: PartyPrices = NO_PARTY_PRICES,
  operatorPriceCents: number | null = null,
): CostsFormState {
  return {
    operator: centsText(operatorPriceCents),
    adult: centsText(prices.adultCents),
    child: centsText(prices.childCents),
    infant: centsText(prices.infantCents),
    partyAdult: centsText(partyPrices.adultCents),
    partyChild: centsText(partyPrices.childCents),
    partyInfant: centsText(partyPrices.infantCents),
    rows: items.map((item) => ({
      id: item.id,
      name: item.name,
      kind: item.kind,
      amount: centsText(item.amountCents),
      childAmount: centsText(item.childAmountCents),
      quantity: item.kind === "per_unit" ? String(item.quantity) : "",
      included: item.included,
      alsoParty: item.kind === "per_person" && item.alsoParty === true,
    })),
  };
}

/** At least one "A persona" row in the sheet counts the people who come only to the party. */
export const hasAlsoPartyRow = (rows: readonly CostRowForm[]): boolean =>
  rows.some((row) => row.kind === "per_person" && row.alsoParty);

/**
 * Lowercase uuid v4. `crypto.randomUUID` exists only in secure contexts (https, localhost): on a
 * plain-http LAN address it is built from `getRandomValues`.
 */
export function newUuid(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID().toLowerCase();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** A fresh row: lowercase uuid, no type chosen, counted in the total (D7). */
export function newCostRow(): CostRowForm {
  return {
    id: newUuid(),
    name: "",
    kind: "",
    amount: "",
    childAmount: "",
    quantity: "",
    included: true,
    alsoParty: false,
  };
}

/**
 * Changing "Come si paga" keeps only the fields of the new kind (AC2); amount and name stay. The
 * "also party" switch belongs to "A persona" only: it goes off with any change (R-17, AC1).
 */
export function rowForKind(kind: CostKind): Partial<CostRowForm> {
  if (kind === "per_person") return { kind, quantity: "", alsoParty: false };
  if (kind === "per_unit") return { kind, childAmount: "", alsoParty: false };
  return { kind, childAmount: "", quantity: "", alsoParty: false };
}

const QUANTITY_EMPTY_ERROR = "Scrivi la quantità, ad esempio 30.";
const QUANTITY_ERROR = `La quantità è un numero intero da 0 a ${MAX_QUANTITY}.`;

/** `null` = blank, `undefined` = not a valid quantity, else the integer 0..9999. */
function quantityOf(text: string): number | null | undefined {
  const t = text.trim();
  if (t === "") return null;
  if (!/^[0-9]{1,4}$/.test(t)) return undefined;
  const n = Number(t);
  return isQuantity(n) ? n : undefined;
}

/** "30 × € 40 = € 1.200" once price and quantity of an "A quantità" row can be read, else `null`. */
export function rowLiveText(row: CostRowForm): string | null {
  if (row.kind !== "per_unit") return null;
  const unit = cents(row.amount);
  const quantity = quantityOf(row.quantity);
  if (unit === null || unit === undefined || quantity === null || quantity === undefined) {
    return null;
  }
  return `${unitsText(quantity, unit)} = ${formatEuroBig(BigInt(quantity) * BigInt(unit))}`;
}

const ROW_MONEY_ERROR = `${MONEY_ERROR_MESSAGE}.`;

/** Blank is `null`; otherwise cents, or `undefined` when the text is not an amount. */
function cents(text: string): number | null | undefined {
  if (text.trim() === "") return null;
  const parsed = parseEuroToCents(text);
  return parsed.ok ? parsed.cents : undefined;
}

export type CostsParse =
  | {
      ok: true;
      prices: PerPersonPrices;
      partyPrices: PartyPrices;
      operatorPriceCents: number | null;
      items: CostItem[];
    }
  | { ok: false; errors: CostsErrors };

/** Mirrors the DB checks (`validateCostItems`) so each problem shows next to its field. */
export function parseCosts(state: CostsFormState): CostsParse {
  const errors: CostsErrors = { prices: {}, rows: {} };
  const price = (field: PriceField): number | null => {
    const value = cents(state[field] ?? "");
    if (value === undefined) {
      errors.prices[field] = MONEY_ERROR_MESSAGE;
      return null;
    }
    return value;
  };
  const prices: PerPersonPrices = {
    adultCents: price("adult"),
    childCents: price("child"),
    infantCents: price("infant"),
  };
  const partyPrices: PartyPrices = {
    adultCents: price("partyAdult"),
    childCents: price("partyChild"),
    infantCents: price("partyInfant"),
  };
  const operatorPriceCents = price("operator");

  const items: CostItem[] = [];
  for (const row of state.rows) {
    const rowErrors: Partial<Record<RowField, string>> = {};
    const name = normalizeCostName(row.name);
    if (name === "") rowErrors.name = "Scrivi il nome del costo";
    else if (costNameLength(name) > MAX_COST_NAME_LENGTH) {
      rowErrors.name = `Il nome è troppo lungo (massimo ${MAX_COST_NAME_LENGTH} caratteri).`;
    } else if (name.includes("\u0000")) rowErrors.name = "Il nome contiene caratteri non validi.";
    if (row.kind === "") rowErrors.kind = "Scegli come si paga";
    const amount = row.amount.trim() === "" ? undefined : cents(row.amount);
    if (amount === undefined || amount === null) rowErrors.amount = ROW_MONEY_ERROR;
    const child = row.kind === "per_person" ? cents(row.childAmount) : null;
    if (child === undefined) rowErrors.childAmount = ROW_MONEY_ERROR;
    const quantity = row.kind === "per_unit" ? quantityOf(row.quantity) : null;
    if (row.kind === "per_unit" && quantity === null) rowErrors.quantity = QUANTITY_EMPTY_ERROR;
    else if (quantity === undefined) rowErrors.quantity = QUANTITY_ERROR;
    if (Object.keys(rowErrors).length > 0) {
      errors.rows[row.id] = rowErrors;
      continue;
    }
    const base = { id: row.id, name, amountCents: amount as number, included: row.included };
    items.push(
      row.kind === "per_unit"
        ? { ...base, kind: "per_unit", childAmountCents: null, quantity: quantity as number }
        : row.kind === "per_person"
          ? {
              ...base,
              kind: "per_person",
              childAmountCents: child as number | null,
              ...(row.alsoParty ? { alsoParty: true as const } : {}),
            }
          : { ...base, kind: "one_off", childAmountCents: null },
    );
  }

  if (state.rows.length > MAX_COST_ITEMS) {
    errors.general = `Hai raggiunto il massimo di ${MAX_COST_ITEMS} costi`;
  }
  const failed =
    Object.keys(errors.prices).length > 0 ||
    Object.keys(errors.rows).length > 0 ||
    errors.general !== undefined;
  if (failed) return { ok: false, errors };
  const checked = validateCostItems(items);
  if (!checked.ok) {
    return { ok: false, errors: { ...errors, general: "Controlla i costi: uno non è valido." } };
  }
  return { ok: true, prices, partyPrices, operatorPriceCents, items: checked.items };
}

/**
 * What the live total counts: the rows that can already be read (a half-typed row or an invalid
 * amount is skipped, never an error while typing).
 */
export function lenientCosts(state: CostsFormState): {
  prices: PerPersonPrices;
  partyPrices: PartyPrices;
  operatorPriceCents: number | null;
  items: CostItem[];
} {
  const value = (text: string): number | null => cents(text) ?? null;
  const items: CostItem[] = [];
  for (const row of state.rows) {
    const amount = cents(row.amount);
    if (row.kind === "" || amount === null || amount === undefined) continue;
    const base = { id: row.id, name: row.name, amountCents: amount, included: row.included };
    if (row.kind === "per_unit") {
      const quantity = quantityOf(row.quantity);
      if (quantity === null || quantity === undefined) continue;
      items.push({ ...base, kind: "per_unit", childAmountCents: null, quantity });
      continue;
    }
    items.push(
      row.kind === "per_person"
        ? {
            ...base,
            kind: "per_person",
            childAmountCents: value(row.childAmount),
            ...(row.alsoParty ? { alsoParty: true as const } : {}),
          }
        : { ...base, kind: "one_off", childAmountCents: null },
    );
  }
  return {
    prices: {
      adultCents: value(state.adult),
      childCents: value(state.child),
      infantCents: value(state.infant),
    },
    partyPrices: {
      adultCents: value(state.partyAdult ?? ""),
      childCents: value(state.partyChild ?? ""),
      infantCents: value(state.partyInfant ?? ""),
    },
    operatorPriceCents: value(state.operator ?? ""),
    items,
  };
}

/**
 * The live announcement, same content as the visible summary: the total with the people it is for
 * and the extras, or the state text when there is no total (no_people, unavailable, incomplete).
 */
export function liveTotalText(
  est: Estimate,
  people: Headcount | People | null,
  operators = 0,
): string {
  const forPeople = people ? forPeopleText(people, operators) : null;
  const extras = withExtrasText(est);
  switch (est.state) {
    case "empty":
      return "Costi da inserire";
    case "unavailable":
      return "Numero non disponibile";
    case "incomplete":
      return [
        incompleteText(est.missing, est.missingOperators),
        forPeople ?? "Numero non disponibile",
      ].join(", ");
    default: {
      const total = hasTotal(est) ? totalText(est) : null;
      const first =
        est.state === "no_people"
          ? [total, NO_PEOPLE_MESSAGE.replace(/\.$/, "")]
          : [total && forPeople ? `${total} ${forPeople}` : total];
      return [...first, extras].filter(Boolean).join(". ");
    }
  }
}
