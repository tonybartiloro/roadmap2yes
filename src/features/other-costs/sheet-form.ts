import type { FieldLabels } from "@/components/ConflictDialog";
import {
  MAX_COST_NAME_LENGTH,
  MAX_QUANTITY,
  costNameLength,
  isQuantity,
  normalizeCostName,
  type CostKind,
} from "@/domain/location-costs";
import { ROLE_MAX_LENGTH, validateRole, type OtherCost } from "@/domain/other-costs";
import type { LiveCategory } from "@/features/location-costs/types";
import { MONEY_ERROR_MESSAGE, formatCents, formatEuro, parseEuroToCents } from "@/lib/money";
import type { CostInput, CostWithRolesInput } from "./types";

/** The cost sheet as typed: text fields, nothing preselected (AC2). */
export interface CostFormValues {
  name: string;
  /** `""` = not chosen (a new cost, or a deleted category: "Scegli una nuova categoria"). */
  categoryId: string;
  /** `""` = not chosen yet. */
  kind: "" | CostKind;
  amount: string;
  childAmount: string;
  quantity: string;
  included: boolean;
}

export type CostField = "name" | "categoryId" | "kind" | "amount" | "childAmount" | "quantity";
export type CostFormErrors = Partial<Record<CostField, string>>;

export const KIND_LABELS: Record<CostKind, string> = {
  per_person: "A persona",
  one_off: "Una volta sola",
  per_unit: "A quantità",
};

export const KIND_HELP: Record<CostKind, string> = {
  per_person: "Adulti e bambini, non i neonati.",
  one_off: "Una cifra sola, qualunque sia il numero di persone.",
  per_unit: "Prezzo per ogni unità × quantità.",
};

const QUANTITY_EMPTY = "Scrivi la quantità, ad esempio 30.";
const QUANTITY_BAD = `La quantità è un numero intero da 0 a ${MAX_QUANTITY}.`;

const centsText = (cents: number | null): string => (cents === null ? "" : formatCents(cents));

export function costToForm(
  cost: OtherCost | null,
  categories: readonly LiveCategory[],
): CostFormValues {
  if (!cost) {
    return {
      name: "",
      categoryId: "",
      kind: "",
      amount: "",
      childAmount: "",
      quantity: "",
      included: true,
    };
  }
  return {
    name: cost.name,
    // A deleted category is not offered: the partner must pick a new one before saving (P8).
    categoryId: categories.some((c) => c.id === cost.categoryId) ? cost.categoryId : "",
    kind: cost.kind,
    amount: centsText(cost.amountCents),
    childAmount: centsText(cost.childAmountCents),
    quantity: cost.quantity === null ? "" : String(cost.quantity),
    included: cost.included,
  };
}

/** Changing "Come si paga" keeps only the fields of the new kind; name and amount stay. */
export function valuesForKind(kind: CostKind): Partial<CostFormValues> {
  if (kind === "per_person") return { kind, quantity: "" };
  if (kind === "per_unit") return { kind, childAmount: "" };
  return { kind, childAmount: "", quantity: "" };
}

/** Blank is `null`; otherwise cents, or `undefined` when the text is not an amount. */
function cents(text: string): number | null | undefined {
  if (text.trim() === "") return null;
  const parsed = parseEuroToCents(text);
  return parsed.ok ? parsed.cents : undefined;
}

/** Blank is `null`; otherwise the integer 0..9999, or `undefined`. */
function quantityOf(text: string): number | null | undefined {
  const t = text.trim();
  if (t === "") return null;
  if (!/^[0-9]{1,4}$/.test(t)) return undefined;
  return isQuantity(Number(t)) ? Number(t) : undefined;
}

