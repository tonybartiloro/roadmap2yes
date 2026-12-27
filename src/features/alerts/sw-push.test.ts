// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The alert part of `public/sw.js`, with a pretend service worker. */
const ORIGIN = "https://app.test";
type Listener = (event: never) => void;

let listeners: Record<string, Listener>;
let shown: ReturnType<typeof vi.fn>;
let windows: { url: string; focus: () => Promise<void>; navigate: (u: string) => Promise<void> }[];
let opened: ReturnType<typeof vi.fn>;

beforeEach(() => {
  listeners = {};
  windows = [];
  shown = vi.fn(async () => undefined);
  opened = vi.fn(async () => undefined);
  const self = {
    addEventListener: (type: string, listener: Listener) => (listeners[type] = listener),
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn(), matchAll: async () => windows, openWindow: opened },
    location: { origin: ORIGIN },
    registration: { showNotification: shown },
  };
  const source = readFileSync(path.join(process.cwd(), "public/sw.js"), "utf8");
  new Function("self", "caches", "fetch", source)(self, {}, vi.fn());
});

async function push(data: unknown) {
  let done: Promise<unknown> = Promise.resolve();
  listeners["push"]!({
    data: data === undefined ? null : { json: () => JSON.parse(data as string) },
    waitUntil: (work: Promise<unknown>) => (done = work),
  } as never);
  await done;
}

async function click(path_: unknown) {
  let done: Promise<unknown> = Promise.resolve();
  const close = vi.fn();
  listeners["notificationclick"]!({
    notification: { close, data: { path: path_ } },
    waitUntil: (work: Promise<unknown>) => (done = work),
  } as never);
  await done;
  expect(close).toHaveBeenCalled();
}

const message = (title: string, navigate: string, tag = "r2y-risposte") =>
  JSON.stringify({ web_push: 8030, notification: { title, navigate, tag } });

describe("a push", () => {
  it("shows its text, replacing the one before", async () => {
    await push(message("3 risposte nuove", `${ORIGIN}/invitati`));
    expect(shown).toHaveBeenCalledWith(
      "3 risposte nuove",
      expect.objectContaining({ tag: "r2y-risposte", data: { path: "/invitati" } }),
    );
  });

  it.each([undefined, "not json", "{}", '{"notification":{}}'])(
    "always shows something (%s)",
    async (data) => {
      await push(data);
      expect(shown).toHaveBeenCalledTimes(1);
      expect(shown.mock.calls[0]![0]).toBe("È arrivata una risposta");
    },
  );

  it("never leads anywhere but the two pages of the alerts", async () => {
    await push(message("x", "https://evil.test/furto"));
    expect(shown.mock.calls[0]![1]).toMatchObject({ data: { path: "/invitati" } });
  });
});

describe("a tap", () => {
  it("opens the app where the alert says", async () => {
    await click("/altro/avvisi");
    expect(opened).toHaveBeenCalledWith(`${ORIGIN}/altro/avvisi`);
    await click("//evil.test");
    expect(opened).toHaveBeenLastCalledWith(`${ORIGIN}/invitati`);
  });

  it("uses the window of the app that is open, never a guest's page", async () => {
    const focus = vi.fn(async () => undefined);
    const navigate = vi.fn(async () => undefined);
    windows = [{ url: `${ORIGIN}/rsvp/abc`, focus: vi.fn(), navigate: vi.fn() }];
    await click("/invitati");
    expect(opened).toHaveBeenCalledTimes(1);
    windows.push({ url: `${ORIGIN}/budget`, focus, navigate });
    await click("/invitati");
    expect(focus).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(`${ORIGIN}/invitati`);
    expect(opened).toHaveBeenCalledTimes(1);
  });
});
