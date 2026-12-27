import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/** Never holds the pages up: past this the answer is "don't know". */
const TIMEOUT_MS = 1500;

/**
 * Has the person any device with the alerts on? `null` = not read (database down or without the migration, no
 * permission to look): whoever asks then says and does nothing.
 */
export async function hasOwnDevices(db: SupabaseClient<Database>): Promise<boolean | null> {
  try {
    const { data, error } = await db
      .from("push_devices")
      .select("id")
      .limit(1)
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    return error ? null : data.length > 0;
  } catch {
    return null;
  }
}
