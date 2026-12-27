/**
 * QA G10 (FEAT-2026-035, release 2): the gallery of the guests, reports, what the couple decides, the personal link
 * and the headers of the shared addresses, on the built app with the stand-in for Google Drive and Backblaze.
 * Phone (390 px) for the guests, computer (1280 px) for the couple. Invented data only.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { openSync } from "node:fs";
import { request, type IncomingHttpHeaders } from "node:http";
import { createServer, type AddressInfo } from "node:net";
import type { Browser, Page } from "@playwright/test";
import { setNow } from "./support/clock";
import { expect, test } from "./support/fixtures";
import { owned, tapOwned } from "./support/hydration";
import * as foto from "./support/photos";
import { addMoments, showProgramme } from "./support/programma";
import {
  addGuest,
  addGuestGroup,
  addRsvpLink,
  romeDate,
  RSVP_SECRET,
  submitRsvp,
} from "./support/seed";
import { startOldSchemaProxy } from "./support/stub-supabase";

test.describe.configure({ timeout: 240_000 });

test.beforeEach(async () => {
  await foto.resetStandIn();
});

const heading = (page: Page) => page.getByRole("heading", { name: "Le foto di tutti" });
const tile = (page: Page, label: RegExp) => page.getByRole("button", { name: label });
const allTiles = (page: Page) => tile(page, /^(Foto di|Video di|La tua foto|Il tuo video)/);
const shared = async (page: Page) =>
  (await page.locator('img[src^="/foto/dati/g/"]').first().getAttribute("src"))!;

const NO_STORE = /no-store/;

type Sent = { method?: string; headers?: Record<string, string>; body?: string };

/**
 * A request from outside any browser: no cache, no cookie, and the path sent exactly as written (`fetch` would
 * drop an empty "?").
 */
function status(baseURL: string, path: string, init: Sent = {}) {
  const { hostname, port } = new URL(baseURL);
  return new Promise<{ code: number; cache: string; headers: IncomingHttpHeaders }>(
    (done, failed) => {
      const sent = request(
        { host: hostname, port, path, method: init.method ?? "GET", headers: init.headers ?? {} },
        (response) => {
          response.resume();
          response.on("end", () =>
            done({
              code: response.statusCode!,
              cache: response.headers["cache-control"] ?? "",
              headers: response.headers,
            }),
          );
        },
      );
      sent.on("error", failed);
      sent.end(init.body);
    },
  );
}

/** `POST /foto/dati/galleria` as the guest's own page sends it. */
const galleria = (page: Page, body: object) =>
  page.evaluate(async (sent) => {
    const response = await fetch("/foto/dati/galleria", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sent),
    });
    return {
      code: response.status,
      cache: response.headers.get("cache-control"),
      body: (await response.json()) as { ok: boolean; reason?: string; files?: unknown[] },
    };
  }, body);

async function uploadAs(
  browser: Browser,
  baseURL: string,
  path: string,
  name: string,
  files: ReturnType<typeof foto.picture>[],
) {
  const session = await foto.openSession(browser, baseURL);
  await foto.join(session.page, path, name);
  await foto.input(session.page).setInputFiles(files);
  await expect(foto.arrivedNote(session.page, files.length)).toBeVisible({ timeout: 60_000 });
  return session;
}

/** A phone that only looks, at the gallery. */
async function lookAt(browser: Browser, baseURL: string, path: string) {
  const session = await foto.openSession(browser, baseURL);
  await session.page.goto(path);
  await tapOwned(session.page.getByRole("button", { name: "Voglio solo guardare" }));
  await expect(heading(session.page)).toBeVisible();
  return session;
}

