import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/** Budget for the reads; the aborted requests do not outlive it. */
export const NAV_VISIBILITY_TIMEOUT_MS = 1500;

export interface NavVisibility {
  guests: boolean;
  gifts: boolean;
}

/**
 * Which permission-gated items does the bar show ("Invitati", "Regali")? Only the NAV ITEMS depend
 * on it (the real gate is RLS and each page's own panel). It is deliberately FAIL-OPEN, unlike the
 * data layers: an error, a timeout, or a user with no visible wedding all resolve to `true`, so an
 * outage never hides a section by mistake. Only an explicit "no" from `has_permission` hides it.
 * The two checks run in parallel under one shared time limit, each on its own: a slow or failing
 * one never hides the other.
 */
export async function navVisibility(
  db: SupabaseClient<Database>,
  timeoutMs: number = NAV_VISIBILITY_TIMEOUT_MS,
): Promise<NavVisibility> {
  const open: NavVisibility = { guests: true, gifts: true };
  try {
    const signal = AbortSignal.timeout(timeoutMs);
    const { data: wedding, error } = await db
      .from("weddings")
      .select("id")
      .abortSignal(signal)
      .limit(1)
      .maybeSingle();
    // No visible wedding: nothing to decide on, so the items stay (see the fail-open note above).
    if (error || !wedding) return open;
    const can = async (area: string): Promise<boolean> => {
      try {
        const { data, error: rpcError } = await db
          .rpc("has_permission", { p_wedding_id: wedding.id, p_area: area, p_action: "read" })
          .abortSignal(signal);
        return rpcError ? true : data === true;
      } catch {
        return true;
      }
    };
    const [guests, gifts] = await Promise.all([can("guests"), can("gifts")]);
    return { guests, gifts };
  } catch {
    return open;
  }
}
