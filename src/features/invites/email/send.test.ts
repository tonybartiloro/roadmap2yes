import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/features/guests/data";
import type { EmailOutcome, EmailServiceInfo } from "@/lib/email";
import { makeInviteGif } from "../../../../tests/support/invite-gif";

/** What the database cannot be asked to do on command: fail at the settle, answer nonsense, take for ever. */
vi.mock("./compose", async (original) => ({
  ...(await original<typeof import("./compose")>()),
  composeEmail: vi.fn(async () => ({
    ok: true,
    email: {
      words: { subject: null, email: null, responsesUntil: null },
      to: "anna@example.test",
      content: { coupleText: "Jolanda e Tito" },
      templates: { subject: "S", message: "M", phrase: "P" },
      render: () => ({ subject: "S", html: "<p>", text: "T" }),
    },
  })),
}));
import { seenMark } from "./seen";
import { FUNCTION_MS, handleInviteEmail } from "./send";
import { maxDuration } from "@/app/api/inviti/email/route";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const KEY = "f".repeat(64);
const CLAIMED = { state: "claimed", send_id: id(7), key: KEY, to: "anna@example.test", updated: false, used: 3, cap: 300 };
const SEEN = seenMark({ subject: null, email: null, responsesUntil: null }, "anna@example.test");
type Result = { data?: unknown; error?: { code?: string; message?: string } | null };

const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
beforeEach(() => errors.mockClear());
afterEach(() => {
  for (const call of errors.mock.calls) expect(JSON.stringify(call)).toMatch(/^\["\[invite-email\] [a-z0-9_]+"\]$/);
});

function run(input: {
  claim?: Result;
  settle?: Result[];
  deliver?: () => Promise<EmailOutcome>;
  service?: Partial<EmailServiceInfo>;
  limitMs?: number;
  seen?: string;
}) {
  const settle = vi.fn();
  for (const answer of input.settle ?? []) settle.mockReturnValueOnce(answer);
  settle.mockReturnValue({ data: { settled: true }, error: null });
  const claim = vi.fn(() => ({ error: null, data: CLAIMED, ...input.claim }));
  const rpc = vi.fn((name: string, args: unknown) => {
    if (name === "has_permission") return Promise.resolve({ data: true, error: null });
    const result = name === "invite_email_claim" ? (claim as (a: unknown) => Result)(args) : (settle(args) as Result);
    return { abortSignal: () => Promise.resolve(result) };
  });
  const wedding = { select: () => wedding, limit: () => wedding, maybeSingle: async () => ({ data: { id: id(1) }, error: null }) };
  const deliver = vi.fn(input.deliver ?? (async (): Promise<EmailOutcome> => ({ status: "sent" })));
  const body = new FormData();
  for (const [k, v] of Object.entries({ linkId: id(1), event: "wedding", guestId: id(2), hash: "a".repeat(64), after: "", seen: input.seen ?? SEEN })) body.set(k, v);
  body.set("gif", new Blob([makeInviteGif()]), "x.gif");
  const kept: Promise<unknown>[] = [];
  const response = handleInviteEmail(
    new Request("http://app.test/api", { method: "POST", body, headers: { origin: "http://app.test", host: "app.test" } }),
    {
      session: async () => ({ rpc, from: () => wedding }) as unknown as Db,
      service: async () =>
        ({ state: "on", service: "gmail", guestDailyCap: 300, sender: { transport: "gmail", deliver }, ...input.service }) as unknown as EmailServiceInfo,
      now: async () => new Date("2027-01-10T10:00:00Z"),
      keepAlive: (work) => kept.push(work),
      ...(input.limitMs ? { limitMs: input.limitMs } : {}),
    },
  ).then(async (r) => {
    const text = await r.text();
    // SEC4-1: the browser never sees the key of the reservation
    expect(text + JSON.stringify([...r.headers])).not.toContain(KEY);
    return { status: r.status, answer: JSON.parse(text) };
  });
  return { response, claim, settle, deliver, kept };
}

