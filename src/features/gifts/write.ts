import { attempt, lostMessage, readAgain } from "@/components/lost-write";
import type { GiftsFailure } from "./types";

/** Code of a write that got no answer: its message already names the gift. */
export const LOST = "lost";

/**
 * Runs a write of the gift list: with no answer (network gone, call failed on the way) it becomes a
 * failure that names `what` (feminine: "la voce «Piatti»") and the page is read again.
 */
export async function write<R>(
  what: string,
  run: () => Promise<R>,
  refresh: () => void,
): Promise<R | GiftsFailure> {
  const result = await attempt(run);
  if (result !== "lost") return result;
  readAgain(refresh);
  return { ok: false, code: LOST, message: lostMessage(what) };
}

/** What the conflict dialog says was changed, with the gift's name. */
export const conflictSubject = (name: string): string => `questo elemento («${name}»)`;
