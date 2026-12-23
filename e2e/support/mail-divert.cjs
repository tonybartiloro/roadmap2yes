"use strict";
/* eslint-disable @typescript-eslint/no-require-imports -- a `--require` preload is CommonJS by nature */
/**
 * TEST ONLY (FEAT-2026-026 / E6). Loaded with `NODE_OPTIONS=--require` by the fourth e2e server (project
 * `email-app`, see playwright.config.ts), never by the app and never on Vercel. It turns the two real providers of the
 * app's own email service into the local stub `mail-divert-server.mjs`, so the page "Servizio email" can be driven end
 * to end without a network and without production code that knows about tests:
 *   - Gmail (nodemailer to smtp.gmail.com:465) -> the stub's TLS SMTP port;
 *   - Resend (`fetch` to https://api.resend.com) -> the stub's HTTP port.
 * The stub checks the password or key, and hands good mail to the local Mailpit. It does nothing unless every
 * condition holds: E2E_CLOCK=1 (the same switch as the test clock), no Vercel variable, and both stub ports given.
 */
const enabled =
  process.env.E2E_CLOCK === "1" &&
  !process.env.VERCEL &&
  !process.env.VERCEL_ENV &&
  Boolean(process.env.E2E_MAIL_DIVERT_SMTP) &&
  Boolean(process.env.E2E_MAIL_DIVERT_HTTP);

if (enabled) {
  const dns = require("node:dns");
  const tls = require("node:tls");
  const GMAIL = "smtp.gmail.com";
  const RESEND = "https://api.resend.com/";
  const smtpPort = Number(process.env.E2E_MAIL_DIVERT_SMTP);
  const httpPort = Number(process.env.E2E_MAIL_DIVERT_HTTP);

  // nodemailer resolves the host first: answer for Gmail only, so a machine with no network works too.
  const answer = (original, value) =>
    function resolveDiverted(host, ...rest) {
      const callback = rest[rest.length - 1];
      if (host === GMAIL && typeof callback === "function") {
        setImmediate(() => callback(null, value));
        return undefined;
      }
      return original.call(this, host, ...rest);
    };
  dns.Resolver.prototype.resolve4 = answer(dns.Resolver.prototype.resolve4, ["127.0.0.1"]);
  dns.Resolver.prototype.resolve6 = answer(dns.Resolver.prototype.resolve6, []);
  const lookup = dns.lookup;
  dns.lookup = function lookupDiverted(host, options, callback) {
    const cb = typeof options === "function" ? options : callback;
    const opts = typeof options === "object" && options !== null ? options : {};
    if (host === GMAIL && typeof cb === "function") {
      setImmediate(() =>
        opts.all ? cb(null, [{ address: "127.0.0.1", family: 4 }]) : cb(null, "127.0.0.1", 4),
      );
      return undefined;
    }
    return lookup.apply(this, arguments);
  };

  const connect = tls.connect;
  tls.connect = function connectDiverted(...args) {
    const first = args[0];
    if (
      first &&
      typeof first === "object" &&
      (first.servername === GMAIL || first.host === GMAIL)
    ) {
      args[0] = { ...first, host: "127.0.0.1", port: smtpPort, rejectUnauthorized: false };
    }
    return connect.apply(this, args);
  };

  const realFetch = globalThis.fetch;
  globalThis.fetch = function fetchDiverted(input, init) {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith(RESEND)) {
      return realFetch(`http://127.0.0.1:${httpPort}/${url.slice(RESEND.length)}`, init);
    }
    return realFetch(input, init);
  };
}
