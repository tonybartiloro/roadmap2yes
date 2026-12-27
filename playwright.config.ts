import { defineConfig, devices } from "@playwright/test";
import os from "node:os";
import path from "node:path";

/**
 * Playwright projects (plan §12). Specs are owned by QA (T17); the naming convention below is the
 * contract between this config and the specs:
 *
 *   e2e/*.spec.ts              -> `mobile` (default, Chromium 360 px) and `desktop` (Chromium 1280 px)
 *   e2e/cross-browser.spec.ts  -> `webkit-smoke` only (login, onboarding, Percorso at 390 px;
 *                                 "Playwright WebKit", not Safari)
 *   e2e/*.time.spec.ts         -> `time` only: serial, uses the `r2y-test-now` cookie (E2E_CLOCK=1).
 *                                 Any spec may also pin "now" with `setNow` (the cookie is per browser
 *                                 context, the servers run with E2E_CLOCK=1): tests that read "today"
 *                                 do, so a run cannot cross Rome midnight. Specs that move the clock
 *                                 across instants (expiry, deadline boundaries) stay in `*.time.spec.ts`.
 *   e2e/degraded.spec.ts       -> `degraded` only: second `next start` whose backend is unreachable
 *   e2e/email-off.spec.ts      -> `email-off` only: third `next start` WITHOUT EMAIL_TRANSPORT
 *   e2e/email-app.spec.ts      -> `email-app` only: fourth `next start`, EMAIL_TRANSPORT empty, so the email service is
 *                                 the one chosen in the app (FEAT-2026-026, ADR-0010). Its Gmail and Resend are diverted
 *                                 to a local stub that hands good mail to the Mailpit (`e2e/support/mail-divert*`): no
 *                                 production code knows about it, and it only works with E2E_CLOCK=1, never on Vercel.
 *   e2e/inviti.old-schema.spec.ts -> `old-schema` only: the main server on a database reset to before M1 (FEAT-2026-026).
 *   e2e/inviti.old-schema-2.spec.ts -> `old-schema-2` only: the same on the database of release 2, before M3.
 *   e2e/inviti.old-schema-3.spec.ts -> `old-schema-3` only: the same on the database of release 3, before M4.
 *   e2e/pagina.old-schema.spec.ts -> `old-schema-4` only: the same on the database without the wedding page
 *                                 (FEAT-2026-039).
 *   e2e/foto*.spec.ts         -> `foto` only: its own `next start` whose calls to Google and Backblaze go to the
 *                                 local stand-in (`e2e/support/photo-divert.cjs`); the browser's calls are routed by the
 *                                 specs (`e2e/support/photos.ts`). Nothing reaches the real services.
 *
 * The main server searches addresses and reads map tiles on a local stand-in (`tests/support/map-stand-in`).
 *
 * CI runs `--project=mobile` on every PR (job `e2e-mobile`) and all projects in `e2e-full`.
 * The app must be built first (`npm run build`) with the local Supabase env (`npm run db:env`).
 */
const CI = Boolean(process.env.CI);
const host = "127.0.0.1";

// Non-default ports: 3100-3104 are commonly taken on developer machines.
const PORT_MAIN = Number(process.env.E2E_PORT ?? 3000);
const PORT_DEGRADED = Number(process.env.E2E_DEGRADED_PORT ?? 3201);
const PORT_EMAIL_OFF = Number(process.env.E2E_EMAIL_OFF_PORT ?? 3202);
const PORT_EMAIL_APP = Number(process.env.E2E_EMAIL_APP_PORT ?? 3203);
/** The stand-in for Gmail (TLS SMTP) and Resend (HTTP) of the fourth server; see `e2e/support/mail-divert*`. */
const PORT_DIVERT_SMTP = Number(process.env.E2E_MAIL_DIVERT_SMTP ?? 3204);
const PORT_DIVERT_HTTP = Number(process.env.E2E_MAIL_DIVERT_HTTP ?? 3205);
process.env.E2E_MAIL_DIVERT_SMTP = String(PORT_DIVERT_SMTP);
process.env.E2E_MAIL_DIVERT_HTTP = String(PORT_DIVERT_HTTP);
/** Closed port by default; QA's `stub-supabase` can listen here to answer 540 ("paused"). */
const DEGRADED_BACKEND_URL = process.env.E2E_DEGRADED_SUPABASE_URL ?? "http://127.0.0.1:54499";

