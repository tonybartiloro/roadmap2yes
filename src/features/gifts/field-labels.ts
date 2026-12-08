import type { FieldLabels } from "@/components/ConflictDialog";
import { formatShortDate } from "@/components/format";
import { isPlainDate } from "@/lib/dates/plain-date";
import { formatEuro } from "@/lib/money";

/**
 * Field to Italian label for the edit-conflict dialog (DES-29). Keys match `itemFields` /
 * `receivedFields` of `data.ts`; fields without a label (`version`) are never compared.
 * `promise` is ONE value ("Promesso da Anna" / "Non promesso"): build it with `promiseValue`.
 */
export const ITEM_FIELD_LABELS: FieldLabels = {
  kind: "Tipo",
  name: "Nome",
  url: "Link",
  amountCents: "Prezzo o obiettivo",
  promise: "Promesso",
  notes: "Note",
};

export const RECEIVED_FIELD_LABELS: FieldLabels = {
  itemId: "Voce",
  giver: "Da chi",
  what: "Cosa",
  amountCents: "Importo",
  receivedOn: "Data",
  thankedOn: "Ringraziato",
  notes: "Note",
};

/** The comparable value of "promised" + "promised by" (same string on both sides of a conflict). */
export function promiseValue(promised: boolean, promisedBy: string | null): string {
  return promised ? `by:${promisedBy ?? ""}` : "none";
}

/** What the formatter needs to turn an item id into its name. */
export interface GiftsConflictContext {
  itemNames: ReadonlyMap<string, string>;
}

const NOTE_MAX = 80;

/** "La data non può essere prima del giorno del regalo (5 mar 2027)." (AC8). */
export const thankedBeforeMessage = (receivedOn: string): string =>
  `La data non può essere prima del giorno del regalo (${itDate(receivedOn)}).`;

/** "2027-03-05" to "5 mar 2027", the date format of the gifts panels; anything else as it is. */
export function itDate(date: string): string {
  return isPlainDate(date) ? formatShortDate(date) : date;
}

/** Readable value of the conflict table (design.md, "Conflitto"). */
export function formatGiftConflictValue(
  field: string,
  value: unknown,
  context?: GiftsConflictContext,
): string {
  if (field === "promise") {
    const text = String(value ?? "none");
    if (!text.startsWith("by:")) return "Non promesso";
    const who = text.slice(3);
    return who === "" ? "Promesso" : `Promesso da ${who}`;
  }
  if (field === "thankedOn") {
    return typeof value === "string" && value !== ""
      ? `Ringraziato il ${itDate(value)}`
      : "Da ringraziare";
  }
  if (field === "itemId") {
    if (typeof value !== "string" || value === "") return "Fuori lista";
    return `Voce: ${context?.itemNames.get(value) ?? "una voce"}`;
  }
  if (field === "amountCents") {
    return typeof value === "number" ? formatEuro(value) : "nessuno";
  }
  if (value === null || value === undefined || value === "") return "—";
  if (field === "kind") return value === "fund" ? "Quota" : "Regalo";
  if (field === "receivedOn") return itDate(String(value));
  if (field === "notes") {
    const text = String(value);
    return text.length > NOTE_MAX ? `${text.slice(0, NOTE_MAX)}…` : text;
  }
  return String(value);
}
