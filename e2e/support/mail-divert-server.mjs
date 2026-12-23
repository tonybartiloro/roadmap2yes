/**
 * TEST ONLY (FEAT-2026-026 / E6). The local stand-in for Gmail and Resend, used by the fourth e2e server together
 * with `mail-divert.cjs`. Started by Playwright (`webServer`), listens on 127.0.0.1 only and refuses to start unless
 * E2E_CLOCK=1 and there is no Vercel variable.
 *
 *   - TLS SMTP (port E2E_MAIL_DIVERT_SMTP): "Gmail". AUTH accepts only the good app password; any other gets the
 *     535 that Google sends. Good mail is handed to the local Mailpit.
 *   - HTTP (port E2E_MAIL_DIVERT_HTTP): "Resend". 401 for a wrong key, 403 for a sender on the unverified domain,
 *     otherwise the mail goes to Mailpit.
 *   - GET /_requests (what each provider saw: never a password or key, only whether it was right), POST /_reset.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer as createTlsServer } from "node:tls";
import nodemailer from "nodemailer";

if (process.env.E2E_CLOCK !== "1" || process.env.VERCEL || process.env.VERCEL_ENV) {
  console.error("mail-divert-server: only for the e2e servers (E2E_CLOCK=1, never on Vercel)");
  process.exit(1);
}

const HOST = "127.0.0.1";
const SMTP_PORT = Number(process.env.E2E_MAIL_DIVERT_SMTP);
const HTTP_PORT = Number(process.env.E2E_MAIL_DIVERT_HTTP);
const GOOD_PASSWORD = process.env.E2E_MAIL_DIVERT_PASSWORD ?? "abcdefghijklmnop";
const GOOD_KEY = process.env.E2E_MAIL_DIVERT_RESEND_KEY ?? "re_e2e_good_key_0123456789";
/** The test addresses all live on example.test: this local part stands for "a domain not verified in Resend". */
const UNVERIFIED_SENDER = "unverified@";
const MAILPIT_PORT = Number(process.env.E2E_MAILPIT_SMTP_PORT ?? process.env.SMTP_PORT ?? 54425);

const requests = [];
const mailpit = nodemailer.createTransport({
  host: HOST,
  port: MAILPIT_PORT,
  secure: false,
  ignoreTLS: true,
});

const directory = mkdtempSync(path.join(tmpdir(), "r2y-mail-divert-"));
const keyFile = path.join(directory, "key.pem");
const certFile = path.join(directory, "cert.pem");
const made = spawnSync(
  "openssl",
  [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-keyout",
    keyFile,
    "-out",
    certFile,
    "-days",
    "1",
    "-subj",
    "/CN=smtp.gmail.com",
  ],
  { stdio: "ignore" },
);
if (made.status !== 0) {
  console.error("mail-divert-server: openssl is needed to make the throwaway certificate");
  process.exit(1);
}

