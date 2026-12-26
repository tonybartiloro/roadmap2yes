import { afterEach, describe, expect, it, vi } from "vitest";
import { fileName, partKey, type DownloadFile } from "@/domain/photos";
import {
  BATCH,
  createFolderDownload,
  createZipDownload,
  MISSED,
  type DownloadEntry,
  type Folder,
  type TransferDeps,
  type ZipDeps,
} from "./engine";

const KEY = "ya29.SECRET-google-key";
const SIGNED = "X-Amz-Signature=SECRET-signature";

const bytesOf = (number: number) => new Uint8Array(10 + (number % 5)).fill(number % 251);

const file = (number: number, size = bytesOf(number).length): DownloadFile => ({
  id: `f${number}`,
  number,
  bytes: size,
  name: fileName({
    at: new Date("2027-06-12T16:40:00Z"),
    name: "Zoë",
    n: number,
    mime: "image/jpeg",
  }),
});
const files = (count: number) => Array.from({ length: count }, (_, i) => file(i + 1));

const diskError = (name: string) => Object.assign(new Error(`${name} ${KEY}`), { name });

/** A folder in memory: a file is there only after `commit`. */
function memoryFolder(initial: Record<string, Uint8Array> = {}) {
  const content = new Map(Object.entries(initial));
  const written: string[] = [];
  let aborted = 0;
  let fail: { on: "write" | "commit" | "create"; name: string } | null = null;
  const check = (on: "write" | "commit" | "create") => {
    if (fail?.on === on) throw diskError(fail.name);
  };
  const folder: Folder = {
    list: async () => [...content].map(([name, data]) => ({ name, bytes: data.length })),
    read: async (name) => (content.has(name) ? new TextDecoder().decode(content.get(name)) : null),
    async create(name) {
      check("create");
      const chunks: number[] = [];
      return {
        async write(chunk) {
          check("write");
          chunks.push(...chunk);
        },
        async commit() {
          check("commit");
          written.push(name);
          content.set(name, new Uint8Array(chunks));
        },
        async abort() {
          aborted += 1;
        },
      };
    },
  };
  return {
    folder,
    content,
    written,
    aborted: () => aborted,
    failWith: (on: "write" | "commit" | "create", name: string) => (fail = { on, name }),
    heal: () => (fail = null),
  };
}

type Answer = (number: number, call: number, signal: AbortSignal) => Response | Promise<Response>;

const ok = (number: number) => new Response(bytesOf(number));

function network(answer: Answer = ok) {
  const calls = new Map<number, number>();
  const batches: string[][] = [];
  let online = true;
  let server = true;
  let locks = 0;
  let held = 0;
  let inFlight = 0;
  let most = 0;
  let time = 0;
  const deps: TransferDeps = {
    async batch(ids) {
      batches.push(ids);
      if (!server) return null;
      return ids.map((id): DownloadEntry => {
        const number = Number(id.slice(1));
        return {
          ...file(number),
          url: `https://space.test/${number}?${SIGNED}`,
          headers: { authorization: `Bearer ${KEY}` },
        };
      });
    },
    async fetch(url, init) {
      const number = Number(new URL(url).pathname.slice(1));
      const call = (calls.get(number) ?? 0) + 1;
      calls.set(number, call);
      most = Math.max(most, ++inFlight);
      try {
        // A turn of the event loop, so that the files downloading together overlap.
        await new Promise((resolve) => setTimeout(resolve));
        return await answer(number, call, init.signal!);
      } finally {
        inFlight -= 1;
      }
    },
    isOnline: () => online,
    sleep: async () => {},
    now: () => (time += 1000),
    async wakeLock() {
      locks += 1;
      held += 1;
      return { release: () => (held -= 1) };
    },
  };
  return {
    deps,
    calls,
    batches,
    goOffline: () => (online = false),
    loseServer: () => (server = false),
    locks: () => ({ taken: locks, held }),
    most: () => most,
  };
}

/** Never answers until aborted. */
const hang: Answer = (_n, _c, signal) =>
  new Promise((_resolve, reject) =>
    signal.addEventListener("abort", () => reject(diskError("AbortError"))),
  );

const console_ = ["log", "info", "warn", "error", "debug"] as const;
const spies = console_.map((name) => vi.spyOn(console, name));
afterEach(() => {
  // No key and no signed address ever reaches a log.
  for (const spy of spies) expect(spy).not.toHaveBeenCalled();
});

const noSecrets = (value: unknown) => {
  const text = JSON.stringify(value);
  expect(text).not.toContain("SECRET");
};

