/** What a write does when it gets no answer: the network is gone, or the call fails on the way. */

/** A small file of the app that the proxy lets through: no session, no database, never cached. */
const PROBE = "/brand/mark.svg";
/** A request that takes longer than this is no answer. */
const PROBE_TIMEOUT_MS = 5000;
/** Waits between one try and the next; after the last one only a new connection starts again. */
const WAITS_MS = [2000, 5000, 10_000, 30_000, 60_000];

async function reachable(): Promise<boolean> {
  try {
    const answer = await fetch(PROBE, {
      method: "HEAD",
      cache: "no-store",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    return answer.ok;
  } catch {
    return false;
  }
}

/**
 * Reads the screen again, once the app answers. A `router.refresh()` that gets no answer makes
 * Next load the whole page anew (or the browser's error page), and what the person typed is gone:
 * `navigator.onLine` alone says nothing about a weak signal or a server out of reach.
 */
export function readAgain(refresh: () => void): void {
  let tries = 0;
  const onNewConnection = () =>
    window.addEventListener(
      "online",
      () => {
        tries = 0;
        void probe();
      },
      { once: true },
    );
  const probe = async (): Promise<void> => {
    if (!navigator.onLine) return onNewConnection();
    if (await reachable()) return refresh();
    const wait = WAITS_MS[tries++];
    if (wait === undefined) return onNewConnection();
    setTimeout(() => void probe(), wait);
  };
  void probe();
}

/** Next's own signals (a server action that redirects, e.g. to sign in) are not a lost write. */
const isNextSignal = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  "digest" in error &&
  String(error.digest).startsWith("NEXT_");

/** Runs a write: a rejection becomes `"lost"`. */
export async function attempt<T>(run: () => Promise<T>): Promise<T | "lost"> {
  try {
    return await run();
  } catch (error) {
    if (isNextSignal(error)) throw error;
    return "lost";
  }
}

/** `what` names the thing, feminine: "la presenza di Mario Rossi", "la nota su Villa Aurora". */
export const lostMessage = (what: string): string =>
  `Non so se ${what} è stata salvata. Controlla.`;
