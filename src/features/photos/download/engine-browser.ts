/**
 * The browser's side of "Scarica tutto": the chosen folder, the clock, the screen kept awake, the save of a zip and
 * the ticks.
 */
import type { Folder, TransferDeps, Writer, ZipDeps } from "./engine";

const TEMPORARY = ".parziale";

type Handle = FileSystemFileHandle & { move?: (name: string) => Promise<void> };

/**
 * A file gets its name only when complete: it is written as `name.parziale` and then renamed. A browser that cannot
 * rename writes under the name itself: the content still arrives all at once at `close`, but the empty file shows.
 * The only entries ever removed are those this run has just made and our own temporaries.
 */
export function folderFromHandle(directory: FileSystemDirectoryHandle): Folder {
  let canRename = true;

  const existing = (name: string): Promise<Handle | null> =>
    directory.getFileHandle(name).catch((error: unknown) => {
      if ((error as DOMException).name === "NotFoundError") return null;
      throw error;
    });
  const remove = (name: string) => directory.removeEntry(name).catch(() => {});

  async function direct(name: string): Promise<Writer> {
    const isNew = (await existing(name)) === null;
    const handle = await directory.getFileHandle(name, { create: true });
    const stream = await handle.createWritable();
    return {
      write: (chunk) => stream.write(chunk),
      commit: () => stream.close(),
      async abort() {
        await stream.abort().catch(() => {});
        if (isNew) await remove(name);
      },
    };
  }

  async function renamed(name: string): Promise<Writer> {
    const temporary = name + TEMPORARY;
    const handle: Handle = await directory.getFileHandle(temporary, { create: true });
    if (!handle.move) {
      canRename = false;
      await remove(temporary);
      return direct(name);
    }
    const stream = await handle.createWritable();
    return {
      write: (chunk) => stream.write(chunk),
      async commit() {
        await stream.close();
        try {
          await handle.move!(name);
        } catch {
          // Renaming is refused here: this file is copied, the next ones are written directly.
          canRename = false;
          const copy = await direct(name);
          try {
            const file = await handle.getFile();
            await file.stream().pipeTo(new WritableStream({ write: (chunk) => copy.write(chunk) }));
            await copy.commit();
          } catch (error) {
            await copy.abort();
            throw error;
          } finally {
            await remove(temporary);
          }
        }
      },
      async abort() {
        await stream.abort().catch(() => {});
        await remove(temporary);
      },
    };
  }

  return {
    async list() {
      const entries: { name: string; bytes: number }[] = [];
      // `values()` is not in TypeScript's own types yet.
      const handles = (
        directory as unknown as { values: () => AsyncIterable<FileSystemHandle> }
      ).values();
      for await (const handle of handles) {
        if (handle.kind !== "file") continue;
        const file = await (handle as FileSystemFileHandle).getFile();
        entries.push({ name: handle.name, bytes: file.size });
      }
      return entries;
    },
    create: (name) => (canRename ? renamed(name) : direct(name)),
    async read(name) {
      const handle = await existing(name);
      return handle ? (await handle.getFile()).text() : null;
    },
  };
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const end = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", end);
      resolve();
    };
    const timer = setTimeout(end, ms);
    signal.addEventListener("abort", end);
  });
}

/** The browser drops the lock when the page is hidden: it is asked again when the page comes back. */
async function wakeLock() {
  if (!("wakeLock" in navigator)) return null;
  let released = false;
  let lock = await navigator.wakeLock.request("screen");
  const again = () => {
    if (released || document.visibilityState !== "visible") return;
    navigator.wakeLock.request("screen").then(
      (next) => {
        if (released) void next.release();
        else lock = next;
      },
      () => {},
    );
  };
  document.addEventListener("visibilitychange", again);
  return {
    release() {
      released = true;
      document.removeEventListener("visibilitychange", again);
      return lock.release();
    },
  };
}

export function browserDeps(batch: TransferDeps["batch"]): TransferDeps {
  return {
    batch,
    fetch: (url, init) => fetch(url, init),
    isOnline: () => navigator.onLine,
    sleep,
    now: () => Date.now(),
    wakeLock,
  };
}

const TICKS_KEY = "foto-scarica-parti";

export const browserTicks: ZipDeps["ticks"] = {
  read() {
    const saved: unknown = JSON.parse(localStorage.getItem(TICKS_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((key) => typeof key === "string") : [];
  },
  write: (keys) => localStorage.setItem(TICKS_KEY, JSON.stringify(keys)),
};

export const browserSave: ZipDeps["save"] = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  return () => URL.revokeObjectURL(url);
};
