// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** `public/sw.js` and the empty one, run with a pretend cache: what they answer, keep and wipe. */

const ORIGIN = "https://app.test";

class FakeCache {
  entries = new Map<string, Response>();
  async match(key: string) {
    return this.entries.get(key)?.clone();
  }
  async put(key: string, value: Response) {
    this.entries.set(key, value);
  }
}

function fakeCaches() {
  const all = new Map<string, FakeCache>();
  return {
    all,
    api: {
      open: async (name: string) => all.get(name) ?? all.set(name, new FakeCache()).get(name)!,
      has: async (name: string) => all.has(name),
      delete: async (name: string) => all.delete(name),
      keys: async () => [...all.keys()],
    },
  };
}

type Listener = (event: never) => void;

function load(file: string, network: (request: unknown) => Promise<Response>) {
  const listeners: Record<string, Listener> = {};
  const caches = fakeCaches();
  const registration = { unregister: vi.fn(async () => true) };
  const self = {
    addEventListener: (type: string, listener: Listener) => (listeners[type] = listener),
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn() },
    location: { origin: ORIGIN },
    registration,
  };
  const source = readFileSync(path.join(process.cwd(), file), "utf8");
  new Function("self", "caches", "fetch", source)(self, caches.api, network);
  return { listeners, caches, registration };
}

const page = (body: string, headers: Record<string, string> = {}, status = 200) =>
  new Response(body, { status, headers });
const full = (body = "new", day?: string) =>
  page(body, { "X-R2Y-Giorno": "ok", ...(day ? { "X-R2Y-Day": day } : {}) });

let answer: () => Promise<Response>;
let asked: unknown[];
let sw: ReturnType<typeof load>;

beforeEach(() => {
  asked = [];
  answer = async () => full();
  sw = load("public/sw.js", (request) => {
    asked.push(request);
    return answer();
  });
});
afterEach(() => vi.useRealTimers());

async function message(type: string) {
  let done: Promise<unknown> = Promise.resolve();
  const replies: { ok: boolean }[] = [];
  sw.listeners.message!({
    data: { type },
    ports: [{ postMessage: (reply: { ok: boolean }) => replies.push(reply) }],
    waitUntil: (work: Promise<unknown>) => (done = work),
  } as never);
  await done;
  return replies[0]?.ok;
}

function open(address: string, extra: Record<string, unknown> = {}) {
  let response: Promise<Response> | undefined;
  sw.listeners.fetch!({
    request: { url: `${ORIGIN}${address}`, method: "GET", mode: "navigate", ...extra },
    respondWith: (value: Promise<Response>) => (response = Promise.resolve(value)),
    waitUntil: () => undefined,
  } as never);
  return response;
}

const offline = () => Promise.reject(new TypeError("no network"));
const kept = async () => (await sw.caches.all.get("r2y-giorno-v1")?.match("/giorno"))?.text();
const text = async (address: string) => (await open(address)!).text();

