/**
 * QA T5 (FEAT-2026-031): Soldi in the new look, measured in the browser. Invitati comes in part 2.
 *
 * AC map
 *  - AC2/AC9  the category column: chosen row, focus, Back, not found, deleted, partner's change
 *  - AC3/AC11 nine widths: nothing sideways, one h1, no double id, no console error, CLS <= 0.02
 *  - AC7      Home and Soldi write the same figure in every case
 *  - AC8      the legend of the bar adds up to the budget
 *  - AC10     alignment rules A1, A2, A5, A6, A8, A10 of design §10, with full and near-empty data
 *  - AC1      keyboard; phone: a category opens at its top and "Indietro" goes back to the place
 *  - AC11     axe, light and dark
 *  Read-only (AC13) is in `degraded.spec.ts`: it needs the proxy.
 *
 * Every test sets its own widths: the file runs once, in the project of every PR (`mobile`).
 */
import type { Locator, Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { animationsDone, axeFindings, describeFindings } from "./support/axe";
import { expect, serviceClient, test, uniqueIp } from "./support/fixtures";
import { tapOwned } from "./support/hydration";
import {
  addGuest,
  addLocation,
  addOtherCost,
  addTask,
  budgetCategoryId,
  chooseLocationOption,
  romeDate,
  seedWedding,
  setEstimateNumber,
  type SeededWedding,
} from "./support/seed";

test.describe.configure({ timeout: 180_000 });

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "sets its own widths: run once");
});

const LONG = "Bomboniere e segnaposto per tutti gli invitati e i loro bambini";

async function addItem(
  w: SeededWedding,
  categoryId: string,
  description: string,
  cents: number,
  agreed = false,
): Promise<string> {
  const row = await w.wedding.founderClient
    .from("budget_items")
    .insert({
      wedding_id: w.weddingId,
      category_id: categoryId,
      description,
      planned_cents: cents,
      status: agreed ? "agreed" : "planned",
      ...(agreed ? { agreed_cents: cents } : {}),
    })
    .select("id")
    .single();
  if (row.error) throw new Error(`seed: item: ${row.error.message}`);
  return row.data.id;
}

async function addPayment(
  w: SeededWedding,
  itemId: string,
  cents: number,
  due: number,
  paid = false,
): Promise<void> {
  const row = await w.wedding.founderClient.from("payments").insert({
    wedding_id: w.weddingId,
    item_id: itemId,
    kind: paid ? "deposit" : "balance",
    amount_cents: cents,
    due_date: romeDate(due),
    paid,
    ...(paid ? { paid_on: romeDate(-1) } : {}),
  });
  if (row.error) throw new Error(`seed: payment: ${row.error.message}`);
}

async function setBudget(w: SeededWedding, cents: number): Promise<void> {
  const row = await w.wedding.founderClient
    .from("budget_versions")
    .insert({ wedding_id: w.weddingId, total_cents: cents, reason: "prova" });
  if (row.error) throw new Error(`seed: budget: ${row.error.message}`);
}

/**
 * Estimate € 10.500, committed € 12.000 (paid € 3.000, to pay € 9.000), five payments, long names,
 * four categories with something and the others still at zero.
 */
async function seedFull(budgetCents = 1_100_000) {
  const w = await seedWedding({ templateTasks: false, budgetCents });
  await setEstimateNumber(w, { source: "manual", adults: 100, children: 0, infants: 0 });
  const villa = await addLocation(w, "Antico Casale delle Ginestre", { prices: { adult: 10_000 } });
  await chooseLocationOption(w, villa);
  const ids = {
    catering: await budgetCategoryId(w, "catering"),
    location: await budgetCategoryId(w, "location"),
    foto: await budgetCategoryId(w, "foto-video"),
    musica: await budgetCategoryId(w, "musica"),
    fedi: await budgetCategoryId(w, "fedi"),
    abiti: await budgetCategoryId(w, "abiti"),
  };
  await addOtherCost(w, { name: "Drone", categoryId: ids.foto, kind: "one_off", amountCents: 50_000 });
  await w.wedding.founderClient
    .from("budget_categories")
    .update({ assigned_cents: 1_000_000 })
    .eq("id", ids.catering);
  await w.wedding.founderClient
    .from("budget_categories")
    .update({ assigned_cents: 300_000, name: LONG })
    .eq("id", ids.foto);
  const menu = await addItem(w, ids.catering, "Menu per cento persone", 1_200_000, true);
  await addPayment(w, menu, 300_000, -10, true);
  for (const [cents, due] of [
    [200_000, -3],
    [200_000, 10],
    [200_000, 20],
    [200_000, 40],
    [100_000, 60],
  ] as const) {
    await addPayment(w, menu, cents, due);
  }
  await addItem(w, ids.location, "Affitto della villa per tutta la giornata", 1_000_000);
  await addItem(w, ids.foto, "Servizio fotografico con album e video", 250_000);
  await addItem(w, ids.abiti, "Abito", 180_000);
  return { w, ...ids };
}

