/**
 * Helpers of the `foto` project (FEAT-2026-035 T10, H7). Google Drive, Backblaze and Cloudflare are the local stand-in: the server is
 * diverted by `photo-divert.cjs`, the browser by `routeStorage` below. It proves our code, not the real services.
 * Invented data only; the pictures are made here.
 */
import { randomBytes } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import {
  devices,
  type Browser,
  type BrowserContext,
  type Page,
  type Route,
} from "@playwright/test";
import {
  STAND_IN,
  type Fault,
  type SettingsPatch,
} from "../../tests/support/storage-stand-in/server";
import { derivePhotoToken, hashPhotoToken } from "../../src/features/photos/tokens";
import { loginAs } from "./auth";
import { expect, uniqueIp } from "./fixtures";
import { owned, tapOwned } from "./hydration";
import { chooseDate, romeDate, RSVP_SECRET, seedWedding, type SeededWedding } from "./seed";

export { STAND_IN };

// ------------------------------------------------------------------------------------------ the stand-in

const standIn = () => process.env["E2E_STORAGE_STAND_IN"]!;

export type StandInState = {
  drive: { id: string; name: string; bytes: number; folder: boolean }[];
  buckets: { name: string; objects: { key: string; version: string; bytes: number }[] }[];
  r2: { key: string; version: string; bytes: number }[];
  log: string[];
};

async function control(path: string, body?: unknown): Promise<Response> {
  const response = await fetch(`${standIn()}${path}`, {
    ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`stand-in ${path}: ${response.status}`);
  return response;
}

export const resetStandIn = () => control("/__reset", {}).then(() => undefined);
export const fault = (value: Fault) => control("/__fail", value).then(() => undefined);
export const settings = (value: SettingsPatch) =>
  control("/__settings", value).then(() => undefined);
export const standInState = async () => (await control("/__state")).json() as Promise<StandInState>;

export const driveFiles = async () => (await standInState()).drive.filter((f) => !f.folder);
export const b2Objects = async () => (await standInState()).buckets.flatMap((b) => b.objects);
export const r2Objects = async () => (await standInState()).r2;

// ------------------------------------------------------------------------------------------ the browser's calls

export type Traffic = {
  /** Cuts a call to Google, Backblaze or Cloudflare (true = abort), e.g. a direct way that does not work. */
  cut: ((url: URL, method: string) => boolean) | null;
  /** Holds a send until the promise ends (null = let it go). */
  hold: ((url: URL, method: string) => Promise<void> | null) | null;
  /** The service says 404 for this file: asked with its size, since the address does not tell which it is. */
  gone: ((bytes: number) => boolean) | null;
  /** Every send of the browser, `METHOD host path`. */
  seen: string[];
};

const REAL =
  /^(www\.googleapis\.com|oauth2\.googleapis\.com|accounts\.google\.com|[a-z0-9.-]+\.backblazeb2\.com|[0-9a-f]{32}\.eu\.r2\.cloudflarestorage\.com)$/;

/** The browser's calls to the three services, answered by the stand-in. */
export async function routeStorage(context: BrowserContext): Promise<Traffic> {
  const traffic: Traffic = { cut: null, hold: null, gone: null, seen: [] };
  await context.route(
    (url) => REAL.test(url.hostname),
    async (route: Route) => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();
      traffic.seen.push(`${method} ${url.host}${url.pathname}`);
      const held = traffic.hold?.(url, method);
      if (held) await held;
      if (traffic.cut?.(url, method)) return route.abort("connectionfailed").catch(() => undefined);
      const headers = await request.allHeaders();
      for (const name of Object.keys(headers)) {
        if (name.startsWith(":") || ["host", "connection", "content-length"].includes(name)) {
          delete headers[name];
        }
      }
      delete headers["accept-encoding"];
      const body = request.postDataBuffer();
      try {
        const answer = await fetch(`${standIn()}/__host/${url.host}${url.pathname}${url.search}`, {
          method,
          headers,
          ...(body && method !== "GET" && method !== "HEAD" ? { body: new Uint8Array(body) } : {}),
          redirect: "manual",
        });
        const out: Record<string, string> = {};
        answer.headers.forEach((value, name) => {
          if (
            !["content-length", "content-encoding", "transfer-encoding", "connection"].includes(
              name,
            )
          ) {
            out[name] = value;
          }
        });
        // `fulfill` would add the CORS headers itself: an answer the browser may not read is cut here instead.
        const origin = headers["origin"];
        if (origin && origin !== url.origin && !out["access-control-allow-origin"]) {
          return await route.abort("accessdenied");
        }
        const sent = Buffer.from(await answer.arrayBuffer());
        if (method === "GET" && traffic.gone?.(sent.length)) {
          return await route.fulfill({ status: 404, headers: out, body: "" });
        }
        await route.fulfill({ status: answer.status, headers: out, body: sent });
      } catch {
        await route.abort("connectionfailed").catch(() => undefined);
      }
    },
  );
  return traffic;
}