describe("what it answers", () => {
  it("only the openings of / and /giorno", () => {
    for (const other of [
      "/invitati",
      "/rsvp/abc",
      "/foto/abc",
      "/foto/dati/x",
      "/giorno/altro",
      "/accesso",
    ]) {
      expect(open(other), other).toBeUndefined();
    }
    expect(open("/giorno", { method: "POST" })).toBeUndefined();
    expect(open("/", { mode: "cors" })).toBeUndefined();
    expect(open("/", { url: "https://other.test/" })).toBeUndefined();
    expect(asked).toEqual([]);
  });

  it("keeps nothing until it is switched on", async () => {
    expect(await text("/giorno")).toBe("new");
    expect(sw.caches.all.size).toBe(0);
    expect(await message("refresh")).toBe(false);
    answer = offline;
    expect(await text("/giorno")).toContain("Siete senza rete");
    expect(await text("/")).toContain("Siete senza rete");
  });

  it("serves the copy without network, and sends the icon to it", async () => {
    expect(await message("keep")).toBe(true);
    answer = offline;
    expect(await text("/giorno")).toBe("new");
    const home = await open("/")!;
    expect([home.status, home.headers.get("Location")]).toEqual([302, `${ORIGIN}/giorno`]);
  });

  it("does not switch on when there is nothing complete to keep", async () => {
    answer = async () => page("half");
    expect(await message("keep")).toBe(false);
    expect(sw.caches.all.size).toBe(0);
  });

  it("never lets a partial page, an error or the pause page replace a full copy", async () => {
    await message("keep");
    for (const bad of [page("half"), page("error", {}, 503), page("paused")]) {
      answer = async () => bad.clone();
      expect(await text("/giorno")).toBe("new");
      expect(await kept()).toBe("new");
    }
    answer = async () => full("newer");
    expect(await text("/giorno")).toBe("newer");
    expect(await kept()).toBe("newer");
  });

  it("lets a redirect to the sign in through", async () => {
    await message("keep");
    const redirect = {
      type: "opaqueredirect",
      status: 0,
      headers: new Headers(),
      clone: () => redirect,
    };
    answer = async () => redirect as unknown as Response;
    expect(await open("/giorno")!).toBe(redirect);
  });

  it("wipes on a refusal", async () => {
    await message("keep");
    answer = async () => page("no", { "X-R2Y-Giorno": "no" }, 403);
    expect(await text("/giorno")).toBe("no");
    expect(sw.caches.all.size).toBe(0);
  });

  it("gives the copy after 3 seconds of a weak network, and still keeps a late answer", async () => {
    await message("keep");
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    let arrive: (response: Response) => void = () => undefined;
    answer = () => new Promise((resolve) => (arrive = resolve));
    const shown = open("/giorno")!;
    await vi.advanceTimersByTimeAsync(3000);
    expect(await (await shown).text()).toBe("new");
    arrive(full("late"));
    await vi.waitFor(async () => expect(await kept()).toBe("late"));
  });

  it("on the day does not wait more than 4 seconds for the Home", async () => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
    answer = async () => full("new", today);
    await message("keep");
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    answer = () => new Promise(() => undefined);
    const shown = open("/")!;
    await vi.advanceTimersByTimeAsync(4000);
    expect((await shown).headers.get("Location")).toBe(`${ORIGIN}/giorno`);
    // and that page does not wait again
    expect(await text("/giorno")).toBe("new");
  });
});

describe("how long it lasts", () => {
  const after = (days: number) =>
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + days * 86_400_000 });

  it("14 days without a renewal", async () => {
    await message("keep");
    answer = offline;
    after(13);
    expect(await text("/giorno")).toBe("new");
    after(2);
    expect(await text("/giorno")).toContain("Siete senza rete");
    expect(sw.caches.all.size).toBe(0);
  });

  it("3 days after the wedding", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-09-03T10:00:00Z") });
    answer = async () => full("new", "2027-09-03");
    await message("keep");
    answer = offline;
    vi.setSystemTime(new Date("2027-09-06T21:00:00Z"));
    expect(await text("/giorno")).toBe("new");
    vi.setSystemTime(new Date("2027-09-06T23:00:00Z"));
    expect(await text("/giorno")).toContain("Siete senza rete");
  });

  it("is gone when forgotten, also with a save under way", async () => {
    await message("keep");
    let arrive: (response: Response) => void = () => undefined;
    answer = () => new Promise((resolve) => (arrive = resolve));
    const saving = message("refresh");
    await vi.waitFor(() => expect(asked).toHaveLength(2));
    expect(await message("forget")).toBe(true);
    arrive(full("too late"));
    expect(await saving).toBe(false);
    expect(sw.caches.all.size).toBe(0);
  });
});

describe("the empty service worker of the runbook", () => {
  it("wipes our caches, removes itself and answers nothing", async () => {
    const empty = load("docs/technical/sw-vuoto.js", offline);
    await empty.caches.api.open("r2y-giorno-v1");
    await empty.caches.api.open("another");
    let done: Promise<unknown> = Promise.resolve();
    empty.listeners.activate!({ waitUntil: (work: Promise<unknown>) => (done = work) } as never);
    await done;
    expect(await empty.caches.api.keys()).toEqual(["another"]);
    expect(empty.registration.unregister).toHaveBeenCalled();
    expect(empty.listeners.fetch).toBeUndefined();
  });
});
