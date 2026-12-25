import type { FieldLabels } from "@/components/ConflictDialog";

/** Labels of the edit-conflict dialog of a supplier's contacts; `version` has none, so it is never shown. */
export const SUPPLIER_FIELD_LABELS: FieldLabels = {
  name: "Nome",
  contactName: "Persona di riferimento",
  phone: "Telefono",
  email: "Email",
  site: "Sito",
  notes: "Note",
};

export function formatSupplierValue(_field: string, value: unknown): string {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}
