"use strict";
/**
 * TEST ONLY (FEAT-2026-035 T10). Loaded with `NODE_OPTIONS=--require` by the e2e server of project `foto`
 * (playwright.config.ts), never by the app and never on Vercel. Server calls to Google, Backblaze and Cloudflare go to the local
 * stand-in, at `{origin}/__host/{host}{path}` (tests/support/storage-stand-in). It does nothing unless E2E_CLOCK=1,
 * no Vercel variable and E2E_STORAGE_STAND_IN are all there.
 */
const origin = process.env.E2E_STORAGE_STAND_IN;

if (process.env.E2E_CLOCK === "1" && !process.env.VERCEL && !process.env.VERCEL_ENV && origin) {
  const REAL = /^(www\.googleapis\.com|oauth2\.googleapis\.com|accounts\.google\.com|[a-z0-9.-]+\.backblazeb2\.com|[0-9a-f]{32}\.eu\.r2\.cloudflarestorage\.com)$/;
  const realFetch = globalThis.fetch;
  globalThis.fetch = function fetchDiverted(input, init) {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    let real = null;
    try {
      real = new URL(url);
    } catch {
      // a relative address: not one of theirs
    }
    if (real && REAL.test(real.hostname)) {
      return realFetch(`${origin}/__host/${real.host}${real.pathname}${real.search}`, init);
    }
    return realFetch(input, init);
  };
}
