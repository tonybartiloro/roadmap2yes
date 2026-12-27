/**
 * The gentle movements (FEAT-2026-039): they never lose a tap, never stay half way, do not move with
 * reduced motion, and a new "sì" is celebrated once. Phone and computer.
 */
import type { Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { expect, test, uniqueIp } from "./support/fixtures";
import {
  addGuest,
  addGuestGroup,
  addRsvpLink,
  addTask,
  romeDate,
  seedWedding,
} from "./support/seed";

test.describe.configure({ timeout: 90_000 });

const nav = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Principale" }).getByRole("link", { name, exact: true });

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name, exact: true });

/** What is left of the movement: everything on the page is where it belongs. */
const settled = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(() => ({
        running: document.getAnimations().filter((a) => a.playState === "running").length,
        pane: document.querySelectorAll("[data-motion-pane], [data-motion-tick]").length,
        opacity: getComputedStyle(document.querySelector("[data-motion-page]")!).opacity,
      })),
    )
    .toEqual({ running: 0, pane: 0, opacity: "1" });

async function signedIn(page: Page) {
  const w = await seedWedding({
    scenarios: [{ kind: "fixed", date_from: romeDate(300), label: "Settembre" }],
    budgetCents: 2000000,
    templateTasks: false,
  });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await expect(page.getByRole("region", { name: "Conto alla rovescia" })).toBeVisible();
  return w;
}

/** Every movement lasts a minute, so that the next tap certainly falls inside it. */
async function slow(page: Page) {
  await page.evaluate(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const animation = animate.call(this, frames, options);
      animation.playbackRate = 0.005;
      return animation;
    };
  });
}

test("a second tap while the page is arriving works at once", async ({ page }) => {
  await signedIn(page);
  await slow(page);
  await nav(page, "Soldi").click();
  await expect(heading(page, "Soldi")).toBeAttached();
  expect(await page.evaluate(() => document.getAnimations().length)).toBeGreaterThan(0);
  // a plain tap on the point, in the page that is still moving: nothing is waited for
  const link = page.getByRole("link", { name: "Aiuto" });
  const box = (await link.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL(/\/guida\/budget$/);
});

test("two taps on the bar in a row end on the second page", async ({ page }) => {
  await signedIn(page);
  await nav(page, "Percorso").click();
  await nav(page, "Soldi").click();
  await expect(heading(page, "Soldi")).toBeVisible();
  await expect(page).toHaveURL(/\/budget$/);
  await settled(page);
});

test("back and forward of the browser leave the page whole", async ({ page }) => {
  await signedIn(page);
  await nav(page, "Soldi").click();
  await page.locator('[data-testid="category-location"]').click();
  await expect(page).toHaveURL(/\/budget\/[0-9a-f-]+$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/budget$/);
  await expect(page.locator('[data-testid="category-location"]')).toBeVisible();
  await settled(page);
  await page.goForward();
  await expect(page).toHaveURL(/\/budget\/[0-9a-f-]+$/);
  await settled(page);
});

test("a ticked task leaves the lines under it where they were until the gap closes", async ({
  page,
}) => {
  const w = await signedIn(page);
  await addTask(w, { title: "Scegliere i fiori", due: romeDate(3) });
  await addTask(w, { title: "Sentire il fotografo", due: romeDate(5) });
  await nav(page, "Percorso").click();
  const below = page.getByTestId("task-row").filter({ hasText: "Sentire il fotografo" });
  await expect(below).toBeVisible();
  await settled(page);
  const top = () => below.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  const before = await top();
  // held for a minute, so that the reading certainly falls while the ticked line is shown
  await page.evaluate(() => {
    const later = window.setTimeout.bind(window);
    window.setTimeout = ((run: TimerHandler, ms?: number) =>
      later(run, ms === 340 ? 60_000 : ms)) as typeof window.setTimeout;
  });
  await slow(page);
  await page.getByRole("checkbox", { name: "Segna come fatto: Scegliere i fiori" }).click();
  await expect(page.locator("[data-motion-tick]")).toBeAttached();
  expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(2);
});

test("a second task ticked at once moves no line under a drawing", async ({ page }) => {
  const w = await signedIn(page);
  await addTask(w, { title: "Scegliere i fiori", due: romeDate(3) });
  await addTask(w, { title: "Provare l'abito", due: romeDate(4) });
  await addTask(w, { title: "Sentire il fotografo", due: romeDate(5) });
  await nav(page, "Percorso").click();
  await expect(page.getByTestId("task-row")).toHaveCount(3);
  await settled(page);
  await page.evaluate(() => {
    const later = window.setTimeout.bind(window);
    window.setTimeout = ((run: TimerHandler, ms?: number) =>
      later(run, ms === 340 ? 60_000 : ms)) as typeof window.setTimeout;
  });
  await slow(page);
  for (const title of ["Scegliere i fiori", "Provare l'abito"]) {
    await page.getByRole("checkbox", { name: `Segna come fatto: ${title}` }).click();
  }
  const left = page.getByTestId("task-row").filter({ visible: true });
  await expect(left).toHaveCount(1);
  const drawings = page.locator("[data-motion-tick]");
  await expect(drawings).toHaveCount(1);
  const drawing = (await drawings.boundingBox())!;
  const last = (await left.boundingBox())!;
  expect(last.y).toBeGreaterThanOrEqual(drawing.y + drawing.height - 2);
});

test("with reduced motion nothing moves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const w = await signedIn(page);
  await addTask(w, { title: "Scegliere i fiori", due: romeDate(5) });
  await page.evaluate(() => {
    const animate = Element.prototype.animate;
    (window as unknown as { moved: number }).moved = 0;
    Element.prototype.animate = function (frames, options) {
      // the app's own movements; Radix and Tailwind use CSS, stopped by the stylesheet
      (window as unknown as { moved: number }).moved += 1;
      return animate.call(this, frames, options);
    };
  });
  await nav(page, "Soldi").click();
  await page.locator('[data-testid="category-location"]').click();
  await expect(page).toHaveURL(/\/budget\/[0-9a-f-]+$/);
  await nav(page, "Percorso").click();
  await page.getByRole("checkbox", { name: "Segna come fatto: Scegliere i fiori" }).click();
  await expect(
    page.getByRole("checkbox", { name: "Segna come fatto: Scegliere i fiori" }),
  ).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { moved: number }).moved)).toBe(0);
  await expect(page.locator("[data-motion-pane], [data-motion-tick]")).toHaveCount(0);
});

