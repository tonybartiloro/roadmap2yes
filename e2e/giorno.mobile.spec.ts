/**
 * The page of the wedding day (FEAT-2026-039), with the network really cut (`support/line.ts`). Invented data only.
 *
 *  - without the switch no service worker; with it the page and "/" open without network, also on a weak one
 *  - nothing private in the page or in the copy; call, search, tables
 *  - "Esci", a session that ended and the empty service worker wipe it; a guest's page is untouched
 */
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";
import { loginAs, signOut } from "./support/auth";
import { axeFindings, describeFindings } from "./support/axe";
import { expect, test, uniqueIp } from "./support/fixtures";
import { onThePhone, PRIVATE, seedGiorno } from "./support/giorno";
import { openLine, type Line } from "./support/line";
import { sayYes } from "./support/programma";
import { addGuest, addRsvpLink, romeDate, type SeededWedding } from "./support/seed";

test.describe.configure({ timeout: 120_000 });
/** The runbook published the empty worker under the real name: there is no copy to test. */
const WITHDRAWN =
  readFileSync("public/sw.js", "utf8") === readFileSync("docs/technical/sw-vuoto.js", "utf8");
test.skip(WITHDRAWN, "the service worker has been withdrawn (runbook)");

let line: Line;
let wedding: SeededWedding;

test.beforeEach(async ({ page, baseURL }) => {
  line = await openLine(baseURL!);
  wedding = (await seedGiorno()).w;
});

test.afterEach(async () => {
  await line.close();
});

