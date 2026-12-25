/** What a write does when it gets no answer: the network is gone, or the call fails on the way. */

/**
 * Reads the screen again, now or as soon as the connection is back: a reload while offline would
 * leave the app for the browser's error page.
 */
export function readAgain(refresh: () => void): void {
  if (navigator.onLine) refresh();
  else window.addEventListener("online", () => refresh(), { once: true });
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
