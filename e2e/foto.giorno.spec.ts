/**
 * The service worker of the wedding day (FEAT-2026-039) does not touch the guests' photo upload: a phone that has
 * it on (the couple's own) uploads as before. Invented data only.
 */
import { readFileSync } from "node:fs";
import { expect, test } from "./support/fixtures";
import * as foto from "./support/photos";

test.describe.configure({ timeout: 150_000 });
test.skip(
  readFileSync("public/sw.js", "utf8") === readFileSync("docs/technical/sw-vuoto.js", "utf8"),
  "the service worker has been withdrawn (runbook)",
);

test.beforeEach(async () => {
  await foto.resetStandIn();
});

test("with the copy of the day on, a photo and a video still arrive", async ({
  browser,
  baseURL,
}) => {
  const w = await foto.photoWedding(0);
  await foto.connect(browser, baseURL!, w, ["b2"]);
  const path = await foto.switchOn(w);
  const { context, page } = await foto.coupleSession(browser, baseURL!, w, foto.PHONE);
  await page.goto("/altro/giorno");
  const toggle = page.getByRole("switch", { name: "Tieni una copia per quando non c'è rete" });
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(page.getByText(/^Salvata oggi alle /)).toBeVisible({ timeout: 30_000 });

  await foto.join(page, path, "Anna");
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await foto.input(page).setInputFiles([foto.picture("brindisi.png"), foto.video("ballo.mp4")]);
  await expect(foto.arrivedNote(page, 2)).toBeVisible({ timeout: 60_000 });
  expect((await foto.photosOf(w)).map((r) => r.state)).toEqual(["ready", "ready"]);
  await context.close();
});