describe("reserve, send, settle", () => {
  it("the limit of the function is the one the code counts with", () => {
    expect(maxDuration * 1000).toBe(FUNCTION_MS);
  });

  it.each([
    [{ status: "sent" }, { p_status: "sent" }, { kind: "sent", sendId: id(7), used: 3, cap: 300 }],
    [
      { status: "failed", reason: "address", code: "gmail_smtp_550_5_1_1" },
      { p_status: "failed", p_reason: "address" },
      { kind: "failed", sendId: id(7), reason: "address" },
    ],
    [
      { status: "stop", reason: "limit", code: "gmail_smtp_550_5_4_5" },
      { p_status: "failed", p_reason: "limit" },
      { kind: "stop", why: "service_limit", sendId: id(7) },
    ],
    [
      { status: "stop", reason: "configuration", code: "gmail_auth_failed" },
      { p_status: "failed", p_reason: "configuration" },
      { kind: "stop", why: "service_refused", sendId: id(7) },
    ],
    [
      { status: "uncertain", code: "gmail_outcome_unknown" },
      { p_status: "uncertain", p_reason: "gmail_outcome_unknown" },
      { kind: "uncertain", sendId: id(7) },
    ],
  ] as [EmailOutcome, object, object][])("%o", async (outcome, settled, answer) => {
    const t = run({ deliver: async () => outcome });
    expect((await t.response).answer).toEqual(answer);
    expect(t.settle).toHaveBeenCalledExactlyOnceWith({ p_send_id: id(7), p_key: KEY, ...settled });
    expect(t.kept).toHaveLength(1);
  });

  it("the settle fails once: again. Twice: the answer still says what happened, and the logs a code", async () => {
    const down = { data: null, error: { message: "fetch failed" } };
    const once = run({ settle: [down] });
    expect((await once.response).answer.kind).toBe("sent");
    expect(once.settle).toHaveBeenCalledTimes(2);
    expect(errors).not.toHaveBeenCalled();
    const twice = run({ settle: [down, down] });
    expect((await twice.response).answer.kind).toBe("sent");
    expect(twice.settle).toHaveBeenCalledTimes(2);
    expect(twice.deliver).toHaveBeenCalledTimes(1);
    expect(errors).toHaveBeenCalledExactlyOnceWith("[invite-email] not_settled");
  });

  it("a service that never answers: uncertain, settled before the function dies", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    try {
      const t = run({ deliver: () => new Promise(() => undefined) });
      await vi.waitFor(() => expect(t.deliver).toHaveBeenCalled());
      expect(t.settle).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(55_000);
      expect((await t.response).answer).toEqual({ kind: "uncertain", sendId: id(7) });
      expect(t.settle).toHaveBeenCalledExactlyOnceWith({
        p_send_id: id(7),
        p_key: KEY,
        p_status: "uncertain",
        p_reason: "no_answer_in_time",
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("too little time left, for a slow upload: nothing is reserved", async () => {
    const t = run({ limitMs: 20_000 });
    expect(await t.response).toEqual({ status: 503, answer: { kind: "stop", why: "unavailable" } });
    expect(t.claim).not.toHaveBeenCalled();
  });

  it("the message cannot be written, or the sender breaks: settled all the same", async () => {
    const written = run({
      deliver: () => {
        throw new Error("Anna");
      },
    });
    expect((await written.response).answer).toMatchObject({ kind: "failed" });
    const broken = run({ deliver: () => Promise.reject(new Error("Anna")) });
    expect((await broken.response).answer).toMatchObject({ kind: "uncertain" });
    expect(broken.settle).toHaveBeenCalledTimes(1);
  });
});

describe("nothing leaves", () => {
  it("another subject than the one on screen: nothing is reserved (REV4-6)", async () => {
    const t = run({ seen: seenMark({ subject: "Prima", email: null, responsesUntil: null }, "anna@example.test") });
    expect((await t.response).answer).toEqual({ kind: "skip", why: "changed", what: "subject" });
    expect(t.claim).not.toHaveBeenCalled();
  });

  it("the address changes in the instant before the reservation: it is closed, and nothing leaves", async () => {
    const t = run({ claim: { data: { ...CLAIMED, to: "ana@example.test" } } });
    expect((await t.response).answer).toEqual({ kind: "skip", why: "changed", what: "address" });
    expect(t.deliver).not.toHaveBeenCalled();
    expect(t.settle).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ p_status: "failed", p_reason: "address_changed" }));
  });

  it.each([
    [{ state: "off" }, "off"],
    [{ state: "unknown", service: null }, "unknown"],
  ] as [Partial<EmailServiceInfo>, string][])("the service is %o", async (service, why) => {
    const t = run({ service });
    expect((await t.response).answer).toEqual({ kind: "stop", why });
    expect(t.claim).not.toHaveBeenCalled();
  });

  it.each([
    [{ data: { state: "changed" } }, { kind: "skip", why: "changed" }],
    [{ data: { state: "no_date" } }, { kind: "stop", why: "no_date" }],
    [{ data: { state: "invalid_address" } }, { kind: "skip", why: "invalid_address" }],
    [
      { data: { state: "limit", used: 80, cap: 80, resume_at: "2027-01-11T09:00:00Z" } },
      { kind: "stop", why: "limit", used: 80, cap: 80, resumeAt: "2027-01-11T09:00:00Z" },
    ],
    [
      { data: { state: "uncertain", send_id: id(5), status: "uncertain", sent_at: "2027-01-10T09:00:00Z" } },
      { kind: "skip", why: "uncertain", sendId: id(5), status: "uncertain", sentAt: "2027-01-10T09:00:00Z" },
    ],
    [{ data: { state: "what" } }, { kind: "stop", why: "unavailable" }],
    [{ data: { ...CLAIMED, key: undefined } }, { kind: "stop", why: "unavailable" }],
    [{ error: { code: "P0001", message: "too_many_sent" } }, { kind: "stop", why: "archive_full" }],
    [
      { error: { code: "P0001", message: "invalid_text", details: "email:has_link" } },
      { kind: "stop", why: "text", event: "wedding", field: "email", missing: [], invalid: "has_link" },
    ],
    [{ error: { code: "PGRST202", message: "x" } }, { kind: "stop", why: "not_migrated" }],
    [{ error: { message: "TypeError: Anna" } }, { kind: "stop", why: "unavailable" }],
  ] as [Result, object][])("%o", async (claim, answer) => {
    const t = run({ claim });
    expect((await t.response).answer).toEqual(answer);
    expect(t.deliver).not.toHaveBeenCalled();
    expect(t.settle).not.toHaveBeenCalled();
  });
});
