import type { SupabaseClient } from "@supabase/supabase-js";
import type { FirstPartner } from "@/domain/invites";
import { displayName } from "@/lib/display-name";
import type { Database } from "@/lib/supabase/database.types";
import { NAV_VISIBILITY_TIMEOUT_MS } from "./nav-visibility";

interface PartnerName {
  first_name: string | null;
  label: string | null;
  slot: string;
}

/**
 * "Jolanda & Tito": slot order, or the second partner first when the couple chose so for the
 * invitations ("Chi viene per primo"). One name if the other is missing, `null` with none.
 */
export function coupleTitle(
  partners: readonly PartnerName[],
  first: FirstPartner = 1,
): string | null {
  const names = [...partners]
    .sort((a, b) => (first === 2 ? b.slot.localeCompare(a.slot) : a.slot.localeCompare(b.slot)))
    .map((p) => displayName({ firstName: p.first_name, label: p.label }, ""))
    .filter(Boolean);
  return names.length > 0 ? names.join(" & ") : null;
}

/**
 * "Chi viene per primo", as chosen for the invitations. Nothing chosen, a failed read or a person
 * who may not read the guests (RLS shows no row) all give the usual order.
 */
export async function loadFirstPartner(
  db: SupabaseClient<Database>,
  signal: AbortSignal = AbortSignal.timeout(NAV_VISIBILITY_TIMEOUT_MS),
): Promise<FirstPartner> {
  try {
    const { data } = await db
      .from("invite_settings")
      .select("first_partner")
      .abortSignal(signal)
      .maybeSingle();
    return data?.first_partner === 2 ? 2 : 1;
  } catch {
    return 1;
  }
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
    const signal = AbortSignal.timeout(timeoutMs);
    const [{ data, error }, first] = await Promise.all([
      db.from("wedding_partners").select("first_name, label, slot").abortSignal(signal),
      loadFirstPartner(db, signal),
    ]);
    return error ? null : coupleTitle(data ?? [], first);
  } catch {
    return null;
  }
}
