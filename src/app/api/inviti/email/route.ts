import { after } from "next/server";
import type { Db } from "@/features/guests/data";
import { handleInviteEmail } from "@/features/invites/email/send";
import { getNow } from "@/lib/clock";
import { loadEmailService } from "@/lib/email";
import { createClient } from "@/lib/supabase/server";

/**
 * One invitation by email to one guest (FEAT-2026-026 plan section 5): a route and not a server action, because those
 * stop at 1 MB. Everything is in `features/invites/email/send.ts`; the types for the browser are in `answer.ts`.
 * `FUNCTION_MS` there is this same number: Next wants a literal here.
 */
export const maxDuration = 60;

async function session(): Promise<Db | null> {
  const db = (await createClient()) as unknown as Db;
  const { data } = await db.auth.getClaims();
  return data?.claims?.sub ? db : null;
}

export function POST(request: Request): Promise<Response> {
  return handleInviteEmail(request, {
    session,
    service: () => loadEmailService(),
    now: getNow,
    keepAlive: (work) => after(work),
  });
}
