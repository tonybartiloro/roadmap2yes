import { createServer, type AddressInfo, type Server } from "node:net";
import nodemailer from "nodemailer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GMAIL_SERVER, GmailSender } from "./gmail";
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

describe("SmtpSender recipient", () => {
  it("rejects a multi-recipient `to`", async () => {
    const sendMail = vi.fn();
    const result = await new SmtpSender({ sendMail }, "n@example.test").send({
      ...message,
      to: "a@example.test,b@example.test",
    });
    expect(result).toEqual({ ok: false, error: "invalid_recipient", retryable: false });
    expect(sendMail).not.toHaveBeenCalled();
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
  ])("status %i -> retryable %s, never leaks the key", async (status, retryable) => {
    const doFetch = vi.fn().mockResolvedValue(new Response(`{"message":"${key}"}`, { status }));
    const result = await new ResendSender(key, "n@example.test", doFetch).send(message);
    expect(result).toEqual({ ok: false, error: `resend_http_${status}`, retryable });
    expect(JSON.stringify(result)).not.toContain(key);
  });
  it.each([
    [401, "missing_api_key", "resend_http_401"],
    [401, "validation_error", "resend_http_401"],
    [403, "suspended_api_key", "resend_http_401"],
    [403, "restricted_api_key", "resend_http_401"],
    [403, "invalid_permission", "resend_http_401"],
    [403, "validation_error", "resend_http_403"],
  ])("%i %s -> %s: a refused key is told from a refused domain", async (status, name, error) => {
    const doFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ name }), { status }));
    const result = await new ResendSender(key, "n@example.test", doFetch).send(message);
    expect(result).toEqual({ ok: false, error, retryable: false });
  });
  it.each([
    [403, "<html>blocked</html>"],
    [403, "error code: 1010"],
    [401, "<html>proxy</html>"],
    [401, `{"message":"${key}"}`],
    [403, '{"name":"email_above_quota"}'],
    [403, "null"],
  ])("%i %s says nothing about the key: this send failed, it can be tried again (SEC4-2)", async (status, body) => {
    const doFetch = vi.fn().mockResolvedValue(new Response(body, { status }));
    const result = await new ResendSender(key, "n@example.test", doFetch).send(message);
    expect(result).toEqual({ ok: false, error: `resend_blocked_${status}`, retryable: true });
  });
  it("network errors are retryable and value-free", async () => {
    const doFetch = vi.fn().mockRejectedValue(new Error(`boom ${key}`));
    const result = await new ResendSender(key, "n@example.test", doFetch).send(message);
    expect(result).toEqual({ ok: false, error: "resend_network_error", retryable: true });
  });
});

// Gmail refuses names shorter than 6 characters: this mailbox cannot exist.
const BOX = ["finti", "gmail.com"].join("@");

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
    ["refused with 534", { code: "EAUTH", responseCode: 534 }, "gmail_auth_failed", false],
    [
      "the plain wrong password, as Google writes it",
      { code: "EAUTH", responseCode: 535, response: "535-5.7.8 Username and Password not accepted." },
      "gmail_auth_failed",
      false,
    ],
    [
      "an app password is needed",
      { code: "EAUTH", responseCode: 534, response: "534-5.7.9 Application-specific password required." },
      "gmail_auth_failed",
      false,
    ],
    [
      "sign in through the browser: the password may be good (SEC4-6)",
      { code: "EAUTH", responseCode: 534, response: "534-5.7.14 Please log in through your web browser" },
      "gmail_smtp_534",
      true,
    ],
    ["Google asks to wait (never a refused password)", { code: "EAUTH", responseCode: 454 }, "gmail_smtp_454", true],
    ["auth error with no SMTP code", { code: "EAUTH" }, "gmail_auth_unclear", true],
    ["temporary refusal", { code: "EENVELOPE", responseCode: 421 }, "gmail_smtp_421", true],
    ["daily limit or refusal", { code: "EMESSAGE", responseCode: 550 }, "gmail_smtp_550", false],
  ])("%s", async (_label, fields, error, retryable) => {
    const thrown = Object.assign(new Error(`535 ${BOX} abcdefghijklmnop`), fields);
    expect(await send(vi.fn().mockRejectedValue(thrown))).toEqual({ ok: false, error, retryable });
  });

  it("gives up after its own limit: the outcome is unknown", async () => {
    const sender = new GmailSender({ sendMail: () => new Promise(() => undefined) }, "x", 20);
    expect(await sender.send(message)).toEqual(UNKNOWN);
  });

  it("talks to Google over verified TLS only", () => {
    expect(GMAIL_SERVER).toMatchObject({ host: "smtp.gmail.com", port: 465, secure: true });
    expect(GMAIL_SERVER.greetingTimeout).toBeLessThan(GMAIL_SERVER.socketTimeout);
    expect(GMAIL_SERVER).not.toHaveProperty("tls");
    expect(GMAIL_SERVER).not.toHaveProperty("ignoreTLS");
  });
});

const UNKNOWN = { ok: false, error: "gmail_outcome_unknown", retryable: false, uncertain: true };

/** The real nodemailer against a fake server on this machine: the shape of its errors is not guessed. */
describe("GmailSender with real connections", () => {
  type Step = "silent" | "cut-after-text" | "silent-after-text" | "cut-before-text" | "accept";
  const servers: Server[] = [];
  afterEach(() => servers.splice(0).forEach((server) => server.close()));

  async function attempt(step: Step | "closed-port") {
    let port = 1;
    if (step !== "closed-port") {
      const server = createServer((socket) => {
        socket.on("error", () => undefined);
        if (step === "silent") return;
        socket.write("220 finto\r\n");
        let text = false;
        socket.on("data", (chunk) => {
          const line = chunk.toString();
          if (text) {
            if (!line.includes("\r\n.\r\n")) return;
            if (step === "cut-after-text") socket.destroy();
            if (step === "accept") socket.write("250 ok\r\n");
            text = false;
          } else if (/^DATA/i.test(line)) {
            if (step === "cut-before-text") return socket.destroy();
            text = true;
            socket.write("354 go\r\n");
          } else if (/^QUIT/i.test(line)) socket.end("221 bye\r\n");
          else socket.write("250 ok\r\n");
        });
      });
      servers.push(server);
      await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
      port = (server.address() as AddressInfo).port;
    }
    const mail = nodemailer.createTransport({
      host: "127.0.0.1", port, secure: false, ignoreTLS: true,
      connectionTimeout: 250, greetingTimeout: 250, socketTimeout: 700, // as in GMAIL_SERVER: the last is the longest
    }); // prettier-ignore
    return new GmailSender(mail, "a@example.test").send(message);
  }

  it("accepted", async () => {
    expect(await attempt("accept")).toMatchObject({ ok: true });
  });

  it.each(["closed-port", "silent"] as const)("%s: nothing left, it can be tried again", async (step) => {
    expect(await attempt(step)).toEqual({ ok: false, error: "gmail_network_error", retryable: true });
  });

  it.each(["cut-after-text", "silent-after-text", "cut-before-text"] as const)(
    "%s: the outcome is unknown, never repeated",
    async (step) => {
      expect(await attempt(step)).toEqual(UNKNOWN);
    },
  );
});