// ------------------------------------------------------------------------------------------ files

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "latin1");
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}

/** A real 96 x 72 picture of one colour (the phone draws its previews), filled with noise up to `bytes`. */
export function picture(name: string, bytes = 40_000, hue = 0) {
  const [width, height] = [96, 72];
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const colours = [
    [138, 54, 70],
    [62, 98, 84],
    [176, 132, 62],
    [72, 82, 130],
  ];
  const [r, g, b] = colours[hue % colours.length]!;
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) row.set([r!, g!, b!], 1 + x * 3);
  const png = Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.concat(Array<Buffer>(height).fill(row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  // bytes after IEND are ignored by every decoder: the size is what the test needs, and each file differs
  const buffer = Buffer.concat([png, randomBytes(Math.max(16, bytes - png.length))]);
  return { name, mimeType: "image/png", buffer };
}

/** The head of an MP4 and noise: the type is read from the content, no still picture is made (BR15). */
export function video(name: string, bytes = 300_000) {
  const head = Buffer.from("000000186674797069736f6d0000020069736f6d6d703432", "hex");
  return {
    name,
    mimeType: "video/mp4",
    buffer: Buffer.concat([head, randomBytes(bytes - head.length)]),
  };
}

// ------------------------------------------------------------------------------------------ the couple

export const PHONE = { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } };
export const COMPUTER = { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } };

export type Session = { context: BrowserContext; page: Page; traffic: Traffic };

/** A browser of its own, with the services routed and its own fake address. */
export async function openSession(
  browser: Browser,
  baseURL: string,
  device: typeof PHONE | typeof COMPUTER = PHONE,
): Promise<Session> {
  const context = await browser.newContext({
    ...device,
    baseURL,
    locale: "it-IT",
    timezoneId: "Europe/Rome",
    extraHTTPHeaders: { "x-forwarded-for": uniqueIp() },
    acceptDownloads: true,
  });
  const traffic = await routeStorage(context);
  return { context, page: await context.newPage(), traffic };
}

/** A wedding whose window is open: the date chosen is `inDays` from today (0 = today). */
export async function photoWedding(inDays: number | null = 0): Promise<SeededWedding> {
  const date = inDays === null ? null : romeDate(inDays);
  const w = await seedWedding({
    templateTasks: false,
    names: { a: "Jolanda", b: "Tito" },
    scenarios: date ? [{ kind: "fixed", date_from: date }] : [],
  });
  if (date) await chooseDate(w);
  return w;
}

export async function coupleSession(
  browser: Browser,
  baseURL: string,
  w: SeededWedding,
  device: typeof PHONE | typeof COMPUTER = COMPUTER,
): Promise<Session> {
  const session = await openSession(browser, baseURL, device);
  await loginAs(session.page, w.wedding.founder, uniqueIp());
  return session;
}

export async function connectDrive(page: Page, w: SeededWedding): Promise<void> {
  await page.goto("/altro/foto-ospiti/drive");
  await owned(page.getByRole("button", { name: "Collega con Google" }));
  await page.locator("#client-id").fill(STAND_IN.drive.clientId);
  await page.locator("#client-secret").fill(STAND_IN.drive.clientSecret);
  await page.locator("#access-code").fill(w.wedding.founder.code);
  await page.getByRole("button", { name: "Collega con Google" }).click();
  await expect(page.getByTestId("check-done")).toContainText("Google Drive: collegato", {
    timeout: 45_000,
  });
}

export async function connectB2(page: Page, w: SeededWedding): Promise<void> {
  await page.goto("/altro/foto-ospiti/backblaze");
  await owned(page.getByRole("button", { name: "Collega Backblaze" }));
  await page.locator("#key-id").fill(STAND_IN.b2.master.keyId);
  await page.locator("#application-key").fill(STAND_IN.b2.master.key);
  await page.locator("#access-code").fill(w.wedding.founder.code);
  await page.getByRole("button", { name: "Collega Backblaze" }).click();
  await expect(page.getByTestId("check-done")).toContainText("Backblaze: collegato", {
    timeout: 45_000,
  });
}

export async function fillCloudflare(
  page: Page,
  w: SeededWedding,
  address: string = STAND_IN.r2.address,
): Promise<void> {
  await page.goto("/altro/foto-ospiti/cloudflare");
  await owned(page.getByRole("button", { name: "Collega Cloudflare" }));
  await page.locator("#r2-address").fill(address);
  await page.locator("#r2-bucket").fill(STAND_IN.r2.bucket);
  await page.locator("#r2-key-id").fill(STAND_IN.r2.keyId);
  await page.locator("#r2-secret").fill(STAND_IN.r2.key);
  await page.locator("#access-code").fill(w.wedding.founder.code);
  await page.getByRole("button", { name: "Collega Cloudflare" }).click();
}

