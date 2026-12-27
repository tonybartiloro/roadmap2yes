/**
 * What the app needs to know about the copy of the page of the wedding day (FEAT-2026-039). Apart from
 * `device-copy.ts` because the "Sei offline" notice reads it on every page, the guests' one included: the rest
 * is only for the couple.
 */
export const DAY_CACHE = "r2y-giorno-v1";
export const DAY_PATH = "/giorno";
const ON = "/__giorno/on";
const KEEP_MS = 14 * 24 * 60 * 60 * 1000;

export interface CopyState {
  readonly on: boolean;
  /** When the kept page was written on this phone. */
  readonly savedAt: number | null;
}

const OFF: CopyState = { on: false, savedAt: null };

/** Read from the cache itself: it works with no service worker running, and offline. */
export async function copyState(): Promise<CopyState> {
  try {
    if (typeof caches === "undefined" || !(await caches.has(DAY_CACHE))) return OFF;
    const cache = await caches.open(DAY_CACHE);
    if (!(await cache.match(ON))) return OFF;
    const kept = await cache.match(DAY_PATH, { ignoreVary: true });
    const saved = Number(kept?.headers.get("X-R2Y-Saved"));
    if (!kept || !(Date.now() - saved < KEEP_MS)) return OFF;
    return { on: true, savedAt: saved };
  } catch {
    return OFF;
  }
}
