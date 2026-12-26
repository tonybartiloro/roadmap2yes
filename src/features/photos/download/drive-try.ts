/**
 * Google does not say that a browser may read a file of Drive with its key (F10). One file is tried first: if the
 * browser is refused, all Drive's files go to the list of the missing ones, and their key is asked no more.
 */
import type { DownloadEntry, TransferDeps } from "./engine-transfer";

/** As it appears in the list of the missing files. */
export const DRIVE_REFUSED = "Da Google Drive, uno alla volta";

/** A refusal and a broken connection look the same: two tries, with the network there. */
const TRIES = 2;

export function tryingDrive(
  batch: TransferDeps["batch"],
  driveIds: ReadonlySet<string>,
  deps: { fetch: TransferDeps["fetch"]; isOnline: () => boolean },
) {
  let refused: boolean | null = null;
  const say = (id: string): DownloadEntry => ({ id, reason: DRIVE_REFUSED });

  async function reads(url: string, headers: Record<string, string> | undefined) {
    for (let tries = 0; tries < TRIES; tries++) {
      const controller = new AbortController();
      try {
        await deps.fetch(url, {
          headers,
          signal: controller.signal,
          cache: "no-store",
          credentials: "omit",
          referrerPolicy: "no-referrer",
        });
        // Any answer the browser may see is enough: its status is the download's business.
        return true;
      } catch {
        if (!deps.isOnline()) throw new Error("offline");
      } finally {
        controller.abort();
      }
    }
    return false;
  }

  return {
    async batch(ids: string[]): Promise<readonly DownloadEntry[] | null> {
      if (refused) {
        const others = ids.filter((id) => !driveIds.has(id));
        const entries = others.length ? await batch(others) : [];
        return entries && [...entries, ...ids.filter((id) => driveIds.has(id)).map(say)];
      }
      const entries = await batch(ids);
      if (!entries || refused === false) return entries;
      const first = entries.find((entry) => driveIds.has(entry.id) && "url" in entry);
      if (!first || !("url" in first)) return entries;
      refused = !(await reads(first.url, first.headers));
      return refused
        ? entries.map((entry) => (driveIds.has(entry.id) ? say(entry.id) : entry))
        : entries;
    },
    /** At every start and retry the browser is asked again. */
    again() {
      refused = null;
    },
  };
}