async function enter(page: Page) {
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": uniqueIp() });
  await page.goto(`${line.url}/accesso`);
  await page.locator("#login-email").fill(wedding.wedding.founder.email);
  await page.getByLabel("Il tuo codice d'accesso").fill(wedding.wedding.founder.code);
  await page.getByRole("button", { name: "Entra" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/accesso"), { timeout: 20_000 });
}

/** `switchCopyOn` with addresses of the line. */
async function on(page: Page) {
  await page.goto(`${line.url}/altro/giorno`);
  const toggle = page.getByRole("switch", { name: "Tieni una copia per quando non c'è rete" });
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(page.getByText(/^Salvata oggi alle \d\d\.\d\d$/)).toBeVisible({ timeout: 30_000 });
}

const heading = (page: Page) => page.getByRole("heading", { level: 1, name: "Jolanda & Tito" });

test("without the switch: no service worker, and the page asks nothing else of the network", async ({
  page,
}) => {
  await enter(page);
  // the app page just left is still asking for its own files
  await page.goto("about:blank");
  const others: string[] = [];
  page.on("request", (request) => {
    if (!request.url().endsWith("/giorno") && !request.url().startsWith("data:")) {
      others.push(new URL(request.url()).pathname);
    }
  });
  const response = await page.goto(`${line.url}/giorno`);
  expect(response!.headers()["x-r2y-giorno"]).toBe("ok");
  await expect(heading(page)).toBeVisible();
  expect(others.filter((p) => !["/manifest.webmanifest", "/favicon.ico"].includes(p))).toEqual([]);
  expect((await onThePhone(page)).workers).toBe(0);
});

test("the copy opens without network from the icon and from its address, with nothing private", async ({
  page,
}) => {
  await enter(page);
  await on(page);
  const phone = await onThePhone(page);
  expect(phone.workers).toBe(1);
  for (const secret of Object.values(PRIVATE)) expect(phone.kept).not.toContain(String(secret));
  expect(phone.kept).not.toContain("9.876,54");

  line.cut();
  await page.goto(`${line.url}/`);
  await expect(page).toHaveURL(`${line.url}/giorno`);
  await expect(heading(page)).toBeVisible();
  await expect(page.getByText("Villa dei Cipressi, Fiesole")).toBeVisible();
  await expect(page.locator("#eta")).toHaveText(/^Dati delle \d\d\.\d\d, /);
  await expect(page.getByRole("link", { name: "Chiama Petali di Campo" })).toHaveAttribute(
    "href",
    "tel:3330000001",
  );
  await page.getByRole("searchbox", { name: "Cerca una persona" }).fill("zia pina");
  await expect(page.locator("#trovati li")).toHaveText("Zia PinaTavolo 3, posto 1");
  await page.getByRole("searchbox").fill("lukasz");
  await expect(page.locator("#quanti")).toHaveText("Nessuno con questo nome");
  await page.getByRole("searchbox").fill("łukasz");
  await expect(page.locator("#trovati li")).toHaveCount(1);
  await page.getByRole("searchbox").fill("rinuncia");
  await expect(page.locator("#quanti")).toHaveText("Nessuno con questo nome");
  await page.getByRole("searchbox").fill("");
  await page.getByText("Tavolo 2", { exact: true }).click();
  await expect(page.locator("#elenco").getByText("Carlo Esempio")).toBeVisible();

  // "Aggiorna" without network keeps what is there
  await page.reload();
  await expect(heading(page)).toBeVisible();

  // signed out of the network too, any other page stays the browser's own business
  await expect(page.goto(`${line.url}/invitati`)).rejects.toThrow();
});

test("a very weak network: the copy within a few seconds", async ({ page }) => {
  await enter(page);
  await on(page);
  line.stall();
  const from = Date.now();
  await page.goto(`${line.url}/giorno`);
  await expect(heading(page)).toBeVisible();
  const waited = Date.now() - from;
  expect(waited).toBeGreaterThan(2_500);
  expect(waited).toBeLessThan(6_000);
});

test("Esci wipes the copy and the service worker", async ({ page }) => {
  await enter(page);
  await on(page);
  await page.goto(`${line.url}/altro`);
  await signOut(page);
  await expect.poll(async () => (await onThePhone(page)).caches).toEqual([]);
  await expect.poll(async () => (await onThePhone(page)).workers).toBe(0);
  line.cut();
  await expect(page.goto(`${line.url}/giorno`)).rejects.toThrow();
});

test("a session that ended goes through /accesso, which wipes", async ({ page }) => {
  await enter(page);
  await on(page);
  await page.context().clearCookies();
  await page.goto(`${line.url}/giorno`);
  await expect(page).toHaveURL(/\/accesso$/);
  await expect.poll(async () => (await onThePhone(page)).caches).toEqual([]);
  await expect.poll(async () => (await onThePhone(page)).workers).toBe(0);
});

test("the empty service worker wipes the copy and removes itself", async ({ page }) => {
  await enter(page);
  await on(page);
  const empty = await readFile(path.join(process.cwd(), "docs/technical/sw-vuoto.js"), "utf8");
  line.swap("/sw.js", empty);
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());
  await expect.poll(async () => (await onThePhone(page)).workers, { timeout: 30_000 }).toBe(0);
  expect((await onThePhone(page)).caches).toEqual([]);
});

test("with the service worker on, a guest answers as before", async ({ page }) => {
  await enter(page);
  await on(page);
  const guestId = await addGuest(wedding, { firstName: "Paolo", lastName: "Esempio" });
  const link = await addRsvpLink(wedding, { guestId });
  await page.goto(`${line.url}${link.path}`);
  await sayYes(page, [guestId]);
});

test("axe on the page of the day and on its preparation, light and dark", async ({ page }) => {
  await loginAs(page, wedding.wedding.founder, uniqueIp());
  for (const address of ["/giorno", "/altro/giorno"]) {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.goto(address);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      if (address === "/giorno") await page.getByText("Tavolo 2", { exact: true }).click();
      const findings = await axeFindings(page);
      expect(findings, `${address} ${scheme}\n${describeFindings(findings)}`).toEqual([]);
    }
  }
});

