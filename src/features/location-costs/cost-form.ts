import {
  MAX_COST_ITEMS,
  MAX_COST_NAME_LENGTH,
  costNameLength,
  normalizeCostName,
  validateCostItems,
  type CostItem,
  type CostKind,
  type PerPersonPrices,
} from "@/domain/location-costs";
import {
  forPeopleText,
  hasTotal,
  totalText,
  withExtrasText,
  type Estimate,
  type People,
} from "@/domain/location-costs";
import { MONEY_ERROR_MESSAGE, formatCents, parseEuroToCents } from "@/lib/money";

/** What the "Costi" section holds while the partner types: text as typed, one row per cost. */
export interface CostRowForm {
  id: string;
  name: string;
  /** `""` = not chosen yet (nothing is preselected, AC2). */
  kind: "" | CostKind;
  amount: string;
  childAmount: string;
  included: boolean;
}

export interface CostsFormState {
  adult: string;
  child: string;
  infant: string;
  rows: CostRowForm[];
}

export type RowField = "name" | "kind" | "amount" | "childAmount";
export type PriceField = "adult" | "child" | "infant";

export interface CostsErrors {
  prices: Partial<Record<PriceField, string>>;
  rows: Record<string, Partial<Record<RowField, string>>>;
  /** Not tied to a field (e.g. the list is not valid as a whole). */
  general?: string;
}

export const EMPTY_COSTS: CostsFormState = { adult: "", child: "", infant: "", rows: [] };

const centsText = (cents: number | null): string => (cents === null ? "" : formatCents(cents));

export function costsToFormState(
  prices: PerPersonPrices,
  items: readonly CostItem[],
): CostsFormState {
  return {
    adult: centsText(prices.adultCents),
    child: centsText(prices.childCents),
    infant: centsText(prices.infantCents),
    rows: items.map((item) => ({
      id: item.id,
      name: item.name,
      kind: item.kind,
      amount: centsText(item.amountCents),
      childAmount: centsText(item.childAmountCents),
      included: item.included,
    })),
  };
}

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
    included: true,
  };
}

const ROW_MONEY_ERROR = `${MONEY_ERROR_MESSAGE}.`;

/** Blank is `null`; otherwise cents, or `undefined` when the text is not an amount. */
function cents(text: string): number | null | undefined {
  if (text.trim() === "") return null;
  const parsed = parseEuroToCents(text);
  return parsed.ok ? parsed.cents : undefined;
}

export type CostsParse =
  { ok: true; prices: PerPersonPrices; items: CostItem[] } | { ok: false; errors: CostsErrors };

/** Mirrors the DB checks (`validateCostItems`) so each problem shows next to its field. */
export function parseCosts(state: CostsFormState): CostsParse {
  const errors: CostsErrors = { prices: {}, rows: {} };
  const price = (field: PriceField): number | null => {
    const value = cents(state[field]);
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
    if (Object.keys(rowErrors).length > 0) {
      errors.rows[row.id] = rowErrors;
      continue;
    }
    items.push({
      id: row.id,
      name,
      kind: row.kind as CostKind,
      amountCents: amount as number,
      childAmountCents: child as number | null,
      included: row.included,
    });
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
  return { ok: true, prices, items: checked.items };
}

/**
 * What the live total counts: the rows that can already be read (a half-typed row or an invalid
 * amount is skipped, never an error while typing).
 */
export function lenientCosts(state: CostsFormState): {
  prices: PerPersonPrices;
  items: CostItem[];
} {
  const value = (text: string): number | null => cents(text) ?? null;
  const items: CostItem[] = [];
  for (const row of state.rows) {
    const amount = cents(row.amount);
    if (row.kind === "" || amount === null || amount === undefined) continue;
    const child = row.kind === "per_person" ? value(row.childAmount) : null;
    items.push({
      id: row.id,
      name: row.name,
      kind: row.kind,
      amountCents: amount,
      childAmountCents: child,
      included: row.included,
    });
  }
  return {
    prices: {
      adultCents: value(state.adult),
      childCents: value(state.child),
      infantCents: value(state.infant),
    },
    items,
  };
}

/**
 * The live announcement, same content as the visible summary: the total with the people it is for
 * and the extras, or the state text when there is no total (no_people, unavailable, incomplete).
 */
export function liveTotalText(est: Estimate, people: People | null): string {
  const forPeople = people ? forPeopleText(people) : null;
  const extras = withExtrasText(est);
  switch (est.state) {
    case "empty":
      return "Costi da inserire";
    case "unavailable":
      return "Numero non disponibile";
    case "incomplete":
      return ["Incompleta: manca il prezzo a persona", forPeople ?? "Numero non disponibile"].join(
        ", ",
      );
    default: {
      const total = hasTotal(est) ? totalText(est) : null;
      const first =
        est.state === "no_people"
          ? [total, "Nessuna persona nel numero scelto: conta solo ciò che si paga una volta sola"]
          : [total && forPeople ? `${total} ${forPeople}` : total];
      return [...first, extras].filter(Boolean).join(". ");
    }
  }
}
