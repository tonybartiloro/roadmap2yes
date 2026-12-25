import { describe, expect, it, vi } from "vitest";
import { MB } from "@/domain/photos";
import type { CaricoRequest, CaricoResponse, UploadPlan } from "../contract";
import { ALIVE_MS, createUploadEngine, type EngineDeps, type PutResult } from "./upload-engine";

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
    fingerprint?: (file: File) => string;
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
    fingerprint: (file) => Promise.resolve(options.fingerprint?.(file) ?? file.name),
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
    expect(w.engine.items()[1]!.note).toContain("il massimo è 15\u00a0MB");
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

describe("a long piece (SEC-15)", () => {
  it("says every few minutes that it is still sending, and stops when the piece has gone", async () => {
    vi.useFakeTimers();
    try {
      let arrive: (result: PutResult) => void = () => undefined;
      const w = world({
        put: (url) =>
          url === DIRECT ? new Promise((done) => (arrive = done)) : { status: 200, text: "" },
      });
      w.engine.add([photo("a.jpg")]);
      await vi.advanceTimersByTimeAsync(2 * ALIVE_MS);
      expect(w.ops()).toEqual(["start", "alive", "alive"]);
      expect(w.calls[1]).toEqual({ op: "alive", token: "t", id: "id1" });
      arrive({ status: 200, text: "" });
      await vi.advanceTimersByTimeAsync(2 * ALIVE_MS);
      expect(w.ops()).toEqual(["start", "alive", "alive", "finish"]);
    } finally {
      vi.useRealTimers();
    }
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

describe("files the server already has (REV-1, AC5, BR4)", () => {
  const sent = { bytes: 1000, fingerprint: "a.jpg" };

  it("with little room, a lowered limit or videos off, they are asked about and take no new room", async () => {
    const w = world();
    w.engine.setLimits({
      ...limits,
      spaceLeft: 400,
      maxPhotoBytes: 500,
      allowVideos: false,
      own: [sent, { bytes: 2000, fingerprint: "v.mp4" }],
    });
    const video = new File([new Uint8Array(2000)], "v.mp4", { type: "video/mp4" });
    w.engine.add([photo("a.jpg"), video]);

    expect(w.statuses()).toEqual(["preparing", "preparing"]);
    expect(w.engine.spaceLeft()).toBe(400);
    await w.until("done", "done");
    expect(w.ops().filter((op) => op === "start")).toHaveLength(2);
  });

  it("another file of the same size is left to the server to refuse", async () => {
    const w = world({
      answer: (r) => (r.op === "start" ? { ok: false, reason: "no_space", spaceLeft: 400 } : null),
    });
    w.engine.setLimits({ ...limits, spaceLeft: 400, own: [sent] });
    w.engine.add([photo("other.jpg")]);
    await w.until("refused");
  });
});

describe("the cross and the same file twice (REV-2, REV-10)", () => {
  it("touched while the server says 'duplicate', nothing is cancelled", async () => {
    let answer!: (value: unknown) => void;
    const w = world({
      answer: (r) => (r.op === "start" ? new Promise((resolve) => (answer = resolve)) : null),
    });
    w.engine.add([photo("a.jpg")]);
    await vi.waitFor(() => expect(w.ops()).toEqual(["start"]));
    w.engine.remove(w.engine.items()[0]!.key);
    answer({ ok: true, action: "duplicate", id: "arrived" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(w.ops()).toEqual(["start"]);
  });

  it("picked again while it goes, under another name or date, stays one row", async () => {
    const w = world({ fingerprint: () => "same" });
    w.engine.add([photo("a.jpg")]);
    w.engine.add([photo("IMG_2.jpg")]);
    await w.until("done");
    expect(w.ops().filter((op) => op === "start")).toHaveLength(1);
    expect([...w.pending]).toEqual([]);
  });
});

describe("refusals have an end (REV-4, BR12, AC13)", () => {
  const NONE_LEFT = "Per ora non si può caricare. Resta sul telefono: riprova più tardi";

  it("after a few, asks for another way or service, then stops with 'Riprova'", async () => {
    const w = world({
      put: () => ({ status: 500, text: "" }),
      answer: (r) => (r.op === "next" ? { ok: false, reason: "retry" } : null),
    });
    w.engine.add([photo("a.jpg")]);
    await w.until("failed");
    expect(w.engine.items()[0]!.note).toBe(NONE_LEFT);
    expect(w.calls.filter((c) => c.op === "next").length).toBeLessThanOrEqual(6);
  });

  it("asks with 'refused' when the plain question keeps failing", async () => {
    const w = world({
      answer: (r) => {
        if (r.op === "finish") return { ok: false, reason: "incomplete" };
        if (r.op === "next" && !r.refused) return { ok: false, reason: "retry" };
        return r.op === "next" ? { ok: false, reason: "unavailable" } : null;
      },
    });
    w.engine.add([photo("a.jpg")]);
    await w.until("failed");
    expect(w.calls.flatMap((c) => (c.op === "next" ? [c.refused] : [])).at(-1)).toBe(true);
    expect(w.engine.items()[0]!.note).toBe(NONE_LEFT);
  });

  it("a server that only ever fails at 'start' ends too", async () => {
    const w = world({ answer: (r) => (r.op === "start" ? { ok: false, reason: "retry" } : null) });
    w.engine.add([photo("a.jpg")]);
    await w.until("failed");
    expect(w.ops()).toHaveLength(6);
    expect([...w.pending]).toEqual(["a.jpg"]);
  });
});

describe("a refusal without its figure (space lapsed, size found at the end)", () => {
  it("never says that nothing is left when the server does not say how much", async () => {
    const w = world({
      answer: (r) => (r.op === "finish" ? { ok: false, reason: "no_space" } : null),
    });
    w.engine.add([photo("a.jpg")]);
    await w.until("failed");
    expect(w.engine.items()[0]!.note).toBe("Non c'è più posto per questo file: riprova più tardi");
    expect(w.changed).toHaveBeenCalled();
  });

  it("nor that the maximum is zero", async () => {
    const w = world({
      answer: (r) => (r.op === "finish" ? { ok: false, reason: "too_big" } : null),
    });
    w.engine.add([photo("a.jpg")]);
    await w.until("refused");
    expect(w.engine.items()[0]!.note).toBe("È troppo grande per la raccolta");
  });

  it("a phone past its traffic of the day reads that it cannot send now, with 'Riprova'", async () => {
    const w = world({
      put: () => ({ status: 200, text: '{"ok":false,"reason":"unavailable"}' }),
      answer: (r) =>
        r.op === "start"
          ? { ok: true, action: "send", id: "x", plan: plan(1000, "/foto/dati/pezzo/t?da=0") }
          : null,
    });
    w.engine.add([photo("a.jpg")]);
    await w.until("failed");
    expect(w.engine.items()[0]!.note).toContain("Per ora non si può caricare");
  });
});
