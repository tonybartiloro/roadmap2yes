/**
 * What the two ways of "Scarica tutto" share: the addresses of the files, and one file from its address into a sink,
 * with the retries and the reasons to stop.
 *
 * An address and its headers may carry a key that can delete: they stay in memory, for the run only. Nothing here
 * logs, and no error message of the browser or of a service is ever kept: the reasons are our own words.
 */
import type { DownloadFile, Missed } from "@/domain/photos";

export type DownloadEntry =
  | {
      id: string;
      number: number;
      name: string;
      bytes: number;
      url: string;
      headers?: Record<string, string>;
    }
  | { id: string; reason: string };

export type TransferDeps = {
  /**
   * Addresses for at most `BATCH` ids. Null (or a throw) = no answer. A reason is shown to the couple as it is, so it
   * is a short sentence in Italian; the reason `"limit"` stops everything until another day.
   */
  batch: (ids: string[]) => Promise<readonly DownloadEntry[] | null>;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  isOnline: () => boolean;
  /** Ends after `ms`, or earlier when the signal aborts. */
  sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  now: () => number;
  /** Keeps the screen on; null when the browser cannot. */
  wakeLock: () => Promise<{ release: () => unknown } | null>;
};

export type Writer = {
  write: (chunk: Uint8Array<ArrayBuffer>) => Promise<void>;
  /** Only after this the file exists with its name. */
  commit: () => Promise<void>;
  abort: () => Promise<void>;
};

export type StopReason = "stopped" | "offline" | "limit" | "disk_full" | "permission" | "folder";

export const BATCH = 20;
export const PARALLEL = 3;
/** Tries of one file for a broken connection or a service that does not answer. */
const TRIES = 3;
const PAUSE_MS = 2000;
/** Said by Backblaze and by Google when there is nothing more for today. */
const LIMIT_TEXT = /cap[ _]?exceeded|quota[ _]?exceeded|downloadQuotaExceeded|dailyLimitExceeded/i;

export const MISSED = {
  network: "Non è arrivato: il collegamento si è interrotto",
  refused: "Lo spazio online non l'ha dato",
  gone: "Non è più nello spazio online",
  service: "Lo spazio online non risponde",
  size: "È arrivato con una dimensione diversa",
  save: "Il computer non ha permesso di salvarlo",
} as const;

export type Outcome = "done" | { missed: Missed } | { stop: StopReason };

/** The addresses of one run, asked 20 at a time as the files come near. */
export function addresses(deps: TransferDeps, queue: readonly DownloadFile[]) {
  const known = new Map<string, DownloadEntry>();
  let asking: Promise<unknown> = Promise.resolve();

  async function ask(ids: string[]): Promise<readonly DownloadEntry[] | null> {
    try {
      const entries = await deps.batch(ids);
      for (const entry of entries ?? []) known.set(entry.id, entry);
      return entries;
    } catch {
      return null;
    }
  }

  return {
    /** Null = our server did not answer; undefined = it said nothing about this file. */
    get(id: string): Promise<DownloadEntry | null | undefined> {
      // One question at a time: the files downloading together share the answer.
      const answer = asking.then(async () => {
        const cached = known.get(id);
        if (cached) return cached;
        const from = queue.findIndex((file) => file.id === id);
        const ids = [id];
        for (const file of queue.slice(from + 1)) {
          if (ids.length === BATCH) break;
          if (!known.has(file.id)) ids.push(file.id);
        }
        // Read from the answer itself: another file may `forget` while we wait.
        const entries = await ask(ids);
        return entries ? entries.find((entry) => entry.id === id) : null;
      });
      asking = answer;
      return answer;
    },
    /** After an expiry every address of the run is old: they are all asked again. */
    forget: () => known.clear(),
    reachable: async (id: string) => (await ask([id])) !== null,
  };
}

export type Addresses = ReturnType<typeof addresses>;

/** A disk that refuses, in our terms; the name of the error is all we read. */
export function diskStop(error: unknown): StopReason | null {
  const name = (error as { name?: unknown } | null)?.name;
  if (name === "QuotaExceededError") return "disk_full";
  if (name === "NotAllowedError" || name === "SecurityError") return "permission";
  if (name === "NotFoundError") return "folder";
  return null;
}

/**
 * One file into a new writer. `onBytes` says how much of this file is in, and goes back to 0 when it starts again.
 */