export async function connectR2(page: Page, w: SeededWedding): Promise<void> {
  await fillCloudflare(page, w);
  await expect(page.getByTestId("check-done")).toContainText("Cloudflare: collegato", {
    timeout: 45_000,
  });
}

/** Connects the services through the app (in a browser of the couple that is then closed). */
export async function connect(
  browser: Browser,
  baseURL: string,
  w: SeededWedding,
  services: ("drive" | "b2" | "r2")[],
): Promise<void> {
  const couple = await coupleSession(browser, baseURL, w);
  for (const service of services) {
    await { drive: connectDrive, b2: connectB2, r2: connectR2 }[service](couple.page, w);
  }
  await couple.context.close();
}

const RPC = (w: SeededWedding) =>
  w.wedding.founderClient as unknown as {
    rpc(name: string, args: object): Promise<{ data: unknown; error: { message: string } | null }>;
  };

async function call(w: SeededWedding, name: string, args: object) {
  const answer = await RPC(w).rpc(name, args);
  if (answer.error) throw new Error(`${name}: ${answer.error.message}`);
  return answer.data;
}

export async function photoSettings(w: SeededWedding) {
  const row = await w.wedding.founderClient
    .from("photo_settings")
    .select("version, qr_id, trial_id, enabled, stopped")
    .eq("wedding_id", w.weddingId)
    .maybeSingle();
  if (row.error) throw new Error(row.error.message);
  return row.data;
}

export async function saveFields(w: SeededWedding, fields: Record<string, unknown>) {
  const now = await photoSettings(w);
  await call(w, "photo_settings_save", { p_version: now?.version ?? null, p_fields: fields });
}

/** Switched on with a QR, as the switch does: returns the path of the guests' page. */
export async function switchOn(w: SeededWedding, fields: Record<string, unknown> = {}) {
  await saveFields(w, { ...fields, enabled: true });
  const id = crypto.randomUUID();
  const token = derivePhotoToken(RSVP_SECRET, "qr", id);
  await call(w, "photo_qr_set", { p_old_id: null, p_id: id, p_hash: hashPhotoToken(token) });
  return `/foto/${token}`;
}

export async function trialPath(w: SeededWedding) {
  const id = crypto.randomUUID();
  const token = derivePhotoToken(RSVP_SECRET, "trial", id);
  await call(w, "photo_trial_set", { p_id: id, p_hash: hashPhotoToken(token) });
  return `/foto/${token}`;
}

export async function photosOf(w: SeededWedding) {
  const rows = await w.wedding.founderClient
    .from("photos")
    .select("id, state, kind, declared_bytes, upload_way, trial, service_id, uploader_id, s_ref")
    .eq("wedding_id", w.weddingId)
    .order("seq");
  if (rows.error) throw new Error(rows.error.message);
  return rows.data;
}

export async function serviceKinds(w: SeededWedding) {
  const rows = await w.wedding.founderClient
    .from("photo_services")
    .select("id, kind, state, upload_way, failed_code")
    .eq("wedding_id", w.weddingId);
  if (rows.error) throw new Error(rows.error.message);
  return rows.data;
}

// ------------------------------------------------------------------------------------------ the guest

export const input = (page: Page) => page.locator("#foto-scelta");

/** The first visit: name, the information, "Ho capito". */
export async function join(page: Page, path: string, name: string): Promise<void> {
  await page.goto(path);
  await page.locator("#nome-ospite").fill(name);
  await expect(page.getByRole("heading", { name: "Prima di caricare" })).toBeVisible();
  await tapOwned(page.getByRole("button", { name: "Ho capito, continua" }));
  await expect(page.getByRole("heading", { name: "Le tue foto e i video" })).toBeVisible();
  await expect(input(page)).toBeEnabled();
}

export const ownTiles = (page: Page) =>
  page.getByRole("button", { name: /^(La tua foto|Il tuo video), / });

export const arrivedNote = (page: Page, count: number) =>
  page.getByText(count === 1 ? "1 file arrivato. Grazie!" : `${count} file arrivati. Grazie!`);

/** BR16: nothing a guest reads names where the files go. */
export async function expectNoServiceName(page: Page): Promise<void> {
  const text = `${await page.locator("body").innerText()} ${await page.title()} ${page.url()}`;
  expect(text).not.toMatch(/google|drive|backblaze|cloudflare|\bb2\b/i);
}