test("a new yes of a guest is celebrated on the Home once", async ({ page, browser, baseURL }) => {
  const w = await seedWedding({
    scenarios: [{ kind: "fixed", date_from: romeDate(300), label: "Settembre" }],
    templateTasks: false,
  });
  const group = await addGuestGroup(w, "Famiglia Rossi");
  await addGuest(w, { firstName: "Anna", lastName: "Rossi", groupId: group });
  await addGuest(w, { firstName: "Luca", lastName: "Rossi", groupId: group });
  const link = await addRsvpLink(w, { groupId: group }, { shared: true });
  await loginAs(page, w.wedding.founder, uniqueIp());
  const celebration = page.locator(".burst-waiting[data-play]");
  await expect(page.getByRole("region", { name: "Conto alla rovescia" })).toBeVisible();
  // what this device has seen, under the key of the wedding
  const seen = () =>
    page.evaluate(() => {
      const found = Object.entries(localStorage).find(([key]) => key.startsWith("r2y-yes-seen:"));
      return (found?.[1] as string | undefined) ?? null;
    });
  await expect.poll(seen).toBe("[]");
  await expect(celebration).toHaveCount(0);

  const context = await browser.newContext({ baseURL: baseURL!, locale: "it-IT" });
  const guest = await context.newPage();
  await guest.goto(link.path);
  // the page has come alive: the preferences wait for a "Sì"
  await expect(guest.getByText("Solo se vieni")).toHaveCount(0);
  await guest.getByRole("button", { name: "Vengono tutti" }).click();
  await guest.getByRole("button", { name: "Invia le risposte" }).click();
  await expect(guest.getByTestId("rsvp-summary")).toContainText("Grazie");
  await expect(guest.getByTestId("rsvp-summary").locator(".burst")).toHaveCount(1);
  await context.close();

  await page.reload();
  await expect(celebration.first()).toBeAttached();
  await page.reload();
  await expect.poll(async () => (JSON.parse((await seen()) ?? "[]") as string[]).length).toBe(2);
  await expect(celebration).toHaveCount(0);
});
