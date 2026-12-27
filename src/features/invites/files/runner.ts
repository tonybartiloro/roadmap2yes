import type { InviteContent } from "@/domain/invites";
import type { FontFamilies } from "../scene/text";
import { abortable, isFull, videoFormat } from "./encoder";
import type { makeGif } from "./gif";
import { loadMusic } from "./music";
import type { makeVideo } from "./video";

/**
 * Makes the videos of the sheet and of the queue, one at a time (plan section 4). It holds at most two files: the
 * invitation on screen and the next one. With the page hidden the work stops; if meanwhile the phone took it away,
 * it starts again. Small on purpose: the muxer and the animation come only when a video is made.
 */

/** Work, hidden time excluded, after which the couple is offered the message alone (AC9). The video goes on. */
export const VIDEO_SLOW_MS = 60_000;
/** The same clock: here it stops, so a phone that will never finish does not run its battery down. */
export const VIDEO_STOP_MS = 5 * 60_000;
/** Losses in a row with the page always in view: then it is not the background, it is this phone. */
const MAX_LOSSES = 3;
const TICK_MS = 500;

export type VideoFailure = "unsupported" | "too-slow" | "too-big" | "error";
export type VideoState =
  | Readonly<{ phase: "idle" }>
  /** `percent`: whole number, 0 to 99. `slow`: past `VIDEO_SLOW_MS`, still working. */
  | Readonly<{ phase: "preparing"; percent: number; slow?: true }>
  | Readonly<{ phase: "ready"; file: File }>
  | Readonly<{ phase: "failed"; reason: VideoFailure }>;

export type VideoRunner = Readonly<{
  /** The state of the invitation on screen. Same object until it changes (`useSyncExternalStore`). */
  state(): VideoState;
  subscribe(listener: () => void): () => void;
  /** A video is being made or about to be, the one ahead included: the queue keeps its own animation still. */
  working(): boolean;
  /**
   * The invitation on screen now: ready at once if it was prepared ahead, otherwise its video starts. The file and
   * the work of any other invitation are dropped. Same content again: nothing happens, unless it had failed.
   */
  open(content: InviteContent): void;
  /** To call after `open`: prepared when the one on screen is finished. A new call replaces the one before. */
  ahead(content: InviteContent): void;
  /** "Annulla": stops everything and goes back to idle. `open` starts again. */
  cancel(): void;
  /** Leaves no work, file or listener behind. */
  dispose(): void;
}>;

type Job = {
  readonly key: string;
  readonly content: InviteContent;
  readonly stop: AbortController;
  state: VideoState;
  started: boolean;
};

const IDLE: VideoState = { phase: "idle" };
const START: VideoState = { phase: "preparing", percent: 0 };
/** This phone could not make the full size: the light one, in every sheet, until the page is loaded again. */
let weak = false;

const TOO_SLOW = new Error("Invitation video: too slow");

/** Undefined when the page is in view, or a promise for when it comes back. */
function hold(): Promise<void> | undefined {
  if (!document.hidden) return undefined;
  return new Promise((resolve) => {
    const look = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", look);
      resolve();
    };
    document.addEventListener("visibilitychange", look);
  });
}

/** Counts the time with the page in view. A frozen page adds at most one long tick. */
function workClock(onTick: (worked: number) => void) {
  let worked = 0;
  let last = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    if (!document.hidden) worked += Math.min(now - last, 10 * TICK_MS);
    last = now;
    onTick(worked);
  }, TICK_MS);
  return {
    reset: () => {
      worked = 0;
    },
    stop: () => clearInterval(timer),
  };
}

/** Keeps the screen on while a video is made, where the browser can. The system takes it back on a hidden page. */
function keepAwake(): () => void {
  let lock: WakeLockSentinel | null = null;
  let over = false;
  const ask = async () => {
    if (over || document.hidden || !("wakeLock" in navigator)) return;
    try {
      const mine = await navigator.wakeLock.request("screen");
      if (over) await mine.release();
      else lock = mine;
    } catch {
      // low battery or not allowed: the video is made anyway
    }
  };
  void ask();
  document.addEventListener("visibilitychange", ask);
  return () => {
    over = true;
    document.removeEventListener("visibilitychange", ask);
    lock?.release().catch(() => {});
  };
}

const lazyMake: typeof makeVideo = async (content, options) => {
  // a music that does not load is a video that did not work, with "Riprova": never one without it, unsaid
  const [{ makeVideo }, music] = await Promise.all([
    abortable(import("./video"), options.signal),
    content.music ? loadMusic(content.music, options.signal) : null,
  ]);
  return makeVideo(content, { ...options, music });
};

/** The reason of a `VideoError` or `GifError`, read without loading its file. */
const reasonOf = (error: unknown): unknown =>
  error instanceof Error && ["VideoError", "GifError"].includes(error.name) && "reason" in error
    ? error.reason
    : undefined;

const lazyGif: typeof makeGif = async (content, options) => {
  const { makeGif } = await abortable(import("./gif"), options.signal);
  return makeGif(content, options);
};

/**
 * The same runner for the GIFs of the emails, with the same states and limits. A GIF needs no encoder of the browser:
 * "unsupported" here means no WebGL.
 */
export function createGifRunner({
  fonts,
  make = lazyGif,
}: {
  fonts: FontFamilies;
  /** Tests only. */
  make?: typeof makeGif;
}): VideoRunner {
  return createVideoRunner({
    fonts,
    make: (content, { fonts, signal, onProgress, hold }) =>
      make(content, { fonts, signal, onProgress, hold }),
    // a GIF has one size of its own
    format: async () => ({ codec: "gif", width: 0, height: 0 }),
  });
}

