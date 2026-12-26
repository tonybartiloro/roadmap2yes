import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeInviteGif } from "../../../../tests/support/invite-gif";
import type { Db } from "@/features/guests/data";
import type { EmailMessage, EmailOutcome, EmailServiceInfo } from "@/lib/email";
import type { TestEmailReply } from "./contract";
import { MAX_TEST_BODY_BYTES, handleTestEmail, type TestSendDeps } from "./send";
import { sealMailTicket } from "./ticket";

const GIF = makeInviteGif();
const NOW = new Date("2027-03-01T10:00:00Z");
const USER = "00000000-0000-4000-8000-000000000001";
const SITE = "https://r2y.example.test";
const TO = "prova@example.test";
const MAIL = { subject: "[Prova] Invito", html: '<img src="cid:invito">', text: "Ciao Jolanda", fromName: "Anna e Luca" };
const TICKET = sealMailTicket(MAIL, USER, NOW);

const logs = (["log", "info", "warn", "error", "debug"] as const).map((l) => vi.spyOn(console, l).mockImplementation(() => {}));
beforeEach(() => logs.forEach((log) => log.mockClear()));
afterEach(() => {
  // codes only, never the address, a name or the ticket
  for (const call of logs.flatMap((log) => log.mock.calls)) {
    expect(JSON.stringify(call)).not.toMatch(/@|Anna|Luca|Jolanda/);
    expect(JSON.stringify(call)).not.toContain(TICKET.slice(0, 20));
  }
});

function setup(options: { write?: boolean | "down"; session?: boolean; state?: "on" | "off" | "unknown"; outcome?: EmailOutcome } = {}) {
  const sent: EmailMessage[] = [];
  const calls: string[] = [];
  const { write = true, session = true, state = "on", outcome = { status: "sent" } } = options;
  const db = {
    from: () => ({
      select: () => ({
        limit: () => ({
          maybeSingle: async () => (write === "down" ? { data: null, error: {} } : { data: { id: "w" }, error: null }),
        }),
      }),
    }),
    rpc: async (name: string, args: unknown) => {
      expect([name, args]).toEqual(["has_permission", { p_wedding_id: "w", p_area: "guests", p_action: "write" }]);
      return { data: write === true, error: null };
    },
  } as unknown as Db;
  const deliver = vi.fn(async (message: EmailMessage) => {
    calls.push("deliver");
    sent.push(message);
    return outcome;
  });
  const takeSlot = vi.fn<TestSendDeps["takeSlot"]>(async () => {
    calls.push("slot");
    return true;
  });
  const deps: TestSendDeps = {
    session: async () => (session ? { db, userId: USER } : null),
    service: async () => ({ state, sender: { deliver } }) as unknown as EmailServiceInfo,
    now: async () => NOW,
    takeSlot,
    keepAlive: () => {},
  };
  return { deps, sent, calls, deliver, takeSlot };
}

function form(change: Record<string, string | Blob | null> = {}): FormData {
  const body = new FormData();
  for (const [name, value] of Object.entries({ ticket: TICKET, to: TO, gif: new Blob([GIF]), ...change })) {
    if (value !== null) body.set(name, value);
  }
  return body;
}

async function post(deps: TestSendDeps, body: BodyInit = form(), headers: Record<string, string> = {}) {
  const request = new Request(`${SITE}/api/inviti/prova`, {
    method: "POST",
    body,
    headers: { host: "r2y.example.test", origin: SITE, ...headers },
  });
  const response = await handleTestEmail(request, deps);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const text = await response.text();
  expect(text).not.toMatch(/@|Anna|Luca|Jolanda/);
  return { status: response.status, reply: JSON.parse(text) as TestEmailReply };
}

const refusal = (why: string) => ({ kind: "refused", why });

