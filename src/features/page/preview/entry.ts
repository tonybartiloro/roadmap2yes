/** Whether Inviti offers the wedding page. USER'S client; never throws. */
import type { Db } from "@/features/guests/data";

const NOT_MIGRATED = new Set(["42P01", "PGRST205"]);

/** False only for a database without the page yet: a failed read keeps the way in. */
export async function hasWeddingPage(db: Db): Promise<boolean> {
  try {
    const { error } = await db.from("wedding_page_parts").select("part").limit(1);
    return !(error?.code && NOT_MIGRATED.has(error.code));
  } catch {
    return true;
  }
}
