"use server";

import { revalidatePath } from "next/cache";
import type { MapDrawing } from "@/domain/page/contract";
import type { PlaceSearch } from "@/features/page/map/services";
import { createClient } from "@/lib/supabase/server";
import * as data from "./data";
import { schemas } from "./schemas";
import type { ActionResult, Db, VersionedResult } from "./types";

/**
 * Server actions of the couple's page. Each one: shape check, session from the cookies, then the data
 * function with the USER'S client (RLS and the database functions decide).
 */

const SESSION_EXPIRED = "La sessione è scaduta. Entra di nuovo: non hai perso nulla.";
const GENERIC = "Non sono riuscito a salvare. Riprova tra un attimo.";

async function session(): Promise<{ db: Db; userId: string } | null> {
  const db = (await createClient()) as unknown as Db;
  const { data: claims } = await db.auth.getClaims();
  const userId = claims?.claims?.sub;
  return userId ? { db, userId } : null;
}

const expired = { ok: false, code: "session", message: SESSION_EXPIRED } as const;
const invalid = { ok: false, code: "invalid", message: GENERIC } as const;

function refreshed<T extends { ok: boolean }>(result: T): T {
  if (result.ok) {
    revalidatePath("/invitati");
    revalidatePath("/invitati/pagina");
  }
  return result;
}

export async function searchPlaceAction(input: unknown): Promise<PlaceSearch> {
  const parsed = schemas.search.safeParse(input);
  const ctx = parsed.success ? await session() : null;
  return parsed.success && ctx ? data.search(ctx.db, parsed.data.text) : { status: "down" };
}

/** The drawing to move the pin on; nothing is saved. */
export async function drawMapAction(input: unknown): Promise<MapDrawing | null> {
  const parsed = schemas.point.safeParse(input);
  const ctx = parsed.success ? await session() : null;
  return parsed.success && ctx ? data.draw(ctx.db, parsed.data) : null;
}

export async function savePlaceAction(input: unknown): Promise<data.PlaceResult> {
  const parsed = schemas.place.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.savePlace(ctx.db, ctx.userId, parsed.data));
}

export async function saveStoryAction(input: unknown): Promise<VersionedResult> {
  const parsed = schemas.story.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.saveStory(ctx.db, ctx.userId, parsed.data));
}

export async function saveDressAction(input: unknown): Promise<VersionedResult> {
  const parsed = schemas.dress.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.saveDress(ctx.db, ctx.userId, parsed.data));
}

export async function showPartAction(input: unknown): Promise<ActionResult<{ visible: boolean }>> {
  const parsed = schemas.show.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.showPart(ctx.db, parsed.data.part, parsed.data.visible));
}

/** `slot`, `version` and the two JPEG files made in the browser: under 1 MB in all. */
export async function savePhotoAction(form: FormData): Promise<data.PhotoResult> {
  const parsed = schemas.photo.safeParse({ slot: form.get("slot"), version: form.get("version") });
  const large = form.get("large");
  const small = form.get("small");
  if (!parsed.success || !(large instanceof Blob) || !(small instanceof Blob)) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(
    await data.savePhoto(ctx.db, ctx.userId, {
      ...parsed.data,
      large: new Uint8Array(await large.arrayBuffer()),
      small: new Uint8Array(await small.arrayBuffer()),
    }),
  );
}

export async function removePhotoAction(input: unknown): Promise<VersionedResult> {
  const parsed = schemas.remove.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.removePhoto(ctx.db, ctx.userId, parsed.data));
}