/** One category, no item, no payment (design A10). */
async function seedNearEmpty() {
  const w = await seedWedding({ templateTasks: false, budgetCents: 2_000_000 });
  const musica = await budgetCategoryId(w, "musica");
  const gone = await serviceClient()
    .from("budget_categories")
    .update({ deleted_at: new Date().toISOString() })
    .eq("wedding_id", w.weddingId)
    .neq("id", musica);
  expect(gone.error).toBeNull();
  return { w, musica };
}

const total = (page: Page) => page.locator('section[aria-labelledby="total-heading"]');
const upcoming = (page: Page) => page.locator('section[aria-labelledby="upcoming-heading"]');
const categories = (page: Page) => page.locator('section[aria-labelledby="categories-heading"]');
/** The category in the column (computer) or in the page (phone). */
const detail = (page: Page) => page.locator('section[data-testid^="budget-category-"]');
/** The name of the category: its empty state has an h2 of its own. */
const categoryTitle = (page: Page) => detail(page).locator('h2[id^="category-heading-"]');
const rowOf = (page: Page, id: string) => categories(page).locator(`a[href="/budget/${id}"]`);
const current = (page: Page) => categories(page).locator('a[aria-current="true"]');

const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  if (!found) throw new Error(`not on the page: ${locator}`);
  return {
    ...found,
    right: found.x + found.width,
    middle: found.y + found.height / 2,
  };
};

const same = (a: number, b: number, what: string) =>
  expect.soft(Math.abs(a - b), `${what}: ${a} / ${b}`).toBeLessThanOrEqual(0.5);

/** Where the first line of the text sits. */
const baseline = (locator: Locator) =>
  locator.evaluate((el) => {
    const probe = document.createElement("span");
    probe.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
    el.prepend(probe);
    const y = probe.getBoundingClientRect().top;
    probe.remove();
    return y;
  });

const EURO = /^€\s[\d.]+(,\d\d)?$/;

/** One right edge, lining and tabular figures, and the same number of decimals in a list (A5). */
async function amountColumn(amounts: Locator, at: string, min: number): Promise<void> {
  const found = await amounts.evaluateAll((all) =>
    all
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => ({
        right: el.getBoundingClientRect().right,
        numeric: getComputedStyle(el).fontVariantNumeric,
        text: el.textContent!.trim(),
      })),
  );
  expect(found.length, `${at}: amounts measured`).toBeGreaterThanOrEqual(min);
  for (const one of found) {
    same(one.right, found[0]!.right, `${at}: right edge of ${one.text}`);
    expect.soft(one.numeric, `${at}: ${one.text}`).toContain("lining-nums");
    expect.soft(one.numeric, `${at}: ${one.text}`).toContain("tabular-nums");
  }
  const decimals = new Set(found.map((f) => /,\d\d/.test(f.text)));
  expect.soft(decimals.size, `${at}: decimals mixed in ${found.map((f) => f.text)}`).toBeLessThan(2);
}