describe("folder download (AC14)", () => {
  it("writes every file, three at a time, asking addresses 20 at a time", async () => {
    const net = network();
    const memory = memoryFolder();
    const engine = createFolderDownload(net.deps, files(45).reverse());
    const seen = vi.fn();
    engine.subscribe(seen);
    await engine.start(memory.folder);

    const state = engine.state();
    expect(state.status).toBe("done");
    expect(state).toMatchObject({ totalFiles: 45, doneFiles: 45, missing: [], listName: null });
    expect(state.doneBytes).toBe(state.totalBytes);
    expect(memory.content.get(file(7).name)).toEqual(bytesOf(7));
    expect(memory.content.size).toBe(45);
    expect(net.most()).toBe(3);
    expect(net.batches.every((ids) => ids.length <= BATCH)).toBe(true);
    expect(net.batches.flat()).toHaveLength(45);
    expect(net.locks()).toEqual({ taken: 1, held: 0 });
    expect(seen).toHaveBeenCalled();
  });

  it("resumes: skips what is there, rewrites a short file, leaves foreign files", async () => {
    const net = network();
    const foreign = new Uint8Array([1, 2, 3]);
    const memory = memoryFolder({
      [file(1).name.replace("Zoë", "Zoe")]: bytesOf(1),
      [file(2).name]: new Uint8Array(2),
      "vacanze.jpg": foreign,
    });
    await createFolderDownload(net.deps, files(3)).start(memory.folder);
    expect(memory.written).toEqual([file(2).name, file(3).name]);
    expect([...net.calls.keys()]).toEqual([2, 3]);
    expect(memory.content.get("vacanze.jpg")).toBe(foreign);
  });

  it("lists what the server cannot give, in a CSV in the folder, and empties it after a retry", async () => {
    const net = network();
    const give = net.deps.batch;
    let broken = true;
    net.deps.batch = async (ids) =>
      (await give(ids))!.map((entry) =>
        broken && entry.id === "f2" ? { id: "f2", reason: "Spazio scollegato" } : entry,
      );
    const memory = memoryFolder();
    const engine = createFolderDownload(net.deps, files(3));
    await engine.start(memory.folder);
    expect(engine.state()).toMatchObject({
      status: "done",
      doneFiles: 2,
      listName: "file-mancanti.csv",
    });
    expect(engine.state().missing).toMatchObject([{ id: "f2", reason: "Spazio scollegato" }]);
    const list = () => new TextDecoder().decode(memory.content.get("file-mancanti.csv"));
    expect(list()).toContain("Spazio scollegato");

    broken = false;
    await engine.start(memory.folder);
    expect(engine.state()).toMatchObject({ doneFiles: 3, missing: [], listName: null });
    expect(list()).not.toContain("Spazio scollegato");
  });

  it("does not write over a list that is not ours", async () => {
    const net = network(() => new Response("", { status: 404 }));
    const theirs = new TextEncoder().encode("i miei conti");
    const memory = memoryFolder({ "file-mancanti.csv": theirs });
    const engine = createFolderDownload(net.deps, files(1));
    await engine.start(memory.folder);
    expect(engine.state().listName).toBe("file-mancanti-scarica.csv");
    expect(memory.content.get("file-mancanti.csv")).toBe(theirs);
  });

  it("asks again once for an expired address", async () => {
    const net = network((n, call) => (call === 1 ? new Response("", { status: 401 }) : ok(n)));
    const engine = createFolderDownload(net.deps, files(5));
    await engine.start(memoryFolder().folder);
    expect(engine.state()).toMatchObject({ status: "done", doneFiles: 5 });
    expect(net.batches.length).toBeGreaterThan(1);
  });

  it("gives up after the second refusal, and keeps no key or address", async () => {
    const net = network(() => new Response(`denied ${KEY} ${SIGNED}`, { status: 403 }));
    const memory = memoryFolder();
    const engine = createFolderDownload(net.deps, files(2));
    await engine.start(memory.folder);
    expect([...net.calls.values()]).toEqual([2, 2]);
    expect(engine.state().missing.map((m) => m.reason)).toEqual([MISSED.refused, MISSED.refused]);
    noSecrets(engine.state());
    noSecrets([...memory.content].map(([, data]) => new TextDecoder().decode(data)));
  });

  it("stops at the download limit of a space", async () => {
    const net = network(() => new Response('{"code":"download_cap_exceeded"}', { status: 403 }));
    const engine = createFolderDownload(net.deps, files(30));
    await engine.start(memoryFolder().folder);
    expect(engine.state()).toMatchObject({ status: "limit", missing: [] });
    expect(net.calls.size).toBeLessThanOrEqual(3);
  });

  it("tries a wrong size once again, then lists it; nothing appears in the folder", async () => {
    const net = network((n) => (n === 1 ? new Response(new Uint8Array(3)) : ok(n)));
    const memory = memoryFolder();
    const engine = createFolderDownload(net.deps, files(2));
    await engine.start(memory.folder);
    expect(net.calls.get(1)).toBe(2);
    expect(engine.state().missing).toMatchObject([{ id: "f1", reason: MISSED.size }]);
    expect(memory.content.has(file(1).name)).toBe(false);
  });

  it("tries a broken stream again", async () => {
    const net = network((n, call) =>
      call === 1
        ? new Response(
            new ReadableStream({
              start(c) {
                c.enqueue(bytesOf(n).slice(0, 3));
              },
              pull(c) {
                c.error(new TypeError(`network ${SIGNED}`));
              },
            }),
          )
        : ok(n),
    );
    const memory = memoryFolder();
    const engine = createFolderDownload(net.deps, files(2));
    await engine.start(memory.folder);
    expect(engine.state()).toMatchObject({ status: "done", doneFiles: 2 });
    expect(memory.content.get(file(1).name)).toEqual(bytesOf(1));
    expect(memory.aborted()).toBe(2);
  });

  it("stops when the network is gone, and resumes", async () => {
    let cut = true;
    const net = network((n) => {
      if (cut && n > 2) {
        net.goOffline();
        throw new TypeError("Failed to fetch");
      }
      return ok(n);
    });
    const memory = memoryFolder();
    const engine = createFolderDownload(net.deps, files(6));
    await engine.start(memory.folder);
    expect(engine.state()).toMatchObject({ status: "offline", missing: [] });
    expect(memory.content.size).toBeLessThanOrEqual(2);

    cut = false;
    await engine.start(memory.folder);
    expect(engine.state()).toMatchObject({ status: "done", doneFiles: 6 });
    expect(memory.written).toHaveLength(6);
  });

  it("stops when neither the space nor our server answer", async () => {
    const net = network(() => {
      net.loseServer();
      throw new TypeError("Failed to fetch");
    });
    const engine = createFolderDownload(net.deps, files(4));
    await engine.start(memoryFolder().folder);
    expect(engine.state()).toMatchObject({ status: "offline", missing: [] });
  });

  it("lists the files of a space that does not let the browser read, and goes on", async () => {
    const net = network((n) => {
      if (n === 1) throw new TypeError("CORS");
      return ok(n);
    });
    const engine = createFolderDownload(net.deps, files(4));
    await engine.start(memoryFolder().folder);
    expect(engine.state()).toMatchObject({ status: "done", doneFiles: 3 });
    expect(engine.state().missing).toMatchObject([{ id: "f1", reason: MISSED.network }]);
  });

  it("stops at once on request, leaving no half file", async () => {
    const net = network((n, c, signal) => (n === 1 ? ok(n) : hang(n, c, signal)));
    const memory = memoryFolder();
    const engine = createFolderDownload(net.deps, files(8));
    const running = engine.start(memory.folder);
    await vi.waitFor(() => expect(net.calls.size).toBe(4));
    engine.stop();
    expect(engine.state().status).toBe("stopped");
    await running;
    expect(engine.state()).toMatchObject({ status: "stopped", missing: [], listName: null });
    expect([...memory.content.keys()]).toEqual([file(1).name]);
    expect(net.locks().held).toBe(0);
  });

  it("stops also while a file is streaming", async () => {
    const net = network(
      (n) =>
        new Response(
          new ReadableStream({
            start: (c) => c.enqueue(bytesOf(n).slice(0, 2)),
          }),
        ),
    );
    const memory = memoryFolder();
    const engine = createFolderDownload(net.deps, files(2));
    const running = engine.start(memory.folder);
    await vi.waitFor(() => expect(engine.state().doneBytes).toBe(4));
    engine.networkLost();
    await running;
    expect(engine.state()).toMatchObject({ status: "offline", doneBytes: 0 });
    expect(memory.content.size).toBe(0);
    expect(memory.aborted()).toBe(2);
  });

  it.each([
    ["write", "QuotaExceededError", "disk_full"],
    ["commit", "QuotaExceededError", "disk_full"],
    ["create", "NotAllowedError", "permission"],
    ["write", "NotFoundError", "folder"],
  ] as const)("on a failing %s with %s stops as %s", async (on, name, status) => {
    const net = network();
    const memory = memoryFolder();
    memory.failWith(on, name);
    const engine = createFolderDownload(net.deps, files(6));
    await engine.start(memory.folder);
    expect(engine.state()).toMatchObject({ status, missing: [] });
    noSecrets(engine.state());

    memory.heal();
    await engine.start(memory.folder);
    expect(engine.state()).toMatchObject({ status: "done", doneFiles: 6 });
  });

  it("lists a file the computer refuses, and goes on", async () => {
    const net = network();
    const memory = memoryFolder();
    const create = memory.folder.create;
    memory.folder.create = async (name) => {
      if (name === file(1).name) throw diskError("TypeMismatchError");
      return create(name);
    };
    const engine = createFolderDownload(net.deps, files(3));
    await engine.start(memory.folder);
    expect(engine.state()).toMatchObject({ status: "done", doneFiles: 2 });
    expect(engine.state().missing).toMatchObject([{ id: "f1", reason: MISSED.save }]);
  });
});

