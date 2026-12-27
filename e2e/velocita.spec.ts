/**
 * FEAT-2026-039, faster signed-in app. Pages just visited are kept for 30 s and the sheets are downloaded on
 * demand: what may be kept, what must be read again, and a sheet that is slow or does not arrive.
 */
import type { Browser, Page, TestInfo } from "@playwright/test";
import type { TestPartnerB } from "../tests/support/supabase";
import { loginAs, signOut } from "./support/auth";
import { expect, newSession, serviceClient, test, uniqueIp } from "./support/fixtures";
import {
  addGuestTable,
  addTask,
  agreedItem,
  romeDate,
  saveSupplier,
  seedWedding,
  type SeededWedding,
} from "./support/seed";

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

/** The app put behind another one and brought back. */
const leaveAndReturn = (page: Page) =>
  page.evaluate(() => {
    for (const state of ["hidden", "visible"]) {
      Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    }
  });

/** The partner, in their own browser, edits one field of the same record and saves. */
async function partnerSaves(
  browser: Browser,
  info: TestInfo,
  who: TestPartnerB,
  path: string,
  field: RegExp,
  value: string,
) {
  const other = await newSession(browser, info);
  await loginAs(other.page, who.user, uniqueIp());
  await other.page.goto(path);
  await other.page
    .getByRole("button", { name: /^Modifica/ })
    .first()
    .click();
  const dialog = other.page.getByRole("dialog");
  await dialog.getByLabel(field).fill(value);
  await dialog.getByRole("button", { name: "Salva" }).click();
  await expect(dialog).toHaveCount(0);
  await other.context.close();
}

async function aCategory(w: SeededWedding) {
  const row = await serviceClient()
    .from("budget_categories")
    .select("id")
    .eq("wedding_id", w.weddingId)
    .limit(1)
    .single();
  return String(row.data?.id);
}
const nameOfCategory = async (id: string) =>
  (await serviceClient().from("budget_categories").select("name").eq("id", id).single()).data?.name;