async function report(page: Page, label: RegExp, said: string) {
  await tile(page, label).first().click();
  await page.getByRole("button", { name: "Chiedi di toglierla", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Chiedere di toglierla?");
  await page.getByRole("button", { name: "Sì, chiedi di toglierla" }).click();
  await expect(page.getByText(said)).toBeVisible();
}

const list = (page: Page) => page.getByRole("list", { name: "File ricevuti" }).getByRole("button");

test.describe("the gallery switch", () => {
  test("off: no gallery on the page, list, video, report and shared pictures refused; the trial shows everything", async ({
    browser,
    baseURL,
  }) => {
    const w = await foto.photoWedding(0);
    await foto.connect(browser, baseURL!, w, ["b2"]);
    const path = await foto.switchOn(w);
    const token = path.split("/").pop()!;
    const anna = await uploadAs(browser, baseURL!, path, "Anna", [
      foto.picture("uno.png", 40_000, 0),
    ]);
    const [hers] = await foto.photosOf(w);

    const luca = await foto.openSession(browser, baseURL!);
    await luca.page.goto(path);
    await expect(luca.page.getByRole("heading", { name: "Prima di caricare" })).toBeVisible();
    await expect(luca.page.getByRole("button", { name: "Voglio solo guardare" })).toHaveCount(0);
    await foto.join(luca.page, path, "Luca");
    await expect(heading(luca.page)).toHaveCount(0);
    await expect(luca.page.locator("main img")).toHaveCount(0);
    await expect(luca.page.getByText("Anna")).toHaveCount(0);
    // `play` answers "none", exactly as for an id that does not exist: no address, nothing learnt
    const play = await galleria(luca.page, { op: "play", token, id: hers!.id });
    const unknown = await galleria(luca.page, { op: "play", token, id: crypto.randomUUID() });
    expect(play.body).toEqual({ ok: true, how: "none" });
    expect(unknown.body).toEqual(play.body);
    for (const op of [
      { op: "list", token, mine: false },
      { op: "report", token, id: hers!.id },
    ]) {
      const answer = await galleria(luca.page, op);
      expect(answer.body.ok, `${op.op}: ${JSON.stringify(answer.body)}`).toBe(false);
      expect(answer.cache).toMatch(NO_STORE);
      expect(JSON.stringify(answer.body)).not.toContain("/foto/dati/");
    }
    expect((await foto.photosOf(w)).map((r) => r.state)).toEqual(["ready"]);

    // an address written while the gallery was on stops answering when it is switched off
    await foto.saveFields(w, { gallery: true });
    await luca.page.reload();
    await expect(tile(luca.page, /^Foto di Anna, /)).toBeVisible();
    const address = await shared(luca.page);
    expect((await status(baseURL!, address)).code).toBe(200);
    await foto.saveFields(w, { gallery: false });
    const after = await status(baseURL!, address);
    expect(after.code).toBe(404);
    expect(after.cache).toMatch(NO_STORE);
    await luca.page.reload();
    await expect(foto.input(luca.page)).toBeEnabled();
    await expect(heading(luca.page)).toHaveCount(0);

    // the trial has the gallery while the switch is off (R2-1), apart from the real files
    const trial = await foto.trialPath(w);
    const marta = await uploadAs(browser, baseURL!, trial, "Marta", [
      foto.picture("prova.png", 30_000, 1),
    ]);
    const paolo = await lookAt(browser, baseURL!, trial);
    await expect(allTiles(paolo.page)).toHaveCount(1);
    await tile(paolo.page, /^Foto di Marta, /).click();
    const viewer = paolo.page.getByRole("dialog", { name: /^Foto di Marta/ });
    await expect(viewer).toContainText("1 di 1");
    await expect(viewer.getByRole("link", { name: "Salva" })).toBeVisible();
    await expect(viewer.getByRole("button", { name: "Elimina" })).toHaveCount(0);
    await foto.expectNoServiceName(paolo.page);
    await paolo.page.keyboard.press("Escape");
    await report(paolo.page, /^Foto di Marta, /, "Fatto: non la vede più nessuno.");
    const sofia = await lookAt(browser, baseURL!, trial);
    await expect(
      sofia.page.getByText("Ancora nessuna foto. La prima può essere tua."),
    ).toBeVisible();
    for (const s of [anna, luca, marta, paolo, sofia]) await s.context.close();
  });

  test("on: another guest sees with the first name, saves, reports; the couple puts it back; a second request only tells them", async ({
    browser,
    baseURL,
  }) => {
    const w = await foto.photoWedding(0);
    await foto.connect(browser, baseURL!, w, ["b2"]);
    const path = await foto.switchOn(w, { gallery: true });
    const anna = await uploadAs(browser, baseURL!, path, "Anna", [
      foto.picture("uno.png", 40_000, 0),
      foto.video("ballo.mp4"),
    ]);
    const luca = await uploadAs(browser, baseURL!, path, "Luca", [
      foto.picture("mia.png", 35_000, 2),
    ]);
    const violations: string[] = [];
    luca.page.on("console", (m) => {
      if (/Content Security Policy/i.test(m.text())) violations.push(m.text());
    });
    await luca.page.getByRole("button", { name: "Aggiorna" }).click();
    await expect(allTiles(luca.page)).toHaveCount(3);
    await expect(luca.page.getByText("2 foto e 1 video")).toBeVisible();
    await expect(tile(luca.page, /^La tua foto, /)).toHaveCount(1);
    await expect(tile(luca.page, /^Video di Anna, /)).toHaveCount(1);
    await foto.expectNoServiceName(luca.page);
    await luca.page.getByRole("button", { name: "Le mie" }).click();
    await expect(allTiles(luca.page)).toHaveCount(1);
    await luca.page.getByRole("button", { name: "Tutte", exact: true }).click();
    await expect(allTiles(luca.page)).toHaveCount(3);

    // Backblaze's video: nothing asked before the tap, then the signed address inside the page
    const media = () => luca.traffic.seen.filter((s) => s.includes("backblazeb2.com")).length;
    await tile(luca.page, /^Video di Anna, /).click();
    const before = media();
    await luca.page.getByRole("button", { name: /^Guarda · / }).click();
    await expect(luca.page.getByText("Non si vede su questo dispositivo.")).toBeVisible({
      timeout: 30_000,
    });
    expect(media()).toBeGreaterThan(before);
    expect(violations).toEqual([]);
    await foto.expectNoServiceName(luca.page);
    await luca.page.getByRole("button", { name: "Chiudi" }).click();

    // AC11: the report hides it for everybody at once
    await report(luca.page, /^Foto di Anna, /, "Fatto: non la vede più nessuno.");
    await expect(luca.page.getByRole("dialog")).toContainText("di 2");
    await luca.page.getByRole("button", { name: "Chiudi" }).click();
    await expect(tile(luca.page, /^Foto di Anna, /)).toHaveCount(0);
    await anna.page.reload();
    await expect(tile(anna.page, /^La tua foto, .*, solo tu$/)).toBeVisible();

    const couple = await foto.coupleSession(browser, baseURL!, w);
    const { page } = couple;
    await page.goto("/");
    await expect(page.getByText(/Hanno chiesto di togliere 1\s+foto/)).toBeVisible();
    await page.goto("/invitati/foto");
    await tapOwned(page.getByRole("button", { name: "Da decidere (1)" }));
    await expect(list(page)).toHaveCount(1);
    await list(page).first().click();
    await expect(
      page.getByText("Qualcuno ha chiesto di toglierla. Gli ospiti non la vedono."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Rimettila" }).click();
    await expect(page.getByText("Avete deciso tutto.")).toBeVisible();

    // put back: it stays, the couple is told (R2-7)
    await luca.page.reload();
    await expect(tile(luca.page, /^Foto di Anna, /)).toBeVisible();
    const paolo = await lookAt(browser, baseURL!, path);
    await report(paolo.page, /^Foto di Anna, /, "Gli sposi lo sanno e decideranno loro.");
    await paolo.context.close();
    await luca.page.reload();
    await expect(tile(luca.page, /^Foto di Anna, /)).toBeVisible();
    await page.goto("/invitati/foto?tipo=da-decidere");
    await expect(list(page)).toHaveCount(1);
    await owned(list(page).first());
    await list(page).first().click();
    await expect(
      page.getByText("L'hanno chiesto di nuovo. Gli ospiti la vedono ancora."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Va bene così" }).click();
    await expect(page.getByText("Avete deciso tutto.")).toBeVisible();

    // one's own file is deleted from the gallery, not reported
    await tile(luca.page, /^La tua foto, /).click();
    await expect(luca.page.getByRole("button", { name: /^Chiedi di/ })).toHaveCount(0);
    await luca.page.getByRole("button", { name: "Elimina", exact: true }).click();
    await luca.page.getByRole("button", { name: "Sì, elimina la foto" }).click();
    await expect(luca.page.getByText("Eliminata.")).toBeVisible();
    await expect.poll(async () => (await foto.photosOf(w)).length).toBe(2);
    for (const s of [anna, luca, couple]) await s.context.close();
  });

  test("'Prima le guardiamo noi', switched on from Options: invisible until the couple says yes", async ({
    browser,
    baseURL,
  }) => {
    const w = await foto.photoWedding(0);
    await foto.connect(browser, baseURL!, w, ["b2"]);
    const path = await foto.switchOn(w);
    const couple = await foto.coupleSession(browser, baseURL!, w);
    const { page } = couple;
    await page.goto("/altro/foto-ospiti");
    const card = page.locator("section[aria-labelledby=chi]");
    const gallery = card.getByRole("switch", { name: "Gli ospiti vedono le foto di tutti" });
    const first = card.getByRole("switch", { name: "Prima le guardiamo noi" });
    await expect(gallery).not.toBeChecked();
    await owned(gallery);
    await gallery.click();
    await expect(gallery).toBeChecked();
    await expect(first).toBeEnabled();
    await first.click();
    await expect(first).toBeChecked();
    await expect(card.getByTestId("traffic")).toHaveText(/di 8 GB$/);
    const months = card.getByRole("button", { name: /^3 mesi/ });
    await months.click();
    await expect(months).toHaveAttribute("aria-pressed", "true");

    const anna = await uploadAs(browser, baseURL!, path, "Anna", [
      foto.picture("uno.png", 40_000, 0),
    ]);
    const luca = await lookAt(browser, baseURL!, path);
    await expect(
      luca.page.getByText("Ancora nessuna foto. La prima può essere tua."),
    ).toBeVisible();
    await expect(luca.page.locator("main img")).toHaveCount(0);
    await anna.page.getByRole("button", { name: "Aggiorna" }).click();
    await tile(anna.page, /^La tua foto, .*, in attesa$/).click();
    await expect(anna.page.getByRole("dialog")).toContainText(
      "Gli altri la vedranno dopo il sì degli sposi.",
    );
    // the waiting file has a private address, never the shared one
    await expect(anna.page.locator('img[src^="/foto/dati/g/"]')).toHaveCount(0);

    await page.goto("/");
    await expect(page.getByText(/1\s+foto aspetta il vostro sì/)).toBeVisible();
    await page.goto("/invitati/foto?tipo=da-decidere");
    await owned(list(page).first());
    await list(page).first().click();
    await expect(page.getByText("Aspetta il vostro sì.")).toBeVisible();
    await page.getByRole("button", { name: "Mostra", exact: true }).click();
    await expect(page.getByText("Avete deciso tutto.")).toBeVisible();
    await luca.page.getByRole("button", { name: "Aggiorna" }).click();
    await expect(tile(luca.page, /^Foto di Anna, /)).toBeVisible();

    // R2-8: switching it off does not show what is waiting
    await anna.page.keyboard.press("Escape");
    await foto.input(anna.page).setInputFiles([foto.picture("due.png", 41_000, 1)]);
    await expect
      .poll(async () => (await foto.photosOf(w)).map((r) => r.state).sort(), { timeout: 45_000 })
      .toEqual(["hidden", "ready"]);
    await foto.saveFields(w, { review_first: false });
    await luca.page.getByRole("button", { name: "Aggiorna" }).click();
    await expect(allTiles(luca.page)).toHaveCount(1);
    for (const s of [anna, luca, couple]) await s.context.close();
  });

  test("the couple hides, shows, blocks and deletes: gone for the guests, and so is the address", async ({
    browser,
    baseURL,
  }) => {
    const w = await foto.photoWedding(0);
    await foto.connect(browser, baseURL!, w, ["b2"]);
    const path = await foto.switchOn(w, { gallery: true });
    const anna = await uploadAs(browser, baseURL!, path, "Anna", [
      foto.picture("uno.png", 40_000, 0),
    ]);
    const luca = await lookAt(browser, baseURL!, path);
    await expect(allTiles(luca.page)).toHaveCount(1);
    const address = await shared(luca.page);
    const refresh = () => luca.page.getByRole("button", { name: "Aggiorna" }).click();

    const couple = await foto.coupleSession(browser, baseURL!, w);
    const { page } = couple;
    await page.goto("/invitati/foto");
    await owned(list(page).first());
    await list(page).first().click();
    await page.getByRole("button", { name: "Nascondi", exact: true }).click();
    await expect(page.getByText("Nascosta agli ospiti.").first()).toBeVisible();
    await refresh();
    await expect(allTiles(luca.page)).toHaveCount(0);
    expect((await status(baseURL!, address)).code).toBe(404);
    await anna.page.reload();
    await expect(tile(anna.page, /^La tua foto, .*, solo tu$/)).toBeVisible();
    await page.getByRole("button", { name: "Mostra", exact: true }).click();
    await expect(page.getByText("Fatto: gli ospiti possono vedere di nuovo.")).toBeVisible();
    await refresh();
    await expect(allTiles(luca.page)).toHaveCount(1);

    await page.getByRole("button", { name: "Blocca Anna", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Blocca Anna" }).click();
    await expect(page.getByText("Anna è bloccato: da quel telefono")).toBeVisible();
    await refresh();
    await expect(allTiles(luca.page)).toHaveCount(0);
    expect((await status(baseURL!, address)).code).toBe(404);
    await page.getByRole("button", { name: "Sblocca Anna" }).click();
    await expect(page.getByRole("button", { name: "Blocca Anna", exact: true })).toBeVisible();
    await refresh();
    await expect(allTiles(luca.page)).toHaveCount(1);

    await page
      .getByRole("button", { name: "Elimina", exact: true })
      .filter({ visible: true })
      .click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("Eliminare questa foto?");
    await expect(confirm).toContainText("Non si può annullare.");
    await confirm.getByRole("button", { name: "Elimina la foto" }).click();
    await expect.poll(async () => (await foto.photosOf(w)).length, { timeout: 30_000 }).toBe(0);
    await refresh();
    await expect(allTiles(luca.page)).toHaveCount(0);
    expect((await status(baseURL!, address)).code).toBe(404);
    for (const s of [anna, luca, couple]) await s.context.close();
  });
});

test.describe("videos on Drive, and the headers of the shared addresses", () => {
  test("pieces joined byte for byte; only the address as written is answered and cached, every refusal no-store", async ({
    browser,
    baseURL,
  }) => {
    const w = await foto.photoWedding(0);
    await foto.connect(browser, baseURL!, w, ["drive"]);
    const path = await foto.switchOn(w, { gallery: true });
    const token = path.split("/").pop()!;
    const film = foto.video("ballo.mp4", 5_000_000);
    const anna = await uploadAs(browser, baseURL!, path, "Anna", [
      foto.picture("uno.png", 40_000, 0),
      film,
    ]);
    const luca = await foto.openSession(browser, baseURL!);
    await luca.context.addInitScript(() => {
      const made: Blob[] = [];
      (window as unknown as { made: Blob[] }).made = made;
      const create = URL.createObjectURL.bind(URL);
      URL.createObjectURL = (object: Blob | MediaSource) => {
        if (object instanceof Blob) made.push(object);
        return create(object);
      };
    });
    const answers: { url: string; cache: string; code: number }[] = [];
    luca.page.on("response", (r) => {
      if (r.url().includes("/foto/dati/"))
        answers.push({ url: r.url(), cache: r.headers()["cache-control"] ?? "", code: r.status() });
    });
    await luca.page.goto(path);
    await tapOwned(luca.page.getByRole("button", { name: "Voglio solo guardare" }));
    await expect(allTiles(luca.page)).toHaveCount(2);

    // Drive's videos are off: a still picture, nothing to press (AC10)
    await tile(luca.page, /^Video di Anna, /).click();
    await expect(
      luca.page.getByText("Questo video per ora non si può guardare qui."),
    ).toBeVisible();
    await expect(luca.page.getByRole("button", { name: /^Guarda · / })).toHaveCount(0);
    await luca.page.keyboard.press("Escape");

    await foto.saveFields(w, { drive_videos: true });
    await luca.page.reload();
    await tapOwned(luca.page.getByRole("button", { name: "Voglio solo guardare" }));
    await tile(luca.page, /^Video di Anna, /).click();
    expect(answers.filter((a) => a.url.includes("/foto/dati/v/"))).toEqual([]);
    await luca.page.getByRole("button", { name: /^Guarda · 5\sMB$/ }).click();
    const joined = () =>
      luca.page.evaluate(async () => {
        const video = (window as unknown as { made: Blob[] }).made.find((b) => b.size > 1_000_000);
        if (!video) return null;
        const hash = await crypto.subtle.digest("SHA-256", await video.arrayBuffer());
        return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
      });
    await expect
      .poll(joined, { timeout: 30_000 })
      .toBe(createHash("sha256").update(film.buffer).digest("hex"));
    const pieces = answers.filter((a) => a.url.includes("/foto/dati/v/"));
    expect(pieces.map((p) => p.code)).toEqual([200, 200]);
    await foto.expectNoServiceName(luca.page);

    // ---- headers on the production build
    const picture = (await shared(luca.page).catch(() => null))!;
    const piece = new URL(pieces.find((p) => p.url.endsWith("/0"))!.url).pathname;
    expect(picture).toMatch(/^\/foto\/dati\/g\/ps~[0-9a-f-]{36}~\d+~[\w-]{43}\.jpg$/);
    expect(piece).toMatch(/^\/foto\/dati\/v\/pv~[0-9a-f-]{36}~\d+~[\w-]{43}\/0$/);

    for (const good of [picture, piece]) {
      const { code, cache, headers } = await status(baseURL!, good);
      expect(code, good).toBe(200);
      const seconds = /^public, max-age=(\d+), s-maxage=\1$/.exec(cache)?.[1];
      expect(Number(seconds), cache).toBeGreaterThan(0);
      expect(Number(seconds), cache).toBeLessThanOrEqual(26 * 3600);
      // never more than the address itself lives
      const end = Number(good.split("~")[2]);
      expect(Number(seconds)).toBeLessThanOrEqual(end - Math.floor(Date.now() / 1000) + 1);
      expect(headers["set-cookie"]).toBeUndefined();
      expect(headers["x-robots-tag"]).toContain("noindex");
      expect(headers["referrer-policy"]).toBe("no-referrer");
      expect(headers["x-content-type-options"]).toBe("nosniff");
    }

    const tomorrowPlus = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const flip = (s: string) => (s.endsWith("A") ? "B" : "A");
    const cases: [string, string, Sent?][] = [];
    for (const [name, good] of [
      ["picture", picture],
      ["piece", piece],
    ] as const) {
      const signature = good.replace(/(\.jpg|\/0)$/, "");
      const tail = good.slice(signature.length);
      cases.push(
        [`${name} ?x=1`, `${good}?x=1`],
        [`${name} %7E`, good.replace("~", "%7E")],
        [`${name} letter written as %xx`, good.replace("/p", "/%70")],
        [`${name} HEAD`, good, { method: "HEAD" }],
        [`${name} Range`, good, { headers: { range: "bytes=0-10" } }],
        [`${name} Authorization`, good, { headers: { authorization: "Bearer x" } }],
        [
          `${name} wrong signature`,
          `${signature.slice(0, -5)}${flip(signature.slice(0, -4))}${signature.slice(-4)}${tail}`,
        ],
        [`${name} expired`, good, { headers: { cookie: `r2y-test-now=${tomorrowPlus}` } }],
        [
          `${name} later end, same signature`,
          good.replace(/~(\d+)~/, (_, e) => `~${Number(e) + 86400}~`),
        ],
      );
    }
    const ticket = picture.slice("/foto/dati/g/".length, -".jpg".length);
    const pv = piece.slice("/foto/dati/v/".length, -"/0".length);
    cases.push(
      ["piece ticket on the picture route", `/foto/dati/g/${pv}.jpg`],
      ["picture ticket on the piece route", `/foto/dati/v/${ticket}/0`],
      ["shared ticket on the private route", `/foto/dati/m/${ticket}.jpg`],
      ["original with a shared ticket", `/foto/dati/o/${ticket}`],
      ["other extension", `/foto/dati/g/${ticket}.png`],
      ["piece 00", piece.replace(/0$/, "00")],
      ["piece out of range", piece.replace(/0$/, "99")],
      ["piece -1", piece.replace(/0$/, "-1")],
    );
    const wrong: string[] = [];
    for (const [name, address, init] of cases) {
      const { code, cache } = await status(baseURL!, address, init ?? {});
      if (code < 400 || code >= 500 || !NO_STORE.test(cache) || /public|s-maxage/.test(cache))
        wrong.push(`${name}: ${code} "${cache}"`);
    }
    expect(wrong).toEqual([]);
    // an empty query is dropped by Next before the route sees it: the same request as far as the app knows (QA2-2)
    for (const good of [picture, piece]) {
      expect((await status(baseURL!, `${good}?`)).code).toBe(200);
    }
    const otherSite = await status(baseURL!, picture, {
      headers: { "sec-fetch-site": "cross-site" },
    });
    expect([otherSite.code, NO_STORE.test(otherSite.cache)]).toEqual([403, true]);
    // none of the refused ones was counted: the good address still answers; then 8 a day, then 429
    const codes: number[] = [];
    let last = "";
    for (let i = 0; i < 9 && codes.at(-1) !== 429; i++) {
      const answer = await status(baseURL!, picture);
      codes.push(answer.code);
      last = answer.cache;
    }
    expect(codes.at(-1)).toBe(429);
    expect(codes.filter((c) => c === 200).length).toBeGreaterThanOrEqual(3);
    expect(last).toMatch(NO_STORE);

    // the private preview, the page and the list are never in a shared cache
    const listed = await galleria(luca.page, { op: "list", token, mine: false });
    expect(listed.body.ok).toBe(true);
    expect(listed.cache).toMatch(NO_STORE);
    const document = await status(baseURL!, path);
    expect(document.cache).toMatch(NO_STORE);
    expect(document.headers["content-security-policy"]).toContain(
      "media-src 'self' blob: https://*.backblazeb2.com",
    );
    const foreign = await status(baseURL!, "/foto/dati/galleria", {
      method: "POST",
      headers: { origin: "https://altrove.example.test", "content-type": "application/json" },
      body: JSON.stringify({ op: "list", token, mine: false }),
    });
    expect([foreign.code, NO_STORE.test(foreign.cache)]).toEqual([403, true]);

    // a file hidden: the piece is gone too
    await w.wedding.founderClient.rpc(
      "photos_hide" as never,
      {
        p_ids: (await foto.photosOf(w)).map((r) => r.id),
      } as never,
    );
    for (const address of [picture, piece]) {
      const { code, cache } = await status(baseURL!, address);
      expect(code, address).toBe(404);
      expect(cache).toMatch(NO_STORE);
    }
    await anna.context.close();
    await luca.context.close();
  });
});

/** A family with a personal link; `yes` answers yes, the others no. */
async function family(w: Awaited<ReturnType<typeof foto.photoWedding>>) {
  const groupId = await addGuestGroup(w, "Famiglia Esempio");
  const person = (firstName: string) =>
    addGuest(w, { firstName, lastName: "Esempio", groupId, side: "A" });
  const ids = {
    marta: await person("Marta"),
    paolo: await person("Paolo"),
    sofia: await person("Sofia"),
  };
  const link = await addRsvpLink(w, { groupId });
  return { ids, link, photos: `/foto/${link.token}` };
}

test.describe("the personal link", () => {
  test("card after a yes, Chi sei?, upload and change person; no card without a yes or with the feature off; then the permanent deletion", async ({
    browser,
    baseURL,
  }) => {
    // far ahead: the answers are still open; the guests' clock then moves to the day
    const w = await foto.photoWedding(200);
    await foto.connect(browser, baseURL!, w, ["b2"]);
    const qr = await foto.switchOn(w, { gallery: true });
    const f = await family(w);
    await addMoments(w, [{ starts: "11:00", title: "Cerimonia" }]);
    await showProgramme(w);

    const phone = await foto.openSession(browser, baseURL!);
    const { page } = phone;
    const card = page.locator("#foto-video");
    // no answer yet: no card, and the photo address of the link is closed
    await page.goto(f.link.path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(card).toHaveCount(0);
    expect((await status(baseURL!, f.photos)).code).toBe(404);

    await submitRsvp(f.link, [
      { id: f.ids.marta, status: "yes" },
      { id: f.ids.paolo, status: "yes" },
      { id: f.ids.sofia, status: "no" },
    ]);
    await page.goto(f.link.path);
    await expect(card).toContainText(/Potrai caricare (dal|dall')/);
    await expect(card.getByRole("link")).toHaveCount(0);
    await expect(
      page
        .getByRole("navigation", { name: "In questa pagina" })
        .getByRole("link", { name: "Foto" }),
    ).toBeVisible(); // the way to the card

    await setNow(phone.context, baseURL!, `${romeDate(200)}T12:00:00Z`);
    await foto.saveFields(w, { enabled: false });
    await page.goto(f.link.path);
    await expect(page.getByTestId("programme").filter({ visible: true })).toBeVisible();
    await expect(card).toHaveCount(0);
    await expect(page.locator('a[href="#foto-video"]')).toHaveCount(0);
    const programmeOff = await page.getByTestId("programme").filter({ visible: true }).innerText();
    expect((await page.goto(f.photos))!.status()).toBe(404);
    await foto.saveFields(w, { enabled: true });
    await page.goto(f.link.path);
    await expect(card).toContainText("Carica e guarda le foto della giornata.");
    expect(await page.getByTestId("programme").filter({ visible: true }).innerText()).toBe(
      programmeOff,
    );
    await expect(
      page
        .getByRole("navigation", { name: "In questa pagina" })
        .getByRole("link", { name: "Foto" }),
    ).toBeVisible();

    await card.getByRole("link", { name: "Apri foto e video" }).click();
    await expect(page).toHaveURL(new RegExp(`${f.photos}$`));
    await expect(page.getByRole("heading", { name: "Chi sei?" })).toBeVisible();
    await expect(page.getByRole("radio")).toHaveCount(2);
    await expect(page.getByRole("radio", { name: "Sofia" })).toHaveCount(0);
    await expect(page.locator("#nome-ospite")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Prima dicci chi sei" })).toBeDisabled();
    await owned(page.getByRole("radio", { name: "Marta" }));
    await page.getByText("Marta", { exact: true }).click();
    await page.getByRole("button", { name: "Ho capito, continua" }).click();
    await expect(foto.input(page)).toBeEnabled();
    await foto.input(page).setInputFiles([foto.picture("marta.png", 40_000, 0)]);
    await expect(foto.arrivedNote(page, 1)).toBeVisible({ timeout: 45_000 });

    // the phone remembers, then "Cambia persona"
    await page.reload();
    await expect(page.getByRole("heading", { name: "Chi sei?" })).toHaveCount(0);
    await expect(foto.input(page)).toBeEnabled();
    await tapOwned(page.getByRole("button", { name: "Informazioni e nome" }));
    await expect(page.getByRole("dialog")).toContainText("Carichi come Marta");
    await expect(page.locator("#nome-ospite")).toHaveCount(0);
    await page.getByRole("button", { name: "Cambia persona" }).click();
    await expect(page.getByRole("heading", { name: "Chi sei?" })).toBeVisible();
    await page.getByText("Paolo", { exact: true }).click();
    await page.getByRole("button", { name: "Ho capito, continua" }).click();
    await expect(foto.input(page)).toBeEnabled();
    await foto.input(page).setInputFiles([foto.picture("paolo.png", 41_000, 1)]);
    await expect
      .poll(async () => (await foto.photosOf(w)).map((r) => r.state), { timeout: 45_000 })
      .toEqual(["ready", "ready"]);

    const uploaders = await w.wedding.founderClient
      .from("photo_uploaders")
      .select("guest_id, name")
      .eq("wedding_id", w.weddingId);
    expect(uploaders.data?.map((u) => u.guest_id).sort()).toEqual(
      [f.ids.marta, f.ids.paolo].sort(),
    );
    expect(uploaders.data?.map((u) => u.name)).toEqual([null, null]);

    // from the QR: first names, never the surname
    const other = await foto.openSession(browser, baseURL!);
    await setNow(other.context, baseURL!, `${romeDate(200)}T12:30:00Z`);
    await other.page.goto(qr);
    await tapOwned(other.page.getByRole("button", { name: "Voglio solo guardare" }));
    await expect(tile(other.page, /^Foto di Marta, /)).toBeVisible();
    await expect(tile(other.page, /^Foto di Paolo, /)).toBeVisible();
    await expect(other.page.locator("body")).not.toContainText("Esempio");

    // BR7: the yes changes to no: no card, the link does not offer them, the files stay
    await submitRsvp(f.link, [{ id: f.ids.paolo, status: "no" }]);
    // this phone had chosen Paolo: it is asked again, and only Marta is left
    await page.goto(f.photos);
    await expect(page.getByRole("heading", { name: "Ciao Marta" })).toBeVisible();
    await expect(page.locator("body")).not.toContainText("Paolo");
    await other.page.getByRole("button", { name: "Aggiorna" }).click();
    await expect(allTiles(other.page)).toHaveCount(2);

    // BR8: in the bin the name stays; deleted for good, from the app, it goes
    const binned = await w.wedding.founderClient
      .from("guests")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", f.ids.marta);
    expect(binned.error).toBeNull();
    await other.page.getByRole("button", { name: "Aggiorna" }).click();
    await expect(tile(other.page, /^Foto di Marta, /)).toBeVisible();
    const couple = await foto.coupleSession(browser, baseURL!, w, foto.PHONE);
    await couple.page.goto("/invitati");
    await tapOwned(couple.page.getByRole("button", { name: "Altro", exact: true }));
    await couple.page
      .getByRole("dialog")
      .getByRole("button", { name: /^Eliminati di recente/ })
      .click();
    await couple.page
      .getByRole("button", { name: "Elimina definitivamente Marta Esempio" })
      .click();
    const confirm = couple.page.getByRole("alertdialog");
    await expect(confirm).toContainText("Non si può annullare.");
    await expect(confirm).toContainText("La sua foto (o video) resta, senza il nome.");
    await confirm.getByRole("button", { name: "Elimina definitivamente" }).click();
    await expect(confirm).toHaveCount(0);
    await expect
      .poll(async () => {
        const row = await w.wedding.founderClient.from("guests").select("id").eq("id", f.ids.marta);
        return row.data?.length;
      })
      .toBe(0);
    await other.page.getByRole("button", { name: "Aggiorna" }).click();
    await expect(tile(other.page, /^Foto di Un ospite, /)).toBeVisible();
    await expect(tile(other.page, /^Foto di Marta, /)).toHaveCount(0);
    for (const s of [phone, other, couple]) await s.context.close();
  });
});

test.describe("a database without the two 20270101 objects (release 1's schema)", () => {
  /** Two free ports of its own: in the full run every fixed one belongs to a server of the config. */
  const freePort = () =>
    new Promise<number>((resolve, reject) => {
      const probe = createServer().once("error", reject);
      probe.listen(0, "127.0.0.1", () => {
        const { port } = probe.address() as AddressInfo;
        probe.close(() => resolve(port));
      });
    });
  let server: ChildProcess | undefined;

  test.afterEach(() => {
    if (server?.pid) process.kill(-server.pid, "SIGTERM");
    server = undefined;
  });

  test("guest page, couple's pages, Home, Options and the personal page are those of release 1", async ({
    browser,
  }) => {
    const appPort = await freePort();
    const app = `http://127.0.0.1:${appPort}`;
    const w = await foto.photoWedding(0);
    // the switch is on in the real database: the old schema must not show it anyway
    let path = "";
    const proxy = await startOldSchemaProxy(process.env["NEXT_PUBLIC_SUPABASE_URL"]!, {
      port: await freePort(),
      rsvp: false,
      photosFirstRelease: true,
    });
    const log = openSync(process.env["E2E_OLD_SCHEMA_LOG"] ?? "/dev/null", "w");
    try {
      server = spawn("npx", ["next", "start", "-H", "127.0.0.1", "-p", String(appPort)], {
        detached: true,
        stdio: ["ignore", log, log],
        env: {
          ...process.env,
          E2E_CLOCK: "1",
          NEXT_PUBLIC_SITE_URL: app,
          RSVP_LINK_SECRET: RSVP_SECRET,
          NEXT_PUBLIC_SUPABASE_URL: proxy.url,
          NODE_OPTIONS: `--require ${process.cwd()}/e2e/support/photo-divert.cjs`,
        },
      });
      await expect
        .poll(
          () =>
            fetch(`${app}/servizio`).then(
              (r) => r.status,
              () => 0,
            ),
          { timeout: 60_000 },
        )
        .toBe(200);
      // connected from this app: the storage allows uploads only from the address it was connected from
      await foto.connect(browser, app, w, ["b2"]);
      path = await foto.switchOn(w, { gallery: true });

      const guest = await uploadAs(browser, app, path, "Anna", [
        foto.picture("uno.png", 40_000, 0),
      ]);
      await guest.page.reload();
      await expect(foto.ownTiles(guest.page)).toHaveCount(1);
      await expect(heading(guest.page)).toHaveCount(0);
      await expect(guest.page.getByRole("button", { name: "Voglio solo guardare" })).toHaveCount(0);

      const couple = await foto.coupleSession(browser, app, w);
      const { page } = couple;
      await page.goto("/invitati/foto");
      await expect(list(page)).toHaveCount(1);
      await owned(list(page).first());
      await list(page).first().click();
      await expect(
        page.getByRole("link", { name: "Scarica", exact: true }).filter({ visible: true }),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: /^Da decidere/ })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Nascondi", exact: true })).toHaveCount(0);
      await page.getByRole("button", { name: "Seleziona" }).click();
      await expect(
        page.getByRole("button", { name: "Elimina", exact: true }).filter({ visible: true }),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Mostra", exact: true })).toHaveCount(0);
      await page.goto("/altro/foto-ospiti");
      await expect(page.getByRole("heading", { name: "Raccolta accesa" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Chi le vede" })).toHaveCount(0);
      await page.goto("/");
      await expect(page.getByRole("region", { name: "Foto degli ospiti" })).toContainText("1 foto");

      const f = await family(w);
      await submitRsvp(f.link, [{ id: f.ids.marta, status: "yes" }]);
      const personal = await guest.page.goto(f.link.path);
      expect(personal!.status()).toBe(200);
      await expect(guest.page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(guest.page.locator("#foto-video")).toHaveCount(0);
      // a shared address cannot be counted: refused, and never cached
      const gone = await status(app, "/foto/dati/g/x.jpg");
      expect([gone.code, NO_STORE.test(gone.cache)]).toEqual([404, true]);
      expect(proxy.refused(), "the old schema was really asked").toBeGreaterThan(0);
      await guest.context.close();
      await couple.context.close();
    } finally {
      await proxy.close();
    }
  });
});
