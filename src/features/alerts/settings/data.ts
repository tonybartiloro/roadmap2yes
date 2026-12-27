import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { weddingKeys } from "../keys";

/** What the page "Avvisi sul telefono" reads, with the USER'S client; the key pair through its own scope. */
export interface Device {
  readonly id: string;
  readonly kind: string;
  readonly showNames: boolean;
  /** The push service no longer accepts it. */
  readonly refused: boolean;
  readonly since: string;
}

export type AlertsData =
  | { status: "hidden" }
  | { status: "unavailable" }
  | { status: "ready"; publicKey: string; devices: Device[] };

export async function loadAlerts(db: SupabaseClient<Database>): Promise<AlertsData> {
  const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (wedding.error) return { status: "unavailable" };
  if (!wedding.data) return { status: "hidden" };
  const may = await db.rpc("has_permission", {
    p_wedding_id: wedding.data.id,
    p_area: "guests",
    p_action: "read",
  });
  if (may.error) return { status: "unavailable" };
  if (may.data !== true) return { status: "hidden" };
  // a database without the migration has no table: nothing else is asked
  const list = await db
    .from("push_devices")
    .select("id, kind, show_names, last_status, created_at")
    .order("created_at");
  if (list.error) return { status: "unavailable" };
  const keys = await weddingKeys(wedding.data.id);
  if (!keys) return { status: "unavailable" };
  return {
    status: "ready",
    publicKey: keys.publicKey.toString("base64url"),
    devices: list.data.map((row) => ({
      id: row.id,
      kind: row.kind,
      showNames: row.show_names,
      refused: row.last_status === "refused",
      since: row.created_at,
    })),
  };
}