export async function transfer(
  deps: TransferDeps,
  ask: Addresses,
  file: DownloadFile,
  open: (name: string) => Promise<Writer>,
  signal: AbortSignal,
  onBytes: (bytes: number) => void,
): Promise<Outcome> {
  const missed = (reason: string): Outcome => ({
    missed: { id: file.id, name: file.name, bytes: file.bytes, reason },
  });
  const stopped: Outcome = { stop: "stopped" };
  const failed = (error: unknown): Outcome => {
    const stop = diskStop(error);
    return stop ? { stop } : missed(MISSED.save);
  };
  let tries = 0;
  let askedAgain = false;
  let wrongSize = false;

  for (;;) {
    if (signal.aborted) return stopped;
    onBytes(0);
    const entry = await ask.get(file.id);
    if (signal.aborted) return stopped;
    if (entry === null) return { stop: "offline" };
    if (entry === undefined) return missed(MISSED.refused);
    if (!("url" in entry))
      return entry.reason === "limit" ? { stop: "limit" } : missed(entry.reason);

    let response: Response | null = null;
    try {
      response = await deps.fetch(entry.url, {
        headers: entry.headers,
        signal,
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
    } catch {
      // No answer: the same as a connection broken halfway, below.
    }

    if (response && response.status !== 200) {
      const body = await response.text().catch(() => "");
      if (signal.aborted) return stopped;
      const { status } = response;
      if (LIMIT_TEXT.test(body)) return { stop: "limit" };
      if (status === 404) return missed(MISSED.gone);
      if (status === 429 || status >= 500) {
        if (++tries >= TRIES) return missed(MISSED.service);
        await deps.sleep(PAUSE_MS * tries, signal);
        continue;
      }
      // An expired address answers 400, 401 or 403, depending on the service.
      if (askedAgain) return missed(MISSED.refused);
      askedAgain = true;
      ask.forget();
      continue;
    }

    if (response) {
      let writer: Writer;
      try {
        writer = await open(file.name);
      } catch (error) {
        await response.body?.cancel().catch(() => {});
        return failed(error);
      }
      const reader = response.body?.getReader();
      const cancel = () => void reader?.cancel().catch(() => {});
      signal.addEventListener("abort", cancel);
      let received = 0;
      let broken = false;
      try {
        // More than expected is already wrong: no reason to read it all.
        while (reader && received <= file.bytes) {
          let chunk: Uint8Array<ArrayBuffer>;
          try {
            const next = await reader.read();
            if (next.done) break;
            chunk = next.value as Uint8Array<ArrayBuffer>;
          } catch {
            broken = true;
            break;
          }
          if (signal.aborted) break;
          await writer.write(chunk);
          received += chunk.byteLength;
          onBytes(received);
        }
        if (!signal.aborted && !broken && received === file.bytes) {
          await writer.commit();
          return "done";
        }
        await writer.abort();
      } catch (error) {
        await writer.abort().catch(() => {});
        return signal.aborted ? stopped : failed(error);
      } finally {
        signal.removeEventListener("abort", cancel);
        cancel();
      }
      if (signal.aborted) return stopped;
      if (!broken) {
        if (wrongSize) return missed(MISSED.size);
        wrongSize = true;
        continue;
      }
    }

    // The connection did not hold.
    if (signal.aborted) return stopped;
    if (!deps.isOnline()) return { stop: "offline" };
    if (++tries >= TRIES) {
      // Does our own server still answer? Then it is only this space that does not let the file through.
      return (await ask.reachable(file.id)) ? missed(MISSED.network) : { stop: "offline" };
    }
    await deps.sleep(PAUSE_MS * tries, signal);
  }
}

/**
 * The files, `PARALLEL` at a time, in order. It ends when all have an outcome, or at the first reason to stop, which
 * also aborts the others.
 */
export async function runQueue(
  queue: readonly DownloadFile[],
  run: AbortController,
  one: (file: DownloadFile) => Promise<Outcome>,
  onOutcome: (file: DownloadFile, outcome: "done" | { missed: Missed }) => void,
): Promise<StopReason | null> {
  let next = 0;
  let reason: StopReason | null = null;
  async function worker() {
    while (!run.signal.aborted && next < queue.length) {
      const file = queue[next++]!;
      const outcome = await one(file);
      if (outcome !== "done" && "stop" in outcome) {
        if (!run.signal.aborted) {
          reason = outcome.stop;
          run.abort();
        }
        return;
      }
      onOutcome(file, outcome);
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return reason;
}

/** The screen stays on while `work` runs. A browser that cannot, or says no, changes nothing. */
export async function awake<T>(deps: TransferDeps, work: () => Promise<T>): Promise<T> {
  const lock = await deps.wakeLock().catch(() => null);
  try {
    return await work();
  } finally {
    await Promise.resolve(lock?.release()).catch(() => {});
  }
}
