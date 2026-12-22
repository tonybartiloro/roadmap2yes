import { describe, expect, it, vi } from "vitest";
import { emailEnabled, getEmailSender, NullSender } from "./index";
import { readEmailConfig } from "@/lib/app-config";
import { GmailSender } from "./gmail";
import { ResendSender } from "./resend";
import { SmtpSender, type MailTransport } from "./smtp";

const message = {
  to: "jolanda@example.test",
  subject: "Ciao\r\nBcc: x@example.test",
  html: "<p>x</p>",
  text: "x",
  headers: { "List-Unsubscribe": "<https://a.example.test/u>\r\nX: y" },
  idempotencyKey: "batch-1",
};

describe("emailEnabled", () => {
  const cases: [string, Record<string, string>, boolean][] = [
    ["absent", {}, false],
    ["none", { EMAIL_TRANSPORT: "none" }, false],
    ["resend without key", { EMAIL_TRANSPORT: "resend", EMAIL_FROM: "a <n@example.test>" }, false],
    ["resend without from", { EMAIL_TRANSPORT: "resend", RESEND_API_KEY: "k" }, false],
    [
      "resend complete",
      { EMAIL_TRANSPORT: "resend", RESEND_API_KEY: "k", EMAIL_FROM: "a <n@example.test>" },
      true,
    ],
    ["smtp", { EMAIL_TRANSPORT: "smtp", SMTP_HOST: "127.0.0.1" }, true],
    ["smtp without host", { EMAIL_TRANSPORT: "smtp" }, false],
  ];
  it.each(cases)("%s", (_name, env, expected) => {
    expect(emailEnabled(env)).toBe(expected);
  });

  it("returns a NullSender that sends nothing when off", async () => {
    const sender = getEmailSender({});
    expect(sender).toBeInstanceOf(NullSender);
    expect(await sender.send({ to: "a@example.test", subject: "s", html: "h", text: "t" })).toEqual(
      { ok: false, error: "email_disabled", retryable: false },
    );
  });
  it("picks the transport from the env", () => {
    expect(getEmailSender({ EMAIL_TRANSPORT: "smtp", SMTP_HOST: "127.0.0.1" }).transport).toBe(
      "smtp",
    );
    expect(
      getEmailSender({
        EMAIL_TRANSPORT: "resend",
        RESEND_API_KEY: "k",
        EMAIL_FROM: "n@example.test",
      }).transport,
    ).toBe("resend");
  });
});

describe("SmtpSender", () => {
  it("sends through the transport with clean subject and headers", async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: "id1" });
    const result = await new SmtpSender({ sendMail }, "App <n@example.test>").send(message);
    expect(result).toEqual({ ok: true, id: "id1" });
    const arg = sendMail.mock.calls[0]![0];
    expect(arg.subject).toBe("Ciao Bcc: x@example.test");
    expect(arg.headers["List-Unsubscribe"]).toBe("<https://a.example.test/u> X: y");
    expect(arg.from).toBe("App <n@example.test>");
  });
  it("turns failures into a value-free retryable result", async () => {
    const sendMail = vi.fn().mockRejectedValue(new Error("ECONNREFUSED secret-host"));
    const result = await new SmtpSender({ sendMail }, "n@example.test").send(message);
    expect(result).toEqual({ ok: false, error: "smtp_send_failed", retryable: true });
  });
});

describe("SmtpSender recipient and production guard", () => {
  it("rejects a multi-recipient `to`", async () => {
    const sendMail = vi.fn();
    const result = await new SmtpSender({ sendMail }, "n@example.test").send({
      ...message,
      to: "a@example.test,b@example.test",
    });
    expect(result).toEqual({ ok: false, error: "invalid_recipient", retryable: false });
    expect(sendMail).not.toHaveBeenCalled();
  });
  it("smtp is refused on Vercel Production", () => {
    const env = { EMAIL_TRANSPORT: "smtp", SMTP_HOST: "127.0.0.1", VERCEL_ENV: "production" };
    expect(emailEnabled(env)).toBe(false);
    expect(getEmailSender(env)).toBeInstanceOf(NullSender);
    expect(emailEnabled({ ...env, VERCEL_ENV: "preview" })).toBe(true);
  });
});