test("320 px: nothing sticks out, the three buttons of the bottom on one line", async ({
  page,
}) => {
  await loginAs(page, wedding.wedding.founder, uniqueIp());
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/giorno");
  await page.getByText("Tavolo 2", { exact: true }).click();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  const boxes = await page
    .locator(".dock a")
    .evaluateAll((links) => links.map((a) => [a.getBoundingClientRect().top, a.clientHeight]));
  expect(new Set(boxes.map((b) => b[0])).size).toBe(1);
  expect(Math.max(...boxes.map((b) => b[1]!))).toBeLessThanOrEqual(56);
  const call = await page.getByRole("link", { name: "Chiama Petali di Campo" }).boundingBox();
  expect(call!.height).toBeGreaterThanOrEqual(56);
});

test("its own two faces, the logo, what matters now first, three equal thirds", async ({
  page,
}) => {
  await enter(page);
  await on(page);
  const look = async (state: string) => {
    await expect(heading(page)).toBeVisible();
    const faces = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family);
    });
    expect(
      faces.map((f) => f.replaceAll('"', "")),
      state,
    ).toEqual(expect.arrayContaining(["R2Y Body", "R2Y Heading"]));
    // tabular digits really are of one width in this face; measured large, because Linux rounds each letter to
    // the pixel (at 17 px the "1" came out 10 px and the "0" 11)
    const widths = await page.evaluate(() =>
      [..."0123456789"].map((digit) => {
        const span = document.body.appendChild(document.createElement("span"));
        span.style.cssText = "position:absolute;font-size:1000px;white-space:nowrap";
        span.textContent = digit;
        const width = span.getBoundingClientRect().width;
        span.remove();
        return width;
      }),
    );
    expect(Math.max(...widths) - Math.min(...widths), `${state}: ${widths.join(" ")}`).toBeLessThan(
      5,
    );
    await expect(page.getByRole("link", { name: "roadmap2yes, home" })).toBeVisible();
    const top = async (selector: string) => (await page.locator(selector).boundingBox())!.y;
    expect(await top(".card.now"), state).toBeLessThan(await top(".buttons"));
    const thirds = await page
      .locator(".dock a")
      .evaluateAll((links) => links.map((a) => Math.round(a.getBoundingClientRect().width)));
    expect(Math.max(...thirds) - Math.min(...thirds), state).toBeLessThanOrEqual(1);
  };
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      line.restore();
      await page.goto(`${line.url}/giorno`);
      await look(`${width} ${scheme}`);
      line.cut();
      await page.reload();
      await look(`${width} ${scheme} offline`);
    }
  }
});

test('"Torna all\'app" reaches the app on a slow network on the day, and never loops', async ({
  page,
}) => {
  wedding = (await seedGiorno({ date: romeDate(0) })).w;
  await enter(page);
  await on(page);
  await page.goto(`${line.url}/giorno`);
  line.slow(6_000);
  await page.getByRole("link", { name: "Torna all'app" }).click();
  await expect(page).toHaveURL(`${line.url}/?app=1`, { timeout: 20_000 });
  await expect(page.getByRole("navigation", { name: "Principale" })).toBeVisible();
  // from outside (the icon) the same network gives the kept page
  await page.goto("about:blank");
  await page.goto(`${line.url}/`);
  await expect(page).toHaveURL(`${line.url}/giorno`);
  // without network the wish for the app is said, with a way back that stays
  line.cut();
  await page.goto(`${line.url}/?app=1`);
  await page.getByRole("link", { name: "Pagina del giorno" }).click();
  await expect(heading(page)).toBeVisible();
});

test("without the copy, coming back after a while without network keeps the page", async ({
  page,
}) => {
  await page.clock.install();
  await enter(page);
  await page.goto(`${line.url}/giorno`);
  line.cut();
  const back = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.clock.fastForward(11 * 60_000);
  await back();
  await page.clock.runFor(6_000);
  await expect(heading(page)).toBeVisible();
  line.restore();
  const reloaded = page.waitForEvent("load");
  await back();
  await reloaded;
  await expect(heading(page)).toBeVisible();
});
