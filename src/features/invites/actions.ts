"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { PALETTE_NUMBERS, TEXT_FIELDS, isMusicId, type MusicId } from "@/domain/invites";
import type { Db } from "@/features/guests/data";
import { createClient } from "@/lib/supabase/server";
import {
  loadInvites,
  saveSettings,
  saveText,
  SAVE_ERROR,
  type InvitesData,
  type SaveFailure,
  type SaveSettingsResult,
  type SaveTextResult,
  type SettingsPatch,
} from "./data";

/**
 * Server actions of the Inviti tab: session from the cookies, shape check, then the data function with the user's
 * client (RLS and the database functions decide). Nothing here logs, and a result never carries a text the couple wrote.
 */

const SESSION_EXPIRED = "La sessione è scaduta. Entra di nuovo: non hai perso nulla.";
const expired: SaveFailure = { ok: false, code: "session", message: SESSION_EXPIRED };
const broken: SaveFailure = { ok: false, code: "error", message: SAVE_ERROR };

async function session(): Promise<Db | null> {
  const db = (await createClient()) as unknown as Db;
  const { data } = await db.auth.getClaims();
  return data?.claims?.sub ? db : null;
}

const version = z.number().int().min(0);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const music = z.custom<MusicId>(isMusicId).nullable();
const settingsSchema = z
  .object({
    version,
    patch: z
      .object({
        wedding_style: z.enum(["ceralacca", "fioritura", "fedi"]),
        wedding_palette: z.number().int().min(1).max(PALETTE_NUMBERS.length),
        party_style: z.enum(["nero-oro", "champagne", "luci"]),
        party_palette: z.number().int().min(1).max(PALETTE_NUMBERS.length),
        ceremony_time: time.nullable(),
        party_time: time.nullable(),
        first_partner: z.union([z.literal(1), z.literal(2)]),
        wedding_music: music,
        party_music: music,
        save_the_date_music: music,
      })
      .partial()
      .strict(),
  })
  .strict();
const textSchema = z
  .object({
    event: z.enum(["wedding", "party"]),
    field: z.enum(TEXT_FIELDS),
    version,
    // the database normalises and checks; this only keeps the request small
    value: z.string().max(5000).nullable(),
  })
  .strict();

export async function saveSettingsAction(input: unknown): Promise<SaveSettingsResult> {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return broken;
  const db = await session();
  if (!db) return expired;
  const result = await saveSettings(db, parsed.data.version, parsed.data.patch as SettingsPatch);
  // the kept pages (`staleTimes`) show the texts and styles of before
  if (result.ok) revalidatePath("/invitati");
  return result;
}

export async function saveTextAction(input: unknown): Promise<SaveTextResult> {
  const parsed = textSchema.safeParse(input);
  if (!parsed.success) return broken;
  const db = await session();
  if (!db) return expired;
  const result = await saveText(db, parsed.data);
  // the kept pages (`staleTimes`) show the texts and styles of before
  if (result.ok) revalidatePath("/invitati");
  return result;
}

/** What the other partner saved, for the conflict dialog; null when it cannot be read now. */
export async function reloadInvitesAction(): Promise<InvitesData | null> {
  const db = await session();
  if (!db) return null;
  try {
    return await loadInvites(db);
  } catch {
    return null;
  }
}
