"use server";

import { isUuid } from "@/features/photos/couple/model";
import { noteStorageFailure, openPhotoStorage } from "@/features/photos/service-store";
import { StorageError } from "@/lib/storage/errors";
import { createClient } from "@/lib/supabase/server";
import { BATCH, MISSED, type DownloadEntry } from "./engine-transfer";
import { readFiles } from "./files";

/**
 * Where the browser reads at most 20 originals (AC14). No byte passes through us. The permission is checked at
 * every call, the rows are read with the partner's own session, and only then a space is opened: a space with no
 * file wanted is never opened, so Google's key is asked only for a file of Drive.
 *
 * What goes back may carry that key: nothing here logs it, keeps it or puts it in an error, and it is never
 * revoked (revoking it would disconnect Drive). Null = no answer.
 */
export async function downloadBatch(ids: string[]): Promise<DownloadEntry[] | null> {
  if (!Array.isArray(ids) || !ids.length || ids.length > BATCH || !ids.every(isUuid)) return null;
  const all = (reason: string) => ids.map((id) => ({ id, reason }));
  try {
    const db = await createClient();
    const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
    if (wedding.error) return null;
    const allowed = wedding.data
      ? await db.rpc("has_permission", {
          p_wedding_id: wedding.data.id,
          p_area: "guests",
          p_action: "write",
        })
      : null;
    if (allowed?.error) return null;
    if (!wedding.data || allowed?.data !== true) return all("Serve il permesso di modifica");
    const weddingId = wedding.data.id;

    const files = await readFiles(db, weddingId, ids);
    const services = await db
      .from("photo_services")
      .select("id, state")
      .eq("wedding_id", weddingId);
    if (services.error) return null;
    const live = new Set(services.data.filter((s) => s.state !== "off").map((s) => s.id));

    const opened = new Map<string, ReturnType<typeof openPhotoStorage>>();
    const byId = new Map(files.map((file) => [file.id, file]));
    const entries: DownloadEntry[] = [];
    for (const id of ids) {
      const file = byId.get(id);
      if (!file) {
        entries.push({ id, reason: "Non è più tra le vostre foto" });
        continue;
      }
      if (!live.has(file.serviceId)) {
        entries.push({ id, reason: "Il suo spazio è scollegato" });
        continue;
      }
      let space = opened.get(file.serviceId);
      if (!space) {
        space = openPhotoStorage(file.serviceId);
        opened.set(file.serviceId, space);
      }
      const found = await space;
      if (!found || found.service.wedding_id !== weddingId) {
        entries.push({ id, reason: MISSED.service });
        continue;
      }
      try {
        const { url, headers } = await found.storage.directRead(file.ref);
        const { number, name, bytes } = file;
        entries.push({ id, number, name, bytes, url, ...(headers ? { headers } : {}) });
      } catch (error) {
        await noteStorageFailure(found.service, 6, error);
        const limit = error instanceof StorageError && error.word === "LIMITE";
        entries.push({ id, reason: limit ? "limit" : MISSED.service });
      }
    }
    return entries;
  } catch {
    return null;
  }
}
