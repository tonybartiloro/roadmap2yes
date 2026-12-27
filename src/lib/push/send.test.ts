// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { pretendBrowser, startStandIn } from "../../../tests/support/push-stand-in";
import { newKeyPair } from "./encrypt";
import { sendPush } from "./send";

/** Each row of the outcome table (ADR-0022), against a local stand-in. */
const hole = vi.hoisted(() => ({ open: null as null | ((...args: never[]) => unknown) }));
vi.mock("./transport", () => ({
  openRequest: (...args: never[]) => hole.open!(...args),
}));

let standIn: Awaited<ReturnType<typeof startStandIn>>;
const browser = pretendBrowser("table");
const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);

beforeAll(async () => {
  standIn = await startStandIn();
  hole.open = standIn.open as never;
});
afterAll(() => standIn.close());
beforeEach(() => {
  standIn.up();
  standIn.answers.clear();
  standIn.received.length = 0;
  logged.mockClear();
});

const send = (endpoint = browser.endpoint) =>
  sendPush(
    {
      endpoint,
      p256dh: browser.p256dh,
      auth: browser.auth,
      keys: newKeyPair(),
      subject: "https://nozze.example.test",
      topic: "risposte",
      payload: '{"prova":"Famiglia Riservata"}',
    },
    600,
  );

describe("one send", () => {
  it("accepted: encrypted, signed, with its topic; nothing logged", async () => {
    expect(await send()).toBe("sent");
    const [message] = standIn.received;
    expect(message!.headers).toMatchObject({
      "content-encoding": "aes128gcm",
      topic: "risposte",
      ttl: "86400",
    });
    expect(message!.headers["authorization"]).toMatch(/^vapid t=.+, k=.+$/);
    expect(message!.body.toString("latin1")).not.toContain("Famiglia");
    expect(browser.read(message!.body)).toBe('{"prova":"Famiglia Riservata"}');
    expect(logged).not.toHaveBeenCalled();
  });

  it.each([
    [200, "sent"],
    [404, "gone"],
    [410, "gone"],
    [429, "retry"],
    [500, "retry"],
    [503, "retry"],
    [400, "refused"],
    [401, "refused"],
    [403, "refused"],
    [307, "refused"],
  ])("answer %i: %s, and no redirect is followed", async (status, outcome) => {
    standIn.answers.set("table", status);
    expect(await send()).toBe(outcome);
    expect(standIn.received).toHaveLength(1);
  });

  it("no answer in time, once opened: counted as said", async () => {
    standIn.answers.set("table", 0);
    expect(await send()).toBe("sent");
  });

  it("never opened: still to say", async () => {
    standIn.down();
    expect(await send()).toBe("retry");
  });

  it("an address that is not a push service is never called", async () => {
    expect(await send("https://evil.test/x")).toBe("gone");
    expect(standIn.received).toEqual([]);
  });

  it("logs codes only", async () => {
    standIn.answers.set("table", 403);
    await send();
    expect(logged.mock.calls).toEqual([["[push] http_403"]]);
  });
});
