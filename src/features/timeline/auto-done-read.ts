import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Ids of the open tasks the app sees as done (FEAT-2026-036), from `auto_done_tasks`. A signed-in user gets their own
 * wedding; `weddingId` is for the secret key (the daily job). Nothing is written.
 *
 * Empty when the database has no function yet (old schema), and for who may not read Percorso: the tasks reads show
 * them nothing to close. Any other error is thrown, so late tasks never reappear because of a failed read.
 */
const NOTHING = new Set([
  "PGRST202",
  "42883", // function missing
  "42501", // no tasks/read
]);

export async function loadAutoDone(
  db: SupabaseClient<Database>,
  weddingId?: string,
): Promise<ReadonlySet<string>> {
  const { data, error } = await db.rpc(
    "auto_done_tasks",
    weddingId === undefined ? {} : { p_wedding_id: weddingId },
  );
  if (!error) return new Set(data ?? []);
  if (NOTHING.has(error.code)) return new Set();
  throw error;
}
