import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/**
 * A changed code signs the person's other devices out: their phone alerts stop too (FEAT-2026-039, REV question
 * 2). `address` is the subscription of the device in use, sent with the form; without it none is kept. Never in
 * the way of the change: a database without the function, or a slow one, is only noted.
 */
export async function keepOnlyThisDevice(
  db: SupabaseClient<Database>,
  address: FormDataEntryValue | null,
): Promise<void> {
  try {
    const known = typeof address === "string" && address.length <= 1000;
    const { error } = await db
      .rpc("push_keep_only", known ? { p_endpoint: address } : {})
      .abortSignal(AbortSignal.timeout(3000));
    if (error) console.error("[push] keep:failed");
  } catch {
    console.error("[push] keep:failed");
  }
}