/** Project `foto`: its own server, and the stand-in for Google Drive and Backblaze (FEAT-2026-035). */
const PORT_PHOTO = Number(process.env.E2E_PHOTO_PORT ?? 3206);
const PORT_STAND_IN = Number(process.env.E2E_STAND_IN_PORT ?? 3207);
const STAND_IN_ORIGIN = `http://${host}:${PORT_STAND_IN}`;
process.env.E2E_STORAGE_STAND_IN = STAND_IN_ORIGIN;
const PHOTO_PRELOAD = path.join(process.cwd(), "e2e", "support", "photo-divert.cjs");

/** The address search and the map tiles of the main server (FEAT-2026-039). */
const PORT_MAP = Number(process.env.E2E_MAP_PORT ?? 3208);
const MAP_ORIGIN = `http://${host}:${PORT_MAP}`;

/** The phone alerts of the main server go to a file, never to a real push service (FEAT-2026-039). */
process.env.E2E_PUSH_OUT = path.join(os.tmpdir(), `r2y-e2e-push-${process.env.E2E_PORT ?? 3000}.jsonl`);
const PUSH_PRELOAD = path.join(process.cwd(), "e2e", "support", "push-divert.cjs");

const url = (port: number) => `http://${host}:${port}`;

const SPECIAL = {
  crossBrowser: /cross-browser\.spec\.ts$/,
  time: /\.time\.spec\.ts$/,
  degraded: /degraded\.spec\.ts$/,
  emailOff: /email-off\.spec\.ts$/,
  emailApp: /email-app\.spec\.ts$/,
  oldSchema: /inviti\.old-schema\.spec\.ts$/,
  oldSchema2: /inviti\.old-schema-2\.spec\.ts$/,
  oldSchema3: /inviti\.old-schema-3\.spec\.ts$/,
  oldSchema4: /pagina\.old-schema\.spec\.ts$/,
  photos: /foto(\.[a-z-]+)?\.spec\.ts$/,
};
const standardIgnore = Object.values(SPECIAL);

/**
 * RSVP link secret of the e2e servers: the seed derives its tokens with the same value (`seed.ts`).
 * The public fake of `.env.example`/CI; a value already in the environment wins on both sides.
 * The literal MUST equal `FAKE_RSVP_LINK_SECRET` of `src/lib/app-config.ts` (the seed imports that).
 */
const RSVP_SECRET = process.env.RSVP_LINK_SECRET ?? "local-fake-rsvp-secret-0123456789abcdef";

/**
 * Output of the main server, copied to a file so `rsvp.public.spec.ts` can prove the test token never
 * reaches it (plan T11). Not under `test-results/`: Playwright empties that folder at the start. Only
 * a server started by Playwright writes it (a reused one keeps its own console).
 */
// The name carries an id made once per run (the runner sets it first, the workers inherit it): a
// server that was reused never wrote this file, so an old log can never give a false green (REV-44).
process.env.E2E_RUN_ID ??= String(Date.now());
const SERVER_LOG = path.join(
  os.tmpdir(),
  `r2y-e2e-server-${process.env.E2E_PORT ?? 3000}-${process.env.E2E_RUN_ID}.log`,
);
process.env.E2E_SERVER_LOG = SERVER_LOG;
/** Same for the fourth server: `email-app.spec.ts` proves the password never reaches its output. */
const EMAIL_APP_LOG = path.join(
  os.tmpdir(),
  `r2y-e2e-server-email-app-${PORT_EMAIL_APP}-${process.env.E2E_RUN_ID}.log`,
);
process.env.E2E_EMAIL_APP_LOG = EMAIL_APP_LOG;
const DIVERT_PRELOAD = path.join(process.cwd(), "e2e", "support", "mail-divert.cjs");

