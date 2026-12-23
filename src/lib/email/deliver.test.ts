import { createServer, type AddressInfo, type Server } from "node:net";
import nodemailer from "nodemailer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sampleContent } from "@/domain/invites";
import { GmailSender } from "./gmail";
import { ResendSender } from "./resend";
import { SmtpSender, type MailOptions, type MailTransport } from "./smtp";
import { guestInviteMessage, renderGuestInvite } from "./templates";
import type { EmailMessage } from "./types";

/** Outcomes of ONE email to a guest (plan section 5), and the proof that the other emails did not change. */

const KEY = ["re", "finta", "chiave"].join("_").padEnd(24, "x");
const FROM = '"Sposi" <inviti@example.test>';
const GIF = Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(4_000, 7), Buffer.from([0x3b])]);

const content = sampleContent("wedding");
const guest: EmailMessage = guestInviteMessage({
  to: "anna@example.test",
  rendered: renderGuestInvite({
    content,
    subject: "Jolanda e Tito si sposano",
    body: "Ciao",
    deadline: null,
    url: "https://app.example.test/rsvp/finto",
    updated: false,
  }),
  content,
  gif: GIF,
  sendId: "send-1",
});

describe("Resend: outcomes", () => {
  const answer = (status: number, name?: string, headers: Record<string, string> = {}) => () =>
    Promise.resolve(
      new Response(JSON.stringify(name ? { statusCode: status, name, message: `anna@example.test ${KEY}` } : {}), {
        status,
        headers,
      }),
    );
  const accepted = () => Promise.resolve(new Response('{"id":"r1"}', { status: 200 }));
  const network = () => Promise.reject(new Error(`boom ${KEY}`));

  async function run(steps: (() => Promise<Response>)[], message: EmailMessage = guest, replyTo = "sposi@example.test") {
    const doFetch = vi.fn();
    for (const step of steps) doFetch.mockImplementationOnce(step);
    doFetch.mockImplementation(() => {
      throw new Error("one attempt too many");
    });
    const wait = vi.fn().mockResolvedValue(undefined);
    const outcome = await new ResendSender(KEY, FROM, doFetch, replyTo, wait).deliver(message);
    const text = JSON.stringify(outcome);
    expect(text).not.toContain(KEY);
    expect(text).not.toContain("anna@");
    if (outcome.status !== "sent") expect(outcome.code).toMatch(/^[a-z0-9_]{1,40}$/); // `sent_invites.reason`
    return { outcome, doFetch, wait };
  }

  it("2xx: sent, one request, 20 seconds at most", async () => {
    const { outcome, doFetch } = await run([accepted]);
    expect(outcome).toEqual({ status: "sent", id: "r1" });
    expect(doFetch).toHaveBeenCalledTimes(1);
  });

  it("a 2xx with an unreadable body is still sent", async () => {
    const { outcome } = await run([() => Promise.resolve(new Response("?", { status: 200 }))]);
    expect(outcome).toEqual({ status: "sent" });
  });

  it.each([
    [429, "daily_quota_exceeded", { status: "stop", reason: "limit" }],
    [429, "monthly_quota_exceeded", { status: "stop", reason: "limit" }],
    [401, "missing_api_key", { status: "stop", reason: "configuration", code: "resend_http_401" }],
    [401, "validation_error", { status: "stop", reason: "configuration", code: "resend_http_401" }],
    [403, "validation_error", { status: "stop", reason: "configuration", code: "resend_http_403" }],
    [403, undefined, { status: "failed", reason: "later", code: "resend_blocked_403" }],
    [401, undefined, { status: "failed", reason: "later", code: "resend_blocked_401" }],
    [403, "email_above_quota", { status: "failed", reason: "later", code: "resend_blocked_403" }],
    [403, "suspended_api_key", { status: "stop", reason: "configuration", code: "resend_http_401" }],
    [403, "restricted_api_key", { status: "stop", reason: "configuration", code: "resend_http_401" }],
    [400, "validation_error", { status: "failed", reason: "refused" }],
    [422, "validation_error", { status: "failed", reason: "refused", code: "resend_http_422_validation_error" }],
    [422, "invalid_attachment", { status: "failed", reason: "refused" }],
    [409, "invalid_idempotent_request", { status: "uncertain" }],
  ])("%i %s: decided at once, no second attempt", async (status, name, expected) => {
    const { outcome, doFetch, wait } = await run([answer(status, name)]);
    expect(outcome).toMatchObject(expected);
    expect(doFetch).toHaveBeenCalledTimes(1);
    expect(wait).not.toHaveBeenCalled();
  });

  const doubts: [string, () => Promise<Response>][] = [
    ["network or timeout", network],
    ["500", answer(500, "application_error")],
    ["503", answer(503, "service_unavailable")],
    ["502 without a body", () => Promise.resolve(new Response("<html>", { status: 502 }))],
    ["408", answer(408)],
    ["409 in progress", answer(409, "concurrent_idempotent_requests")],
    ["409 unknown", answer(409, "resource_locked")],
    ["an answer nobody expects", () => Promise.resolve(new Response(null, { status: 304 }))],
  ];

  it.each(doubts)("%s, then accepted: sent, with the same key and the same bytes", async (_label, first) => {
    const { outcome, doFetch } = await run([first, accepted]);
    expect(outcome).toEqual({ status: "sent", id: "r1" });
    const [a, b] = doFetch.mock.calls.map((call) => call[1] as RequestInit);
    expect(b!.body).toBe(a!.body);
    expect(b!.headers).toEqual(a!.headers);
    expect((a!.headers as Record<string, string>)["Idempotency-Key"]).toBe("r2y-guest/send-1");
  });

  it.each(doubts)("%s twice: uncertain, never a third attempt", async (_label, step) => {
    const { outcome, doFetch } = await run([step, step]);
    expect(outcome.status).toBe("uncertain");
    expect(doFetch).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["a quota", answer(429, "daily_quota_exceeded")],
    ["a refused key", answer(401, "validation_error")],
    ["a refusal", answer(422, "validation_error")],
    ["the speed limit", answer(429, "rate_limit_exceeded")],
  ])("doubt, then %s: still uncertain, the first may have left", async (_label, second) => {
    expect((await run([network, second])).outcome).toEqual({ status: "uncertain", code: "resend_network_error" });
  });

  it("speed limit: waits (retry-after, between 1 and 5 seconds) and tries again with the same key", async () => {
    const once = await run([answer(429, "rate_limit_exceeded"), accepted]);
    expect(once.outcome).toEqual({ status: "sent", id: "r1" });
    expect(once.wait).toHaveBeenCalledWith(1_000);
    const longer = await run([answer(429, "rate_limit_exceeded", { "retry-after": "3" }), accepted]);
    expect(longer.wait).toHaveBeenCalledWith(3_000);
    const tooLong = await run([answer(429, "rate_limit_exceeded", { "retry-after": "900" }), accepted]);
    expect(tooLong.wait).toHaveBeenCalledWith(5_000);
  });

  it("speed limit twice: it did not leave, later; then a quota: stop; then a doubt: uncertain", async () => {
    const slow = answer(429, "rate_limit_exceeded");
    expect((await run([slow, slow])).outcome).toMatchObject({ status: "failed", reason: "later" });
    expect((await run([slow, answer(429, "daily_quota_exceeded")])).outcome).toMatchObject({ reason: "limit" });
    expect((await run([slow, network])).outcome).toMatchObject({ status: "uncertain" });
  });

  it("without a key a doubt is never repeated", async () => {
    const { outcome, doFetch } = await run([network], { ...guest, idempotencyKey: undefined });
    expect(outcome.status).toBe("uncertain");
    expect(doFetch).toHaveBeenCalledTimes(1);
  });

  it("no address for the answers: stops before calling (BR17)", async () => {
    const doFetch = vi.fn();
    const missing = await new ResendSender(KEY, FROM, doFetch).deliver(guest);
    expect(missing).toEqual({ status: "stop", reason: "configuration", code: "invalid_reply_to" });
    const forged = await new ResendSender(KEY, FROM, doFetch).deliver({ ...guest, replyTo: "a@example.test\r\nBcc: b@example.test" });
    expect(forged).toMatchObject({ status: "stop", reason: "configuration" });
    expect(doFetch).not.toHaveBeenCalled();
  });

  it("an unusable address fails for that person only", async () => {
    const { outcome, doFetch } = await run([], { ...guest, to: "anna@example.test,luca@example.test" });
    expect(outcome).toEqual({ status: "failed", reason: "address", code: "invalid_recipient" });
    expect(doFetch).not.toHaveBeenCalled();
  });

  it("the body: couple as sender, answers, inline image in base64 with its content_id", async () => {
    const { doFetch } = await run([accepted]);
    const body = JSON.parse(doFetch.mock.calls[0]![1].body);
    expect(body).toEqual({
      from: '"Jolanda e Tito" <inviti@example.test>',
      to: ["anna@example.test"],
      subject: guest.subject,
      html: guest.html,
      text: guest.text,
      headers: {},
      reply_to: "sposi@example.test",
      attachments: [
        { filename: "invito.gif", content: GIF.toString("base64"), content_type: "image/gif", content_id: "invito" },
      ],
    });
  });
});

