import { afterEach, describe, expect, it, vi } from "vitest";
import { loadEmailServiceWith, loadEmailStateWith, isRefusedCredentials } from "./service";
import { sealSecret } from "./secret-box";
import type { StoredEmailService } from "./service-store";

const ENV = { RSVP_LINK_SECRET: "test-rsvp-".padEnd(37, "x") };
const WEDDING = "11111111-1111-1111-1111-111111111111";
const PASSWORD = "abcdefghijklmnop";
const KEY = "re_SuperSecretResendKey123";

function row(over: Partial<StoredEmailService> = {}): StoredEmailService {
  const service = over.service ?? "gmail";
  const secret = service === "gmail" ? PASSWORD : KEY;
  return {
    id: "row-1",
    wedding_id: WEDDING,
    service,
    address: service === "gmail" ? "coppia@example.test" : "inviti@example.test",
    sender_name: "Jolanda e Tito",
    reply_to: service === "resend" ? "risposte@example.test" : null,
    guest_daily_cap: null,
    secret_box: sealSecret(secret, { weddingId: WEDDING, service }, ENV).toString("base64"),
    secret_saved_at: "2026-12-22T10:00:00Z",
    tested_at: "2026-12-22T10:00:00Z",
    is_active: true,
    failed_code: null,
    failed_at: null,
    version: 3,
    ...over,
  };
}

const reading = (value: StoredEmailService | null) => vi.fn().mockResolvedValue(value);