function server(port: number, env: Record<string, string>, log?: string) {
  const start = `npx next start -H ${host} -p ${port}`;
  return {
    command: log ? `${start} 2>&1 | tee ${JSON.stringify(log)}` : start,
    url: url(port),
    reuseExistingServer: !CI,
    timeout: 120_000,
    env: {
      E2E_CLOCK: "1",
      NEXT_PUBLIC_SITE_URL: url(port),
      RSVP_LINK_SECRET: RSVP_SECRET,
      ...env,
    },
  };
}

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  fullyParallel: true,
  forbidOnly: CI,
  // One retry in CI only. A test that passes on retry is REPORTED as flaky (a bug to fix, not a
  // silent green): see the `flaky` summary step in .github/workflows/ci.yml.
  retries: CI ? 1 : 0,
  workers: CI ? 2 : undefined,
  reporter: CI
    ? [["list"], ["html", { open: "never" }], ["json", { outputFile: "test-results/report.json" }]]
    : [["list"]],
  use: { trace: "on-first-retry", locale: "it-IT", timezoneId: "Europe/Rome" },

  projects: [
    {
      name: "mobile",
      testIgnore: [...standardIgnore, /\.desktop\.spec\.ts$/],
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 360, height: 740 },
        baseURL: url(PORT_MAIN),
      },
    },
    {
      name: "desktop",
      testIgnore: [...standardIgnore, /\.mobile\.spec\.ts$/],
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 800 },
        baseURL: url(PORT_MAIN),
      },
    },
    {
      name: "webkit-smoke",
      testMatch: SPECIAL.crossBrowser,
      use: {
        ...devices["iPhone 13"],
        viewport: { width: 390, height: 844 },
        baseURL: url(PORT_MAIN),
      },
    },
    {
      name: "time",
      testMatch: SPECIAL.time,
      fullyParallel: false,
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 360, height: 740 },
        baseURL: url(PORT_MAIN),
      },
    },
    {
      name: "degraded",
      testMatch: SPECIAL.degraded,
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 360, height: 740 },
        baseURL: url(PORT_DEGRADED),
      },
    },
    {
      name: "email-off",
      testMatch: SPECIAL.emailOff,
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 360, height: 740 },
        baseURL: url(PORT_EMAIL_OFF),
      },
    },
    {
      // The NEW code on the database of BEFORE the invitations: run only by the CI step that resets the database to
      // `20261222200000` (FEAT-2026-026 T13). On the current schema it fails, on purpose.
      name: "old-schema",
      testMatch: SPECIAL.oldSchema,
      fullyParallel: false,
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 360, height: 740 },
        baseURL: url(PORT_MAIN),
      },
    },
    {
      // The NEW code on the database of release 2, without "Inviti mandati": run only by the CI step that resets the
      // database to `20261223200000` (FEAT-2026-026 T23). On any other schema it fails, on purpose.
      name: "old-schema-2",
      testMatch: SPECIAL.oldSchema2,
      fullyParallel: false,
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 360, height: 740 },
        baseURL: url(PORT_MAIN),
      },
    },
    {
      // The NEW code on the database of release 3, without the emails to guests: run only by the CI step that resets the
      // database to `20261224100000` (FEAT-2026-026 T30). On any other schema it fails, on purpose.
      name: "old-schema-3",
      testMatch: SPECIAL.oldSchema3,
      fullyParallel: false,
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 360, height: 740 },
        baseURL: url(PORT_MAIN),
      },
    },
    {
      // The NEW code on the database without the wedding page: run only by the CI step that resets the database to
      // `20270105100000` (FEAT-2026-039). On any other schema it fails, on purpose.
      name: "old-schema-4",
      testMatch: SPECIAL.oldSchema4,
      fullyParallel: false,
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 360, height: 740 },
        baseURL: url(PORT_MAIN),
      },
    },
    {
      name: "email-app",
      testMatch: SPECIAL.emailApp,
      fullyParallel: false,
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 360, height: 740 },
        baseURL: url(PORT_EMAIL_APP),
      },
    },
    {
      // One worker: the stand-in and its faults are shared. The specs set phone or computer themselves.
      name: "foto",
      testMatch: SPECIAL.photos,
      fullyParallel: false,
      workers: 1,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 800 },
        baseURL: url(PORT_PHOTO),
        // Safety net: no page of these tests can reach the real services, not even by a redirect.
        launchOptions: {
          args: [
            "--host-resolver-rules=MAP *.googleapis.com 127.0.0.1:9,MAP accounts.google.com 127.0.0.1:9,MAP *.backblazeb2.com 127.0.0.1:9,MAP *.r2.cloudflarestorage.com 127.0.0.1:9",
          ],
        },
      },
    },
  ],

  // Servers start on demand: the main one always, the others only when their project is selected
  // (`--project=degraded` / `email-off` / `email-app`) or E2E_ALL_SERVERS=1 (e2e-full).
  webServer: [
    {
      command: "npx tsx tests/support/map-stand-in/main.ts",
      url: `${MAP_ORIGIN}/__health`,
      reuseExistingServer: !CI,
      timeout: 30_000,
      env: { MAP_STAND_IN_PORT: String(PORT_MAP) },
    },
    server(
      PORT_MAIN,
      {
        MAP_GEOCODER_URL: `${MAP_ORIGIN}/search`,
        MAP_TILES_URL: `${MAP_ORIGIN}/tiles/{z}/{x}/{y}.mvt`,
        E2E_PUSH_STAND_IN: "1",
        E2E_PUSH_OUT: process.env.E2E_PUSH_OUT!,
        NODE_OPTIONS: `--require ${JSON.stringify(PUSH_PRELOAD)}`,
      },
      SERVER_LOG,
    ),
    ...(process.env.E2E_ALL_SERVERS === "1" || process.argv.some((a) => a.includes("degraded"))
      ? [server(PORT_DEGRADED, { NEXT_PUBLIC_SUPABASE_URL: DEGRADED_BACKEND_URL })]
      : []),
    ...(process.env.E2E_ALL_SERVERS === "1" || process.argv.some((a) => a.includes("email-off"))
      ? [server(PORT_EMAIL_OFF, { EMAIL_TRANSPORT: "none" })]
      : []),
    ...(process.env.E2E_ALL_SERVERS === "1" || process.argv.some((a) => a.includes("email-app"))
      ? [
          // The stand-in for Gmail and Resend first (it must be listening before the server's first send).
          {
            command: "node e2e/support/mail-divert-server.mjs",
            url: `http://${host}:${PORT_DIVERT_HTTP}/health`,
            reuseExistingServer: !CI,
            timeout: 30_000,
            env: {
              E2E_CLOCK: "1",
              E2E_MAIL_DIVERT_SMTP: String(PORT_DIVERT_SMTP),
              E2E_MAIL_DIVERT_HTTP: String(PORT_DIVERT_HTTP),
            },
          },
          // EMPTY (not absent): the value from `.env.local` must not come back. The app is then the one that decides.
          server(
            PORT_EMAIL_APP,
            {
              EMAIL_TRANSPORT: "",
              E2E_MAIL_DIVERT_SMTP: String(PORT_DIVERT_SMTP),
              E2E_MAIL_DIVERT_HTTP: String(PORT_DIVERT_HTTP),
              NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require ${DIVERT_PRELOAD}`.trim(),
            },
            EMAIL_APP_LOG,
          ),
        ]
      : []),
    ...(process.env.E2E_ALL_SERVERS === "1" || process.argv.some((a) => /foto/.test(a))
      ? [
          {
            command: "npx tsx tests/support/storage-stand-in/main.ts",
            url: `${STAND_IN_ORIGIN}/__health`,
            reuseExistingServer: !CI,
            timeout: 30_000,
            env: { STORAGE_STAND_IN_PORT: String(PORT_STAND_IN) },
          },
          server(PORT_PHOTO, {
            E2E_STORAGE_STAND_IN: STAND_IN_ORIGIN,
            NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require ${PHOTO_PRELOAD}`.trim(),
          }),
        ]
      : []),
  ],
});
