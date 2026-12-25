import { describe, expect, it, vi } from "vitest";
import { MB } from "@/domain/photos";
import type { CaricoRequest, CaricoResponse, UploadPlan } from "../contract";
import { createUploadEngine, type EngineDeps, type PutResult } from "./upload-engine";

const limits = {
  allowVideos: true,
  maxPhotoBytes: 15 * MB,
  maxVideoBytes: 100 * MB,
  spaceLeft: 200 * MB,
};

const DIRECT = "https://upload.example.test/piece";

const plan = (bytes: number, url = DIRECT, received = 0): UploadPlan => ({
  sends: [{ from: received, to: bytes, url, headers: {} }],
  parallel: 1,
  received,
  previewUrls: { s: "/foto/dati/anteprima/t/s", m: "/foto/dati/anteprima/t/m" },
  stored: { s: false, m: false },
});

const photo = (name: string, bytes = 1000) =>
  new File([new Uint8Array(bytes)], name, { type: "image/jpeg", lastModified: 1 });

/** A server and a network that do what each test says. */
function world(
  options: {
    answer?: (request: CaricoRequest, calls: CaricoRequest[]) => unknown;
    put?: (url: string, attempt: number) => PutResult | Promise<PutResult>;
  } = {},
) {
  const calls: CaricoRequest[] = [];
  const puts: string[] = [];
  const pending = new Set<string>();
  let online = true;
  let ids = 0;
  const changed = vi.fn();
  const standard = (request: CaricoRequest) => {
    if (request.op === "start") {
      return { ok: true, action: "send", id: `id${++ids}`, plan: plan(request.file.bytes) };
    }
    if (request.op === "next") return { ok: true, plan: plan(1000) };
    if (request.op === "finish") return { ok: true, id: request.id };
    return { ok: true };
  };
  const deps: EngineDeps = {
    token: "t",
    api: <Op extends CaricoRequest["op"]>(request: Extract<CaricoRequest, { op: Op }>) => {
      calls.push(request);
      const answer = online ? (options.answer?.(request, calls) ?? standard(request)) : null;
      return Promise.resolve(answer as CaricoResponse<Op> | null);
    },
    put: (url) => {
      puts.push(url);
      return Promise.resolve(options.put?.(url, puts.length) ?? { status: 200, text: "" });
    },
    previews: () => Promise.resolve(null),
    fingerprint: (file) => Promise.resolve(file.name),
    isOnline: () => online,
    // Time does not pass in a test: a sleep is one turn of the loop.
    sleep: () => new Promise((resolve) => setTimeout(resolve, 0)),
    thumbUrl: () => null,
    pending: {
      add: (file) => void pending.add(file.name),
      remove: (file) => void pending.delete(file.name),
    },
    onPageChanged: changed,
  };
  const engine = createUploadEngine(deps, limits);
  return {
    engine,
    calls,
    puts,
    pending,
    changed,
    setOnline: (value: boolean) => (online = value),
    statuses: () => engine.items().map((item) => item.status),
    until: (...wanted: string[]) =>
      vi.waitFor(() => expect(engine.items().map((i) => i.status)).toEqual(wanted)),
    ops: () => calls.map((call) => call.op),
  };
}

describe("choosing files", () => {
  it("one refused among many does not stop the others, and only those are kept as unfinished", async () => {
    const w = world();
    w.engine.add([photo("a.jpg"), photo("big.jpg", 15 * MB + 1), photo("b.jpg")]);
    expect(w.engine.items()[1]!.note).toContain("il massimo è 15 MB");
    await w.until("done", "refused", "done");
    expect(w.ops().filter((op) => op === "start")).toHaveLength(2);
    expect([...w.pending]).toEqual([]);
  });

  it("two at a time, and the room counts what is on its way", () => {
    const w = world();
    w.engine.setLimits({ ...limits, spaceLeft: 2500 });
    w.engine.add([photo("a.jpg"), photo("b.jpg"), photo("c.jpg")]);
    expect(w.statuses()).toEqual(["preparing", "preparing", "refused"]);
    expect(w.engine.spaceLeft()).toBe(500);
  });

  it("the same file twice is one row; already on the server is 'Già caricata'", async () => {
    const w = world({
      answer: (r) => (r.op === "start" ? { ok: true, action: "duplicate", id: "old" } : null),
    });
    w.engine.add([photo("a.jpg"), photo("a.jpg")]);
    await w.until("already");
    expect(w.puts).toEqual([]);
  });
});

