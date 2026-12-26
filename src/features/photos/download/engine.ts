/**
 * "Scarica tutto" (AC14) without React: into a folder chosen by the couple, or as zip parts. Folder, network, clock and
 * wake lock come from outside; the browser's own are in `engine-browser.ts`.
 *
 * Both engines are a store for `useSyncExternalStore`: `subscribe` and `state`.
 */
import {
  cutParts,
  downloadOrder,
  missingCsv,
  MISSING_HEADER,
  MISSING_LIST_NAME,
  partFileName,
  partKey,
  resumePlan,
  type DownloadFile,
  type FolderEntry,
  type Missed,
} from "@/domain/photos";
import { crc32, zipBlob, type ZipEntry } from "@/lib/zip";
import {
  addresses,
  awake,
  diskStop,
  runQueue,
  transfer,
  type StopReason,
  type TransferDeps,
  type Writer,
} from "./engine-transfer";

export type { DownloadEntry, StopReason, TransferDeps, Writer } from "./engine-transfer";
export { BATCH, MISSED, PARALLEL } from "./engine-transfer";

export type Folder = {
  list: () => Promise<FolderEntry[]>;
  create: (name: string) => Promise<Writer>;
  /** The text of a file, null when there is none. */
  read: (name: string) => Promise<string | null>;
};

/** Byte progress is told at most this often; everything else at once. */
const EVERY_MS = 200;

function store<S>(initial: S, now: () => number) {
  let state = initial;
  let told = -Infinity;
  const listeners = new Set<() => void>();
  return {
    state: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    set(change: Partial<S>, progressOnly = false) {
      state = { ...state, ...change };
      if (progressOnly && now() - told < EVERY_MS) return;
      told = now();
      for (const listener of listeners) listener();
    },
  };
}

const total = (files: readonly { bytes: number }[]) =>
  files.reduce((sum, file) => sum + file.bytes, 0);

const inOrder = (missing: Map<string, Missed>, files: readonly DownloadFile[]) =>
  files.flatMap((file) => missing.get(file.id) ?? []);

export type FolderState = {
  status: "idle" | "running" | "done" | StopReason;
  totalFiles: number;
  totalBytes: number;
  /** Files in the folder, those of before included. */
  doneFiles: number;
  /** Bytes in the folder and arriving: what is left is `totalBytes - doneBytes`. */
  doneBytes: number;
  missing: readonly Missed[];
  /** The list of the missing files written in the folder, if any. */
  listName: string | null;
};