export function parseCostForm(
  v: CostFormValues,
  /** The cost's category was deleted: the missing category asks for a new one. */
  deletedCategory = false,
): { ok: true; input: CostInput } | { ok: false; errors: CostFormErrors } {
  const errors: CostFormErrors = {};
  const name = normalizeCostName(v.name);
  if (name === "") errors.name = "Scrivi un nome";
  else if (costNameLength(name) > MAX_COST_NAME_LENGTH) {
    errors.name = `Il nome è troppo lungo (massimo ${MAX_COST_NAME_LENGTH} caratteri).`;
  } else if (name.includes("\u0000")) errors.name = "Il nome contiene caratteri non validi.";
  if (v.categoryId === "") {
    errors.categoryId = deletedCategory ? "Scegli una nuova categoria" : "Scegli una categoria";
  }
  if (v.kind === "") errors.kind = "Scegli come si paga";
  const amount = cents(v.amount);
  if (amount === null) errors.amount = "Scrivi un importo";
  else if (amount === undefined) errors.amount = `${MONEY_ERROR_MESSAGE}.`;
  const child = v.kind === "per_person" ? cents(v.childAmount) : null;
  if (child === undefined) errors.childAmount = `${MONEY_ERROR_MESSAGE}.`;
  const quantity = v.kind === "per_unit" ? quantityOf(v.quantity) : null;
  if (v.kind === "per_unit" && quantity === null) errors.quantity = QUANTITY_EMPTY;
  else if (quantity === undefined) errors.quantity = QUANTITY_BAD;
  if (Object.keys(errors).length > 0 || v.kind === "") return { ok: false, errors };
  return {
    ok: true,
    input: {
      name,
      categoryId: v.categoryId,
      kind: v.kind,
      amountCents: amount as number,
      childAmountCents: child as number | null,
      quantity: quantity as number | null,
      included: v.included,
    },
  };
}

/** What the live total can already read (a half-typed form gives `null`, never an error). */
export function liveCost(v: CostFormValues): OtherCost | null {
  const amount = cents(v.amount);
  if (v.kind === "" || amount === null || amount === undefined) return null;
  const quantity = v.kind === "per_unit" ? quantityOf(v.quantity) : null;
  if (v.kind === "per_unit" && (quantity === null || quantity === undefined)) return null;
  const child = v.kind === "per_person" ? cents(v.childAmount) : null;
  return {
    id: "live",
    name: normalizeCostName(v.name),
    categoryId: v.categoryId,
    kind: v.kind,
    amountCents: amount,
    childAmountCents: child ?? null,
    quantity: quantity ?? null,
    included: v.included,
  };
}

/** Suggestions of the role field (DES-P7): free text stays always valid. */
export const ROLE_SUGGESTIONS = ["Fotografo", "Aiuto fotografo", "DJ", "Videomaker"] as const;

/** The message of a role that is not valid (1..60 once trimmed), `null` when it is. */
export function roleError(raw: string): string | null {
  const check = validateRole(raw);
  if (check.ok) return null;
  return check.reason === "empty"
    ? "Scrivi il ruolo."
    : `Il ruolo può avere al massimo ${ROLE_MAX_LENGTH} caratteri.`;
}

/**
 * The cost to create, with the roles still pending in the sheet (D14): no roles = today's input,
 * so the single insert runs; with roles the action takes the atomic path.
 */
export function withRoles(input: CostInput, roles: readonly string[]): CostWithRolesInput {
  return roles.length === 0 ? input : { ...input, roles: [...roles] };
}

/** Conflict dialog (AC13): the fields as text, same keys as `costFields` in `data.ts`. */
export const COST_FIELD_LABELS: FieldLabels = {
  name: "Nome",
  categoryId: "Categoria",
  kind: "Come si paga",
  amountCents: "Importo",
  childAmountCents: "Importo bambini",
  quantity: "Quantità",
  included: "Nel totale",
};

export function formatCostValue(
  field: string,
  value: unknown,
  categories: readonly LiveCategory[],
): string {
  if (value === null || value === undefined || value === "") return "—";
  if (field === "kind" && typeof value === "string") return KIND_LABELS[value as CostKind] ?? value;
  if (field === "categoryId") {
    return categories.find((c) => c.id === value)?.name ?? "Senza categoria";
  }
  if (field === "included") return value === true ? "Contato" : "Solo se lo vuoi";
  if (field.endsWith("Cents") && typeof value === "number") return formatEuro(value);
  return String(value);
}
