import { toast } from "sonner";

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
  // On an old page Next would load everything anew at once: the notice and what was typed would go.
  if (oldPage) return;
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

/** Next's answer to a write of an older version of the app. By name, like the signals above. */
const isUnrecognizedAction = (error: unknown): boolean =>
  error instanceof Error && error.name === "UnrecognizedActionError";

let oldPage = false;

/** The app was published again while this page was open: the server no longer knows its writes. Only a reload helps. */
export const isOldPage = (): boolean => oldPage;

/**
 * Runs a write: a rejection becomes `"lost"`. On an old page nothing was written, and trying again is useless: a
 * notice says to reload. `quiet` = the caller says it itself (`isOldPage`).
 */
export async function attempt<T>(
  run: () => Promise<T>,
  { quiet = false }: { quiet?: boolean } = {},
): Promise<T | "lost"> {
  try {
    return await run();
  } catch (error) {
    if (isNextSignal(error)) throw error;
    if (isUnrecognizedAction(error)) {
      oldPage = true;
      if (!quiet) {
        toast.error("C'è una versione nuova dell'app. Ricarica la pagina per continuare.", {
          id: "old-page",
          duration: Infinity,
          action: { label: "Ricarica", onClick: () => window.location.reload() },
        });
      }
    }
    return "lost";
  }
}

/** `what` names the thing, feminine: "la presenza di Mario Rossi", "la nota su Villa Aurora". */
export const lostMessage = (what: string): string =>
  oldPage
    ? `${what.charAt(0).toUpperCase()}${what.slice(1)} non è stata salvata: questa pagina è vecchia.`
    : `Non so se ${what} è stata salvata. Controlla.`;
