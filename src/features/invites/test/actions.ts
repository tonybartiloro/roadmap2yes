"use server";

import { z } from "zod";
import {
  PALETTE_NUMBERS,
  STYLES,
  TEXT_FIELDS,
  isMusicId,
  isStyleId,
  isTime,
  type MusicId,
  type StyleId,
} from "@/domain/invites";
import type { Db } from "@/features/guests/data";
import { getNow } from "@/lib/clock";
import { createClient } from "@/lib/supabase/server";
import type { PrepareTestResult, TestScreen } from "./contract";
import { prepareTest } from "./prepare";

/**
 * "Manda una prova": session from the cookies, shape check, then the preparation with the USER'S client. It only reads,
 * and nothing is logged.
 */

// far over what the screen can hold: only to keep the request small
const text = z.string().max(5000).nullable();
const screenShape = z
  .object({
    event: z.enum(["wedding", "party"]),
    style: z.custom<StyleId>(isStyleId),
    palette: z.literal(PALETTE_NUMBERS),
    time: z
      .string()
      .refine(isTime)
      .transform((t) => t.slice(0, 5))
      .nullable(),
    music: z.custom<MusicId>(isMusicId).nullable(),
    first: z.union([z.literal(1), z.literal(2)]),
    texts: z.object(Object.fromEntries(TEXT_FIELDS.map((f) => [f, text])) as Record<(typeof TEXT_FIELDS)[number], typeof text>).strict(),
    guestIds: z
      .array(z.guid())
      .min(1)
      .max(500)
      .refine((ids) => new Set(ids).size === ids.length)
      .nullable(),
  })
  .strict()
  .refine((s) => STYLES[s.style].event === s.event);

export async function prepareTestAction(screen: TestScreen): Promise<PrepareTestResult> {
  const parsed = screenShape.safeParse(screen);
  if (!parsed.success) return { ok: false, why: "unavailable" };
  const db = (await createClient()) as unknown as Db;
  const { data } = await db.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return { ok: false, why: "session" };
  const email = typeof data.claims.email === "string" && data.claims.email !== "" ? data.claims.email : null;
  return prepareTest(db, parsed.data, { userId, email }, await getNow());
}
