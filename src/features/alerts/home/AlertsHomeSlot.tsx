import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { hasOwnDevices } from "../has-devices";
import { AlertsHomeRow } from "./AlertsHomeRow";

/** The row on the Home: after the first invitation sent, while this person has no device with alerts. */
export async function AlertsHomeSlot({ db }: { db: SupabaseClient<Database> }) {
  if ((await hasOwnDevices(db)) !== false) return null;
  const sent = await db.from("rsvp_links").select("id").not("shared_at", "is", null).limit(1);
  return sent.error || sent.data.length === 0 ? null : <AlertsHomeRow className="col-span-full" />;
}
