"use server";

import { createClient } from "@/lib/supabase/server";

/** The files that are really there: not the ones still being sent or already going away. */
const SENT = ["ready", "hidden", "reported"];

/**
 * How many photos and videos each of these people of the list sent from their personal link (BR8), with the
 * reader's own session (RLS). Only who has some is in the answer. A database that does not answer, or is behind
 * the code, gives an empty one: the confirmation then says nothing about photos.
 */
export async function guestFileCounts(guestIds: string[]): Promise<Record<string, number>> {
  try {
    const wanted = new Set(Array.isArray(guestIds) ? guestIds.map(String) : []);
    if (wanted.size === 0) return {};
    const db = await createClient();
    // All the people who uploaded, then the wanted ones: a long list of ids would not fit in the address.
    const uploaders = await db
      .from("photo_uploaders")
      .select("id, guest_id")
      .not("guest_id", "is", null);
    if (uploaders.error) return {};
    const theirs = uploaders.data.filter((row) => wanted.has(row.guest_id!));
    const counts: Record<string, number> = {};
    for (const { id, guest_id } of theirs) {
      const files = await db
        .from("photos")
        .select("id", { count: "exact", head: true })
        .eq("uploader_id", id)
        .in("state", SENT);
      if (files.error) return {};
      if (files.count) counts[guest_id!] = (counts[guest_id!] ?? 0) + files.count;
    }
    return counts;
  } catch {
    return {};
  }
}
