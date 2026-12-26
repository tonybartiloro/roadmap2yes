/**
 * QA T5 (FEAT-2026-031): Soldi, then Tavoli and Sala, in the new look, measured in the browser.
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
 *  Tavoli (second part of the file): nine widths, names in a dense room, print (REV2-10), focus,
 *  a table created from Elenco, the seat menu with the keyboard, axe.
 *
 * Every test sets its own widths: the file runs once, in the project of every PR (`mobile`).
 */
import type { Locator, Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { animationsDone, axeFindings, describeFindings } from "./support/axe";
import { createUser, expect, serviceClient, test, uniqueIp } from "./support/fixtures";
import { openGroup, tablePanel } from "./support/guests";
import { tapOwned } from "./support/hydration";
import { withPlannerReads } from "./support/reader";
import {
  addGuest,
  addGuestGroup,
  addGuestTable,
  addLocation,
  addOtherCost,
  addPlacedTable,
  addRsvpLink,
  addTask,
  budgetCategoryId,
  chooseDate,
  chooseLocationOption,
  coupleAnswer,
  partyTableId,
  romeDate,
  seedWedding,
  setEstimateNumber,
  storedAnswers,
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
  locationOptionId: string | null = null,
): Promise<string> {
  const row = await w.wedding.founderClient
    .from("budget_items")
    .insert({
      wedding_id: w.weddingId,
      category_id: categoryId,
      description,
      planned_cents: cents,
      status: agreed ? "agreed" : "planned",
      location_option_id: locationOptionId,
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
 * Estimate € 10.500 (the location, € 10.000, is in Soldi too), committed € 12.000 outside it (paid
 * € 3.000, to pay € 9.000), € 4.300 written by hand: € 26.800 in all. Five payments, long names,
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
  await addOtherCost(w, {
    name: "Drone",
    categoryId: ids.foto,
    kind: "one_off",
    amountCents: 50_000,
  });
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
  const rent = await addItem(
    w,
    ids.location,
    "Affitto della villa per tutta la giornata",
    1_000_000,
    false,
    villa,
  );
  await addItem(w, ids.foto, "Servizio fotografico con album e video", 250_000);
  await addItem(w, ids.abiti, "Abito", 180_000);
  return { w, rent, ...ids };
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

const EURO = /^€\s[\d.]+(,\d\d)?$/;

/** One right edge, lining and tabular figures, and the same number of decimals in a list (A5). */
async function amountColumn(amounts: Locator, at: string, min: number): Promise<void> {
  await expect // the page may still be streaming its rows
    .poll(() => amounts.filter({ visible: true }).count(), { message: `${at}: amounts shown` })
    .toBeGreaterThanOrEqual(min);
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
  expect
    .soft(decimals.size, `${at}: decimals mixed in ${found.map((f) => f.text)}`)
    .toBeLessThan(2);
}

/** A1, A2, A8: the cards of Soldi on a computer. Returns the widths, for A10. */
async function alignment(page: Page, width: number, at: string) {
  const heading = categoryTitle(page);
  await expect(heading).toBeVisible();
  const t = await box(total(page));
  const u = await box(upcoming(page));
  const c = await box(categories(page));
  // the left column starts with "Fornitori" (FEAT-2026-034), the categories follow
  const s = await box(page.getByTestId("suppliers-link").filter({ visible: true }));
  const costs = await box(page.getByTestId("costs-link"));
  const d = await box(detail(page));
  const add = await box(page.getByTestId("category-add"));
  const help = await box(page.getByRole("main").getByRole("link", { name: /Aiuto/ }));
  const h1 = await box(page.getByRole("heading", { level: 1 }));
  const notice = page.getByTestId("money-notice");

  // A1: one left and one right edge, the right one the "+". From 1680 px the categories are a column
  // of their own, beside the total.
  if (width < 1680) same(c.x, t.x, `${at}: left edge of the categories`);
  same(s.x, c.x, `${at}: left edge of "Fornitori"`);
  same(s.right, c.right, `${at}: right edge of "Fornitori"`);
  expect.soft(c.y, `${at}: categories under "Fornitori"`).toBeGreaterThan(s.y + s.height);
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
    same(s.y, t.y, `${at}: the left column starts with the total`);
    same(d.y, t.y, `${at}: the category starts with the total`);
  } else {
    same(u.y, t.y, `${at}: total and payments start together`);
    same(u.height, t.height, `${at}: total and payments are as tall`);
    same(u.right, add.right, `${at}: right edge of the payments`);
    same(d.y, s.y, `${at}: the left column and the category start together`);
  }
  // A8: the header on one line
  same(help.middle, add.middle, `${at}: "Aiuto" and "+"`);
  same(h1.middle, add.middle, `${at}: title and "+"`);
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
      // a computer shows three of the five, the others have their own page (FEAT-2026-034)
      await expect(upcoming(page).locator("li").filter({ visible: true })).toHaveCount(3);
      await expect(upcoming(page).getByRole("button", { name: /Altr/ })).toHaveCount(0);
      await expect(upcoming(page).getByRole("link", { name: "Tutti i pagamenti" })).toBeVisible();
      // the first payment has its own tinted box (its own padding), the others are rows under it
      const payments = upcoming(page).locator("li");
      await amountColumn(payments.first().getByText(EURO), `${at}, first payment`, 1);
      await amountColumn(
        upcoming(page).locator("li:not(:first-child)").getByText(EURO),
        `${at}, payments in rows`,
        2,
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
    const { w } = await seedFull(3_000_000);
    await loginAs(page, w.wedding.founder, uniqueIp());
    await page.goto("/budget");
    await expect(total(page).getByRole("listitem")).toHaveCount(4); // allInnerTexts does not wait
    const legend = await total(page).getByRole("listitem").allInnerTexts();
    const euro = (text: string) => Number(/€\s([\d.]+)/.exec(text)![1]!.replaceAll(".", ""));
    expect(legend.map((l) => l.replace(/\s*€.*$/s, ""))).toEqual([
      "Pagato",
      "Concordato da pagare",
      "Stimato",
      "Libero",
    ]);
    // the agreed menu is not in the estimate: it adds up; the location brought to Soldi counts once
    expect(legend.map(euro)).toEqual([3000, 9000, 14_800, 3200]);
    expect(legend.map(euro).reduce((a, b) => a + b, 0)).toBe(30_000);
    await expect(page.getByTestId("sum-paid")).toHaveText(/^€\s3\.000$/);
    await expect(page.getByTestId("sum-remaining")).toHaveText(/^€\s9\.000$/);
    await expect(page.getByTestId("money-headline")).toHaveText(/^€\s3\.200$/);
    await expect(page.getByTestId("money-outside")).toContainText("Comprende € 16.300 di voci");
  });
});

test.describe("the category column (AC2, AC9)", () => {
  test.use({ isMobile: false, hasTouch: false, viewport: { width: 1280, height: 800 } });

  test("chosen row, focus, keyboard, Back, partner's change, not found and deleted", async ({
    page,
  }) => {
    const f = await seedFull();
    // most of the money agreed: "Vedi le voci più alte" leads to the categories, not to the estimates
    const rent = await f.w.wedding.founderClient
      .from("budget_items")
      .update({ status: "agreed", agreed_cents: 1_000_000 })
      .eq("id", f.rent);
    expect(rent.error).toBeNull();
    await loginAs(page, f.w.wedding.founder, uniqueIp());
    await page.goto("/budget");
    const title = categoryTitle(page);

    // never blank: the biggest category, its row marked, the column a named region
    await expect(title).toHaveText("Catering");
    await expect(page.getByRole("region", { name: "Catering", exact: true })).toBeVisible();
    await expect(current(page)).toHaveCount(1);
    await expect(current(page)).toHaveAttribute("href", `/budget/${f.catering}`);

    // the notice leads to the categories with the keyboard too
    await page
      .getByTestId("money-notice")
      .getByRole("button", { name: "Vedi le voci più alte" })
      .press("Enter");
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
    const gone = await f.w
      .partnerB!.client.from("budget_categories")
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
    await expect(add).toBeFocused();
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

test("an agreed price is told when the number of people changes, and follows with one tap", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false, budgetCents: 4_000_000 });
  await setEstimateNumber(w, { source: "manual", adults: 100, children: 0, infants: 0 });
  const villa = await addLocation(w, "Villa Rosa", { prices: { adult: 22_000 } });
  await chooseLocationOption(w, villa);
  const category = await budgetCategoryId(w, "location");
  const id = await addItem(w, category, "Location: Villa Rosa", 2_200_000, true, villa);
  const agreed = await w.wedding.founderClient
    .from("budget_items")
    .update({ agreed_cents: 2_400_000 })
    .eq("id", id);
  expect(agreed.error).toBeNull();
  await loginAs(page, w.wedding.founder, uniqueIp());
  const told = page.getByTestId("budget-warnings").filter({ hasText: "dopo l'accordo" });
  const notice = page.getByTestId("agreed-changed");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/budget");
  await expect(total(page)).toContainText("16.000");
  await expect(told).toHaveCount(0);

  // 12 more people: + 12 x € 220
  await setEstimateNumber(w, { source: "manual", adults: 112, children: 0, infants: 0 });
  await page.reload();
  await told.getByRole("link", { name: "Vedi la voce" }).click();
  await expect(notice).toContainText(/ora €\s24\.640, prima €\s22\.000.*concordato è €\s24\.000/);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
  await notice.getByRole("button", { name: "Aggiorna il concordato" }).click();
  const dialog = page.getByRole("dialog", { name: "Aggiorna il concordato" });
  await expect(dialog.getByLabel("Nuovo prezzo concordato")).toHaveValue("26.640,00");
  await dialog.getByRole("button", { name: "Aggiorna", exact: true }).click();
  await expect(notice).toHaveCount(0);
  await page.goto("/budget");
  await expect(total(page)).toContainText("13.360");
  await expect(told).toHaveCount(0);

  // back to 100, and the supplier keeps the price: said once, then silent
  await setEstimateNumber(w, { source: "manual", adults: 100, children: 0, infants: 0 });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/budget/${category}`);
  await notice.getByRole("button", { name: "Lascia così" }).click();
  await expect(notice).toHaveCount(0);
  await expect(told).toHaveCount(0);
  await page.reload();
  await expect(total(page)).toContainText("13.360");
  await expect(notice).toHaveCount(0);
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
  await expect(notice).toContainText("La spesa stimata supera il budget di € 1.");

  // agreed outside the estimate: it is added, on both pages, and Soldi says so
  await setBudget(w, 3_000_000);
  await addItem(w, await budgetCategoryId(w, "catering"), "Menu", 1_200_000, true);
  await home(/spesa stimata €\s21\.500, 72% del budget$/, /€\s8\.500\s*liberi, su\s*€\s30\.000/);
  await expect(headline).toHaveText(/^€\s8\.500$/);
  await expect(total(page)).toContainText(
    "Comprende € 12.000 di voci che non sono nei Costi stimati.",
  );

  // the location agreed at € 11.000 instead of the € 9.000 estimated: € 2.000 more, not € 11.000
  await addItem(w, await budgetCategoryId(w, "location"), "Villa", 1_100_000, true, villa);
  await home(/spesa stimata €\s23\.500, 78% del budget$/, /€\s6\.500\s*liberi, su\s*€\s30\.000/);
  await expect(headline).toHaveText(/^€\s6\.500$/);
});

// ------------------------------------------------------------------------------------------- Tavoli

const SALA = "/invitati?vista=sala";
const LONG_TABLE = "Tavolo degli amici dell'università di Jolanda";

async function seated(w: SeededWedding, tableId: string, count: number, from = 1): Promise<void> {
  for (let i = from; i < from + count; i += 1) {
    await addGuest(w, { firstName: `Ospite${i}`, lastName: "Finto", tableId });
  }
}

/** Six tables with long names: one over capacity, one with no position, the spouses' own placed. */
async function seedTables() {
  const w = await seedWedding({ templateTasks: false });
  const party = await partyTableId(w);
  const put = await serviceClient()
    .from("guest_tables")
    .update({ pos_x: 20, pos_y: 1 })
    .eq("id", party);
  expect(put.error).toBeNull();
  const first = await addPlacedTable(w, "Tavolo 1", { x: 2, y: 2, capacity: 8 });
  const over = await addPlacedTable(w, "Tavolo 2", { x: 36, y: 2, capacity: 2 });
  await addPlacedTable(w, LONG_TABLE, { x: 2, y: 18, capacity: 10, shape: "rect" });
  await addPlacedTable(w, "Parenti di Tito che arrivano da lontano", { x: 20, y: 18, capacity: 6 });
  await addPlacedTable(w, "Tavolo dei colleghi", { x: null, y: null, capacity: 8 });
  await seated(w, first, 3);
  await seated(w, over, 3, 4);
  return { w, first, over };
}

async function openTables(page: Page): Promise<void> {
  await page.goto("/invitati");
  await tapOwned(page.getByRole("tab", { name: "Tavoli" }));
  await expect(page.getByTestId("tables-tab")).toBeVisible();
}

const isWide = (page: Page) => page.viewportSize()!.width >= 1024;

/** What must hold on every width, as for Soldi. */
async function generalFaults(page: Page, at: string): Promise<string[]> {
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
  const faults: string[] = [];
  if (found.sideways > 0) faults.push(`${at}: scrolls sideways by ${found.sideways}px`);
  if (found.h1 !== 1) faults.push(`${at}: ${found.h1} h1`);
  if (found.double.length) faults.push(`${at}: double id ${found.double.join(", ")}`);
  if (found.cls > 0.02) faults.push(`${at}: CLS ${found.cls.toFixed(3)}`);
  return faults;
}

test("Tavoli and Sala at nine widths, full and near-empty: nothing sideways, one h1, no double id, no console error, `?vista=sala` CLS <= 0.02", async ({
  page,
}) => {
  const full = await seedTables();
  const empty = await seedWedding({ templateTasks: false });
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
  const faults: string[] = [];
  for (const [label, w] of [
    ["full", full.w],
    ["near-empty", empty],
  ] as const) {
    await page.context().clearCookies();
    await loginAs(page, w.wedding.founder, uniqueIp());
    for (const [width, height] of WIDTHS) {
      await page.setViewportSize({ width, height });
      const column = width >= 1024 ? 1 : 0;

      await page.goto(SALA);
      await expect(page.getByTestId("room-view").filter({ visible: true })).toBeVisible();
      faults.push(...(await generalFaults(page, `${label} Sala @${width}x${height}`)));
      const inSala = await tablePanel(page).count();
      if (inSala !== column) faults.push(`${label} Sala @${width}: ${inSala} table columns`);

      await openTables(page);
      faults.push(...(await generalFaults(page, `${label} Elenco @${width}x${height}`)));
      const inList = await tablePanel(page).count();
      if (inList !== column) faults.push(`${label} Elenco @${width}: ${inList} table columns`);
    }
  }
  expect(faults, faults.join("\n")).toEqual([]);
  expect(errors, errors.join("\n")).toEqual([]);
});

/**
 * The names drawn on the map that cover a chair, a count, another name or another table, or leave
 * the room. Measured on the ink (text rectangles, round chairs), 1 px of tolerance.
 */
function nameFaults(page: Page) {
  return page.getByTestId("room-map").evaluate((map) => {
    type Box = { x: number; y: number; right: number; bottom: number };
    const text = (el: Element): Box[] => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const found: Box[] = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent!.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        found.push(...range.getClientRects());
      }
      return found;
    };
    const overlap = (a: Box, b: Box) =>
      Math.min(a.right, b.right) - Math.max(a.x, b.x) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > 1;
    const room = map.getBoundingClientRect();
    const tables = [...map.querySelectorAll("[data-table-box]")].map((box) => {
      const name = box.querySelector("[data-table-name]");
      return {
        id: box.getAttribute("data-table-box")!,
        called: box.querySelector("button")!.getAttribute("aria-label")!.split(",")[0]!,
        lines: name ? text(name) : [],
        counts: [...box.querySelectorAll("[data-table-count]")].flatMap(text),
        chairs: [...box.querySelectorAll("[data-mark]")].map((c) => c.getBoundingClientRect()),
        top: box.querySelector("[data-table-top]")!.getBoundingClientRect(),
      };
    });
    const faults: string[] = [];
    for (const one of tables) {
      for (const line of one.lines) {
        if (
          line.x < room.x - 1 ||
          line.y < room.y - 1 ||
          line.right > room.right + 1 ||
          line.bottom > room.bottom + 1
        ) {
          faults.push(`${one.called}: name outside the room`);
        }
        for (const other of tables) {
          const who = other === one ? "its own table" : other.called;
          if (
            other.chairs.some((c) => {
              const cx = c.x + c.width / 2;
              const cy = c.y + c.height / 2;
              const dx = Math.max(line.x - cx, 0, cx - line.right);
              const dy = Math.max(line.y - cy, 0, cy - line.bottom);
              return Math.hypot(dx, dy) < c.width / 2 - 1;
            })
          ) {
            faults.push(`${one.called}: name over a seat of ${who}`);
          }
          if (other === one) continue;
          if (other.counts.some((c) => overlap(line, c)))
            faults.push(`${one.called}: name over the count of ${who}`);
          if (other.lines.some((c) => overlap(line, c)))
            faults.push(`${one.called}: name over the name of ${who}`);
          if (overlap(line, other.top)) faults.push(`${one.called}: name over ${who}`);
        }
      }
    }
    return {
      faults: [...new Set(faults)],
      tables: tables.length,
      named: tables.filter((t) => t.lines.length > 0).length,
      signs: tables.filter((t) => t.lines.length === 0).map((t) => t.id),
    };
  });
}

test.describe("Tavoli on a computer", () => {
  test.use({ isMobile: false, hasTouch: false, viewport: { width: 1280, height: 900 } });

  /** 15 tables, five by three, long names, some full, one over. */
  async function seedDense() {
    const w = await seedWedding({ templateTasks: false });
    const party = await partyTableId(w);
    const gone = await serviceClient()
      .from("guest_tables")
      .update({ pos_x: 40, pos_y: 24 })
      .eq("id", party);
    expect(gone.error).toBeNull();
    const ids: string[] = [];
    for (let n = 0; n < 15; n += 1) {
      ids.push(
        await addPlacedTable(w, `${LONG_TABLE} ${n + 1}`, {
          x: (n % 5) * 8,
          y: Math.floor(n / 5) * 8,
          capacity: n % 3 === 0 ? 4 : 8,
          shape: n % 4 === 0 ? "rect" : "round",
        }),
      );
    }
    await seated(w, ids[0]!, 6);
    await seated(w, ids[7]!, 8, 7);
    return { w, ids };
  }

  test("dense room with long names: no name over a seat, a count, another name or outside the room (1024, 1440)", async ({
    page,
  }) => {
    const { w } = await seedDense();
    await loginAs(page, w.wedding.founder, uniqueIp());
    for (const width of [1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(SALA);
      await expect(
        page.getByTestId("room-map").locator("[data-table-count]").first(),
      ).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect
        .poll(async () => (await nameFaults(page)).tables, { message: `@${width}: all drawn` })
        .toBe(16);
      const found = await nameFaults(page);
      expect.soft(found.faults, `@${width}\n${found.faults.join("\n")}`).toEqual([]);
      // a table with no room for its name is told in full by "I tavoli"
      if (found.signs.length > 0) {
        const list = page.getByTestId("table-list");
        await expect(list).toBeVisible();
        for (const id of found.signs)
          await expect(list.locator(`[data-table-row="${id}"]`)).toContainText("Jolanda");
      }
      expect(found.named + found.signs.length).toBe(16);
    }
  });

  test("print of the Sala: the room only; 'I tavoli', the strip and the column are not printed (REV2-10)", async ({
    page,
  }) => {
    // packed, so that some names do not fit and "I tavoli" is shown at 1024 px too (the REV2-10 case)
    const w = await seedWedding({ templateTasks: false });
    const ids: string[] = [];
    for (let n = 0; n < 30; n += 1) {
      ids.push(
        await addPlacedTable(w, `${LONG_TABLE} ${n + 1}`, {
          x: (n % 8) * 6,
          y: Math.floor(n / 8) * 6,
          capacity: 8,
        }),
      );
    }
    await seated(w, ids[3]!, 10); // over capacity: the strip
    await loginAs(page, w.wedding.founder, uniqueIp());
    for (const width of [1024, 1680]) {
      await page.emulateMedia({ media: "screen" });
      await page.setViewportSize({ width, height: 900 });
      await page.goto(SALA);
      const list = page.getByTestId("table-list");
      const strip = page.getByTestId("over-strip");
      const column = page.locator('[data-slot="side-column"]');
      for (const part of [list, strip, column])
        await expect(part, `screen @${width}`).toBeVisible();
      await page.emulateMedia({ media: "print" });
      await expect(page.getByTestId("room-print")).toBeVisible();
      for (const part of [list, strip, column]) await expect(part, `print @${width}`).toBeHidden();
      await expect(page.getByRole("heading", { name: "I tavoli" })).toBeHidden();
    }
  });

  test("focus: after 'Rimuovi', after closing 'Nome, forma, capienza' and after a delete it stays in place", async ({
    page,
  }) => {
    const f = await seedTables();
    await loginAs(page, f.w.wedding.founder, uniqueIp());
    for (const view of ["Elenco", "Sala"] as const) {
      const anna = `Anna${view}`;
      const table = await addPlacedTable(f.w, `Tavolo ${view}`, {
        x: view === "Sala" ? 36 : 10,
        y: view === "Sala" ? 18 : 10,
        capacity: 4,
      });
      await addGuest(f.w, { firstName: anna, lastName: "Prova", tableId: table });
      if (view === "Elenco") {
        await openTables(page);
        await page.locator(`[data-table-card="${table}"]`).click();
      } else {
        await page.goto(SALA);
        await tapOwned(page.locator(`[data-table-id="${table}"]`));
      }
      const panel = tablePanel(page);
      await expect(panel.getByRole("heading", { name: `Tavolo ${view}` })).toBeVisible();

      const edit = panel.getByRole("button", { name: "Nome, forma, capienza" });
      await edit.press("Enter");
      await expect(page.getByRole("dialog").getByLabel("Nome del tavolo")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(edit, `${view}: after closing the form`).toBeFocused();
      await edit.press("Enter");
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Salva", exact: true })
        .press("Enter");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(edit, `${view}: after saving the form`).toBeFocused();

      await panel.getByRole("button", { name: `Azioni per ${anna} Prova` }).press("Enter");
      await page.getByRole("menuitem", { name: `Rimuovi dal tavolo ${anna} Prova` }).press("Enter");
      await expect(panel.getByRole("list", { name: "Posti" })).not.toContainText(anna);
      await expect(
        panel.getByRole("button", { name: "Aggiungi al posto 1" }),
        `${view}: after removing the person, the "+" of the freed seat`,
      ).toBeFocused();

      await panel.getByRole("button", { name: "Elimina il tavolo" }).press("Enter");
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Elimina il tavolo" })
        .press("Enter");
      await expect(
        page.locator(`[data-table-card="${table}"], [data-table-id="${table}"]`),
      ).toHaveCount(0);
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const el = document.activeElement;
              return (
                el?.getAttribute("data-table-card") ??
                el?.getAttribute("data-table-id") ??
                el?.getAttribute("data-unplaced-id") ??
                el?.tagName
              );
            }),
          { message: `${view}: after the delete the focus is on a table` },
        )
        .toMatch(/^[0-9a-f-]{36}$/);
    }
  });

  test("a table created from Elenco becomes the chosen one", async ({ page }) => {
    const f = await seedTables();
    await loginAs(page, f.w.wedding.founder, uniqueIp());
    await openTables(page);
    await page.locator(`[data-table-card="${f.over}"]`).click();
    await expect(tablePanel(page).getByRole("heading", { name: "Tavolo 2" })).toBeVisible();
    await page.getByRole("button", { name: "Crea tavolo" }).click();
    const form = page.getByRole("dialog");
    await form.getByLabel("Nome del tavolo").fill("Tavolo nuovo");
    await form.getByRole("button", { name: "Crea tavolo" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(tablePanel(page).getByRole("heading", { name: "Tavolo nuovo" })).toBeVisible();
    const current = page.locator('[data-testid="table-card"][aria-current="true"]');
    await expect(current).toHaveCount(1);
    await expect(current).toContainText("Tavolo nuovo");
  });

  test("the menu of a seat with the keyboard: open, move, Escape, 'Cambia posto' and back", async ({
    page,
  }) => {
    const f = await seedTables();
    await loginAs(page, f.w.wedding.founder, uniqueIp());
    await openTables(page);
    await page.locator(`[data-table-card="${f.first}"]`).click();
    const more = tablePanel(page).getByRole("button", { name: "Azioni per Ospite1 Finto" });
    const change = page.getByRole("menuitem", { name: "Cambia posto Ospite1 Finto" });
    const remove = page.getByRole("menuitem", { name: "Rimuovi dal tavolo Ospite1 Finto" });

    await more.press("Enter");
    await expect(change).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(remove).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(more).toBeFocused();

    await more.press("Enter");
    await expect(change).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("dialog").getByRole("heading", { name: "Cambia posto" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(more).toBeFocused();
  });
});

test("axe on Elenco, Sala and a table, light and dark, phone and computer", async ({ page }) => {
  const f = await seedTables();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  const check = async (where: string) => {
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await animationsDone(page);
      const findings = await axeFindings(page);
      expect.soft(findings, `${where} ${colorScheme}\n${describeFindings(findings)}`).toEqual([]);
    }
  };
  for (const [width, height] of [
    [390, 844],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await openTables(page);
    await check(`Elenco @${width}`);
    if (!isWide(page)) {
      await page.locator(`[data-table-card="${f.over}"]`).click();
      await expect(page.getByRole("dialog").getByRole("list", { name: "Posti" })).toBeVisible();
      await check(`table sheet @${width}`);
      await page.keyboard.press("Escape");
    }
    await page.goto(SALA);
    await expect(page.getByTestId("room-view").filter({ visible: true })).toBeVisible();
    await check(`Sala @${width}`);
  }
});

// ------------------------------------------------------------------------------------------- Persone

const column = (page: Page) => page.locator('[data-slot="side-column"]');
const personRow = (page: Page, name: string) =>
  page.getByTestId("guest-row").filter({ hasText: name }).getByRole("button");
const presenceGroup = (page: Page, name: string) =>
  column(page).getByRole("group", { name: `Presenza di ${name} Prova` });
const choice = (page: Page, name: string, value: "Viene" | "Non viene" | "In attesa") =>
  presenceGroup(page, name).getByRole("button", { name: value, exact: true });

/** The stored answer of a person: "yes", "no" or null (no answer). */
async function answerOf(w: SeededWedding, id: string): Promise<string | null> {
  return (await storedAnswers(w)).find((r) => r.id === id)?.status ?? null;
}

/** Four people of one group, alike, so that their cards are alike too. */
async function seedPeople() {
  const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  const groupId = await addGuestGroup(w, "Famiglia Prova");
  const ids: Record<string, string> = {};
  for (const firstName of ["Anna", "Bruno", "Carla", "Dario"]) {
    ids[firstName] = await addGuest(w, { firstName, lastName: "Prova", groupId });
  }
  return { w, ids };
}

/** Holds the server actions of the page until `release` (the router's reads are not held). */
async function holdWrites(page: Page) {
  const waiting: Array<() => void> = [];
  let open = false;
  let seen = 0;
  await page.route("**/invitati**", async (route) => {
    const request = route.request();
    if (request.method() !== "POST" || !request.headers()["next-action"]) return route.fallback();
    seen += 1;
    if (!open) await new Promise<void>((go) => waiting.push(go));
    return route.fallback();
  });
  return {
    seen: () => seen,
    arrived: () => expect.poll(() => waiting.length).toBeGreaterThan(0),
    release() {
      open = true;
      for (const go of waiting.splice(0)) go();
    },
  };
}

test.describe("Persone on a computer: 'Presenza' written with one click", () => {
  test.use({ isMobile: false, hasTouch: false, viewport: { width: 1280, height: 900 } });

  async function open(page: Page) {
    const f = await seedPeople();
    await loginAs(page, f.w.wedding.founder, uniqueIp());
    await page.goto("/invitati");
    await tapOwned(personRow(page, "Anna Prova"));
    await expect(presenceGroup(page, "Anna")).toBeVisible();
    return f;
  }

  test("a slow answer and another person chosen meanwhile: the write lands on the first, the column shows the second", async ({
    page,
  }) => {
    const f = await open(page);
    const gate = await holdWrites(page);
    await choice(page, "Anna", "Viene").click();
    await gate.arrived();
    await expect(choice(page, "Anna", "Viene")).toHaveAttribute("aria-pressed", "true");
    await expect(choice(page, "Anna", "Viene")).toHaveAttribute("aria-disabled", "true");
    await personRow(page, "Bruno Prova").click();
    await expect(choice(page, "Bruno", "In attesa")).toHaveAttribute("aria-pressed", "true");
    await expect(choice(page, "Bruno", "In attesa")).not.toHaveAttribute("aria-disabled", "true");
    gate.release();
    await expect(page.getByText("Presenza di Anna Prova salvata.")).toBeVisible();
    await expect.poll(() => answerOf(f.w, f.ids["Anna"]!)).toBe("yes");
    expect(await answerOf(f.w, f.ids["Bruno"]!)).toBeNull();
    await expect(personRow(page, "Anna Prova")).toContainText("Viene");
    await expect(choice(page, "Bruno", "In attesa")).toHaveAttribute("aria-pressed", "true");
  });

  test("two people in quick succession: each gets their own answer and their own toast", async ({
    page,
  }) => {
    const f = await open(page);
    const gate = await holdWrites(page);
    await choice(page, "Anna", "Viene").click();
    await gate.arrived();
    await personRow(page, "Bruno Prova").click();
    await choice(page, "Bruno", "Non viene").click();
    await expect(choice(page, "Bruno", "Non viene")).toHaveAttribute("aria-pressed", "true");
    gate.release();
    await expect(page.getByText("Presenza di Anna Prova salvata.")).toBeVisible();
    await expect(page.getByText("Presenza di Bruno Prova salvata.")).toBeVisible();
    await expect.poll(() => answerOf(f.w, f.ids["Anna"]!)).toBe("yes");
    await expect.poll(() => answerOf(f.w, f.ids["Bruno"]!)).toBe("no");
    expect(await answerOf(f.w, f.ids["Carla"]!)).toBeNull();
    await expect(personRow(page, "Anna Prova")).toContainText("Viene");
    await expect(personRow(page, "Bruno Prova")).toContainText("Non viene");
  });

  test("the partner wrote first: the dialog names the person, also when another one is shown; 'Annulla' keeps theirs, 'Salva comunque' writes mine", async ({
    page,
  }) => {
    const f = await open(page);
    await coupleAnswer(f.w, f.ids["Anna"]!, "no");
    const gate = await holdWrites(page);
    await choice(page, "Anna", "Viene").click();
    await gate.arrived();
    await personRow(page, "Bruno Prova").click();
    gate.release();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("Il tuo partner ha modificato la presenza di Anna Prova");
    await dialog.getByRole("button", { name: "Annulla" }).click();
    await expect(dialog).toHaveCount(0);
    expect(await answerOf(f.w, f.ids["Anna"]!)).toBe("no");
    expect(await answerOf(f.w, f.ids["Bruno"]!)).toBeNull();
    await expect(personRow(page, "Anna Prova")).toContainText("Non viene");

    await coupleAnswer(f.w, f.ids["Carla"]!, "no");
    await personRow(page, "Carla Prova").click();
    await choice(page, "Carla", "Viene").click();
    await expect(dialog).toContainText("la presenza di Carla Prova");
    await dialog.getByRole("button", { name: "Salva comunque" }).click();
    await expect.poll(() => answerOf(f.w, f.ids["Carla"]!)).toBe("yes");
    await expect(choice(page, "Carla", "Viene")).toHaveAttribute("aria-pressed", "true");
  });

  test("the request fails: the value comes back and the message names the person", async ({
    page,
  }) => {
    const f = await open(page);
    await page.route("**/invitati**", (route) =>
      route.request().method() === "POST" ? route.abort("failed") : route.fallback(),
    );
    await choice(page, "Anna", "Viene").click();
    await expect(
      page.getByText("Non so se la presenza di Anna Prova è stata salvata. Controlla."),
    ).toBeVisible();
    await expect(choice(page, "Anna", "In attesa")).toHaveAttribute("aria-pressed", "true");
    await expect(choice(page, "Anna", "Viene")).toHaveAttribute("aria-pressed", "false");
    await expect(personRow(page, "Anna Prova")).toContainText("In attesa");
    expect(await answerOf(f.w, f.ids["Anna"]!)).toBeNull();
  });

  test("'Annulla' of the toast puts the answer back, on screen and in the database", async ({
    page,
  }) => {
    const f = await open(page);
    await choice(page, "Anna", "Non viene").click();
    await expect.poll(() => answerOf(f.w, f.ids["Anna"]!)).toBe("no");
    await personRow(page, "Bruno Prova").click(); // the toast is still about Anna
    await page
      .getByRole("region", { name: /Notifications/ })
      .getByRole("button", { name: "Annulla" })
      .click();
    await expect(page.getByText("Risposta di Anna Prova ripristinata.")).toBeVisible();
    await expect.poll(() => answerOf(f.w, f.ids["Anna"]!)).toBeNull();
    await expect(personRow(page, "Anna Prova")).toContainText("In attesa");
    await personRow(page, "Anna Prova").click();
    await expect(choice(page, "Anna", "In attesa")).toHaveAttribute("aria-pressed", "true");
  });

  test("during a search the card follows the visible list: 'Viene' changes only the person it names (REV3-14)", async ({
    page,
  }) => {
    const f = await open(page); // Anna in the column
    await page.locator("#guest-search").fill("Bruno");
    await expect(personRow(page, "Anna Prova")).toHaveCount(0);
    const named = (await column(page).getByRole("heading", { level: 2 }).innerText()).trim();
    expect(named).toBe("Bruno Prova");
    await choice(page, "Bruno", "Viene").click();
    await expect(page.getByText("Presenza di Bruno Prova salvata.")).toBeVisible();
    const answers = await storedAnswers(f.w);
    expect(answers.filter((r) => r.status !== null).map((r) => r.id)).toEqual([f.ids["Bruno"]]);
  });

  test("with the filter 'In attesa' the saved person stays in the column", async ({ page }) => {
    const f = await open(page);
    await page.getByTestId("quick-filters").getByRole("button", { name: "In attesa" }).click();
    await personRow(page, "Bruno Prova").click();
    await choice(page, "Bruno", "Viene").click();
    await expect(page.getByText("Presenza di Bruno Prova salvata.")).toBeVisible();
    await expect(personRow(page, "Bruno Prova")).toHaveCount(0); // out of the list
    await expect(column(page).getByRole("heading", { name: "Bruno Prova" })).toBeVisible();
    await expect(choice(page, "Bruno", "Viene")).toHaveAttribute("aria-pressed", "true");
    expect(await answerOf(f.w, f.ids["Anna"]!)).toBeNull();
  });

  test("a double click on 'Presenza' writes once, for one person", async ({ page }) => {
    const f = await open(page);
    const gate = await holdWrites(page);
    await choice(page, "Anna", "Viene").dblclick();
    await gate.arrived();
    gate.release();
    await expect(page.getByText("Presenza di Anna Prova salvata.")).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(gate.seen(), "writes sent").toBe(1);
    const answers = await storedAnswers(f.w);
    expect(answers.filter((a) => a.status !== null).map((a) => a.id)).toEqual([f.ids["Anna"]]);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
  });

  test("a double click on 'Elimina', and a click that lands on the next person's card, touch one person only", async ({
    page,
  }) => {
    const f = await open(page);
    const deleted = async () => {
      const r = await serviceClient()
        .from("guests")
        .select("first_name")
        .eq("wedding_id", f.w.weddingId)
        .not("deleted_at", "is", null)
        .order("first_name");
      if (r.error) throw new Error(r.error.message);
      return r.data.map((g) => g.first_name);
    };
    const remove = column(page).getByRole("button", { name: "Elimina", exact: true });
    await remove.dblclick();
    await expect(column(page).getByRole("heading", { name: "Bruno Prova" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(await deleted()).toEqual(["Anna"]);

    // the same pointer again as soon as the next card is there
    await page.waitForTimeout(1_000); // Bruno's card is settled
    const at = (await remove.boundingBox())!;
    const point = [at.x + at.width / 2, at.y + at.height / 2] as const;
    await page.mouse.click(...point);
    await expect(column(page).getByRole("heading", { name: "Carla Prova" })).toBeVisible();
    await page.mouse.click(...point);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1_000);
    expect(await deleted()).toEqual(["Anna", "Bruno"]);
    // and the same point is really Carla's "Elimina": once settled, it works
    await page.mouse.click(...point);
    await expect.poll(deleted).toEqual(["Anna", "Bruno", "Carla"]);
  });

  test("read only: the answer is text, no 'Modifica', no 'Elimina', nothing to add or send", async ({
    page,
  }) => {
    const { w, ids } = await seedPeople();
    await coupleAnswer(w, ids["Anna"]!, "yes");
    await withPlannerReads(async () => {
      const reader = await createUser();
      const m = await serviceClient()
        .from("memberships")
        .insert({ wedding_id: w.weddingId, user_id: reader.id, role: "planner" });
      if (m.error) throw new Error(m.error.message);
      await loginAs(page, reader, uniqueIp());
      await page.goto("/invitati");
      await tapOwned(personRow(page, "Anna Prova"));
      await expect(column(page).getByRole("heading", { name: "Anna Prova" })).toBeVisible();
      await expect(column(page)).toContainText("Viene");
      await expect(column(page).getByRole("group", { name: /^Presenza di/ })).toHaveCount(0);
      for (const name of [/^Modifica$/, /^Elimina$/, /^Invia/, /^Manda/])
        await expect(column(page).getByRole("button", { name })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /^Aggiungi|^Invia|^Manda/ })).toHaveCount(0);
    });
  });
});

/** A wedding with groups, a table, sides, categories and emails (the local email service is on). */
async function seedPersoneFull(more: Parameters<typeof seedWedding>[0] = {}) {
  const w = await seedWedding({
    templateTasks: false,
    names: { a: "Tito", b: "Jolanda" },
    ...more,
  });
  const groupId = await addGuestGroup(w, "Famiglia Prova");
  const table = await addGuestTable(w, "Tavolo Uno", { capacity: 8 });
  const email = (name: string) => `${name.toLowerCase()}@example.test`;
  const ids: Record<string, string> = {};
  for (const [firstName, side] of [
    ["Anna", "A"],
    ["Bruno", "B"],
    ["Carla", "both"],
  ] as const) {
    ids[firstName] = await addGuest(w, {
      firstName,
      lastName: "Prova",
      side,
      groupId,
      tableId: table,
      email: email(firstName),
    });
  }
  await addGuest(w, {
    firstName: "Bartolomeo",
    lastName: "Esempio-Montefiascone",
    category: "child",
    side: "A",
  });
  await coupleAnswer(w, ids.Anna!, "yes");
  await coupleAnswer(w, ids.Bruno!, "no");
  return { w, ids, groupId };
}

/** Where the drawn text starts, inside an element that also holds other things. */
const textX = (locator: Locator, text: string) =>
  locator.evaluate((root, wanted) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.textContent!.indexOf(wanted);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + wanted.length);
      const drawn = range.getBoundingClientRect();
      // a screen-reader-only copy has a text rectangle too: its box is 1 px wide
      let shown = true;
      for (let el = node.parentElement; el && el !== root; el = el.parentElement) {
        const b = el.getBoundingClientRect();
        if (getComputedStyle(el).position === "absolute" && b.width <= 1) shown = false;
      }
      if (shown && drawn.width > 1) return drawn.x;
    }
    throw new Error(`"${wanted}" is not drawn`);
  }, text);

test("Persone at nine widths, full, couple only and three people without group: nothing sideways, one h1, no double id, no console error, CLS <= 0.02", async ({
  page,
}) => {
  const full = await seedPersoneFull();
  const couple = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  const three = await seedWedding({ templateTasks: false });
  for (const firstName of ["Anna", "Bruno", "Carla"])
    await addGuest(three, { firstName, lastName: "Prova" });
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
  const faults: string[] = [];
  for (const [label, w] of [
    ["full", full.w],
    ["couple only", couple],
    ["three", three],
  ] as const) {
    await page.context().clearCookies();
    await loginAs(page, w.wedding.founder, uniqueIp());
    for (const [width, height] of WIDTHS) {
      await page.setViewportSize({ width, height });
      await page.goto("/invitati");
      // with the couple only there may be no filters: wait for the page, not for the list
      await expect(page.getByRole("heading", { level: 1, name: "Invitati" })).toBeVisible();
      faults.push(...(await generalFaults(page, `${label} Persone @${width}x${height}`)));
      const columns = await column(page).filter({ visible: true }).count();
      // a column only on a computer (nobody to show in it: it may be absent)
      if (width < 1024 && columns !== 0) faults.push(`${label} @${width}: ${columns} side columns`);
    }
  }
  expect(faults, faults.join("\n")).toEqual([]);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Persone, alignment: one left and right edge for the cards, rows on the header's columns, three columns from 1680 (A1-A4, A10)", async ({
  page,
}) => {
  const full = await seedPersoneFull();
  const couple = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  const rows = () => page.getByTestId("guest-row");
  const anna = () => rows().filter({ hasText: "Anna Prova" });
  const listCard = () =>
    page
      .getByTestId("quick-filters")
      .locator("xpath=ancestor::div[contains(@class,'@container')][1]");

  // phone: the summary card, the filters and the group card share both edges; names start at one x
  await loginAs(page, full.w.wedding.founder, uniqueIp());
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/invitati");
    await openGroup(page, "Famiglia Prova");
    const summary = await box(page.getByTestId("presence-card").filter({ visible: true }));
    for (const [what, locator] of [
      ["list", listCard()],
      ["group card", page.getByTestId("guest-group").first()],
    ] as const) {
      const found = await box(locator);
      same(found.x, summary.x, `@${width} left of ${what}`);
      same(found.right, summary.right, `@${width} right of ${what}`);
    }
    same(
      await textX(
        page.getByRole("heading", { level: 2, name: /^Famiglia Prova/ }),
        "Famiglia Prova",
      ),
      await textX(anna(), "Anna Prova"),
      `@${width} group name / person name`,
    );
  }

  // computer: card and list, filters and rows, header and cells
  for (const width of [1024, 1280, 1440, 1680, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/invitati");
    await expect(anna()).toBeVisible();
    const card = await box(page.getByTestId("guests-summary"));
    const list = await box(listCard());
    if (width < 1680) {
      same(list.x, card.x, `@${width} left of the list card`);
    } else {
      // the card, not its section: the section is padded for focus rings and shadows
      const side = await box(column(page).locator(".shadow-card").first());
      same(list.y, card.y, `@${width} top of the list`);
      same(side.y, card.y, `@${width} top of the side column`);
      expect.soft(card.right, `@${width} summary before the list`).toBeLessThan(list.x);
      expect.soft(list.right, `@${width} list before the column`).toBeLessThan(side.x);
    }
    const search = await box(page.locator("#guest-search"));
    same(
      (await box(page.getByTestId("quick-filters").getByRole("button").first())).x,
      search.x,
      `@${width} chips / search`,
    );
    const avatar = anna().getByRole("button").first().locator("[aria-hidden]").first();
    same((await box(avatar)).x, search.x, `@${width} row avatar / search`);
    const header = page.getByTestId("column-header").first();
    if (await header.isVisible()) {
      same(await textX(header, "Nome"), await textX(anna(), "Anna Prova"), `@${width} Nome`);
      // the state starts with its dot: the whole element, not the word after it
      const state = anna()
        .getByRole("button")
        .first()
        .locator("span", { hasText: /^Viene$/ })
        .first();
      const title = await box(header.getByText("Presenza", { exact: true }));
      // under 480 px of list the answer is the last thing of the row, right aligned with its title
      if (list.width < 480)
        same(title.right, (await box(state)).right, `@${width} Presenza, right edge`);
      else same(title.x, (await box(state)).x, `@${width} Presenza`);
      const table = header.getByText("Tavolo", { exact: true });
      if (await table.isVisible())
        same(await textX(table, "Tavolo"), await textX(anna(), "Tavolo Uno"), `@${width} Tavolo`);
    }
  }

  // near-empty at 1920 (the couple and one person): the same widths as when full (A10)
  const widths = async () => [
    (await box(page.getByTestId("guests-summary"))).width,
    (await box(listCard())).width,
  ];
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/invitati");
  await expect(anna()).toBeVisible();
  const whenFull = await widths();
  await addGuest(couple, { firstName: "Anna", lastName: "Prova" });
  await page.context().clearCookies();
  await loginAs(page, couple.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await expect(rows().first()).toBeVisible();
  const nearEmpty = await widths();
  same(nearEmpty[0]!, whenFull[0]!, "summary width, near-empty / full");
  same(nearEmpty[1]!, whenFull[1]!, "list width, near-empty / full");
});

test("Persone on a phone: an open family is a block apart from the next one, also when both are open", async ({
  page,
}) => {
  const w = await seedWedding();
  for (const [group, names] of [
    ["Famiglia Prova", ["Anna", "Luca"]],
    ["Famiglia Verdi", ["Marta", "Paolo"]],
  ] as const) {
    const groupId = await addGuestGroup(w, group);
    for (const firstName of names)
      await addGuest(w, { firstName, lastName: group.split(" ")[1]!, groupId });
  }
  await loginAs(page, w.wedding.founder, uniqueIp());
  const family = (name: string) =>
    page.getByTestId("guest-group").filter({ has: page.getByRole("heading", { name }) });
  const colours = (name: string) =>
    family(name).evaluate((el) => ({
      block: getComputedStyle(el).backgroundColor,
      band: getComputedStyle(el.querySelector("h2")!).backgroundColor,
    }));
  const none = "rgba(0, 0, 0, 0)";
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/invitati");
      expect(await colours("Famiglia Prova"), "closed: plain").toEqual({ block: none, band: none });
      await openGroup(page, "Famiglia Prova");
      const open = await colours("Famiglia Prova");
      expect(open.block, "open: tinted").not.toBe(none);
      expect(open.band, "the name on a band of its own").not.toBe(none);
      expect(open.band, "darker than the people").not.toBe(open.block);
      const strip = family("Famiglia Verdi");
      await expect(strip, "a strip before the closed one").toHaveCSS("border-top-width", "8px");
      expect(await colours("Famiglia Verdi"), "the next one: plain").toEqual({
        block: none,
        band: none,
      });
      // both open: the band says where the second one begins
      await openGroup(page, "Famiglia Verdi");
      const next = await colours("Famiglia Verdi");
      expect(next.band).toBe(open.band);
      expect(next.band).not.toBe(open.block);
      await expect(strip, "its band is enough").toHaveCSS("border-top-width", "0px");
      const findings = await axeFindings(page);
      expect(findings, describeFindings(findings)).toEqual([]);
    }
  }
  // a wide list has its own bands: nothing changes there
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/invitati");
  await expect(page.getByRole("button", { name: /^Anna Prova/ }).first()).toBeVisible();
  expect(await colours("Famiglia Prova")).toEqual({ block: none, band: none });
});

test("Persone on a phone, 390x844 without notices: the list begins within 436 px (AC4)", async ({
  page,
}) => {
  const { w, groupId } = await seedPersoneFull();
  // links already sent: the usual state, without the card's "no link yet" line
  await addRsvpLink(w, { groupId }, { shared: true });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/invitati");
  await expect(page.getByTestId("date-notice").filter({ visible: true })).toHaveCount(0);
  const list = page.getByTestId("guest-group").filter({ visible: true }).first();
  await expect(list).toBeVisible();
  const first = await box(list);
  // 422 of the drawing and the 14 px the real logo row takes more
  expect(first.y, "top of the list").toBeLessThanOrEqual(436);

  // the lens stays while selecting (QA-3)
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Seleziona" }).click();
  await expect(page.getByTestId("selection-bar")).toBeVisible();
  await expect(page.getByRole("button", { name: "Aggiungi", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Cerca", exact: true }).click();
  await expect(page.getByRole("searchbox", { name: "Cerca per nome" })).toBeFocused();
  // closed without typing: who was chosen stays chosen (REV3-16)
  await openGroup(page, "Famiglia Prova");
  await page.getByRole("checkbox", { name: "Seleziona Anna Prova" }).check();
  await page.getByRole("button", { name: "Chiudi la ricerca" }).click();
  await expect(page.getByTestId("selection-bar")).toContainText("1 selezionato");
});

test("the tile 'I vostri inviti' of Home opens the Inviti tab (QA-4)", async ({ page }) => {
  const { w } = await seedPersoneFull({ scenarios: [{ kind: "fixed", date_from: romeDate(200) }] });
  await chooseDate(w); // no tiles before the day is chosen
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.setViewportSize({ width: 1280, height: 900 }); // the tile is there from 1200 px
  await page.goto("/");
  await page.getByRole("link", { name: "I vostri inviti" }).click();
  await expect(page.getByRole("tab", { name: "Inviti" })).toHaveAttribute("aria-selected", "true");
});

test("Persone with the email service on: 'Manda per email' is offered for the group and in the card of a person; nothing is sent", async ({
  page,
}) => {
  const { w } = await seedPersoneFull({ scenarios: [{ kind: "fixed", date_from: romeDate(200) }] });
  await chooseDate(w); // an invitation can be sent only once the day is chosen
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/invitati");
  await tapOwned(personRow(page, "Anna Prova"));
  await expect(column(page).getByRole("heading", { name: "Anna Prova" })).toBeVisible();
  await expect(
    column(page).getByRole("button", { name: "Manda per email", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Azioni del gruppo Famiglia Prova" }).click();
  await expect(
    page.getByRole("dialog").getByRole("button", { name: "Manda per email a Famiglia Prova" }),
  ).toBeVisible();
});