export function createFolderDownload(deps: TransferDeps, given: readonly DownloadFile[]) {
  const files = downloadOrder(given);
  const out = store<FolderState>(
    {
      status: "idle",
      totalFiles: files.length,
      totalBytes: total(files),
      doneFiles: 0,
      doneBytes: 0,
      missing: [],
      listName: null,
    },
    deps.now,
  );
  let run: AbortController | null = null;
  let ending: Promise<void> = Promise.resolve();

  /** The list is ours when it begins as ours does: another file of that name is left as it is. */
  async function writeList(folder: Folder, missing: readonly Missed[]): Promise<string | null> {
    for (const name of [MISSING_LIST_NAME, MISSING_LIST_NAME.replace(".csv", "-scarica.csv")]) {
      const old = await folder.read(name);
      // `Blob.text()` takes the BOM away.
      if (old !== null && !old.replace(/^\uFEFF/, "").startsWith(MISSING_HEADER.slice(1))) continue;
      // Nothing missing any more: an old list of ours is emptied, not left to mislead.
      if (!missing.length && old === null) return null;
      const writer = await folder.create(name);
      await writer.write(new TextEncoder().encode(missingCsv(missing)));
      await writer.commit();
      return missing.length ? name : null;
    }
    return null;
  }

  async function download(folder: Folder, controller: AbortController): Promise<void> {
    const { signal } = controller;
    out.set({ status: "running", missing: [], listName: null, doneFiles: 0, doneBytes: 0 });
    let listing: FolderEntry[];
    try {
      listing = await folder.list();
    } catch (error) {
      if (!signal.aborted) out.set({ status: diskStop(error) ?? "folder" });
      return;
    }
    if (signal.aborted) return;
    const { done, todo } = resumePlan(files, listing);
    let doneFiles = done.length;
    let doneBytes = total(done);
    const arriving = new Map<string, number>();
    const missing = new Map<string, Missed>();
    const progress = (progressOnly: boolean) =>
      out.set(
        {
          doneFiles,
          doneBytes: doneBytes + [...arriving.values()].reduce((sum, bytes) => sum + bytes, 0),
          missing: inOrder(missing, files),
        },
        progressOnly,
      );
    progress(false);

    const ask = addresses(deps, todo);
    const reason = await runQueue(
      todo,
      controller,
      (file) =>
        transfer(deps, ask, file, folder.create, signal, (bytes) => {
          arriving.set(file.id, bytes);
          progress(true);
        }),
      (file, outcome) => {
        arriving.delete(file.id);
        if (outcome === "done") {
          doneFiles += 1;
          doneBytes += file.bytes;
        } else missing.set(file.id, outcome.missed);
        progress(false);
      },
    );
    arriving.clear();
    progress(false);
    ask.forget();
    // `stop` and `networkLost` have already said why.
    if (reason) out.set({ status: reason });
    if (signal.aborted) return;
    try {
      out.set({ listName: await writeList(folder, out.state().missing) });
    } catch (error) {
      const stop = diskStop(error);
      if (stop) return out.set({ status: stop });
    }
    if (!signal.aborted) out.set({ status: "done" });
  }

  function halt(status: "stopped" | "offline") {
    if (!run || run.signal.aborted || out.state().status !== "running") return;
    run.abort();
    out.set({ status });
  }

  return {
    subscribe: out.subscribe,
    state: out.state,
    /**
     * Starts, resumes and retries: the folder is looked at again each time. Call it with a folder of the same files or
     * with an empty one.
     */
    start(folder: Folder): Promise<void> {
      if (run && !run.signal.aborted && out.state().status === "running") return ending;
      const controller = new AbortController();
      run = controller;
      out.set({ status: "running" });
      // A stopped run may still be closing its files.
      ending = ending.then(() => awake(deps, () => download(folder, controller)));
      return ending;
    },
    stop: () => halt("stopped"),
    /** For the browser's `offline` event: a stalled download may not notice by itself. */
    networkLost: () => halt("offline"),
  };
}

export type PartStatus = "todo" | "running" | "done" | "partial" | "failed";

export type ZipPart = {
  files: number;
  bytes: number;
  doneBytes: number;
  /** `done` = the tick; `partial` = saved without some files; `failed` = nothing saved. */
  status: PartStatus;
};

export type ZipState = {
  status: "idle" | "running" | StopReason;
  totalFiles: number;
  totalBytes: number;
  parts: readonly ZipPart[];
  missing: readonly Missed[];
};

export type ZipDeps = TransferDeps & {
  /** Gives the zip to the browser; the answer lets it go from memory. */
  save: (zip: Blob, name: string) => () => void;
  /** The keys of the parts already downloaded, kept by the browser. */
  ticks: { read: () => readonly string[]; write: (keys: string[]) => void };
};

