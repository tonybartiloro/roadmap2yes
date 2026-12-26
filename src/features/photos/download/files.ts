/**
 * What "Scarica tutto" reads (AC14), with the partner's own session (RLS): the files that arrived, never a trial,
 * with the names of the single download (`photo_file_read`). The caller has already checked the permission.
 */
import "server-only";
import { fileName, type DownloadFile } from "@/domain/photos";
import { allPages, chunk } from "@/lib/supabase/all-pages";
import type { createClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;

export type StoredFile = DownloadFile & { serviceId: string; ref: string; hidden: boolean };

/** Arrived and not going away: hidden and reported ones too. */
const SENT = ["ready", "hidden", "reported"];

export async function readFiles(
  db: Db,
  weddingId: string,
  ids?: readonly string[],
): Promise<StoredFile[]> {
  const rows = await allPages((from, to) => {
    let query = db
      .from("photos")
      .select(
        "id, uploader_id, service_id, state, mime, remote_ref, seq, real_bytes, declared_bytes, created_at",
      )
      .eq("wedding_id", weddingId)
      .in("state", SENT)
      .eq("trial", false)
      .not("finished_at", "is", null)
      .not("remote_ref", "is", null);
    if (ids) query = query.in("id", [...ids]);
    return query.order("seq", { ascending: true }).range(from, to);
  });

  const names = new Map<string, string | null>();
  for (const part of chunk([...new Set(rows.map((row) => row.uploader_id))])) {
    const uploaders = await db.from("photo_uploaders").select("id, name, guest_id").in("id", part);
    if (uploaders.error) throw uploaders.error;
    const guestIds = uploaders.data.flatMap((u) => (u.guest_id ? [u.guest_id] : []));
    const listed = new Map<string, string>();
    if (guestIds.length) {
      const guests = await db.from("guests").select("id, first_name, last_name").in("id", guestIds);
      if (guests.error) throw guests.error;
      for (const g of guests.data) {
        listed.set(g.id, [g.first_name, g.last_name].filter(Boolean).join(" "));
      }
    }
    for (const u of uploaders.data) {
      names.set(u.id, u.guest_id ? (listed.get(u.guest_id) ?? null) : u.name);
    }
  }

  return rows.map((row) => ({
    id: row.id,
    number: Number(row.seq),
    name: fileName({
      at: new Date(row.created_at),
      name: names.get(row.uploader_id) ?? null,
      n: Number(row.seq),
      mime: row.mime,
    }),
    bytes: row.real_bytes ?? row.declared_bytes,
    serviceId: row.service_id,
    ref: row.remote_ref!,
    hidden: row.state !== "ready",
  }));
}