describe("ResendSender", () => {
  const key = "re_secret_key_123";
  it("posts the payload with Idempotency-Key and no SDK", async () => {
    const doFetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ id: "r1" }), { status: 200 }));
    const result = await new ResendSender(key, "App <n@example.test>", doFetch).send(message);
    expect(result).toEqual({ ok: true, id: "r1" });
    const [url, init] = doFetch.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers["Idempotency-Key"]).toBe("batch-1");
    expect(init.headers.Authorization).toBe(`Bearer ${key}`);
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({
      from: "App <n@example.test>",
      to: ["jolanda@example.test"],
      text: "x",
    });
    expect(body.subject).toBe("Ciao Bcc: x@example.test");
  });
  it("sets a timeout signal", async () => {
    const doFetch = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    await new ResendSender(key, "n@example.test", doFetch).send(message);
    expect(doFetch.mock.calls[0]![1].signal).toBeInstanceOf(AbortSignal);
  });
  it("tolerates a 2xx with a malformed body", async () => {
    const doFetch = vi.fn().mockResolvedValue(new Response("not json", { status: 200 }));
    expect(await new ResendSender(key, "n@example.test", doFetch).send(message)).toEqual({
      ok: true,
    });
  });
  it("409: retryable only for concurrent_idempotent_requests", async () => {
    const run = async (name: string) =>
      new ResendSender(
        key,
        "n@example.test",
        vi.fn().mockResolvedValue(new Response(`{"name":"${name}"}`, { status: 409 })),
      ).send(message);
    expect(await run("concurrent_idempotent_requests")).toMatchObject({ retryable: true });
    expect(await run("invalid_idempotent_request")).toMatchObject({ retryable: false });
  });
  it("rejects a multi-recipient or malformed `to` without calling the API", async () => {
    const doFetch = vi.fn();
    const sender = new ResendSender(key, "n@example.test", doFetch);
    for (const to of [
      "a@example.test,b@example.test",
      "a@example.test b",
      "<a@example.test>",
      "x",
    ]) {
      expect(await sender.send({ ...message, to })).toEqual({
        ok: false,
        error: "invalid_recipient",
        retryable: false,
      });
    }
    expect(doFetch).not.toHaveBeenCalled();
  });
  it.each([
    [400, false],
    [429, true],
    [500, true],
    [503, true],
    [422, false],
    [401, false],
  ])("status %i -> retryable %s, never leaks the key", async (status, retryable) => {
    const doFetch = vi.fn().mockResolvedValue(new Response(`{"message":"${key}"}`, { status }));
    const result = await new ResendSender(key, "n@example.test", doFetch).send(message);
    expect(result).toEqual({ ok: false, error: `resend_http_${status}`, retryable });
    expect(JSON.stringify(result)).not.toContain(key);
  });
  it("network errors are retryable and value-free", async () => {
    const doFetch = vi.fn().mockRejectedValue(new Error(`boom ${key}`));
    const result = await new ResendSender(key, "n@example.test", doFetch).send(message);
    expect(result).toEqual({ ok: false, error: "resend_network_error", retryable: true });
  });
});

// Gmail refuses names shorter than 6 characters: this mailbox cannot exist.
const BOX = ["finti", "gmail.com"].join("@");

describe("gmail configuration", () => {
  const PASSWORD = "abcdefghijklmnop";
  const env = { EMAIL_TRANSPORT: "gmail", GMAIL_USER: BOX, GMAIL_APP_PASSWORD: PASSWORD };

  it("works in production, with the spaces Google shows and a chosen name", () => {
    const config = readEmailConfig({
      ...env, GMAIL_USER: ` ${BOX.toUpperCase()} `, GMAIL_APP_PASSWORD: "abcd efgh ijkl mnop", EMAIL_FROM_NAME: "Tito e Jolanda",
    }); // prettier-ignore
    expect(config).toEqual({
      transport: "gmail", enabled: true, user: BOX, appPassword: PASSWORD,
      from: `"Tito e Jolanda" <${BOX}>`,
    }); // prettier-ignore
    expect(emailEnabled({ ...env, VERCEL_ENV: "production" })).toBe(true);
    expect(getEmailSender(env).transport).toBe("gmail");
  });

  it("the name cannot add a header or another address", () => {
    const config = readEmailConfig({ ...env, EMAIL_FROM_NAME: 'x" <other>\r\nBcc: y' });
    expect(config).toMatchObject({ from: `"x otherBcc: y" <${BOX}>` });
  });

  it.each([
    ["no mailbox", { GMAIL_USER: "" }, "GMAIL_USER missing"],
    ["another provider", { GMAIL_USER: "a@example.test" }, "GMAIL_USER must be a gmail.com address"],
    ["no password", { GMAIL_APP_PASSWORD: "" }, "GMAIL_APP_PASSWORD missing"],
    ["the account's own password", { GMAIL_APP_PASSWORD: "La-mia-password1" }, "GMAIL_APP_PASSWORD is not an app password"],
  ])("%s: emails stay off, with a reason and no value", (_label, change, reason) => {
    expect(readEmailConfig({ ...env, ...change })).toEqual({ transport: "none", enabled: false, reason });
  });
});

describe("GmailSender", () => {
  const send = (sendMail: ReturnType<typeof vi.fn>, to = message.to) =>
    new GmailSender({ sendMail: sendMail as unknown as MailTransport["sendMail"] }, `"App" <${BOX}>`).send({ ...message, to });

  it("sends one message with clean subject and headers", async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: "g1" });
    expect(await send(sendMail)).toEqual({ ok: true, id: "g1" });
    expect(sendMail.mock.calls[0]![0]).toMatchObject({
      from: `"App" <${BOX}>`,
      to: "jolanda@example.test",
      subject: "Ciao Bcc: x@example.test",
      headers: { "List-Unsubscribe": "<https://a.example.test/u> X: y" },
    });
  });

  it("refuses more than one recipient", async () => {
    const sendMail = vi.fn();
    expect(await send(sendMail, "a@example.test,b@example.test")).toMatchObject({ error: "invalid_recipient" });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it.each([
    ["wrong app password", { code: "EAUTH", responseCode: 535 }, "gmail_auth_failed", false],
    ["temporary refusal", { code: "EENVELOPE", responseCode: 421 }, "gmail_smtp_421", true],
    ["daily limit or refusal", { code: "EMESSAGE", responseCode: 550 }, "gmail_smtp_550", false],
    ["no connection", { code: "ETIMEDOUT", command: "CONN" }, "gmail_network_error", true],
    ["connection lost after the text: maybe sent, never twice", { code: "ETIMEDOUT", command: "DATA" }, "gmail_network_error", false],
  ])("%s", async (_label, fields, error, retryable) => {
    const thrown = Object.assign(new Error(`535 ${BOX} abcdefghijklmnop`), fields);
    expect(await send(vi.fn().mockRejectedValue(thrown))).toEqual({ ok: false, error, retryable });
  });
});
