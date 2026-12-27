import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createWedding, signInAs, stackEnv, type TestWedding } from "../support/supabase";
import {
  cleanupAttempts,
  fakeIp,
  hiddenFields,
  newGroup,
  newLink,
  newPerson,
  newWedding,
  request,
  revoke,
} from "./support/rsvp";
import { sql } from "./support/sql";

/**
 * QA T17a: security headers, noindex and no-store on the BUILT app (`next start`), AC1 + NFR
 * (plan 4.7 and the test row "Sicurezza e cache").
 *
 * NEEDS A BUILT APP AND THE LOCAL SUPABASE STACK. How it runs:
 *  - `HEADERS_BASE_URL=http://127.0.0.1:3000` -> uses an already running `next start` (what the CI
 *    `e2e-*` jobs have after `npm run build`);
 *  - otherwise, when `.next/BUILD_ID` exists, it starts `next start` itself on `HEADERS_PORT` (3310)
 *    with the local stack's keys and stops it afterwards;
 *  - with neither, the whole file is SKIPPED (reported as skipped, never as passed): run
 *    `npm run build` first. CI builds before the integration job's headers step, see ci.yml.
 * Headers live in next.config.ts (build time) and src/proxy.ts (runtime), so only a built server
 * proves them.
 */

const ROOT = resolve(__dirname, "../..");
/** Directory holding the built app (default: this repo). Lets QA test a build made elsewhere, e.g. a clean checkout. */
const APP_DIR = process.env["HEADERS_APP_DIR"] ? resolve(process.env["HEADERS_APP_DIR"]) : ROOT;
const EXTERNAL = process.env["HEADERS_BASE_URL"];
const PORT = Number(process.env["HEADERS_PORT"] ?? 3310);
const BUILT = existsSync(resolve(APP_DIR, ".next/BUILD_ID"));
const runnable = Boolean(EXTERNAL) || BUILT;

// CI sets HEADERS_REQUIRED=1: a missing build must FAIL the run, never skip silently.
if (process.env["HEADERS_REQUIRED"] === "1" && !runnable) {
  throw new Error("HEADERS_REQUIRED=1 but there is no .next/BUILD_ID and no HEADERS_BASE_URL");
}

let base = EXTERNAL ?? `http://127.0.0.1:${PORT}`;
let server: ChildProcess | undefined;

async function waitUntilReady(url: string, timeoutMs = 90_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const response = await fetch(`${url}/servizio`, { redirect: "manual" });
      if (response.status < 500) return;
    } catch {
      // not listening yet
    }
    if (Date.now() > deadline) throw new Error(`next start did not answer on ${url}`);
    await new Promise((r) => setTimeout(r, 400));
  }
}

const get = (path: string, init: RequestInit = {}) =>
  fetch(`${base}${path}`, { redirect: "manual", ...init });

