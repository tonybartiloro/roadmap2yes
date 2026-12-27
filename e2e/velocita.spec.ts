/**
 * FEAT-2026-039, faster signed-in app. Pages just visited are kept for 30 s and the sheets are downloaded on
 * demand: what may be kept, what must be read again, and a sheet that is slow or does not arrive.
 */
import type { Page } from "@playwright/test";
import { loginAs, signOut } from "./support/auth";
import { expect, test, uniqueIp } from "./support/fixtures";
import { addTask, romeDate, seedWedding } from "./support/seed";

test.describe.configure({ timeout: 90_000 });

/** A tab of the main bar, as a person presses it: the app never reloads. */
async function tab(page: Page, href: "/" | "/percorso" | "/invitati" | "/budget") {
  await page.locator(`nav[aria-label="Principale"] a[href="${href}"]:visible`).first().click();
  await expect(page).toHaveURL((url) => url.pathname === href);
}
const task = (page: Page, title: string) =>
  page.getByTestId("task-title").filter({ hasText: title });

test("a change made here shows at once on the pages kept from before", async ({ page }) => {
  const w = await seedWedding({ templateTasks: false });
  await addTask(w, { title: "Scegliere le fedi", due: romeDate(3) });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/");
  const todo = page.getByRole("region", { name: "Da fare adesso" });
  const money = (says: string) => page.getByRole("link", { name: `Soldi: ${says}` });
  await expect(todo).toContainText("Scegliere le fedi");
  await expect(money("da definire")).toBeVisible();
  await tab(page, "/invitati");
  await expect(page.getByTestId("guests-screen")).toBeVisible();
  await tab(page, "/percorso");
  await expect(task(page, "Scegliere le fedi")).toBeVisible();

  // Percorso: done there, gone from the Home kept a moment ago
  await page
    .getByTestId("task-row")
    .filter({ hasText: "Scegliere le fedi" })
    .getByTestId("task-checkbox")
    .click();
  await expect(page.getByTestId("group-adesso").getByText("Scegliere le fedi")).toHaveCount(0);
  await tab(page, "/");
  await expect(todo).toBeVisible();
  await expect(todo).not.toContainText("Scegliere le fedi");

  // Soldi: the total set there is on the Home at once
  await tab(page, "/budget");
  await page.getByTestId("total-set").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Budget totale").fill("23.000");
  await dialog.getByRole("button", { name: "Salva" }).click();
  await expect(page.getByTestId("budget-total")).toHaveText(/23\.000/);
  await tab(page, "/");
  await expect(money("da stimare")).toBeVisible();

  // Invitati: a new guest is there when coming back within the 30 s
  await tab(page, "/invitati");
  await page.getByRole("button", { name: "Aggiungi invitato" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Nome", { exact: true }).fill("Adelaide");
  await sheet.getByRole("button", { name: "Salva", exact: true }).click();
  await expect(page.getByTestId("guest-row").filter({ hasText: "Adelaide" })).toBeVisible();
  await tab(page, "/");
  await tab(page, "/invitati");
  await expect(page.getByTestId("guest-row").filter({ hasText: "Adelaide" })).toBeVisible();
});

test("a page is kept for 30 seconds, then read again", async ({ page }) => {
  const w = await seedWedding({ templateTasks: false });
  await addTask(w, { title: "Primo", due: romeDate(3) });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.clock.install();
  await page.goto("/");
  await tab(page, "/percorso");
  await expect(task(page, "Primo")).toBeVisible();
  await tab(page, "/");
  // written elsewhere (the other partner): the kept page does not know yet
  await addTask(w, { title: "Arrivato dopo", due: romeDate(4) });
  await tab(page, "/percorso");
  await expect(task(page, "Primo")).toBeVisible();
  await expect(task(page, "Arrivato dopo")).toHaveCount(0);
  await tab(page, "/");
  await page.clock.fastForward(31_000);
  await tab(page, "/percorso");
  await expect(task(page, "Arrivato dopo")).toBeVisible();
});

test("back from the background, the page is read again", async ({ page }) => {
  const w = await seedWedding({ templateTasks: false });
  await addTask(w, { title: "Primo", due: romeDate(3) });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/percorso");
  await expect(task(page, "Primo")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await addTask(w, { title: "Arrivato mentre eri via", due: romeDate(4) });
  await page.evaluate(() => {
    for (const state of ["hidden", "visible"]) {
      Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    }
  });
  await expect(task(page, "Arrivato mentre eri via")).toBeVisible();
});

test("after signing out, another account never sees the pages of the first", async ({ page }) => {
  const first = await seedWedding({ templateTasks: false });
  const second = await seedWedding({ templateTasks: false });
  await addTask(first, { title: "Segreto del primo", due: romeDate(3) });
  await addTask(second, { title: "Cosa del secondo", due: romeDate(3) });
  await loginAs(page, first.wedding.founder, uniqueIp());
  await page.goto("/");
  await tab(page, "/percorso");
  await expect(task(page, "Segreto del primo")).toBeVisible();
  await page.locator('nav[aria-label="Principale"] a[href="/altro"]:visible').click();
  await signOut(page);
  // the same document: no reload between the two accounts
  await page.locator("#login-email").fill(second.wedding.founder.email);
  await page.getByLabel("Il tuo codice d'accesso").fill(second.wedding.founder.code);
  await page.getByRole("button", { name: "Entra" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/accesso"));
  await expect(page.getByRole("region", { name: "Da fare adesso" })).toContainText(
    "Cosa del secondo",
  );
  await expect(page.locator("body")).not.toContainText("Segreto del primo");
  await tab(page, "/percorso");
  await expect(task(page, "Cosa del secondo")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Segreto del primo");
});

/** Every script the page did not ask for with its HTML: the ones downloaded on demand (or ahead). */
async function onDemand(page: Page, path: string, handle: "slow" | "fail") {
  const first = new Set(
    (await (await page.request.get(path)).text()).match(/\/_next\/static\/chunks\/[^"'\\ ]+\.js/g),
  );
  const state = { blocked: true };
  await page.route("**/_next/static/chunks/*.js", async (route) => {
    if (first.has(new URL(route.request().url()).pathname)) return route.continue();
    if (handle === "fail") return state.blocked ? route.abort() : route.continue();
    await new Promise((done) => setTimeout(done, 2000));
    return route.continue();
  });
  return state;
}

test("a sheet asked before its code arrived opens as soon as it does", async ({ page }) => {
  const w = await seedWedding({ templateTasks: false });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await onDemand(page, "/invitati", "slow");
  await page.goto("/invitati", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Aggiungi invitato" }).click();
  await expect(page.getByText("Apro…")).toBeVisible();
  await expect(
    page.getByRole("dialog").getByRole("heading", { name: "Nuovo invitato" }),
  ).toBeVisible();
  await expect(page.getByText("Apro…")).toHaveCount(0);
});

test("a sheet whose code does not arrive says so, and opens on a later try", async ({ page }) => {
  const w = await seedWedding({ templateTasks: false });
  await loginAs(page, w.wedding.founder, uniqueIp());
  const net = await onDemand(page, "/invitati", "fail");
  await page.goto("/invitati");
  await page.getByRole("button", { name: "Aggiungi invitato" }).click();
  await expect(page.getByText("Non riesco ad aprire. Controlla la connessione.")).toBeVisible();
  net.blocked = false;
  await page.getByRole("button", { name: "Riprova" }).click();
  const heading = page.getByRole("dialog").getByRole("heading", { name: "Nuovo invitato" });
  // a browser that remembers the failed script offers a reload instead
  const reload = page.getByRole("button", { name: "Ricarica" });
  await expect(heading.or(reload)).toBeVisible();
  if (await reload.isVisible()) {
    await reload.click();
    await page.getByRole("button", { name: "Aggiungi invitato" }).click();
    await expect(heading).toBeVisible();
  }
});
