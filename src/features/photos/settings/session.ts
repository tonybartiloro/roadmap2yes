import "server-only";
import { createClient } from "@/lib/supabase/server";

export type Writer = {
  db: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  email: string;
  weddingId: string;
};

/** The signed-in partner who may write Invitati; null otherwise. Identity from Auth, never from input. */
export async function getWriter(): Promise<Writer | null> {
  const db = await createClient();
  const { data } = await db.auth.getUser();
  const userId = data.user?.id;
  const email = data.user?.email ?? "";
  if (!userId || !email) return null;
  const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (!wedding.data) return null;
  const may = await db.rpc("has_permission", {
    p_wedding_id: wedding.data.id,
    p_area: "guests",
    p_action: "write",
  });
  if (may.error || may.data !== true) return null;
  return { db, userId, email, weddingId: wedding.data.id };
}