test("a sheet left open while the partner saves: back and Salva, the conflict is asked", async ({
  page,
  browser,
}, info) => {
  const w = await seedWedding();
  const id = await aCategory(w);
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto(`/budget/${id}`);
  await page.getByRole("button", { name: "Modifica", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Assegnato (facoltativo)").fill("1.000");
  await page.waitForLoadState("networkidle");
  await partnerSaves(browser, info, w.partnerB!, `/budget/${id}`, /^Nome/, "Nome di Jolanda");
  await leaveAndReturn(page);
  await page.waitForTimeout(1500);
  await expect(dialog.getByLabel("Assegnato (facoltativo)")).toHaveValue("1.000");
  await dialog.getByRole("button", { name: "Salva" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  expect(await nameOfCategory(id)).toBe("Nome di Jolanda");
});

test("a supplier sheet left open while the partner saves asks too, and reads again once closed", async ({
  page,
  browser,
}, info) => {
  const w = await seedWedding();
  const { supplierId } = await saveSupplier(w, { name: "Fioraio Rosa", phone: "333 111" });
  const path = `/budget/fornitori/${supplierId}`;
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto(path);
  await page
    .getByRole("button", { name: /^Modifica/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Note/).fill("chiamare lunedi");
  await page.waitForLoadState("networkidle");
  await partnerSaves(browser, info, w.partnerB!, path, /^Telefono/, "333 999");
  await leaveAndReturn(page);
  await page.waitForTimeout(1500);
  await dialog.getByRole("button", { name: "Salva" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  const row = await w.wedding.founderClient
    .from("suppliers")
    .select("phone")
    .eq("id", supplierId)
    .single();
  expect(row.data?.phone).toBe("333 999");
});

test("the refresh waits for the sheet to close", async ({ page }) => {
  // a phone: the task opens in a sheet
  await page.setViewportSize({ width: 360, height: 740 });
  const w = await seedWedding({ templateTasks: false });
  await addTask(w, { title: "Primo", due: romeDate(3) });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/percorso");
  await page.getByTestId("task-title").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await addTask(w, { title: "Arrivato mentre eri via", due: romeDate(4) });
  await leaveAndReturn(page);
  await page.waitForTimeout(1500);
  await expect(task(page, "Arrivato mentre eri via")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(task(page, "Arrivato mentre eri via")).toBeVisible();
});

test("a sheet opened while the page is being read again keeps the values it showed", async ({
  page,
  browser,
}, info) => {
  const w = await seedWedding();
  const id = await aCategory(w);
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto(`/budget/${id}`);
  await page.waitForLoadState("networkidle");
  await partnerSaves(browser, info, w.partnerB!, `/budget/${id}`, /^Nome/, "Nome di Jolanda");
  let answered = false;
  await page.route(`**/budget/${id}*`, async (route) => {
    if (route.request().headers()["rsc"] !== "1") return route.fallback();
    const response = await route.fetch();
    await new Promise((done) => setTimeout(done, 2000));
    answered = true;
    await route.fulfill({ response });
  });
  await leaveAndReturn(page);
  await page.getByRole("button", { name: "Modifica", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Assegnato (facoltativo)").fill("1.000");
  await expect.poll(() => answered).toBe(true);
  await page.waitForTimeout(500);
  await dialog.getByRole("button", { name: "Salva" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  expect(await nameOfCategory(id)).toBe("Nome di Jolanda");
});

test("one press on a menu entry asks the server for one page", async ({ page }) => {
  const w = await seedWedding({ templateTasks: false });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  let pages: string[] = [];
  page.on("request", (request) => {
    const headers = request.headers();
    if (headers["rsc"] === "1" && !headers["next-router-prefetch"]) {
      pages.push(new URL(request.url()).pathname);
    }
  });
  for (const href of ["/budget", "/invitati", "/percorso"] as const) {
    pages = [];
    await tab(page, href);
    await page.waitForTimeout(1500);
    expect(pages, href).toEqual([href]);
  }
});

test("on a full load of the tables view the room stays on screen", async ({ page }) => {
  const w = await seedWedding({ templateTasks: false });
  await addGuestTable(w, "Tavolo uno");
  await loginAs(page, w.wedding.founder, uniqueIp());
  // only the code of the room is slow: the rest of the page comes to life at once
  await page.route("**/_next/static/chunks/*.js", async (route) => {
    const response = await route.fetch();
    if ((await response.text()).includes("room-not-ready")) {
      await new Promise((done) => setTimeout(done, 3000));
    }
    await route.fulfill({ response });
  });
  await page.goto("/invitati?vista=sala", { waitUntil: "commit" });
  const room = page.getByTestId("room-view");
  await expect(room).toBeVisible();
  for (let i = 0; i < 10; i += 1) {
    await page.waitForTimeout(200);
    expect(await room.isVisible(), `after ${(i + 1) * 200} ms`).toBe(true);
  }
});

test("a payment sheet of Pagamenti left open while the partner saves asks too", async ({
  page,
  browser,
}, info) => {
  const w = await seedWedding();
  await saveSupplier(w, { name: "Fioraio Rosa" }, await agreedItem(w, "fedi", "Fedi", 100_000), [
    { kind: "deposit", amount_cents: 30_000, due_date: romeDate(20) },
  ]);
  const edit = (p: Page) =>
    p
      .getByTestId(/^payment-row-/)
      .getByRole("button", { name: /^Modifica/ })
      .click();
  // the pencil of a row to pay is there from 1024 px
  await page.setViewportSize({ width: 1280, height: 800 });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/budget/pagamenti");
  await edit(page);
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Importo").fill("350");
  await page.waitForLoadState("networkidle");

  const other = await newSession(browser, info);
  await other.page.setViewportSize({ width: 1280, height: 800 });
  await loginAs(other.page, w.partnerB!.user, uniqueIp());
  await other.page.goto("/budget/pagamenti");
  await edit(other.page);
  await other.page.getByRole("dialog").getByLabel("Importo").fill("400");
  await other.page.getByRole("dialog").getByRole("button", { name: "Salva" }).click();
  await expect(other.page.getByRole("dialog")).toHaveCount(0);
  await other.context.close();

  await leaveAndReturn(page);
  await page.waitForTimeout(1500);
  await expect(sheet.getByLabel("Importo")).toHaveValue("350");
  await sheet.getByRole("button", { name: "Salva" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  const row = await w.wedding.founderClient
    .from("payments")
    .select("amount_cents")
    .eq("wedding_id", w.weddingId)
    .single();
  expect(row.data?.amount_cents).toBe(40_000);
});

test("a text saved and still on screen does not keep the page from being read again", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false });
  // the computer: the editor stays in its column after "Salva"
  await page.setViewportSize({ width: 1280, height: 800 });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/invitati/pagina");
  await page.getByRole("button", { name: "Scrivi: La nostra storia" }).click();
  const story = page.getByLabel("La vostra storia");
  await story.fill("Ci siamo conosciuti a Fiesole.");
  let reads = 0;
  page.on("request", (request) => {
    if (request.method() === "GET" && request.headers()["rsc"] === "1") {
      if (new URL(request.url()).pathname === "/invitati/pagina") reads += 1;
    }
  });
  // typed and not saved: it waits
  await leaveAndReturn(page);
  await page.waitForTimeout(1500);
  expect(reads).toBe(0);
  await page.getByRole("button", { name: "Salva", exact: true }).click();
  await expect(page.getByTestId("row-story")).toContainText("Scritta");
  await expect.poll(() => reads).toBeGreaterThan(0);
  await page.waitForLoadState("networkidle");
  const before = reads;
  await leaveAndReturn(page);
  await expect.poll(() => reads).toBeGreaterThan(before);
});
