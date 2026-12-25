import type { Metadata } from "next";

export const metadata: Metadata = { title: "Fornitore" };

/**
 * `/budget/fornitori/[id]`: drawn by the layout. An id that is not a supplier's shows the list,
 * never "not found" (a delete leaves the address behind for a moment).
 */
export default function SupplierPage() {
  return null;
}