/** A1, A2, A8: the cards of Soldi on a computer. Returns the widths, for A10. */
async function alignment(page: Page, width: number, at: string) {
  const heading = categoryTitle(page);
  await expect(heading).toBeVisible();
  const t = await box(total(page));
  const u = await box(upcoming(page));
  const c = await box(categories(page));
  const costs = await box(page.getByTestId("costs-link"));
  const d = await box(detail(page));
  const add = await box(page.getByTestId("category-add"));
  const help = await box(page.getByRole("main").getByRole("link", { name: /Aiuto/ }));
  const h1 = await box(page.getByRole("heading", { level: 1 }));
  const notice = page.getByTestId("money-notice");

  // A1: one left and one right edge, the right one the "+". From 1680 px the categories are a column
  // of their own, beside the total.
  if (width < 1680) same(c.x, t.x, `${at}: left edge of the categories`);
  same(costs.x, c.x, `${at}: left edge of "Costi stimati"`);
  same(costs.right, c.right, `${at}: right edge of "Costi stimati"`);
  same(d.right, add.right, `${at}: right edge of the category and of "+"`);
  if (await notice.count()) {
    const n = await box(notice);
    same(n.x, t.x, `${at}: left edge of the notice`);
    same(n.right, add.right, `${at}: right edge of the notice`);
  }
  // A2: side by side, same top
  if (width >= 1680) {
    same(u.x, t.x, `${at}: payments under the total`);
    same(u.right, t.right, `${at}: payments as wide as the total`);
    same(c.y, t.y, `${at}: categories start with the total`);
    same(d.y, t.y, `${at}: the category starts with the total`);
  } else {
    same(u.y, t.y, `${at}: total and payments start together`);
    same(u.height, t.height, `${at}: total and payments are as tall`);
    same(u.right, add.right, `${at}: right edge of the payments`);
    same(d.y, c.y, `${at}: categories and category start together`);
  }
  // A8: the header on one line, the two titles side by side on one baseline
  same(help.middle, add.middle, `${at}: "Aiuto" and "+"`);
  same(h1.middle, add.middle, `${at}: title and "+"`);
  same(
    await baseline(categories(page).getByRole("heading", { level: 2 })),
    await baseline(heading),
    `${at}: baseline of "Categorie" and of the category name`,
  );
  return { total: t.width, categories: c.width, detail: d.width, stretched: d.height };
}

/** A6: the cells of the five amounts. */
async function figureCells(page: Page, at: string): Promise<void> {
  const cells = await total(page)
    .locator("dl > div")
    .evaluateAll((all) =>
      all.map((cell) => ({
        y: cell.getBoundingClientRect().y,
        width: cell.getBoundingClientRect().width,
        label: cell.querySelector("dt")!.getBoundingClientRect().y,
        value: cell.querySelector("dd")!.getBoundingClientRect().y,
      })),
    );
  expect(cells, `${at}: five amounts`).toHaveLength(5);
  for (const cell of cells) {
    same(cell.width, cells[0]!.width, `${at}: width of a cell`);
    const first = cells.find((other) => Math.abs(other.y - cell.y) < 2)!;
    same(cell.label, first.label, `${at}: labels on one line`);
    same(cell.value, first.value, `${at}: values on one line`);
  }
}

const COMPUTER = [1024, 1280, 1440, 1680, 1920] as const;

