import { toCsv } from "../export/csv";
import { formatCentsPlain } from "@/lib/money";

/** "Regali (CSV)" (AC13, D10): one live received gift per row, for the couple's own spreadsheet. */
export const GIFTS_CSV_COLUMNS = [
  "Data",
  "Da chi",
  "Cosa",
  "Importo",
  "Ringraziato il",
  "Note",
] as const;

/** The part of a list entry the CSV needs (its name, even when the entry was deleted). */
export interface GiftsCsvItem {
  readonly id: string;
  readonly name: string;
}

export interface GiftsCsvReceived {
  readonly itemId: string | null;
  readonly giver: string;
  readonly what: string | null;
  readonly amountCents: number | null;
  readonly receivedOn: string;
  readonly thankedOn: string | null;
  readonly notes: string | null;
  readonly deleted: boolean;
}

/**
 * Deleted rows are left out. "Cosa" is the name of the linked entry (also a deleted one) or the
 * free text of an off-list gift. Amounts as in the Budget CSV (`1200,00`), dates ISO as in the
 * Tasks CSV; text goes through `toCsv` (`;`, BOM, CRLF, formulas neutralised).
 */
export function giftsToCsv(
  items: readonly GiftsCsvItem[],
  received: readonly GiftsCsvReceived[],
): string {
  const nameOf = new Map(items.map((i) => [i.id, i.name]));
  const rows = received
    .filter((r) => !r.deleted)
    .map((r) => [
      r.receivedOn,
      r.giver,
      (r.itemId ? nameOf.get(r.itemId) : null) ?? r.what ?? "",
      r.amountCents === null ? "" : formatCentsPlain(r.amountCents),
      r.thankedOn ?? "",
      r.notes ?? "",
    ]);
  return toCsv(GIFTS_CSV_COLUMNS, rows);
}