/** `partBytes` is for the tests: the app uses `ZIP_PART_BYTES`. */
export function createZipDownload(
  deps: ZipDeps,
  given: readonly DownloadFile[],
  partBytes?: number,
) {
  const files = downloadOrder(given);
  const parts = cutParts(files, partBytes);
  const readTicks = () => {
    try {
      return new Set(deps.ticks.read());
    } catch {
      return new Set<string>();
    }
  };
  const ticked = readTicks();
  const out = store<ZipState>(
    {
      status: "idle",
      totalFiles: files.length,
      totalBytes: total(files),
      parts: parts.map((part) => {
        const done = ticked.has(partKey(part));
        const bytes = total(part);
        return {
          files: part.length,
          bytes,
          doneBytes: done ? bytes : 0,
          status: done ? "done" : "todo",
        };
      }),
      missing: [],
    },
    deps.now,
  );
  const missing = new Map<string, Missed>();
  let run: AbortController | null = null;
  let ending: Promise<void> = Promise.resolve();
  let release: (() => void) | null = null;

  const setPart = (index: number, change: Partial<ZipPart>, progressOnly = false) =>
    out.set(
      { parts: out.state().parts.map((p, i) => (i === index ? { ...p, ...change } : p)) },
      progressOnly,
    );

  function tick(index: number, done: boolean) {
    const key = partKey(parts[index]!);
    if (done) ticked.add(key);
    else ticked.delete(key);
    // Only the keys of parts that still exist. A browser that refuses to remember loses only the tick.
    try {
      deps.ticks.write(parts.map(partKey).filter((k) => ticked.has(k)));
    } catch {}
  }

  const letGo = () => {
    release?.();
    release = null;
  };

  async function downloadOne(index: number, controller: AbortController): Promise<boolean> {
    const part = parts[index]!;
    const { signal } = controller;
    letGo();
    tick(index, false);
    for (const file of part) missing.delete(file.id);
    out.set({ missing: inOrder(missing, files) });
    setPart(index, { status: "running", doneBytes: 0 });

    const arrived = new Map<number, ZipEntry>();
    const bytes = new Map<string, number>();
    const lost: Missed[] = [];
    const ask = addresses(deps, part);
    const reason = await runQueue(
      part,
      controller,
      (file) => {
        const open = async (name: string): Promise<Writer> => {
          let chunks: Uint8Array<ArrayBuffer>[] = [];
          let crc = 0;
          return {
            write: async (chunk) => {
              chunks.push(chunk);
              crc = crc32(chunk, crc);
            },
            commit: async () => {
              const modified = new Date(deps.now());
              arrived.set(file.number, { name, data: new Blob(chunks), crc, modified });
              chunks = [];
            },
            abort: async () => {
              chunks = [];
            },
          };
        };
        return transfer(deps, ask, file, open, signal, (received) => {
          bytes.set(file.id, received);
          const doneBytes = [...bytes.values()].reduce((sum, b) => sum + b, 0);
          setPart(index, { doneBytes }, true);
        });
      },
      (_file, outcome) => {
        if (outcome !== "done") lost.push(outcome.missed);
      },
    );
    ask.forget();

    for (const miss of lost) missing.set(miss.id, miss);
    out.set({ missing: inOrder(missing, files) });
    const nothing = signal.aborted || arrived.size === 0;
    if (!nothing) {
      try {
        const entries = part.flatMap((file) => arrived.get(file.number) ?? []);
        release = deps.save(zipBlob(entries), partFileName(index, parts.length));
      } catch {
        setPart(index, { status: "failed", doneBytes: 0 });
        return true;
      }
    }
    arrived.clear();
    const complete = !nothing && lost.length === 0;
    if (complete) tick(index, true);
    setPart(index, {
      status: complete ? "done" : nothing ? "failed" : "partial",
      doneBytes: nothing ? 0 : out.state().parts[index]!.bytes,
    });
    if (reason) out.set({ status: reason });
    return !signal.aborted;
  }

  function start(indexes: () => number[]): Promise<void> {
    if (run && !run.signal.aborted && out.state().status === "running") return ending;
    const controller = new AbortController();
    run = controller;
    out.set({ status: "running" });
    ending = ending.then(() =>
      awake(deps, async () => {
        for (const index of indexes()) {
          if (controller.signal.aborted || !(await downloadOne(index, controller))) break;
        }
        if (!controller.signal.aborted) out.set({ status: "idle" });
      }),
    );
    return ending;
  }

  function halt(status: "stopped" | "offline") {
    if (!run || run.signal.aborted || out.state().status !== "running") return;
    run.abort();
    out.set({ status });
  }

  return {
    subscribe: out.subscribe,
    state: out.state,
    /** One part, also again ("Riprova"). Ignored while another is running. */
    downloadPart: (index: number) => start(() => (parts[index] ? [index] : [])),
    /** "Scarica le parti": those without a tick, one after the other. */
    downloadAll: () =>
      start(() =>
        out.state().parts.flatMap((part, index) => (part.status === "done" ? [] : [index])),
      ),
    stop: () => halt("stopped"),
    networkLost: () => halt("offline"),
    /** On leaving the page: stops and frees the last zip. */
    dispose() {
      halt("stopped");
      letGo();
    },
  };
}
