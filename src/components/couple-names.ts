import type { SupabaseClient } from "@supabase/supabase-js";
import { displayName } from "@/lib/display-name";
import type { Database } from "@/lib/supabase/database.types";
import { NAV_VISIBILITY_TIMEOUT_MS } from "./nav-visibility";

interface PartnerName {
  first_name: string | null;
  label: string | null;
  slot: string;
}

/** "Jolanda & Tito", in slot order; one name if the other is missing, `null` with none. */
export function coupleTitle(partners: readonly PartnerName[]): string | null {
  const names = [...partners]
    .sort((a, b) => a.slot.localeCompare(b.slot))
    .map((p) => displayName({ firstName: p.first_name, label: p.label }, ""))
    .filter(Boolean);
  return names.length > 0 ? names.join(" & ") : null;
}

/**
 * The names at the top of the menu. They are decoration: an error or a slow read means no names
 * row, never a broken page. RLS limits the rows to the user's own wedding.
 */
export async function loadCoupleNames(
  db: SupabaseClient<Database>,
  timeoutMs: number = NAV_VISIBILITY_TIMEOUT_MS,
): Promise<string | null> {
  try {
    const { data, error } = await db
      .from("wedding_partners")
      .select("first_name, label, slot")
      .abortSignal(AbortSignal.timeout(timeoutMs));
    return error ? null : coupleTitle(data ?? []);
  } catch {
    return null;
  }
}
