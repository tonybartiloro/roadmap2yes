"use server";

import { z } from "zod";
import type { SentInvite } from "@/domain/invites/sent";
import type { ActionFailure, ActionResult } from "@/features/decisions/types";
import type { Db } from "@/features/guests/data";
import { createClient } from "@/lib/supabase/server";
import { loadSentInvites } from "./sent-data";

/**
 * "Inviti mandati" (FEAT-2026-026, T21), read when the couple opens it: session from the cookies, shape check, then
 * `invite_sent_list` with the USER'S client, which checks guests/read. Nothing is logged: a copy is full of names.
 */

const READ_ERROR = "Non sono riuscito a leggere gli inviti mandati. Riprova.";

const input = z
  .object({
    guestIds: z.array(z.guid()).min(1).max(1000),
    /** `next` of the page before, untouched (microseconds). */
    before: z.iso.datetime({ offset: true }).nullable(),
  })
  .strict();

const failure = (code: string, message: string): ActionFailure => ({ ok: false, code, message });

export async function sentInvitesAction(
  raw: unknown,
): Promise<ActionResult<{ items: SentInvite[]; next: string | null }>> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return failure("invalid", READ_ERROR);
  const db = (await createClient()) as unknown as Db;
  const { data } = await db.auth.getClaims();
  if (!data?.claims?.sub) {
    return failure("session", "La sessione è scaduta. Entra di nuovo: non hai perso nulla.");
  }
  const page = await loadSentInvites(db, parsed.data);
  if (page.ok) return { ok: true, data: { items: page.items, next: page.next } };
  return page.code === "forbidden"
    ? failure("forbidden", "Non hai il permesso di vedere gli inviti mandati.")
    : failure(page.code, READ_ERROR);
}
