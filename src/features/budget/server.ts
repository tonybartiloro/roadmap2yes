import "server-only";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getNow } from "@/lib/clock";
import { todayInRome, type PlainDate } from "@/lib/dates/plain-date";
import { createClient } from "@/lib/supabase/server";
import type { Db } from "./data";

/** `budget/write`: without it (or on an error) Soldi shows no commands. */
export async function canWriteBudget(db: Db): Promise<boolean> {
  const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (!wedding.data) return false;
  const allowed = await db.rpc("has_permission", {
    p_wedding_id: wedding.data.id,
    p_area: "budget",
    p_action: "write",
  });
  return allowed.data === true;
}

/**
 * Request context of the Budget pages: the user's client (RLS decides what is visible), who the
 * user is, and "today" in Europe/Rome from the injectable clock. Without a session the proxy has
 * normally redirected already; this is the second line.
 */
export async function pageContext(): Promise<{ db: Db; userId: string; today: PlainDate }> {
  // Per-user data: never prerendered at build time (the client factory reads env before cookies).
  await connection();
  const db = (await createClient()) as unknown as Db;
  const { data } = await db.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/accesso");
  return { db, userId, today: todayInRome(await getNow()) };
}