describe.each(["gmail", "smtp"] as const)("%s: outcomes of an SMTP answer", (transport) => {
  const deliver = (sendMail: MailTransport["sendMail"], message = guest) =>
    transport === "gmail"
      ? new GmailSender({ sendMail }, FROM, undefined, undefined, 30).deliver(message)
      : new SmtpSender({ sendMail }, FROM).deliver(message);
  const refused = async (code: string, response: string) => {
    const responseCode = Number(response.slice(0, 3));
    const error = Object.assign(new Error(response), { code, response, responseCode });
    const outcome = await deliver(vi.fn().mockRejectedValue(error));
    expect(JSON.stringify(outcome)).not.toContain("anna@");
    return outcome;
  };

  it("accepted", async () => {
    expect(await deliver(vi.fn().mockResolvedValue({ messageId: "m1" }))).toEqual({ status: "sent", id: "m1" });
  });

  it.each([
    ["EMESSAGE", "550 5.4.5 Daily user sending limit exceeded. anna@example.test", "stop", "limit"],
    ["EENVELOPE", "550-5.4.5 Daily user sending limit exceeded.\n550 5.4.5 more", "stop", "limit"],
    ["EMESSAGE", "421-4.7.28 Gmail has detected an unusual rate of email", "stop", "limit"],
    ["EMESSAGE", "550 5.7.28 unusual rate of unsolicited email", "stop", "limit"],
    ["EAUTH", "454 4.7.0 Too many sign-in attempts", "stop", "limit"],
    ["EAUTH", "535 5.7.8 Username and Password not accepted", "stop", "configuration"],
    ["EAUTH", "534 5.7.9 Application-specific password required", "stop", "configuration"],
    ["EENVELOPE", "530 5.7.0 Authentication required", "stop", "configuration"],
    ["EMESSAGE", "550 5.7.0 Email sending denied", "stop", "configuration"],
    ["EENVELOPE", "553 5.1.7 The sender address is not valid", "stop", "configuration"],
    ["EENVELOPE", "550 5.1.1 anna@example.test does not exist", "failed", "address"],
    ["EENVELOPE", "553 5.1.3 anna@example.test is not a valid address", "failed", "address"],
    ["EENVELOPE", "550 5.2.1 The account is inactive", "failed", "address"],
    ["EENVELOPE", "452 4.2.2 The inbox is out of storage space", "failed", "later"],
    ["EMESSAGE", "421 4.3.0 Temporary System Problem", "failed", "later"],
    ["EMESSAGE", "550 5.7.1 This message is likely unsolicited", "failed", "refused"],
    ["EMESSAGE", "552 5.7.0 This message was blocked because its content", "failed", "refused"],
    // The daily limit is read from the code, never from the words.
    ["EMESSAGE", "550 Daily limit 5.4.5", "failed", "refused"],
  ])("%s %s -> %s %s", async (code, response, status, reason) => {
    expect(await refused(code, response)).toMatchObject({
      status,
      reason,
      code: expect.stringMatching(/^[a-z0-9_]{1,40}$/),
    });
  });

  it.each([
    [{ code: "ESOCKET", originalCode: "ECONNREFUSED" }],
    [{ code: "EDNS" }],
    [{ code: "ETLS" }],
    [{ code: "ETIMEDOUT", timeoutType: "GREETING_TIMEOUT" }],
    [{ code: "EAUTH" }],
  ])("%j: never got to the message, failed", async (error) => {
    expect(await deliver(vi.fn().mockRejectedValue(error))).toMatchObject({ status: "failed", reason: "connection" });
  });

  it.each([
    [{ code: "ECONNECTION" }],
    [{ code: "ESOCKET", originalCode: "ECONNRESET" }],
    [{ code: "ETIMEDOUT", timeoutType: "SOCKET_TIMEOUT" }],
    [{ code: "EPROTOCOL", responseCode: 250 }],
    [new Error("anything else")],
    [undefined],
    ["text"],
  ])("%j: uncertain, never repeated", async (error) => {
    const sendMail = vi.fn().mockRejectedValue(error);
    expect(await deliver(sendMail)).toEqual({ status: "uncertain", code: `${transport}_outcome_unknown` });
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it("an unusable address or a forged reply address never reaches the server", async () => {
    const sendMail = vi.fn();
    expect(await deliver(sendMail, { ...guest, to: "a b@example.test" })).toMatchObject({ reason: "address" });
    expect(await deliver(sendMail, { ...guest, replyTo: "a@example.test\nBcc: b@example.test" })).toMatchObject({
      reason: "configuration",
    });
    expect(sendMail).not.toHaveBeenCalled();
  });
});

it("Gmail: past its own limit the outcome is uncertain; a refused password keeps the code that marks it", async () => {
  const slow = new GmailSender({ sendMail: () => new Promise(() => undefined) }, FROM, undefined, undefined, 20);
  expect(await slow.deliver(guest)).toEqual({ status: "uncertain", code: "gmail_outcome_unknown" });
  for (const [response, code] of [
    ["535-5.7.8 Username and Password not accepted", "gmail_auth_failed"],
    ["534-5.7.9 Application-specific password required", "gmail_auth_failed"],
    // Google wants a sign-in from the browser: everything stops, the password is not marked (SEC4-6).
    ["534-5.7.14 Please log in through your web browser and then try again", "gmail_smtp_534_5_7_14"],
  ] as const) {
    const error = { code: "EAUTH", responseCode: Number(response.slice(0, 3)), response };
    const wrong = new GmailSender({ sendMail: () => Promise.reject(error) }, FROM);
    expect(await wrong.deliver(guest)).toEqual({ status: "stop", reason: "configuration", code });
  }
});

describe("a guest email with real connections (the real nodemailer, a fake server on this machine)", () => {
  const servers: Server[] = [];
  afterEach(() => servers.splice(0).forEach((server) => server.close()));

  /** `rcpt` and `end` are the answers to the recipient and to the end of the text; `null` = the line drops. */
  async function attempt(rcpt: string, end: string | null) {
    let received = "";
    const server = createServer((socket) => {
      socket.on("error", () => undefined);
      socket.write("220 finto\r\n");
      let text = false;
      socket.on("data", (chunk) => {
        const line = chunk.toString("latin1");
        if (text) {
          received += line;
          if (!received.endsWith("\r\n.\r\n")) return;
          text = false;
          if (end === null) socket.destroy();
          else socket.write(`${end}\r\n`);
        } else if (/^DATA/i.test(line)) {
          text = true;
          socket.write("354 go\r\n");
        } else if (/^RCPT/i.test(line)) socket.write(`${rcpt}\r\n`);
        else if (/^QUIT/i.test(line)) socket.end("221 bye\r\n");
        else socket.write("250 ok\r\n");
      });
    });
    servers.push(server);
    await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
    const { port } = server.address() as AddressInfo;
    const mail = nodemailer.createTransport({ host: "127.0.0.1", port, secure: false, ignoreTLS: true, socketTimeout: 700 });
    const outcome = await new GmailSender(mail, FROM).deliver(guest);
    return { outcome, received };
  }

  it("accepted: HTML and text, and the image inline beside the HTML with its Content-Id", async () => {
    const { outcome, received } = await attempt("250 ok", "250 ok");
    expect(outcome.status).toBe("sent");
    expect(received).toMatch(/^From: "?Jolanda e Tito"? <inviti@example\.test>\r$/m);
    expect(received).toContain("multipart/alternative");
    expect(received).toContain('multipart/related; type="text/html"');
    expect(received).toMatch(/^Content-I[dD]: <invito>\r$/m);
    expect(received).toMatch(/^Content-Type: image\/gif; name=invito\.gif\r$/m);
    expect(received).toMatch(/^Content-Disposition: inline; filename=invito\.gif\r$/m);
    expect(received.replace(/\r\n/g, "")).toContain(GIF.toString("base64"));
    expect(received).not.toMatch(/List-Unsubscribe/i);
  });

  it("the codes are read from the real error of nodemailer", async () => {
    expect((await attempt("550 5.1.1 no such user", "250 ok")).outcome).toMatchObject({ status: "failed", reason: "address" });
    expect((await attempt("250 ok", "550-5.4.5 Daily user\r\n550 5.4.5 limit")).outcome).toMatchObject({
      status: "stop",
      reason: "limit",
    });
    expect((await attempt("250 ok", null)).outcome).toEqual({ status: "uncertain", code: "gmail_outcome_unknown" });
  });
});

describe("the other emails do not change by one byte", () => {
  const old: EmailMessage = {
    to: "marta@example.test",
    subject: "Promemoria: Zoë, più cose da fare",
    html: "<p>Ciao è</p>",
    text: "Ciao è",
    headers: { "List-Unsubscribe": "<https://app.example.test/u>" },
    idempotencyKey: "batch-1",
  };
  /** What the senders passed to nodemailer before attachments, sender name and reply address existed. */
  const before = {
    from: FROM,
    to: "marta@example.test",
    subject: "Promemoria: Zoë, più cose da fare",
    html: "<p>Ciao è</p>",
    text: "Ciao è",
    headers: { "List-Unsubscribe": "<https://app.example.test/u>" },
  };
  const mime = async (options: MailOptions): Promise<string> => {
    const mail = nodemailer.createTransport({ streamTransport: true, buffer: true });
    const fixed = { messageId: "<x@example.test>", date: new Date("2027-01-01T00:00:00Z"), baseBoundary: "b" };
    const info = await mail.sendMail({ ...options, ...fixed } as Parameters<typeof mail.sendMail>[0]);
    return String((info as unknown as { message: Buffer }).message);
  };

  it.each([
    ["smtp", before, (mail: MailTransport) => new SmtpSender(mail, FROM)],
    ["gmail", before, (mail: MailTransport) => new GmailSender(mail, FROM)],
    [
      "gmail with a reply address",
      { ...before, replyTo: "sposi@example.test" },
      (mail: MailTransport) => new GmailSender(mail, FROM, undefined, "sposi@example.test"),
    ],
  ])("%s: same options, same MIME", async (_label, expected, make) => {
    const sendMail = vi.fn().mockResolvedValue({});
    await make({ sendMail }).send(old);
    const given = sendMail.mock.calls[0]![0] as MailOptions;
    expect(given).toStrictEqual(expected);
    expect(await mime(given)).toBe(await mime(expected));
  });

  it("resend: the same request, letter by letter", async () => {
    const doFetch = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    await new ResendSender(KEY, "App <n@example.test>", doFetch, "sposi@example.test").send(old);
    const init = doFetch.mock.calls[0]![1];
    expect(init.body).toBe(
      '{"from":"App <n@example.test>","to":["marta@example.test"],"subject":"Promemoria: Zoë, più cose da fare",' +
        '"html":"<p>Ciao è</p>","text":"Ciao è","headers":{"List-Unsubscribe":"<https://app.example.test/u>"},' +
        '"reply_to":"sposi@example.test"}',
    );
    expect(init.headers).toEqual({
      Authorization: `Bearer ${KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": "batch-1",
    });
  });
});

describe("the sender's name typed by people", () => {
  it.each([
    ['Jolanda\r\nBcc: x@example.test', '"Jolanda Bcc: x@example.test" <inviti@example.test>'],
    ['Jo"landa" <altro@example.test>', '"Jolanda altro@example.test" <inviti@example.test>'],
    ["Jolanda\u202E e Tito", '"Jolanda e Tito" <inviti@example.test>'],
    ["  \r\n ", FROM],
  ])("%j stays one name with our address", async (fromName, expected) => {
    const sendMail = vi.fn().mockResolvedValue({});
    await new GmailSender({ sendMail }, FROM).deliver({ ...guest, fromName });
    expect(sendMail.mock.calls[0]![0].from).toBe(expected);
  });
});
