import type { Cents } from "@/lib/money";

/**
 * The balance that follows while typing (AC4); `null` = no "Saldo" payment. A deposit above the
 * price is refused by the form (BR2), and gives no balance here.
 */
export function deriveBalance(agreed: Cents | null, deposit: Cents | null): Cents | null {
  if (agreed === null) return null;
  const balance = agreed - (deposit ?? 0);
  return balance > 0 ? balance : null;
}