function smtpSession(socket) {
  socket.setEncoding("utf8");
  socket.on("error", () => undefined);
  let buffer = "";
  let mode = "command"; // command | data | auth-plain | auth-user | auth-pass
  let user = "";
  let authed = false;
  let from = "";
  let rcpts = [];
  const reply = (line) => socket.write(`${line}\r\n`);

  const authorise = (pass) => {
    const ok = pass.replace(/\s+/g, "") === GOOD_PASSWORD;
    requests.push({ service: "gmail", event: "auth", user, ok });
    authed = ok;
    reply(ok ? "235 2.7.0 Accepted" : "535 5.7.8 Username and Password not accepted");
    mode = "command";
  };

  const command = (line) => {
    const word = line.slice(0, 4).toUpperCase();
    if (word === "EHLO" || word === "HELO") {
      socket.write(
        "250-smtp.gmail.com at your service\r\n250-AUTH LOGIN PLAIN\r\n250 8BITMIME\r\n",
      );
    } else if (word === "AUTH") {
      const [, kind, token] = line.split(" ");
      if (kind?.toUpperCase() === "PLAIN") {
        if (!token) {
          mode = "auth-plain";
          reply("334 ");
          return;
        }
        const [, name = "", pass = ""] = Buffer.from(token, "base64").toString("utf8").split("\0");
        user = name;
        authorise(pass);
      } else {
        mode = "auth-user";
        reply("334 VXNlcm5hbWU6");
      }
    } else if (word === "MAIL") {
      if (!authed) return reply("530 5.7.0 Authentication Required");
      from = /<([^>]*)>/.exec(line)?.[1] ?? "";
      rcpts = [];
      reply("250 2.1.0 OK");
    } else if (word === "RCPT") {
      rcpts.push(/<([^>]*)>/.exec(line)?.[1] ?? "");
      reply("250 2.1.5 OK");
    } else if (word === "DATA") {
      mode = "data";
      reply("354 Go ahead");
    } else if (word === "QUIT") {
      reply("221 2.0.0 Bye");
      socket.end();
    } else {
      reply("250 2.0.0 OK"); // RSET, NOOP, anything else
    }
  };

  const finish = async (raw) => {
    const message = raw.replace(/^\.\./gm, ".");
    try {
      await mailpit.sendMail({ envelope: { from, to: rcpts }, raw: message });
      requests.push({ service: "gmail", event: "mail", user, from, to: rcpts });
      reply("250 2.0.0 OK queued");
    } catch {
      reply("451 4.3.0 Temporary failure");
    }
  };

  const pump = () => {
    for (;;) {
      if (mode === "data") {
        const end = buffer.indexOf("\r\n.\r\n");
        if (end < 0) return;
        const raw = buffer.slice(0, end + 2);
        buffer = buffer.slice(end + 5);
        mode = "command";
        void finish(raw);
        continue;
      }
      const eol = buffer.indexOf("\r\n");
      if (eol < 0) return;
      const line = buffer.slice(0, eol);
      buffer = buffer.slice(eol + 2);
      if (mode === "auth-plain") {
        const [, name = "", pass = ""] = Buffer.from(line, "base64").toString("utf8").split("\0");
        user = name;
        authorise(pass);
      } else if (mode === "auth-user") {
        user = Buffer.from(line, "base64").toString("utf8");
        mode = "auth-pass";
        reply("334 UGFzc3dvcmQ6");
      } else if (mode === "auth-pass") {
        authorise(Buffer.from(line, "base64").toString("utf8"));
      } else {
        command(line);
      }
    }
  };

  socket.on("data", (chunk) => {
    buffer += chunk;
    pump();
  });
  reply("220 smtp.gmail.com ESMTP e2e-stub");
}

const readBody = (request) =>
  new Promise((resolve) => {
    let text = "";
    request.on("data", (chunk) => (text += chunk));
    request.on("end", () => resolve(text));
  });

const json = (response, status, body) => {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
};

const http = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", `http://${HOST}`);
  if (request.method === "GET" && url.pathname === "/health")
    return json(response, 200, { ok: true });
  if (request.method === "GET" && url.pathname === "/_requests")
    return json(response, 200, requests);
  if (request.method === "POST" && url.pathname === "/_reset") {
    requests.length = 0;
    return json(response, 200, { ok: true });
  }
  if (request.method === "POST" && url.pathname === "/emails") {
    const keyOk = request.headers.authorization === `Bearer ${GOOD_KEY}`;
    let body = {};
    try {
      body = JSON.parse(await readBody(request));
    } catch {
      return json(response, 422, { name: "validation_error" });
    }
    const from = String(body.from ?? "");
    const to = Array.isArray(body.to) ? body.to : [];
    const record = {
      service: "resend",
      event: "mail",
      keyOk,
      from,
      to,
      replyTo: body.reply_to ?? null,
      inBody: JSON.stringify(body).includes(GOOD_KEY),
    };
    if (!keyOk) {
      requests.push({ ...record, status: 401 });
      return json(response, 401, { name: "validation_error", message: "API key is invalid" });
    }
    if (from.includes(UNVERIFIED_SENDER)) {
      requests.push({ ...record, status: 403 });
      return json(response, 403, {
        name: "validation_error",
        message: "The domain is not verified",
      });
    }
    try {
      await mailpit.sendMail({
        from,
        to,
        replyTo: body.reply_to,
        subject: body.subject,
        text: body.text,
        html: body.html,
      });
      requests.push({ ...record, status: 200 });
      return json(response, 200, { id: `e2e-${requests.length}` });
    } catch {
      return json(response, 500, { name: "application_error" });
    }
  }
  return json(response, 404, { error: "not found" });
});

createTlsServer({ key: readFileSync(keyFile), cert: readFileSync(certFile) }, smtpSession).listen(
  SMTP_PORT,
  HOST,
);
http.listen(HTTP_PORT, HOST, () =>
  console.log(`mail-divert-server: smtp ${SMTP_PORT}, http ${HTTP_PORT}, mailpit ${MAILPIT_PORT}`),
);