test.describe("alignment on a computer (AC10)", () => {
  test.use({ isMobile: false, hasTouch: false, viewport: { width: 1280, height: 900 } });

  test("cards, edges, titles, amounts, with full and near-empty data", async ({ page }) => {
    const full = await seedFull();
    await loginAs(page, full.w.wedding.founder, uniqueIp());
    const widths: Record<number, Awaited<ReturnType<typeof alignment>>> = {};
    for (const width of COMPUTER) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/budget");
      const at = `full @${width}`;
      await expect(page.getByTestId("money-notice")).toBeVisible();
      widths[width] = await alignment(page, width, at);
      await figureCells(page, at);
      await amountColumn(page.getByTestId("category-key-number"), `${at}, categories`, 4);
      await tapOwned(upcoming(page).getByRole("button", { name: /Altri 2 pagamenti/ }));
      await amountColumn(
        upcoming(page).locator("li").getByText(EURO),
        `${at}, payments`,
        5,
      );
      // the items of the chosen category: Catering, the biggest
      await amountColumn(
        detail(page).locator('li[data-testid^="item-"] > div:first-child').getByText(EURO),
        `${at}, items`,
        1,
      );
    }

    // one amount with cents: its whole list is written with two decimals
    await addItem(full.w, full.abiti, "Scarpe", 12_345);
    await page.goto("/budget");
    await amountColumn(page.getByTestId("category-key-number"), "with cents, categories", 4);
    await expect(rowOf(page, full.abiti).getByTestId("category-key-number")).toHaveText(
      /^€\s1\.923,45$/,
    );

    const empty = await seedNearEmpty();
    await page.context().clearCookies();
    await loginAs(page, empty.w.wedding.founder, uniqueIp());
    for (const width of COMPUTER) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/budget");
      const at = `near-empty @${width}`;
      await expect(page.getByTestId("upcoming-empty")).toBeVisible();
      const found = await alignment(page, width, at);
      await figureCells(page, at);
      // A10: the columns do not collapse and nothing is stretched
      same(found.total, widths[width]!.total, `${at}: width of the total`);
      same(found.categories, widths[width]!.categories, `${at}: width of the categories`);
      same(found.detail, widths[width]!.detail, `${at}: width of the category`);
      expect.soft(found.stretched, `${at}: an empty category is not stretched`).toBeLessThan(600);
    }
  });

  test("the bar's legend adds up to the budget, with the figures of the five amounts (AC8)", async ({
    page,
  }) => {
    const { w } = await seedFull(2_000_000);
    await loginAs(page, w.wedding.founder, uniqueIp());
    await page.goto("/budget");
    const legend = await total(page).getByRole("listitem").allInnerTexts();
    const euro = (text: string) => Number(/€\s([\d.]+)/.exec(text)![1]!.replaceAll(".", ""));
    expect(legend.map((l) => l.replace(/\s*€.*$/s, ""))).toEqual([
      "Pagato",
      "Concordato da pagare",
      "Stimato",
      "Libero",
    ]);
    // committed (12.000) is more than the estimate (10.500): nothing is left as "estimated"
    expect(legend.map(euro)).toEqual([3000, 9000, 0, 8000]);
    expect(legend.map(euro).reduce((a, b) => a + b, 0)).toBe(20_000);
    await expect(page.getByTestId("sum-paid")).toHaveText(/^€\s3\.000$/);
    await expect(page.getByTestId("sum-remaining")).toHaveText(/^€\s9\.000$/);
    await expect(page.getByTestId("money-headline")).toHaveText(/^€\s8\.000$/);
  });
});

