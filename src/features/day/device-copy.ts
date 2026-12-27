/**
 * The copy of the page of the wedding day on this phone (FEAT-2026-039), seen from the app. The service worker
 * (`public/sw.js`) writes it; names of the cache and of its entries are the same there. Everything here is safe to
 * call where the browser has none of it, and never throws.
 */
export const DAY_CACHE = "r2y-giorno-v1";
export const DAY_PATH = "/giorno";
const ON = "/__giorno/on";
const WORKER = "/sw.js";
const KEEP_MS = 14 * 24 * 60 * 60 * 1000;
export const RENEW_AFTER_MS = 6 * 60 * 60 * 1000;

export interface CopyState {
  readonly on: boolean;
  /** When the kept page was written on this phone. */
  readonly savedAt: number | null;
}

const OFF: CopyState = { on: false, savedAt: null };

export function copySupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "caches" in window &&
    Boolean(navigator.serviceWorker) &&
    typeof MessageChannel !== "undefined"
  );
}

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

/** One message to the worker, its answer, or `false` after `ms`. */
function ask(worker: ServiceWorker, type: "keep" | "refresh" | "forget", ms: number) {
  return new Promise<boolean>((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(false), ms);
    channel.port1.onmessage = (event: MessageEvent<{ ok?: boolean }>) => {
      clearTimeout(timer);
      resolve(event.data?.ok === true);
    };
    worker.postMessage({ type }, [channel.port2]);
  });
}

/** Switches the copy on and saves it now. `false` = not saved, and the switch stays off. */
export async function keepCopy(): Promise<boolean> {
  if (!copySupported()) return false;
  try {
    await navigator.serviceWorker.register(WORKER, { scope: "/", updateViaCache: "none" });
    const { active } = await navigator.serviceWorker.ready;
    return active ? await ask(active, "keep", 20_000) : false;
  } catch {
    return false;
  }
}

/** Saves a newer page where the copy is on and older than 6 hours. */
export async function renewCopy(now = Date.now()): Promise<boolean> {
  const state = await copyState();
  if (!state.on || now - (state.savedAt ?? 0) < RENEW_AFTER_MS || !copySupported()) return false;
  try {
    const { active } = await navigator.serviceWorker.ready;
    return active ? await ask(active, "refresh", 20_000) : false;
  } catch {
    return false;
  }
}

/**
 * Wipes the copy and removes the service worker: the switch, "Esci", a session that ended. A worker that also
 * carries the phone alerts stays: `features/alerts/subscription.ts` decides about those.
 */
export async function forgetCopy(): Promise<void> {
  try {
    if (typeof caches === "undefined") return;
    // first the cache: it does not depend on the worker answering
    const wipe = async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((n) => n.startsWith("r2y-giorno")).map((n) => caches.delete(n)),
      );
    };
    await wipe();
    const registrations = (await navigator.serviceWorker?.getRegistrations?.()) ?? [];
    for (const registration of registrations) {
      const worker = registration.active;
      if (!worker?.scriptURL.endsWith(WORKER)) continue;
      // a save in progress is cancelled by the worker, then it goes
      await ask(worker, "forget", 1_000);
      if (await registration.pushManager?.getSubscription()) continue;
      await registration.unregister();
    }
    await wipe();
  } catch {
    // nothing to do: the copy also ends by itself
  }
}
