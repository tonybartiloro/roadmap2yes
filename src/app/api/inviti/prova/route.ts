import { after } from "next/server";
import type { Db } from "@/features/guests/data";
import { handleTestEmail } from "@/features/invites/test/send";
import { getNow } from "@/lib/clock";
import { loadEmailService, takeTestEmailSlot } from "@/lib/email";
import { createClient } from "@/lib/supabase/server";

/**
 * The email of "Manda una prova" (FEAT-2026-030): a route of its own, so that the one of the guests keeps taking no
 * address from a request. Everything is in `features/invites/test/send.ts`. `FUNCTION_MS` there is this same number.
 */
export const maxDuration = 60;

async function session(): Promise<{ db: Db; userId: string } | null> {
  const db = (await createClient()) as unknown as Db;
  const { data } = await db.auth.getClaims();
  const userId = data?.claims?.sub;
  return userId ? { db, userId } : null;
}

export function POST(request: Request): Promise<Response> {
  return handleTestEmail(request, {
    session,
    service: () => loadEmailService(),
    now: getNow,
    takeSlot: takeTestEmailSlot,
    keepAlive: (work) => after(work),
  });
}