describe("handleTestEmail", () => {
  it("one email, to the address written, with the words of the ticket and the GIF; the place is taken last", async () => {
    const t = setup();
    expect(await post(t.deps)).toEqual({ status: 200, reply: { kind: "sent" } });
    expect(t.calls).toEqual(["slot", "deliver"]);
    expect(t.takeSlot).toHaveBeenCalledWith(USER);
    expect(t.sent[0]).toMatchObject({
      to: TO,
      subject: MAIL.subject,
      html: MAIL.html,
      text: MAIL.text,
      fromName: "Anna e Luca",
      attachments: [{ cid: "invito", contentType: "image/gif", content: GIF }],
    });
  });

  it.each([
    ["another origin", { origin: "https://other.example.test" }, {}, 403, "forbidden"],
    ["no session", {}, { session: false }, 401, "session"],
    ["read only", {}, { write: false }, 403, "forbidden"],
    ["the database down", {}, { write: "down" as const }, 503, "unavailable"],
    ["emails off", {}, { state: "off" as const }, 200, "off"],
    ["emails unreadable", {}, { state: "unknown" as const }, 503, "unavailable"],
  ])("%s: nothing is counted or sent", async (_, headers, options, status, why) => {
    const t = setup(options);
    expect(await post(t.deps, form(), headers)).toEqual({ status, reply: refusal(why) });
    expect(t.calls).toEqual([]);
  });

  it.each([
    "",
    "a@example.test,b@example.test",
    "a@example.test;b@example.test",
    "a@example.test b@example.test",
    "a@example.test\nBcc: b@example.test",
    "a@example.test\r",
    "Anna <a@example.test>",
    "a@@example.test",
    "a@example",
    " a@example.test",
    `${"a".repeat(250)}@example.test`,
  ])("the address %j is refused", async (to) => {
    const t = setup();
    expect(await post(t.deps, form({ to }))).toEqual({ status: 400, reply: refusal("address") });
    expect(t.calls).toEqual([]);
  });

  it("a second address, a field more, a field less, no form: refused", async () => {
    const twice = form();
    twice.append("to", "altro@example.test");
    for (const body of [twice, form({ cc: "altro@example.test" }), form({ to: null }), form({ gif: null }), "x"]) {
      const t = setup();
      expect(await post(t.deps, body)).toEqual({ status: 400, reply: refusal("bad_request") });
      expect(t.calls).toEqual([]);
    }
  });

  it("a false GIF, a GIF too big, a body too long", async () => {
    const t = setup();
    expect((await post(t.deps, form({ gif: new Blob(["GIF89a"]) }))).reply).toEqual(refusal("bad_request"));
    expect((await post(t.deps, form({ gif: new Blob([new Uint8Array(4_000_001)]) }))).reply).toEqual(refusal("too_big"));
    // declared too long: refused before reading (the byte-by-byte limit is tested with `readLimited`)
    expect(await post(t.deps, form(), { "content-length": String(MAX_TEST_BODY_BYTES + 1) })).toEqual({
      status: 413,
      reply: refusal("too_big"),
    });
    expect(t.calls).toEqual([]);
  });

  it("the longest ticket fits in the body", async () => {
    const big = sealMailTicket({ ...MAIL, html: "x".repeat(47_000) }, USER, NOW);
    expect(big.length).toBeGreaterThan(62_000);
    expect((await post(setup().deps, form({ ticket: big }))).reply).toEqual({ kind: "sent" });
  });

  it.each([
    ["expired", sealMailTicket(MAIL, USER, new Date(NOW.getTime() - 31 * 60_000)), "expired"],
    ["of another user", sealMailTicket(MAIL, "another", NOW), "bad_request"],
    ["altered", "not-a-ticket", "bad_request"],
  ])("a ticket %s: nothing leaves", async (_, ticket, why) => {
    const t = setup();
    expect((await post(t.deps, form({ ticket }))).reply).toEqual(refusal(why));
    expect(t.calls).toEqual([]);
  });

  it("no place in the counter: nothing leaves", async () => {
    const t = setup();
    t.takeSlot.mockResolvedValue(false);
    expect(await post(t.deps)).toEqual({ status: 200, reply: refusal("limit") });
    expect(t.deliver).not.toHaveBeenCalled();
  });

  it("the counter does not answer, or throws: nothing leaves", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const silent = setup();
      silent.takeSlot.mockReturnValue(new Promise<boolean>(() => {}));
      const answered = post(silent.deps);
      await vi.waitFor(() => expect(silent.takeSlot).toHaveBeenCalled());
      await vi.advanceTimersByTimeAsync(10_000);
      expect((await answered).reply).toEqual(refusal("unavailable"));
      expect(silent.deliver).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
    const broken = setup();
    broken.takeSlot.mockRejectedValue(new Error("down"));
    expect((await post(broken.deps)).reply).toEqual(refusal("unavailable"));
    expect(broken.deliver).not.toHaveBeenCalled();
  });

  it("no time left: no place is taken", async () => {
    const t = setup();
    expect((await post({ ...t.deps, limitMs: 10_000 })).reply).toEqual(refusal("unavailable"));
    expect(t.calls).toEqual([]);
  });

  it.each<[EmailOutcome, TestEmailReply]>([
    [{ status: "uncertain", code: "timeout" }, { kind: "uncertain" }],
    [{ status: "failed", reason: "address", code: "x" }, { kind: "refused", why: "rejected" }],
    [{ status: "failed", reason: "refused", code: "x" }, { kind: "refused", why: "rejected" }],
    [{ status: "failed", reason: "connection", code: "x" }, { kind: "refused", why: "unavailable" }],
    [{ status: "stop", reason: "limit", code: "x" }, { kind: "refused", why: "unavailable" }],
    [{ status: "stop", reason: "configuration", code: "gmail_auth_failed" }, { kind: "refused", why: "off" }],
  ])("the service says %o: told apart, and one attempt only", async (outcome, reply) => {
    const t = setup({ outcome });
    expect((await post(t.deps)).reply).toEqual(reply);
    expect(t.deliver).toHaveBeenCalledTimes(1);
  });

  it("the sender throws: nobody knows", async () => {
    const t = setup();
    t.deliver.mockRejectedValue(new Error(`boom ${TO}`));
    expect((await post(t.deps)).reply).toEqual({ kind: "uncertain" });
    expect(t.deliver).toHaveBeenCalledTimes(1);
  });
});