test.describe("the category column (AC2, AC9)", () => {
  test.use({ isMobile: false, hasTouch: false, viewport: { width: 1280, height: 800 } });

  test("chosen row, focus, keyboard, Back, partner's change, not found and deleted", async ({
    page,
  }) => {
    const f = await seedFull();
    await loginAs(page, f.w.wedding.founder, uniqueIp());
    await page.goto("/budget");
    const title = categoryTitle(page);

    // never blank: the biggest category, its row marked, the column a named region
    await expect(title).toHaveText("Catering");
    await expect(page.getByRole("region", { name: "Catering", exact: true })).toBeVisible();
    await expect(current(page)).toHaveCount(1);
    await expect(current(page)).toHaveAttribute("href", `/budget/${f.catering}`);

    // the notice leads to the categories with the keyboard too
    await page.getByTestId("money-notice").getByRole("button", { name: "Vedi le voci più alte" }).press("Enter");
    await expect(categories(page).getByRole("heading", { name: "Categorie" })).toBeFocused();

    await page.keyboard.press("Tab"); // "Aggiungi"
    await page.keyboard.press("Tab"); // Catering
    await expect(rowOf(page, f.catering)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(rowOf(page, f.location)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/budget/${f.location}$`));
    await expect(title).toHaveText("Location");
    await expect(rowOf(page, f.location)).toBeFocused();
    await expect(current(page)).toHaveCount(1);
    await expect(current(page)).toHaveAttribute("href", `/budget/${f.location}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Soldi");

    // the partner writes something: seen at the next change of category
    const theirs = await f.w.partnerB!.client.from("budget_items").insert({
      wedding_id: f.w.weddingId,
      category_id: f.abiti,
      description: "Cravatta del partner",
      planned_cents: 7_000,
      status: "planned",
    });
    expect(theirs.error).toBeNull();
    await rowOf(page, f.abiti).click();
    await expect(title).toHaveText("Abiti");
    await expect(detail(page)).toContainText("Cravatta del partner");
    await expect(rowOf(page, f.abiti).getByTestId("category-key-number")).toHaveText(/1\.870/);

    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/budget/${f.location}$`));
    await expect(title).toHaveText("Location");
    await expect(current(page)).toHaveAttribute("href", `/budget/${f.location}`);

    // the folded categories open by keyboard
    const folded = categories(page).getByRole("button", { name: /ancora da stimare/ });
    await expect(folded).toHaveAttribute("aria-expanded", "false");
    await folded.press("Enter");
    await expect(folded).toHaveAttribute("aria-expanded", "true");

    // an empty one deleted from the column: back to /budget, another category, focus on a row
    await rowOf(page, f.fedi).click();
    await expect(title).toHaveText("Fedi");
    await detail(page).getByTestId("category-delete").click();
    await expect(page).toHaveURL(/\/budget$/);
    await expect(rowOf(page, f.fedi)).toHaveCount(0);
    await expect(title).not.toHaveText("Fedi");
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute("href") ?? ""))
      .toMatch(/^\/budget\//);

    // deleted by the partner, then tapped: the message of today, never a blank column
    const gone = await f.w.partnerB!.client
      .from("budget_categories")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", f.musica);
    expect(gone.error).toBeNull();
    if ((await folded.getAttribute("aria-expanded")) === "false") await folded.click();
    await rowOf(page, f.musica).click();
    await expect(page.getByText("Questa categoria non c'è più")).toBeVisible();

    await page.goto("/budget/00000000-0000-4000-8000-000000000000");
    await expect(page.getByText("Questa categoria non c'è più")).toBeVisible();
    await expect(categories(page)).toBeVisible();
    await expect(current(page)).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  });
});

test.describe("phone (AC1, AC3, AC9)", () => {
  test("no column in the page; a category opens at its top, Back returns to the place", async ({
    page,
  }) => {
    const f = await seedFull();
    await page.setViewportSize({ width: 390, height: 600 });
    await loginAs(page, f.w.wedding.founder, uniqueIp());
    await page.goto("/budget");
    await expect(categories(page)).toBeVisible();
    await expect(detail(page)).toHaveCount(0);

    const h1 = page.getByRole("heading", { level: 1 });
    const scrollY = () => page.evaluate(() => Math.round(window.scrollY));
    const back = page.getByRole("link", { name: "Indietro: Soldi" });

    /** Tap `link` from where it is, look at the category, come back both ways. */
    async function thereAndBack(link: () => Locator, name: string, what: string) {
      for (const how of ["Indietro", "browser"] as const) {
        await link().evaluate((el) => el.scrollIntoView({ block: "center" }));
        const left = await scrollY();
        expect(left, `${what}: far enough down to mean something`).toBeGreaterThan(150);
        await link().click();
        await expect(h1).toHaveText(name);
        await expect(h1).toBeInViewport();
        await expect.poll(scrollY, { message: `${what}: the category starts at its top` }).toBe(0);
        await expect(categories(page)).toHaveCount(0);
        if (how === "Indietro") await back.click();
        else await page.goBack();
        await expect(h1).toHaveText("Soldi");
        await expect
          .poll(async () => Math.abs((await scrollY()) - left), { message: `${what}, ${how}` })
          .toBeLessThanOrEqual(2);
      }
    }

    await thereAndBack(() => rowOf(page, f.abiti), "Abiti", "a category row");
    await thereAndBack(
      () => upcoming(page).getByRole("link", { name: /Menu per cento persone/ }),
      "Catering",
      "a payment",
    );

    // "+" adds a category from the header: by keyboard
    const add = page.getByRole("button", { name: "Aggiungi una categoria" });
    await add.press("Enter");
    await expect(page.getByRole("dialog").getByLabel("Nome")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("a category among those still to estimate: Back returns to the place", async ({ page }) => {
    const f = await seedFull();
    await page.setViewportSize({ width: 390, height: 600 });
    await loginAs(page, f.w.wedding.founder, uniqueIp());
    await page.goto("/budget");
    const folded = categories(page).getByRole("button", { name: /ancora da stimare/ });
    await tapOwned(folded);
    const last = categories(page).locator("a").last();
    await last.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const left = await page.evaluate(() => Math.round(window.scrollY));
    await last.click();
    await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("Soldi");
    await page.getByRole("link", { name: "Indietro: Soldi" }).click();
    await expect(categories(page)).toBeVisible();
    await expect
      .poll(async () => Math.abs((await page.evaluate(() => Math.round(window.scrollY))) - left))
      .toBeLessThanOrEqual(2);
  });
});

const WIDTHS = [
  [320, 700],
  [390, 844],
  [768, 1024],
  [844, 390],
  [1024, 768],
  [1280, 800],
  [1440, 900],
  [1680, 1050],
  [1920, 1080],
] as const;

test("nine widths: nothing sideways, one h1, no double id, no console error, no jump (AC3, AC11)", async ({
  page,
}) => {
  const f = await seedFull();
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${page.url()}: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`${page.url()}: ${error.message}`));
  await page.addInitScript(() => {
    const seen = { value: 0 };
    Object.assign(window, { cls: seen });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as Array<{
        value: number;
        hadRecentInput: boolean;
      }>) {
        if (!entry.hadRecentInput) seen.value += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  const faults: string[] = [];
  for (const [width, height] of WIDTHS) {
    await page.setViewportSize({ width, height });
    for (const route of ["/budget", `/budget/${f.catering}`]) {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      const found = await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise((done) => setTimeout(done, 300));
        const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
        return {
          sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          h1: [...document.querySelectorAll("h1")].filter((el) => el.getClientRects().length > 0)
            .length,
          double: [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))],
          cls: (window as unknown as { cls: { value: number } }).cls.value,
        };
      });
      const at = `${route === "/budget" ? "/budget" : "/budget/{id}"} @${width}x${height}`;
      if (found.sideways > 0) faults.push(`${at}: scrolls sideways by ${found.sideways}px`);
      if (found.h1 !== 1) faults.push(`${at}: ${found.h1} h1`);
      if (found.double.length) faults.push(`${at}: double id ${found.double.join(", ")}`);
      if (found.cls > 0.02) faults.push(`${at}: CLS ${found.cls.toFixed(3)}`);
      // below 1024 px the other page's part is not even in the document
      const other = route === "/budget" ? detail(page) : categories(page);
      const expected = width >= 1024 ? 1 : 0;
      if ((await other.count()) !== expected) {
        faults.push(`${at}: ${await other.count()} of the other part, expected ${expected}`);
      }
    }
  }
  expect(faults, faults.join("\n")).toEqual([]);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("axe on Soldi and on a category, light and dark, phone and computer (AC11)", async ({
  page,
}) => {
  const f = await seedFull();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  for (const [width, height] of [
    [390, 844],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const route of ["/budget", `/budget/${f.catering}`]) {
      await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
      await page.goto(route);
      await expect(detail(page).or(page.getByTestId("money-notice")).first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await animationsDone(page);
        const findings = await axeFindings(page);
        expect
          .soft(findings, `${route} @${width} ${colorScheme}\n${describeFindings(findings)}`)
          .toEqual([]);
      }
    }
  }
});

test("Home and Soldi write the same figure in every case (AC7)", async ({ page }) => {
  // with a date and something in the app: a computer's Home has its boxes, not only the rings
  const w = await seedWedding({
    templateTasks: false,
    scenarios: [{ kind: "fixed", date_from: romeDate(300) }],
  });
  await setEstimateNumber(w, { source: "manual", adults: 100, children: 0, infants: 0 });
  await addGuest(w, { firstName: "Mario", lastName: "Verdi" });
  await addTask(w, { title: "Chiamare il fioraio", due: romeDate(3) });
  await page.setViewportSize({ width: 390, height: 844 });
  await loginAs(page, w.wedding.founder, uniqueIp());

  const ring = page.getByRole("main").getByRole("link", { name: /^Soldi:/ });
  const headline = page.getByTestId("money-headline");
  const notice = page.getByTestId("money-notice");

  /** The ring of a phone, the tile of a computer, then Soldi. */
  async function home(ringName: RegExp, tile: RegExp) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(ring).toHaveAccessibleName(ringName);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByRole("region", { name: "Soldi", exact: true })).toContainText(tile);
    await page.goto("/budget");
  }

  // no budget, no cost
  await home(/^Soldi: da stimare$|^Soldi: da definire$/, /Budget da definire/);
  await expect(total(page)).toHaveCount(0);
  await expect(page.getByText("Budget da definire")).toBeVisible();

  // a budget, nothing estimated
  await setBudget(w, 2_000_000);
  await home(/^Soldi: da stimare$/, /€\s20\.000\s*di budget.*Ancora nessun costo stimato/s);
  await expect(headline).toHaveCount(0);
  await expect(page.getByTestId("budget-total")).toHaveText(/^€\s20\.000$/);
  await expect(total(page)).toContainText("Ancora nessun costo stimato.");

  // costs without a location
  const foto = await budgetCategoryId(w, "foto-video");
  await addOtherCost(w, { name: "Drone", categoryId: foto, kind: "one_off", amountCents: 50_000 });
  await home(/^Soldi: senza la location$/, /Stima senza la location/);
  await expect(headline).toHaveCount(0);
  await expect(total(page)).toContainText("Stima senza la location");

  // a chosen location with no price yet: partial
  const villa = await addLocation(w, "Villa Rosa");
  await chooseLocationOption(w, villa);
  await home(/^Soldi: stima parziale$/, /Stima parziale/);
  await expect(headline).toHaveCount(0);
  await expect(total(page)).toContainText("Stima parziale");

  // estimate 100 x € 90 + € 500 = € 9.500, under the budget
  const priced = await w.wedding.founderClient
    .from("decision_options")
    .update({ price_adult_cents: 9_000 })
    .eq("id", villa);
  expect(priced.error).toBeNull();
  await home(
    /^Soldi: spesa stimata €\s9\.500, 48% del budget$/,
    /€\s10\.500\s*liberi, su\s*€\s20\.000/,
  );
  await expect(headline).toHaveText(/^€\s10\.500$/);
  await expect(total(page).getByRole("heading")).toHaveText("Vi restano");
  await expect(notice).toHaveCount(0);

  // exactly 95 %
  await setBudget(w, 1_000_000);
  await home(/spesa stimata €\s9\.500, 95% del budget$/, /€\s500\s*liberi, su\s*€\s10\.000/);
  await expect(headline).toHaveText(/^€\s500$/);
  await expect(notice).toContainText("Siete vicini al budget: restano € 500.");

  // exactly 100 %
  await setBudget(w, 950_000);
  await home(/spesa stimata €\s9\.500, 100% del budget$/, /€\s0\s*liberi, su\s*€\s9\.500/);
  await expect(headline).toHaveText(/^€\s0$/);
  await expect(notice).toContainText("Siete vicini al budget: restano € 0.");

  // over by one euro: never "100 %", never a negative figure
  await setBudget(w, 949_900);
  await home(
    /spesa stimata €\s9\.500, 101% del budget, oltre di €\s1$/,
    /€\s1\s*oltre il budget di\s*€\s9\.499/,
  );
  await expect(headline).toHaveText(/^€\s1$/);
  await expect(total(page).getByRole("heading")).toHaveText("Oltre il budget");
  await expect(notice).toContainText("La stima supera il budget di € 1.");

  // agreed beyond the estimate: the higher figure counts, on both pages
  await setBudget(w, 2_000_000);
  await addItem(w, await budgetCategoryId(w, "catering"), "Menu", 1_200_000, true);
  await home(
    /spesa stimata €\s12\.000, 60% del budget$/,
    /€\s8\.000\s*liberi, su\s*€\s20\.000/,
  );
  await expect(headline).toHaveText(/^€\s8\.000$/);
  await expect(total(page)).toContainText("Avete concordato € 12.000, più dei Costi stimati (€ 9.500)");
});