export function createVideoRunner({
  fonts,
  make = lazyMake,
  format = videoFormat,
}: {
  fonts: FontFamilies;
  /** Tests only. */
  make?: typeof makeVideo;
  format?: typeof videoFormat;
}): VideoRunner {
  const listeners = new Set<() => void>();
  let current: Job | null = null;
  let next: Job | null = null;
  let busy = false;
  let disposed = false;

  const tell = () => {
    for (const listener of [...listeners]) listener();
  };
  const set = (job: Job, state: VideoState) => {
    if (job.stop.signal.aborted && job.stop.signal.reason !== TOO_SLOW) return;
    job.state = state;
    if (job === current || (job === next && state.phase !== "preparing")) tell();
  };
  const working = () => [current, next].some((job) => job?.state.phase === "preparing");
  const newJob = (key: string, content: InviteContent): Job => ({
    key,
    content,
    stop: new AbortController(),
    state: START,
    started: false,
  });
  const drop = (job: Job | null) => job?.stop.abort(new DOMException("Cancelled", "AbortError"));

  const work = async (job: Job) => {
    const { signal } = job.stop;
    let slow = false;
    /** For this video only: another failure may be of the moment. */
    let light = weak;
    const clock = workClock((worked) => {
      if (worked >= VIDEO_STOP_MS) job.stop.abort(TOO_SLOW);
      else if (worked >= VIDEO_SLOW_MS && !slow && job.state.phase === "preparing") {
        slow = true;
        set(job, { ...job.state, slow });
      }
    });
    const sleep = keepAwake();
    let hides = 0;
    const count = () => {
      if (document.hidden) hides++;
    };
    document.addEventListener("visibilitychange", count);
    const onProgress = (done: number) => {
      const percent = Math.min(99, Math.floor(done * 100));
      const { state } = job;
      if (
        state.phase !== "preparing" ||
        state.percent !== percent ||
        (state.slow ?? false) !== slow
      )
        set(job, { phase: "preparing", percent, ...(slow ? { slow } : {}) });
    };
    try {
      for (let losses = 0; ;) {
        const wait = hold();
        if (wait) await abortable(wait, signal);
        const before = hides;
        let full = false;
        try {
          // the light one may be missing where the full one works: then the full one again
          const found =
            (await abortable(format(light), signal)) ??
            (light ? await abortable(format(), signal) : null);
          if (!found) {
            // a "no" given to a page in the background is not an answer
            if (hides === before) return set(job, { phase: "failed", reason: "unsupported" });
          } else {
            full = isFull(found);
            const file = await make(job.content, {
              format: found,
              fonts,
              signal,
              onProgress,
              hold,
            });
            signal.throwIfAborted();
            return set(job, { phase: "ready", file });
          }
        } catch (error) {
          signal.throwIfAborted();
          const reason = reasonOf(error);
          if (error instanceof Error && error.name === "MusicError") {
            // the line, not the phone: no smaller video. Lost with the page away, it is asked for again
            if (hides === before) throw error;
          } else if (hides === before && full && !light && reason !== "unsupported") {
            // whatever went wrong, the light one asks less: it starts with the whole time and all its tries
            light = true;
            weak ||= reason === "lost" || reason === "heavy";
            losses = 0;
            slow = false;
            clock.reset();
          } else if (reason !== "lost" && reason !== "heavy") throw error;
          else if (hides === before && ++losses >= MAX_LOSSES) throw error;
        }
        if (hides !== before) {
          losses = 0;
          slow = false;
          clock.reset();
        }
        onProgress(0);
      }
    } catch (error) {
      const reason = reasonOf(error);
      set(job, {
        phase: "failed",
        reason:
          signal.reason === TOO_SLOW
            ? "too-slow"
            : reason === "unsupported" || reason === "too-big"
              ? reason
              : "error",
      });
    } finally {
      clock.stop();
      sleep();
      document.removeEventListener("visibilitychange", count);
    }
  };

  /** Starts the work that comes first, if nothing is running: a stopped one gives back its memory before. */
  const pump = () => {
    if (busy || disposed || !current) return;
    const job = !current.started ? current : current.state.phase === "preparing" ? null : next;
    if (!job || job.started) return;
    job.started = true;
    busy = true;
    void work(job).finally(() => {
      busy = false;
      pump();
    });
  };

  return {
    state: () => current?.state ?? IDLE,
    working,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open(content) {
      if (disposed) return;
      const key = JSON.stringify(content);
      if (current?.key === key && current.state.phase !== "failed") return;
      const prepared = next?.key === key && next.state.phase !== "failed" ? next : null;
      drop(current);
      if (next !== prepared) drop(next);
      next = null;
      current = prepared ?? newJob(key, content);
      tell();
      pump();
    },
    ahead(content) {
      if (disposed || !current) return;
      const key = JSON.stringify(content);
      if (key === current.key || key === next?.key) return;
      drop(next);
      const quiet = !working();
      next = newJob(key, content);
      if (quiet) tell();
      pump();
    },
    cancel() {
      drop(current);
      drop(next);
      current = null;
      next = null;
      tell();
    },
    dispose() {
      disposed = true;
      drop(current);
      drop(next);
      current = null;
      next = null;
      listeners.clear();
    },
  };
}