describe("loadEmailService", () => {
  it("is on with the stored Gmail service, from the app", async () => {
    const result = await loadEmailServiceWith({ env: ENV, read: reading(row()) });
    expect(result).toMatchObject({
      state: "on",
      source: "app",
      service: "gmail",
      problem: null,
      fromAddress: "coppia@example.test",
      guestDailyCap: 300,
      jobDailyCap: 50,
    });
    expect(result.sender.transport).toBe("gmail");
  });

  it("with Resend: reply-to, job cap 20, default guest cap 80, own cap kept", async () => {
    const resend = await loadEmailServiceWith({ env: ENV, read: reading(row({ service: "resend" })) });
    expect(resend).toMatchObject({ service: "resend", replyTo: "risposte@example.test", jobDailyCap: 20, guestDailyCap: 80 });
    expect(resend.sender.transport).toBe("resend");
    const own = await loadEmailServiceWith({ env: ENV, read: reading(row({ service: "resend", guest_daily_cap: 60 })) });
    expect(own.guestDailyCap).toBe(60);
    const low = await loadEmailServiceWith({
      env: { ...ENV, EMAIL_DAILY_CAP: "10" },
      read: reading(row({ service: "resend" })),
    });
    expect(low.jobDailyCap).toBe(10);
  });

  it("default guest caps: gmail 300, resend 80, smtp 300", async () => {
    const smtp = await loadEmailServiceWith({ env: { EMAIL_TRANSPORT: "smtp", SMTP_HOST: "127.0.0.1" } });
    expect(smtp.guestDailyCap).toBe(300);
    expect((await loadEmailServiceWith({ env: ENV, read: reading(row()) })).guestDailyCap).toBe(300);
    expect((await loadEmailServiceWith({ env: ENV, read: reading(row({ service: "resend" })) })).guestDailyCap).toBe(80);
  });

  it("is off when nothing is stored or the service is not the active one", async () => {
    expect(await loadEmailServiceWith({ env: ENV, read: reading(null) })).toMatchObject({
      state: "off",
      source: "app",
      problem: "not_configured",
    });
    expect(await loadEmailServiceWith({ env: ENV, read: reading(row({ is_active: false })) })).toMatchObject({
      state: "off",
      problem: null,
    });
  });

  it("a rotated RSVP_LINK_SECRET: off, secret_unreadable", async () => {
    const result = await loadEmailServiceWith({
      env: { RSVP_LINK_SECRET: "rotated-rsvp-".padEnd(37, "x") },
      read: reading(row()),
    });
    expect(result).toMatchObject({ state: "off", problem: "secret_unreadable" });
  });

  it("a missing RSVP_LINK_SECRET: off, secret_key_missing", async () => {
    expect(await loadEmailServiceWith({ env: {}, read: reading(row()) })).toMatchObject({
      state: "off",
      problem: "secret_key_missing",
    });
  });

  it("a box of another wedding or service, or a tampered one: off, secret_unreadable", async () => {
    const other = row({ wedding_id: "22222222-2222-2222-2222-222222222222" });
    const swapped = row({ service: "resend", secret_box: row().secret_box });
    const tampered = row({ secret_box: Buffer.from("garbage-garbage-garbage-garbage-xx").toString("base64") });
    for (const stored of [other, swapped, tampered]) {
      expect(await loadEmailServiceWith({ env: ENV, read: reading(stored) })).toMatchObject({
        state: "off",
        problem: "secret_unreadable",
      });
    }
  });

  it("a refused access means off: emails stop, nothing is opened or sent", async () => {
    const result = await loadEmailServiceWith({ env: ENV, read: reading(row({ failed_code: "gmail_auth_failed" })) });
    expect(result).toMatchObject({ state: "off", problem: "access_refused" });
    expect(await result.sender.send({ to: "a@example.test", subject: "s", html: "h", text: "t" })).toMatchObject({
      ok: false,
      error: "email_disabled",
    });
  });

  describe("emails to the guests (deliver)", () => {
    const guest = { to: "anna@example.test", subject: "s", html: "h", text: "t", idempotencyKey: "k" };
    afterEach(() => vi.unstubAllGlobals());

    it("switched off: stops everything, nothing is sent", async () => {
      const result = await loadEmailServiceWith({ env: { EMAIL_TRANSPORT: "none" } });
      expect(await result.sender.deliver(guest)).toEqual({
        status: "stop",
        reason: "configuration",
        code: "email_disabled",
      });
    });

    it.each([
      [401, "validation_error", "resend_http_401"],
      [429, "daily_quota_exceeded", null],
      [403, "validation_error", "resend_http_403"],
      [403, "suspended_api_key", "resend_http_401"],
      [403, "restricted_api_key", "resend_http_401"],
    ])("Resend %i %s: a refused key or domain is marked on the service, by a guest email and by any other", async (status, name, marked) => {
      vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ name }), { status })));
      const report = vi.fn().mockResolvedValue(true);
      const result = await loadEmailServiceWith({ env: ENV, read: reading(row({ service: "resend" })), report });
      expect(await result.sender.deliver(guest)).toMatchObject({ status: "stop" });
      expect(report.mock.calls).toEqual(marked ? [["row-1", 3, marked]] : []);
      report.mockClear();
      expect(await result.sender.send(guest)).toMatchObject({ ok: false });
      expect(report.mock.calls).toEqual(marked ? [["row-1", 3, marked]] : []);
    });
  });

  it.each([
    [403, "<html>blocked</html>"],
    [403, "error code: 1010"],
    [401, "<html>proxy</html>"],
  ])("a %i that is not Resend's (%s) never switches the emails off (SEC4-2)", async (status, body) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));
    try {
      const report = vi.fn().mockResolvedValue(true);
      const { sender } = await loadEmailServiceWith({ env: ENV, read: reading(row({ service: "resend" })), report });
      const message = { to: "anna@example.test", subject: "s", html: "h", text: "t", idempotencyKey: "k" };
      expect(await sender.send(message)).toMatchObject({ ok: false, retryable: true });
      expect(await sender.deliver(message)).toMatchObject({ status: "failed" });
      expect(report).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("an unreadable secret found at sending time is reported, a missing RSVP_LINK_SECRET is not", async () => {
    const report = vi.fn().mockResolvedValue(true);
    await loadEmailServiceWith({
      env: { RSVP_LINK_SECRET: "rotated-rsvp-".padEnd(37, "x") },
      read: reading(row()),
      report,
    });
    expect(report).toHaveBeenCalledWith("row-1", 3, "secret_unreadable");
    report.mockClear();
    await loadEmailServiceWith({ env: {}, read: reading(row()), report });
    expect(report).not.toHaveBeenCalled();
  });

  describe("loadEmailState (light)", () => {
    it("asks the database for no box, builds no sender and still has states, limits and fault", async () => {
      const read = reading(row({ secret_box: null }));
      const result = await loadEmailStateWith({ env: ENV, read });
      expect(read).toHaveBeenCalledWith(expect.objectContaining({ withSecret: false }));
      expect(result).toMatchObject({ state: "on", service: "gmail", guestDailyCap: 300, jobDailyCap: 50 });
      expect("sender" in result).toBe(false);
    });

    it("shows the fault marked on the row, the unreadable secret too, and off when switched off", async () => {
      const refused = await loadEmailStateWith({ env: ENV, read: reading(row({ secret_box: null, failed_code: "resend_http_401" })) });
      expect(refused).toMatchObject({ state: "off", problem: "access_refused" });
      const unreadable = await loadEmailStateWith({ env: ENV, read: reading(row({ secret_box: null, failed_code: "secret_unreadable" })) });
      expect(unreadable).toMatchObject({ state: "off", problem: "secret_unreadable" });
      expect((await loadEmailStateWith({ env: ENV, read: reading(row({ secret_box: null, is_active: false })) })).state).toBe("off");
    });

    it("same precedence, unknown and limits as the full reader", async () => {
      expect((await loadEmailStateWith({ env: { EMAIL_TRANSPORT: "none" } })).state).toBe("off");
      expect((await loadEmailStateWith({ env: ENV, read: vi.fn().mockRejectedValue(new Error("x")) })).state).toBe("unknown");
      expect((await loadEmailStateWith({ env: ENV, read: reading(null) })).problem).toBe("not_configured");
    });
  });

  describe("time limit and retry", () => {
    it("a retry after a slow first read succeeds (the daily job)", async () => {
      const read = vi
        .fn()
        .mockImplementationOnce(() => new Promise(() => {}))
        .mockResolvedValueOnce(row());
      const result = await loadEmailServiceWith({ env: ENV, read, limitMs: 20, retries: 1 });
      expect(result.state).toBe("on");
      expect(read).toHaveBeenCalledTimes(2);
    });

    it("a failure then another is unknown; with no retry only one read", async () => {
      const read = vi.fn().mockRejectedValue(new Error("down"));
      expect((await loadEmailServiceWith({ env: ENV, read, retries: 1 })).state).toBe("unknown");
      expect(read).toHaveBeenCalledTimes(2);
      read.mockClear();
      await loadEmailServiceWith({ env: ENV, read });
      expect(read).toHaveBeenCalledTimes(1);
    });
  });

  it("database down: unknown, never throws, no secret", async () => {
    const read = vi.fn().mockRejectedValue(new Error(`boom ${PASSWORD}`));
    const result = await loadEmailServiceWith({ env: ENV, read });
    expect(result).toMatchObject({ state: "unknown", problem: "database" });
    expect(JSON.stringify(result)).not.toContain(PASSWORD);
  });

  it("database slow (over the limit): unknown, and the read is aborted", async () => {
    let signal: AbortSignal | undefined;
    const read = vi.fn((options?: { signal?: AbortSignal }) => {
      signal = options?.signal;
      return new Promise<StoredEmailService | null>(() => {});
    });
    const result = await loadEmailServiceWith({ env: ENV, read, limitMs: 20 });
    expect(result.state).toBe("unknown");
    expect(signal?.aborted).toBe(true);
  });

  it("is not cached between calls: a change counts at once", async () => {
    const read = vi.fn().mockResolvedValueOnce(row()).mockResolvedValueOnce(null);
    expect((await loadEmailServiceWith({ env: ENV, read })).state).toBe("on");
    expect((await loadEmailServiceWith({ env: ENV, read })).state).toBe("off");
  });

  describe("precedence of EMAIL_TRANSPORT", () => {
    const never = vi.fn();
    it("none wins over an active service", async () => {
      const result = await loadEmailServiceWith({ env: { ...ENV, EMAIL_TRANSPORT: "none" }, read: never });
      expect(result).toMatchObject({ state: "off", source: "env" });
      expect(never).not.toHaveBeenCalled();
    });
    it("smtp wins and is on, for local and CI", async () => {
      const result = await loadEmailServiceWith({
        env: { ...ENV, EMAIL_TRANSPORT: "smtp", SMTP_HOST: "127.0.0.1", SMTP_PORT: "54425" },
        read: never,
      });
      expect(result).toMatchObject({ state: "on", source: "env", service: "smtp" });
      expect(never).not.toHaveBeenCalled();
    });
    it("smtp is refused on Vercel production, and without a host", async () => {
      const prod = await loadEmailServiceWith({
        env: { EMAIL_TRANSPORT: "smtp", SMTP_HOST: "h", VERCEL_ENV: "production" },
        read: never,
      });
      expect(prod).toMatchObject({ state: "off", problem: "smtp_production" });
      expect((await loadEmailServiceWith({ env: { EMAIL_TRANSPORT: "smtp" }, read: never })).state).toBe("off");
    });
    it("any other value (gmail, resend, unknown, unset) leaves the app in charge", async () => {
      for (const transport of [undefined, "gmail", "resend", "other"]) {
        const result = await loadEmailServiceWith({ env: { ...ENV, EMAIL_TRANSPORT: transport }, read: reading(row()) });
        expect(result).toMatchObject({ state: "on", source: "app" });
      }
    });
  });

  describe("secrets stay inside", () => {
    it("no serialised or printed object shows the password, the key or the box", async () => {
      for (const stored of [row(), row({ service: "resend" })]) {
        const result = await loadEmailServiceWith({ env: ENV, read: reading(stored) });
        const dump = [JSON.stringify(result), JSON.stringify(result.sender), String(result), (await import("node:util")).inspect(result, { depth: 8 })].join(" ");
        for (const secret of [PASSWORD, KEY, stored.secret_box ?? "", ENV.RSVP_LINK_SECRET]) {
          expect(dump).not.toContain(secret);
        }
      }
    });
  });

  describe("refused credentials", () => {
    it("recognises only access refusals", () => {
      for (const code of ["gmail_auth_failed", "resend_http_401", "resend_http_403"]) {
        expect(isRefusedCredentials(code)).toBe(true);
      }
      for (const code of [
        "resend_http_429",
        "gmail_network_error",
        "gmail_smtp_454",
        "gmail_auth_unclear",
        "invalid_recipient",
        "gmail_smtp_550",
      ]) {
        expect(isRefusedCredentials(code)).toBe(false);
      }
    });

    it("a Resend 401 is reported with the row id and version; a 429 is not", async () => {
      const report = vi.fn().mockResolvedValue(true);
      const calls: number[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response('{"name":"validation_error"}', { status: calls.push(1) === 1 ? 401 : 429 })),
      );
      try {
        const { sender } = await loadEmailServiceWith({ env: ENV, read: reading(row({ service: "resend" })), report });
        const message = { to: "a@example.test", subject: "s", html: "h", text: "t" };
        expect(await sender.send(message)).toMatchObject({ ok: false, error: "resend_http_401" });
        expect(report).toHaveBeenCalledWith("row-1", 3, "resend_http_401");
        report.mockClear();
        expect(await sender.send(message)).toMatchObject({ ok: false, error: "resend_http_429" });
        expect(report).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("a failing report never breaks the send", async () => {
      const report = vi.fn().mockRejectedValue(new Error("db down"));
      vi.stubGlobal("fetch", vi.fn(async () => new Response('{"name":"validation_error"}', { status: 401 })));
      try {
        const { sender } = await loadEmailServiceWith({ env: ENV, read: reading(row({ service: "resend" })), report });
        const result = await sender.send({ to: "a@example.test", subject: "s", html: "h", text: "t" });
        expect(result).toMatchObject({ ok: false, error: "resend_http_401" });
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });
});
