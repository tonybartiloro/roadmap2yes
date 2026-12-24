import type { InviteContent } from "@/domain/invites";
import { createGifRunner, type VideoFailure } from "../files/runner";
import { inviteFonts } from "../fonts";
import type { TestEmailReply } from "./contract";

/** The browser side of the email of a test: the GIF of what was prepared, then `POST /api/inviti/prova`. */

export const TEST_EMAIL_URL = "/api/inviti/prova";

export type GifMade = { ok: true; file: File } | { ok: false; reason: VideoFailure };

/** One GIF, with the limits of the videos. Rejects when `signal` stops it. */
export function makeTestGif(
  content: InviteContent,
  signal: AbortSignal,
  createRunner: typeof createGifRunner = createGifRunner,
): Promise<GifMade> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const runner = createRunner({ fonts: inviteFonts });
    const stop = () => {
      runner.dispose();
      reject(signal.reason);
    };
    const end = (made: GifMade) => {
      signal.removeEventListener("abort", stop);
      runner.dispose();
      resolve(made);
    };
    signal.addEventListener("abort", stop, { once: true });
    runner.subscribe(() => {
      const state = runner.state();
      if (state.phase === "ready") end({ ok: true, file: state.file });
      else if (state.phase === "failed") end({ ok: false, reason: state.reason });
    });
    runner.open(content);
  });
}

/** The server stops at 60 s: past this no answer is coming (a dead connection, a phone that slept). */
const GIVE_UP_MS = 75_000;

/** Aborts after `GIVE_UP_MS` of clock: timers stand still while the phone sleeps, so waking looks at the clock too. */
function deadline(): { signal: AbortSignal; done: () => void } {
  const controller = new AbortController();
  const end = Date.now() + GIVE_UP_MS;
  const look = () => {
    if (Date.now() >= end) controller.abort();
  };
  const timer = setTimeout(() => controller.abort(), GIVE_UP_MS);
  document.addEventListener("visibilitychange", look);
  return {
    signal: controller.signal,
    done: () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", look);
    },
  };
}

/**
 * The answer is read at any status. Without one nobody knows whether the email left: `uncertain`, never tried again
 * from here. Only a 401 (no session) and a body refused for its size (413, from the platform) surely did not leave.
 */
export async function sendTestEmail(input: { ticket: string; to: string; gif: File }): Promise<TestEmailReply> {
  const form = new FormData();
  form.set("ticket", input.ticket);
  form.set("to", input.to.trim());
  form.set("gif", input.gif);
  const { signal, done } = deadline();
  try {
    const response = await fetch(TEST_EMAIL_URL, { method: "POST", body: form, signal });
    const reply = (await response.json().catch(() => null)) as TestEmailReply | null;
    if (reply?.kind === "sent" || reply?.kind === "uncertain" || reply?.kind === "refused") return reply;
    // without a session the answer is a bare 401, refused before anything is read
    if (response.status === 401) return { kind: "refused", why: "session" };
    return response.status === 413 ? { kind: "refused", why: "too_big" } : { kind: "uncertain" };
  } catch {
    return { kind: "uncertain" };
  } finally {
    done();
  }
}