/** `sb-<first host label>-auth-token` cookie(s) exactly as @supabase/ssr writes them (base64url, 3180-char chunks). */
async function sessionCookie(client: Awaited<ReturnType<typeof signInAs>>): Promise<string> {
  const { url } = stackEnv();
  const session = (await client.auth.getSession()).data.session;
  if (!session) throw new Error("no session");
  const name = `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  const chunks = value.match(/.{1,3180}/g) ?? [value];
  return chunks.length === 1
    ? `${name}=${value}`
    : chunks.map((c, i) => `${name}.${i}=${c}`).join("; ");
}

const PUBLIC_PATHS = [
  "/servizio",
  "/accesso",
  "/invito/abc",
  "/auth/conferma",
  "/email/disattiva",
  "/robots.txt",
  "/percorso-che-non-esiste",
];
const PRIVATE_PATHS = ["/", "/percorso", "/scelte", "/budget", "/altro/account"];

describe.skipIf(!runnable)("headers of the built app", () => {
  beforeAll(async () => {
    if (EXTERNAL) {
      await waitUntilReady(base);
      return;
    }
    const env = stackEnv();
    base = `http://127.0.0.1:${PORT}`;
    server = spawn(
      process.execPath,
      [
        resolve(ROOT, "node_modules/next/dist/bin/next"),
        "start",
        "-H",
        "127.0.0.1",
        "-p",
        String(PORT),
      ],
      {
        cwd: APP_DIR,
        stdio: "ignore",
        env: {
          ...process.env,
          NODE_ENV: "production",
          NEXT_PUBLIC_SUPABASE_URL: env.url,
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: env.publishableKey,
          SUPABASE_SECRET_KEY: env.secretKey,
          NEXT_PUBLIC_SITE_URL: base,
        },
      },
    );
    await waitUntilReady(base);
  }, 120_000);

  afterAll(() => {
    server?.kill("SIGTERM");
  });

  describe.each([...PUBLIC_PATHS, ...PRIVATE_PATHS])("security headers on %s", (path) => {
    it("sends noindex, anti-framing, nosniff, a restrictive CSP, HSTS and no X-Powered-By", async () => {
      const response = await get(path);
      const h = response.headers;
      expect(h.get("x-robots-tag")).toMatch(/noindex/i);
      expect(h.get("x-robots-tag")).toMatch(/nofollow/i);
      expect(h.get("x-frame-options")).toBe("DENY");
      expect(h.get("x-content-type-options")).toBe("nosniff");
      expect(h.get("permissions-policy")).toMatch(/camera=\(\)/);
      expect(h.get("strict-transport-security")).toMatch(/max-age=\d{7,}/);
      expect(h.get("x-powered-by")).toBeNull();
      const csp = h.get("content-security-policy") ?? "";
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("object-src 'none'");
      expect(csp).toContain("base-uri 'self'");
      expect(csp).toContain("form-action 'self'");
      expect(csp, "no eval in production").not.toMatch(/unsafe-eval/);
      expect(csp, "connect-src must allow only self and the backend").toMatch(
        /connect-src 'self'( http:\/\/127\.0\.0\.1:\d+)?(;|$)/,
      );
    });
  });

  describe("the page of the wedding day (FEAT-2026-039)", () => {
    it("/sw.js is the same file without a session, always checked again", async () => {
      const response = await get("/sw.js");
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toMatch(/javascript/);
      expect(response.headers.get("cache-control")).toContain("no-cache");
    });

    it("/giorno without a session goes to the sign in and carries no mark", async () => {
      const response = await get("/giorno");
      expect(response.status).toBeGreaterThanOrEqual(300);
      expect(response.headers.get("location")).toMatch(/\/accesso$/);
      expect(response.headers.get("x-r2y-giorno")).toBeNull();
    });

    it("/giorno for a partner: marked complete, never cached, not indexed, same policy", async () => {
      const wedding = await createWedding();
      const cookie = await sessionCookie(await signInAs(wedding.founder));
      const response = await get("/giorno", { headers: { cookie } });
      expect(response.status).toBe(200);
      expect(response.headers.get("x-r2y-giorno")).toBe("ok");
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(response.headers.get("x-robots-tag")).toMatch(/noindex/);
      expect(response.headers.get("content-security-policy")).toContain("default-src 'self'");
      expect(response.headers.get("x-frame-options")).toBe("DENY");
    });
  });

  describe("the guests' photos (FEAT-2026-035)", () => {
    const connect = async (path: string) =>
      ((await get(path)).headers.get("content-security-policy") ?? "")
        .split("; ")
        .find((d) => d.startsWith("connect-src")) ?? "";

    it.each([`/foto/${"a".repeat(43)}`, "/altro/foto-ospiti/prova"])(
      "%s: the browser may also send to Drive and Backblaze",
      async (path) => {
        const directive = await connect(path);
        expect(directive).toContain("https://www.googleapis.com");
        expect(directive).toContain("https://*.backblazeb2.com");
      },
    );

    it.each([
      "/",
      "/invitati/foto",
      "/invitati/foto/cartoncino",
      "/altro/foto-ospiti",
      "/altro/foto-ospiti/drive",
      "/altro/foto-ospiti/backblaze",
      "/altro/foto-ospiti/cloudflare",
    ])("%s: nowhere else", async (path) => {
      expect(await connect(path)).not.toMatch(/googleapis|backblazeb2|cloudflarestorage/);
    });

    // FEAT-2026-035 release 3 (AC13, AC14): Cloudflare wherever the others are, and "Scarica tutto".
    it.each([`/foto/${"a".repeat(43)}`, "/altro/foto-ospiti/prova", "/invitati/foto/scarica"])(
      "%s: the browser may reach the three services, and only them",
      async (path) => {
        expect(await connect(path)).toMatch(
          /^connect-src 'self'( http:\/\/127\.0\.0\.1:\d+)? https:\/\/www\.googleapis\.com https:\/\/\*\.backblazeb2\.com https:\/\/\*\.r2\.cloudflarestorage\.com$/,
        );
      },
    );

    // FEAT-2026-035 release 2: only a good shared address may be cached (the good one is in e2e/foto.galleria).
    it.each([
      "/foto/dati/g/x.jpg",
      "/foto/dati/g/x.jpg?x=1",
      "/foto/dati/v/x/0",
      "/foto/dati/galleria",
    ])("`%s` without a good ticket is never cached", async (path) => {
      for (const method of ["GET", "HEAD"]) {
        const response = await get(path, { method });
        expect(response.status, method).toBeGreaterThanOrEqual(400);
        expect(response.status, method).toBeLessThan(500);
        expect(response.headers.get("cache-control") ?? "", method).not.toMatch(/public|s-maxage/);
      }
    });

    const FAR = " https://*.backblazeb2.com https://*.r2.cloudflarestorage.com";
    it.each([
      [`/foto/${"a".repeat(43)}`, `media-src 'self' blob:${FAR}`],
      ["/altro/foto-ospiti/prova", "media-src 'self' blob:"],
      ["/invitati/foto/scarica", undefined],
    ])("%s: videos from the two services only on the guests' page", async (path, expected) => {
      const media = ((await get(path)).headers.get("content-security-policy") ?? "")
        .split("; ")
        .find((d) => d.startsWith("media-src"));
      expect(media).toBe(expected);
    });

    it("`carico` is never cached and refuses a foreign origin", async () => {
      const response = await get("/foto/dati/carico", {
        method: "POST",
        headers: { origin: "https://altrove.example.test", "content-type": "application/json" },
        body: "{}",
      });
      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(response.status).toBeLessThan(500);
      expect(response.headers.get("cache-control")).toMatch(/no-store/);
    });
  });

  describe("Referrer-Policy", () => {
    it.each(["/invito/abc", "/invito", "/auth/conferma", "/auth/avanti", "/email/disattiva"])(
      "%s: no-referrer (the URL carries a token)",
      async (path) => {
        expect((await get(path)).headers.get("referrer-policy")).toBe("no-referrer");
      },
    );
    it.each(["/accesso", "/servizio", "/", "/percorso"])(
      "%s: strict-origin-when-cross-origin",
      async (path) => {
        expect((await get(path)).headers.get("referrer-policy")).toBe(
          "strict-origin-when-cross-origin",
        );
      },
    );
  });

  describe("robots and indexing", () => {
    it("robots.txt disallows everything for every agent", async () => {
      const response = await get("/robots.txt");
      expect(response.status).toBe(200);
      const text = await response.text();
      expect(text).toMatch(/User-Agent: \*/i);
      expect(text).toMatch(/Disallow: \//);
      expect(text).not.toMatch(/Allow: \/\s*$/m);
    });
    it("no page offers itself to crawlers: the pages carry the noindex header and no sitemap exists", async () => {
      // an unknown path is private: never served (redirect to the login, or 404), never a 200 sitemap
      expect((await get("/sitemap.xml")).status).not.toBe(200);
      const html = await (await get("/servizio")).text();
      expect(html).not.toMatch(
        /<meta[^>]+name="robots"[^>]+content="[^"]*index(?!,?\s*nofollow)[^"]*"/i,
      );
    });
  });

  describe("private routes without a session (AC1)", () => {
    it.each(PRIVATE_PATHS)(
      "%s redirects to /accesso, no-store, with no data in the answer",
      async (path) => {
        const response = await get(path);
        expect(response.status).toBeGreaterThanOrEqual(300);
        expect(response.status).toBeLessThan(400);
        expect(new URL(response.headers.get("location") ?? "", base).pathname).toBe("/accesso");
        expect(response.headers.get("cache-control")).toMatch(/no-store/);
        expect(response.headers.get("cache-control")).toMatch(/private/);
        expect((await response.text()).length).toBeLessThan(500);
      },
    );

    it("the cron API without credentials is refused with no body (401/403), no-store", async () => {
      const response = await get("/api/cron/daily");
      expect([401, 403]).toContain(response.status);
      expect(response.headers.get("cache-control")).toMatch(/no-store/);
    });
  });

  describe("authenticated responses are never cacheable and never leak between sessions", () => {
    let w1: TestWedding;
    let w2: TestWedding;
    let cookie1: string;
    let cookie2: string;

    beforeAll(async () => {
      w1 = await createWedding("sposo");
      w2 = await createWedding("sposa");
      cookie1 = await sessionCookie(w1.founderClient);
      cookie2 = await sessionCookie(w2.founderClient);
    }, 30_000);

    it.each(PRIVATE_PATHS)(
      "%s: Cache-Control private, no-store; no shared-cache markers",
      async (path) => {
        for (const cookie of [cookie1, cookie2]) {
          const response = await get(path, { headers: { cookie } });
          expect(response.status, path).toBeLessThan(500);
          const cacheControl = response.headers.get("cache-control") ?? "";
          expect(cacheControl, path).toMatch(/no-store/);
          expect(cacheControl, path).toMatch(/private/);
          expect(cacheControl, path).not.toMatch(/public|s-maxage|max-age=[1-9]/);
          expect(response.headers.get("x-nextjs-cache"), path).toBeNull();
          expect(response.headers.get("age"), path).toBeNull();
          expect(response.headers.get("x-robots-tag"), path).toMatch(/noindex/i);
          await response.arrayBuffer();
        }
      },
    );

    it("two sessions alternated on the same URLs: nothing of A's wedding in B's pages and vice versa; a request without cookie is still sent to /accesso", async () => {
      const secrets = (w: TestWedding) => [w.founder.email, w.weddingId, w.founder.id];
      for (let round = 0; round < 3; round++) {
        for (const path of PRIVATE_PATHS) {
          const a = await get(path, { headers: { cookie: cookie1 } });
          const anonymous = await get(path);
          const b = await get(path, { headers: { cookie: cookie2 } });
          const bodyA = await a.text();
          const bodyB = await b.text();
          await anonymous.arrayBuffer();
          for (const secret of secrets(w2))
            expect(bodyA, `${path} round ${round}: B's value in A's page`).not.toContain(secret);
          for (const secret of secrets(w1))
            expect(bodyB, `${path} round ${round}: A's value in B's page`).not.toContain(secret);
          expect(anonymous.status, `${path}: anonymous after authenticated`).toBeGreaterThanOrEqual(
            300,
          );
          expect(anonymous.status).toBeLessThan(400);
          expect(new URL(anonymous.headers.get("location") ?? "", base).pathname).toBe("/accesso");
        }
      }
      // 45 pages one after the other: about 28 s alone, over the default 30 s on a loaded machine.
    }, 120_000);
  });

  /**
   * FEAT-2026-016 T8b (AC3, AC7, AC12, ADR-0008): the guest's gift choice WITHOUT JavaScript is a POST of the
   * item's own `<form>` (the server-action fields the page itself renders) answered by 303 to the permalink
   * with the outcome, so a reload never re-sends it; the answer and the page after it are never cached and
   * keep the referrer policy of the public page. A dead link never redirects (200, neutral); a hostile
   * `esito` is ignored.
   */
  describe("gift choice without JavaScript: 303, no-store, same-origin (FEAT-2026-016)", () => {
    const ips: string[] = [];
    const linkIds: string[] = [];
    afterAll(() => {
      cleanupAttempts(ips, linkIds);
      for (const id of linkIds) {
        sql(`delete from private.rsvp_attempts where key_hash = extensions.digest('gifts:${id}','sha256')`);
      }
    });

    async function world(items = 1) {
      const w = await newWedding();
      await w.founderClient.rpc("gifts_set_visible", { p_visible: true });
      const group = await newGroup(w, "Famiglia Verdi");
      await newPerson(w, "Mario", group);
      const link = await newLink(w, { groupId: group });
      linkIds.push(link.linkId);
      const ids: string[] = [];
      for (let n = 0; n < items; n += 1) {
        const made = await w.founderClient
          .from("gift_items")
          .insert({ wedding_id: w.weddingId, kind: "item", name: `Frullatore finto ${n}` })
          .select("id")
          .single();
        ids.push(made.data!.id);
      }
      const ip = fakeIp();
      ips.push(ip);
      return { w, group, link, ids, ip };
    }

    const open = (token: string, ip: string, query = "") =>
      request(base, `/rsvp/${token}${query}`, { ip });

    /** The fields of the `<form>` that holds this item's hidden `item` input, like a browser would send them. */
    function giftForm(html: string, itemId: string): FormData {
      const form = (html.match(/<form\b[\s\S]*?<\/form>/g) ?? []).find((f) =>
        f.includes(`name="item" value="${itemId}"`),
      );
      if (!form) throw new Error("no gift form for the item in the page");
      const data = new FormData();
      for (const [name, value] of hiddenFields(form)) data.append(name, value);
      return data;
    }

    const post = (token: string, ip: string, form: FormData) =>
      request(base, `/rsvp/${token}`, { method: "POST", ip, body: form, headers: { origin: base } });

    it("reserve and cancel answer 303 to /rsvp/{token}?esito=…#voce-{id}, no-store, same-origin; the permalink renders the outcome and is not cacheable", async () => {
      const { link, ids, ip } = await world();
      const id = ids[0]!;
      const first = await open(link.token, ip);
      expect(first.status).toBe(200);
      expect(first.text).toContain(`id="voce-${id}"`);
      const form = giftForm(first.text, id);
      expect(form.get("js")).toBe("0"); // the page was not hydrated: the choice is the no-JS one
      expect(form.get("op")).toBe("reserve");

      const reserved = await post(link.token, ip, form);
      expect(reserved.status).toBe(303);
      const target = new URL(reserved.headers.get("location") ?? "", base);
      expect(target.pathname).toBe(`/rsvp/${link.token}`);
      expect(target.searchParams.get("esito")).toBe("preso");
      expect(target.hash).toBe(`#voce-${id}`);
      expect(reserved.headers.get("cache-control") ?? "").toMatch(/no-store/);
      expect(reserved.headers.get("referrer-policy")).toBe("same-origin");
      expect(reserved.headers.get("x-robots-tag") ?? "").toMatch(/noindex/i);

      const permalink = await open(link.token, ip, target.search);
      expect(permalink.status).toBe(200);
      expect(permalink.headers.get("cache-control") ?? "").toMatch(/no-store/);
      expect(permalink.headers.get("referrer-policy")).toBe("same-origin");
      expect(permalink.text).toContain("Fatto: lo regali tu.");
      expect(permalink.text).toContain("Hai scelto 1 regalo su 5");

      const cancel = giftForm(permalink.text, id);
      expect(cancel.get("op")).toBe("cancel");
      const cancelled = await post(link.token, ip, cancel);
      expect(cancelled.status).toBe(303);
      expect(new URL(cancelled.headers.get("location") ?? "", base).searchParams.get("esito")).toBe("libero");
      expect(cancelled.headers.get("cache-control") ?? "").toMatch(/no-store/);
      // sending the SAME cancel again is idempotent: the same outcome, never an error page
      const again = await post(link.token, ip, giftForm(permalink.text, id));
      expect(again.status).toBe(303);
      expect(new URL(again.headers.get("location") ?? "", base).searchParams.get("esito")).toBe("libero");
    });

    it("another recipient's choice: the second link gets `esito=preso-da-altri` and the page renders 'Già presi' open, with the alert text", async () => {
      const first = await world();
      const id = first.ids[0]!;
      const group2 = await newGroup(first.w, "Famiglia Neri");
      await newPerson(first.w, "Luisa", group2);
      const second = await newLink(first.w, { groupId: group2 });
      linkIds.push(second.linkId);
      const stale = await open(second.token, first.ip); // opened while the item is still free
      const form = giftForm(stale.text, id);
      expect((await post(first.link.token, first.ip, giftForm((await open(first.link.token, first.ip)).text, id))).status).toBe(303);
      const lost = await post(second.token, first.ip, form);
      expect(lost.status).toBe(303);
      const target = new URL(lost.headers.get("location") ?? "", base);
      expect(target.searchParams.get("esito")).toBe("preso-da-altri");
      const page = await open(second.token, first.ip, target.search);
      expect(page.text).toContain("Qualcun altro l&#x27;ha appena scelto: guarda gli altri regali.");
      expect(page.text).toMatch(/<details[^>]*\bopen\b/);
      expect(page.text).not.toContain("Famiglia Verdi"); // never who took it
    });

    it("a forged `op`, an unknown item and a malformed item id never reach a 5xx: 303 with `esito=riprova` (or the item is gone)", async () => {
      const { link, ids, ip } = await world();
      const page = await open(link.token, ip);
      const bad = giftForm(page.text, ids[0]!);
      bad.set("op", "inverti");
      const forged = await post(link.token, ip, bad);
      expect(forged.status).toBe(303);
      expect(new URL(forged.headers.get("location") ?? "", base).searchParams.get("esito")).toBe("riprova");
      const junk = giftForm(page.text, ids[0]!);
      junk.set("item", "non-un-uuid");
      const malformed = await post(link.token, ip, junk);
      expect(malformed.status).toBe(303);
      expect(new URL(malformed.headers.get("location") ?? "", base).searchParams.get("esito")).toBe("riprova");
      const unknown = giftForm(page.text, ids[0]!);
      unknown.set("item", "00000000-0000-4000-8000-000000000000");
      const missing = await post(link.token, ip, unknown);
      expect(missing.status).toBe(303);
      expect(new URL(missing.headers.get("location") ?? "", base).searchParams.get("esito")).toBe("sparita");
    });

    it("a link revoked between the opening and the action: 200 with the neutral content, no redirect, nothing of the wedding (AC7)", async () => {
      const { w, link, ids, ip } = await world();
      const form = giftForm((await open(link.token, ip)).text, ids[0]!);
      await revoke(w, link.linkId);
      const reply = await post(link.token, ip, form);
      expect(reply.status).toBe(200);
      expect(reply.headers.get("location")).toBeNull();
      expect(reply.text).toContain("Questo link non funziona più");
      expect(reply.text).not.toContain("Frullatore");
      expect(reply.text).not.toContain("Lista nozze");
    });

    it("`esito` is read from a closed list: an unknown or hostile value shows no message and no markup", async () => {
      const { link, ip } = await world();
      for (const esito of ["hack", "%3Cscript%3Ealert(1)%3C%2Fscript%3E", "preso%0d%0aX-Evil:1", "__proto__"]) {
        const page = await open(link.token, ip, `?esito=${esito}`);
        expect(page.status, esito).toBe(200);
        expect(page.text, esito).not.toContain("<script>alert(1)");
        expect(page.text, esito).not.toContain("Fatto:");
        expect(page.text, esito).not.toContain("Qualcun altro");
        expect(page.headers.get("x-evil")).toBeNull();
      }
    });

    it("the list is a plain GET of the same page: no third-party resource and no link to the shop is fetched by the server, headers as for the answers", async () => {
      const { w, link, ip } = await world();
      await w.founderClient
        .from("gift_items")
        .insert({ wedding_id: w.weddingId, kind: "item", name: "Con negozio finto", url: "https://negozio-finto.invalid/p?x=1" });
      const page = await open(link.token, ip);
      expect(page.status).toBe(200);
      expect(page.headers.get("referrer-policy")).toBe("same-origin");
      expect(page.text).toContain('rel="noopener noreferrer"');
      expect(page.text).toContain("negozio-finto.invalid");
      // no <link rel=preload|prefetch|preconnect|dns-prefetch> and no <img>/<script src> to the shop host
      expect(page.text).not.toMatch(/<link[^>]+(prefetch|preload|preconnect)[^>]+negozio-finto/i);
      expect(page.text).not.toMatch(/<(img|script|iframe)[^>]+negozio-finto/i);
      expect(page.headers.get("link") ?? "").not.toContain("negozio-finto");
    });
  });
});

// Always-present marker so a skipped file is visible in the report with its reason.
describe.skipIf(runnable)("headers of the built app (SKIPPED: no build)", () => {
  it.skip("needs `npm run build` (or HEADERS_BASE_URL pointing at a running `next start`)", () => {});
});
