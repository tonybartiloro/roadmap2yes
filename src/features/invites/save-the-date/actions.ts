"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { PALETTE_NUMBERS } from "@/domain/invites";
import type { Db } from "@/features/guests/data";
import { createClient } from "@/lib/supabase/server";
import {
  loadSaveTheDate,
  markSaveTheDate,
  MARK_ERROR,
  unmarkSaveTheDate,
  UNMARK_ERROR,
  type MarkResult,
  type SaveTheDateData,
  type UnmarkResult,
} from "./data";

/** Server actions of the save the date: session, shape check, then the database (RLS and the functions decide). */

const SESSION_EXPIRED = "La sessione è scaduta. Entra di nuovo e riprova.";

async function session(): Promise<{ db: Db; userId: string } | null> {
  const db = (await createClient()) as unknown as Db;
  const { data } = await db.auth.getClaims();
  return data?.claims?.sub ? { db, userId: data.claims.sub } : null;
}

const card = z
  .object({
    channel: z.enum(["video", "message"]),
    event: z.enum(["wedding", "party"]),
    style: z.enum(["ceralacca", "fioritura", "fedi", "nero-oro", "champagne", "luci"]),
    palette: z.literal(PALETTE_NUMBERS),
    couple: z.array(z.string().max(200)).min(1).max(2),
    date: z.string().max(10),
    town: z.string().max(200).nullable(),
    // the database normalises and checks; this only keeps the request small
    phrase: z.string().max(1000),
    message: z.string().max(5000),
  })
  .strict();

/** Read again while the sheet is open (BR4); null = it cannot be read now. */
export async function loadSaveTheDateAction(): Promise<SaveTheDateData | null> {
  const found = await session();
  if (!found) return null;
  try {
    return await loadSaveTheDate(found.db);
  } catch {
    return null;
  }
}

export async function markSaveTheDateAction(input: unknown): Promise<(MarkResult & { sentBy?: string })> {
  const parsed = z.object({ id: z.uuid(), card }).strict().safeParse(input);
  if (!parsed.success) return { ok: false, message: MARK_ERROR };
  const found = await session();
  if (!found) return { ok: false, message: SESSION_EXPIRED };
  const result = await markSaveTheDate(found.db, parsed.data.id, parsed.data.card);
  if (!result.ok) return result;
  revalidatePath("/invitati");
  return { ...result, sentBy: found.userId };
}

export async function unmarkSaveTheDateAction(input: unknown): Promise<UnmarkResult> {
  const parsed = z.object({ id: z.uuid() }).strict().safeParse(input);
  if (!parsed.success) return { ok: false, message: UNMARK_ERROR };
  const found = await session();
  if (!found) return { ok: false, message: SESSION_EXPIRED };
  const result = await unmarkSaveTheDate(found.db, parsed.data.id);
  if (result.ok) revalidatePath("/invitati");
  return result;
}