function zipDeps(net: ReturnType<typeof network>, saved: string[] = []) {
  const events: string[] = [];
  const zips: Blob[] = [];
  let ticks = saved;
  const deps: ZipDeps = {
    ...net.deps,
    save(zip, name) {
      events.push(`save ${name}`);
      zips.push(zip);
      return () => events.push(`release ${name}`);
    },
    ticks: { read: () => ticks, write: (keys) => (ticks = keys) },
  };
  return { deps, events, zips, ticks: () => ticks };
}

/** Parts of two files each: the sizes are declared, the engine checks them against what arrives. */
const big = [1, 2, 3, 4].map((n) => file(n, 200_000_000));

describe("zip parts (AC14)", () => {
  const small = files(3);

  it("saves a zip, ticks it, and remembers the tick", async () => {
    const zip = zipDeps(network());
    const engine = createZipDownload(zip.deps, small);
    await engine.downloadAll();
    expect(engine.state().status).toBe("idle");
    expect(engine.state().parts).toMatchObject([{ status: "done", files: 3 }]);
    expect(zip.events).toEqual(["save foto-e-video-parte-1-di-1.zip"]);
    expect(zip.ticks()).toEqual([partKey(small)]);
    const text = new TextDecoder().decode(await zip.zips[0]!.arrayBuffer());
    for (const { name } of small) expect(text).toContain(name);
    expect(text).not.toContain("SECRET");

    expect(createZipDownload(zip.deps, small).state().parts[0]!.status).toBe("done");
    expect(createZipDownload(zip.deps, files(4)).state().parts[0]!.status).toBe("todo");
    engine.dispose();
    expect(zip.events.at(-1)).toBe("release foto-e-video-parte-1-di-1.zip");
  });

  it("releases a part before the next one, and saves without a file that is gone", async () => {
    const net = network((n) => (n === 2 ? new Response("", { status: 404 }) : ok(n)));
    const zip = zipDeps(net);
    // Two files in the first part, one in the second.
    const engine = createZipDownload(zip.deps, small, small[0]!.bytes + small[1]!.bytes);
    await engine.downloadAll();
    expect(engine.state().parts).toMatchObject([{ status: "partial" }, { status: "done" }]);
    expect(engine.state().missing).toMatchObject([{ id: "f2", reason: MISSED.gone }]);
    expect(zip.ticks()).toEqual([partKey(small.slice(2))]);
    expect(zip.events).toEqual([
      "save foto-e-video-parte-1-di-2.zip",
      "release foto-e-video-parte-1-di-2.zip",
      "save foto-e-video-parte-2-di-2.zip",
    ]);
  });

  it("cuts into parts and runs only one at a time", async () => {
    const net = network(hang);
    const zip = zipDeps(net, [partKey(big.slice(0, 2))]);
    const engine = createZipDownload(zip.deps, big);
    expect(engine.state().parts.map((p) => p.status)).toEqual(["done", "todo"]);
    const running = engine.downloadAll();
    await vi.waitFor(() => expect([...net.calls.keys()]).toEqual([3, 4]));
    void engine.downloadPart(0);
    engine.stop();
    await running;
    expect([...net.calls.keys()]).toEqual([3, 4]);
    expect(engine.state()).toMatchObject({ status: "stopped" });
    expect(engine.state().parts.map((p) => p.status)).toEqual(["done", "failed"]);
    expect(zip.events).toEqual([]);
  });

  it("fails a part without saving when the network goes, and can repeat it", async () => {
    let cut = true;
    const net = network((n) => {
      if (cut && n === 3) {
        net.goOffline();
        throw new TypeError("Failed to fetch");
      }
      return ok(n);
    });
    const zip = zipDeps(net);
    const engine = createZipDownload(zip.deps, small);
    await engine.downloadAll();
    expect(engine.state()).toMatchObject({ status: "offline" });
    expect(engine.state().parts[0]).toMatchObject({ status: "failed", doneBytes: 0 });
    expect(zip.events).toEqual([]);
    cut = false;
    await engine.downloadPart(0);
    expect(engine.state().parts[0]!.status).toBe("done");
  });
});