describe("a weak network", () => {
  it("waits without a network and goes on when it is back", async () => {
    const w = world();
    w.setOnline(false);
    w.engine.add([photo("a.jpg")]);
    await w.until("waiting");
    expect(w.engine.items()[0]!.note).toBe("Aspetto la connessione");
    expect([...w.pending]).toEqual(["a.jpg"]);
    w.setOnline(true);
    w.engine.wake();
    await w.until("done");
  });

  it("twice nothing from the send while our server answers: the server is told", async () => {
    const w = world({
      put: (url) =>
        url.startsWith("/")
          ? { status: 200, text: '{"ok":true,"received":1000}' }
          : { status: 0, text: "" },
      answer: (r) =>
        r.op === "next"
          ? { ok: true, plan: plan(1000, r.refused ? "/foto/dati/pezzo/t?da=0" : DIRECT) }
          : null,
    });
    w.engine.add([photo("a.jpg")]);
    await w.until("done");
    expect(w.calls.flatMap((c) => (c.op === "next" ? [c.refused] : []))).toEqual([false, true]);
  });

  it("an HTTP refusal asks for the plan with 'refused' at once", async () => {
    const w = world({ put: (_url, n) => ({ status: n === 1 ? 403 : 200, text: "" }) });
    w.engine.add([photo("a.jpg")]);
    await w.until("done");
    expect(w.calls.flatMap((c) => (c.op === "next" ? [c.refused] : []))).toEqual([true]);
  });

  it("not all there yet asks what is left; an upload that is gone starts again", async () => {
    let finishes = 0;
    const w = world({
      answer: (r) =>
        r.op === "finish" && ++finishes < 3
          ? { ok: false, reason: finishes === 1 ? "incomplete" : "gone" }
          : null,
    });
    w.engine.add([photo("a.jpg")]);
    await w.until("done");
    expect(w.ops()).toEqual(["start", "finish", "next", "finish", "start", "finish"]);
  });

  it("after many errors the file is shown as not arrived, and 'Riprova' sends it", async () => {
    let broken = true;
    const w = world({ put: () => ({ status: broken ? 500 : 200, text: "" }) });
    w.engine.add([photo("a.jpg")]);
    await w.until("failed");
    expect([...w.pending]).toEqual(["a.jpg"]);
    broken = false;
    w.engine.retry(w.engine.items()[0]!.key);
    await w.until("done");
  });
});

describe("the server says no", () => {
  it("stopped while sending: the reason on the row, 'Riprova', and the page asks again", async () => {
    const w = world({
      answer: (r) => (r.op === "start" ? { ok: false, reason: "stopped" } : null),
    });
    w.engine.add([photo("a.jpg")]);
    await w.until("failed");
    expect(w.engine.items()[0]!.note).toContain("fermato");
    expect(w.changed).toHaveBeenCalled();
  });

  it("not a photo after all: refused with the words of BR13", async () => {
    const w = world({
      answer: (r) => (r.op === "finish" ? { ok: false, reason: "not_media" } : null),
    });
    w.engine.add([photo("a.jpg")]);
    await w.until("refused");
    expect(w.engine.items()[0]!.note).toBe("Si possono caricare solo foto e video");
  });

  it("the cross takes the file away, also from the server", async () => {
    // A send that never ends: the cross is touched while it is flying.
    const w = world({ put: () => new Promise<PutResult>(() => undefined) });
    w.engine.add([photo("a.jpg")]);
    await w.until("sending");
    w.engine.remove(w.engine.items()[0]!.key);
    expect(w.engine.items()).toEqual([]);
    expect(w.ops()).toContain("cancel");
    expect([...w.pending]).toEqual([]);
  });
});
