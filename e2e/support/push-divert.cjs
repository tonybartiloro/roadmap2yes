"use strict";
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS preload for node */
/**
 * TEST ONLY (FEAT-2026-039). Loaded with `NODE_OPTIONS=--require` by the main e2e server (playwright.config.ts),
 * never by the app and never on Vercel. A send to a push service is not made: it is written to the file
 * E2E_PUSH_OUT (address, headers, encrypted body) and answered 201. It does nothing unless E2E_CLOCK=1, no
 * Vercel variable and E2E_PUSH_STAND_IN=1 are all there.
 */
const { appendFileSync } = require("node:fs");
const { EventEmitter } = require("node:events");
const https = require("node:https");

const env = process.env;
if (env.E2E_CLOCK === "1" && !env.VERCEL && !env.VERCEL_ENV && env.E2E_PUSH_STAND_IN === "1" && env.E2E_PUSH_OUT) {
  const PUSH = /^(fcm\.googleapis\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)$/;
  const realRequest = https.request;
  https.request = function requestDiverted(url, options, onResponse) {
    if (typeof url !== "string" || !PUSH.test(new URL(url).hostname)) {
      return realRequest.apply(this, arguments);
    }
    const request = new EventEmitter();
    request.destroy = () => undefined;
    request.end = (body) => {
      appendFileSync(env.E2E_PUSH_OUT, `${JSON.stringify({ url, headers: options.headers, body: body.toString("base64") })}\n`);
      // an address with "silent-" is a service that never answers
      if (url.includes("/silent-")) return;
      setImmediate(() => onResponse({ statusCode: 201, resume() {}, on() {} }));
    };
    return request;
  };
}
