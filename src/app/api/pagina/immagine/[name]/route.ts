import { readPhoto } from "@/features/page/couple/data";
import type { Db } from "@/features/page/couple/types";
import { createClient } from "@/lib/supabase/server";

/** `{slot}-{size}-{stamp}`: the stamp changes at every save, so an address is for ever. */
const NAME = /^(cover|story)-(large|small)-([0-9a-f]{8})$/;

const NOT_FOUND = () => new Response(null, { status: 404 });

/** The couple's own photo, with their session (the database decides who reads it). */
export async function GET(_: Request, context: { params: Promise<{ name: string }> }) {
  const match = NAME.exec((await context.params).name);
  if (!match) return NOT_FOUND();
  const [, slot, size, stamp] = match as unknown as [
    string,
    "cover" | "story",
    "large" | "small",
    string,
  ];
  const db = (await createClient()) as unknown as Db;
  const bytes = await readPhoto(db, slot, size, stamp);
  if (!bytes) return NOT_FOUND();
  return new Response(bytes, {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
