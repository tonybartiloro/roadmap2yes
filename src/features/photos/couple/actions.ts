"use server";

import { photoFileRead } from "@/features/photos/public-rpc";
import { removeBatch } from "@/features/photos/removal";
import { openPhotoStorage } from "@/features/photos/service-store";
import { cleanName } from "@/domain/photos";
import { getNow } from "@/lib/clock";
import { StorageError } from "@/lib/storage/errors";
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
  if (!idList(ids)) return refused();
  const db = await createClient();
  const { data, error } = await db.rpc("photos_delete", { p_ids: ids });
  if (error) return refused(error.code);
  return { ok: true, count: (data as { count: number }).count };
}

const idList = (ids: unknown): ids is string[] =>
  Array.isArray(ids) && ids.length > 0 && ids.length <= 5000 && ids.every(isUuid);

/** "Nascondi": guests no longer see them (AC11). Repeating it is not an error. */
export async function hidePhotos(
  ids: string[],
): Promise<{ ok: true; count: number } | { ok: false; message: string }> {
  if (!idList(ids)) return refused();
  const db = await createClient();
  const { data, error } = await db.rpc("photos_hide", { p_ids: ids });
  if (error) return refused(error.code);
  return { ok: true, count: (data as { count: number }).count };
}

/** "Mostra", "Rimettila", "Va bene così": shown, and reports hide them no more (AC11, P1). */
export async function showPhotos(
  ids: string[],
): Promise<{ ok: true; count: number } | { ok: false; message: string }> {
  if (!idList(ids)) return refused();
  const db = await createClient();
  const { data, error } = await db.rpc("photos_show", { p_ids: ids });
  if (error) return refused(error.code);
  return { ok: true, count: (data as { count: number }).count };
}

/** "Elimina le prove" (AC8). `ids` = the ones going, so that the progress counts only them. */
export async function deleteTrialPhotos(): Promise<
  { ok: true; count: number; ids: string[] } | { ok: false; message: string }
> {
  const db = await createClient();
  const trials = await db.from("photos").select("id").eq("trial", true).neq("state", "deleting");
  const { data, error } = await db.rpc("photos_delete_all", { p_trial_only: true });
  if (error) return refused(error.code);
  const ids = (trials.data ?? []).map((row) => row.id);
  return { ok: true, count: (data as { count: number }).count, ids };
}

/**
 * One batch off the services; the page repeats it while something goes and something is left. `left` counts
 * only `ids`, the files of this action: older stuck ones are not its progress (REV-11).
 */
export async function removeStep(
  ids: string[],
): Promise<{ ok: true; removed: number; left: number } | { ok: false }> {
  if (!Array.isArray(ids) || ids.length > 5000 || !ids.every(isUuid)) return { ok: false };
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
  if (!batch) return { ok: false };
  let left = 0;
  // in pieces: the ids travel in the address of the request
  for (let from = 0; from < ids.length; from += 200) {
    const waiting = await db
      .from("photos")
      .select("id", { count: "exact", head: true })
      .in("id", ids.slice(from, from + 200))
      .eq("state", "deleting");
    if (waiting.error) return { ok: false };
    left += waiting.count ?? 0;
  }
  return { ok: true, removed: batch.removed, left };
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

/**
 * BR17: whether the service says the original is not there (removed by hand in Drive or Backblaze). Only a
 * clear "not found" says so; nothing is removed by itself.
 */
export async function checkOriginal(id: string): Promise<{ missing: boolean }> {
  const there = { missing: false };
  if (!isUuid(id)) return there;
  // the partner's own read says the file is theirs; only then the secret side is asked
  const db = await createClient();
  const own = await db
    .from("photos")
    .select("id")
    .eq("id", id)
    .in("state", ["ready", "hidden", "reported"])
    .maybeSingle();
  if (own.error || !own.data) return there;
  try {
    const stored = await photoFileRead(id);
    if (!stored || !stored.ref) return there;
    const opened = await openPhotoStorage(stored.service.id);
    if (!opened) return there;
    const response = await opened.storage.read(stored.ref, "bytes=0-0");
    await response.body?.cancel();
    return there;
  } catch (error) {
    const gone =
      error instanceof StorageError && (error.word === "NON-TROVATO" || error.status === 404);
    return { missing: gone };
  }
}
