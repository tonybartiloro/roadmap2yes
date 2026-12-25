"use server";

import { removeBatch } from "@/features/photos/removal";
import { cleanName } from "@/domain/photos";
import { getNow } from "@/lib/clock";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "./model";

/**
 * The writes of Invitati > Foto. The database checks `guests/write` in every RPC; taking files off the services
 * needs the secret key, so the permission is checked here before it (AC7).
 */
export type Result = { ok: true } | { ok: false; message: string };

const FORBIDDEN = "Non avete il permesso di cambiare le foto.";
const FAILED = "Non è andata. Riprovate tra poco.";
const refused = (code?: string) => ({
  ok: false as const,
  message: code === "42501" ? FORBIDDEN : FAILED,
});

/** Hidden at once, space back; `removeStep` then takes them off the services. */
export async function deletePhotos(
  ids: string[],
): Promise<{ ok: true; count: number } | { ok: false; message: string }> {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 5000 || !ids.every(isUuid)) {
    return refused();
  }
  const db = await createClient();
  const { data, error } = await db.rpc("photos_delete", { p_ids: ids });
  if (error) return refused(error.code);
  return { ok: true, count: (data as { count: number }).count };
}

/** "Elimina le prove" (AC8). */
export async function deleteTrialPhotos(): Promise<
  { ok: true; count: number } | { ok: false; message: string }
> {
  const db = await createClient();
  const { data, error } = await db.rpc("photos_delete_all", { p_trial_only: true });
  if (error) return refused(error.code);
  return { ok: true, count: (data as { count: number }).count };
}

/** One batch off the services; the page repeats it while something goes and something is left. */
export async function removeStep(): Promise<
  { ok: true; removed: number; left: number } | { ok: false }
> {
  const db = await createClient();
  const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (wedding.error || !wedding.data) return { ok: false };
  const allowed = await db.rpc("has_permission", {
    p_wedding_id: wedding.data.id,
    p_area: "guests",
    p_action: "write",
  });
  if (allowed.data !== true) return { ok: false };
  const batch = await removeBatch({ limit: 20, now: await getNow(), weddingId: wedding.data.id });
  return batch ? { ok: true, removed: batch.removed, left: batch.left } : { ok: false };
}

export async function renameUploader(id: string, name: string): Promise<Result> {
  const clean = cleanName(String(name));
  if (!clean) return { ok: false, message: "Scrivete un nome da 2 a 40 caratteri." };
  if (!isUuid(id)) return refused();
  const db = await createClient();
  const { error } = await db.rpc("photo_uploader_rename", { p_id: id, p_name: clean });
  if (!error) return { ok: true };
  if (error.message === "invalid_field") {
    return { ok: false, message: "Scrivete un nome da 2 a 40 caratteri." };
  }
  return refused(error.code);
}

/** "Blocca" / "Sblocca" (AC9). */
export async function blockUploader(id: string, on: boolean): Promise<Result> {
  if (!isUuid(id)) return refused();
  const db = await createClient();
  const { error } = await db.rpc("photo_uploader_block", { p_id: id, p_on: on === true });
  return error ? refused(error.code) : { ok: true };
}
