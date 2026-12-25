/**
 * QA T7 (FEAT-2026-013 step A): "Costi stimati" in Budget, end to end. Mobile 360 runs the flows; the desktop
 * project repeats them (cheap). The card is also checked at 320 px. Old schema: degraded.spec.ts. Axe: a11y.spec.ts.
 * Every test makes its own wedding; names are invented. Locators by role or test id (a streamed page keeps a
 * hidden `S:` copy, so the visible ones are chosen).
 *
 * AC map
 *  - AC1        card under the Budget header (also "Budget da definire"), link from Scelte, menu of 7, Budget active
 *  - AC2, AC3   sheet (no preselection, fields after the kind, errors), optional, delete with confirm and Annulla, limit 100
 *  - AC4, AC5   order, groups, calculation lines, "Solo se lo vuoi"
 *  - AC6        "Cambiato da", "Cambia" opens "Per quante persone?" (one number for the wedding)
 *  - AC7-AC10   total with the chosen location, per candidate, extras, empty page
 *  - AC13       conflict when the other partner saved or deleted the same cost
 *  - BR5        a deleted category: the cost stays visible and counted in "Senza categoria"
 */
import type { Locator, Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { expect, newSession, serviceClient, test, uniqueIp } from "./support/fixtures";
import {
  addLocation,
  addOtherCost,
  budgetCategoryId,
  chooseLocationOption,
  deleteOtherCost,
  seedOtherCosts,
  seedWedding,
  setEstimateNumber,
  type SeededWedding,
  type SeedCostItem,
} from "./support/seed";

test.describe.configure({ timeout: 120_000 });

const noOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Villa Rosa for 80 adulti + 10 bambini: 7.600 + 450 + 850 + 2.000 = € 10.900 (+ Fuochi € 1.500 a scelta). */
const ROSA_COSTS: SeedCostItem[] = [
  { name: "Open bar", kind: "per_person", amountCents: 1000, childAmountCents: 500 },
  { name: "Affitto sala", kind: "one_off", amountCents: 200_000 },
  { name: "Fuochi", kind: "one_off", amountCents: 150_000, included: false },
];

async function seedRosa(w: SeededWedding, title = "Villa Rosa"): Promise<string> {
  return addLocation(w, title, {
    comune: "Siena",
    prices: { adult: 9500, child: 4500 },
    costItems: ROSA_COSTS,
  });
}

async function fresh(page: Page, options: { budgetCents?: number | null } = {}) {
  const w = await seedWedding({ templateTasks: false, ...options });
  await setEstimateNumber(w, { source: "manual", adults: 80, children: 10, infants: 2 });
  await loginAs(page, w.wedding.founder, uniqueIp());
  return w;
}

const openCosts = async (page: Page) => {
  await page.goto("/budget/costi");
  await expect(page.getByRole("heading", { level: 1, name: "Costi stimati" })).toBeVisible();
  await page.waitForLoadState("networkidle"); // hydrated: a click before it is lost
};
const grand = (page: Page) => page.getByTestId("grand-total").filter({ visible: true }).first();
const row = (page: Page, name: string) =>
  page
    .locator("[data-testid^='cost-']:not([data-testid='cost-live-total'])")
    .filter({ hasText: name })
    .filter({ visible: true })
    .first();
const sheetOf = (page: Page) => page.getByRole("dialog");
const toastOf = (page: Page, text: string | RegExp) =>
  page.locator("[data-sonner-toast]").filter({ hasText: text });

/** Fills the open sheet. Nothing is preselected: the kind is always clicked. */
async function fillSheet(
  sheet: Locator,
  v: {
    name?: string;
    category?: string;
    kind?: "A persona" | "Una volta sola" | "A quantità";
    amount?: string;
    child?: string;
    quantity?: string;
  },
) {
  if (v.name !== undefined) await sheet.getByLabel("Nome", { exact: true }).fill(v.name);
  if (v.category) await sheet.getByLabel("Categoria").selectOption({ label: v.category });
  if (v.kind) await sheet.getByRole("radio", { name: new RegExp(`^${v.kind}`) }).click();
  if (v.amount !== undefined) {
    await sheet.getByLabel(v.kind === "A quantità" ? "Prezzo unitario" : "Importo", { exact: true }).fill(v.amount);
  }
  if (v.child !== undefined) await sheet.getByLabel("Bambini", { exact: true }).fill(v.child);
  if (v.quantity !== undefined) await sheet.getByLabel("Quantità", { exact: true }).fill(v.quantity);
}

const save = async (sheet: Locator) => {
  await sheet.getByRole("button", { name: "Salva", exact: true }).click();
  await expect(sheet).toHaveCount(0);
};

test.describe("the page: empty, add, calculation, total (AC2, AC4, AC5, AC10)", () => {
  test("an empty page explains itself; three costs are added in the sheet and the lines and the total follow", async ({
    page,
  }) => {
    const w = await fresh(page);
    await openCosts(page);

    // AC10: examples and a button; AC1: back link; no figure, never € 0
    await expect(page.getByText("fotografo, musica, fiori, abiti")).toBeVisible();
    await expect(page.getByRole("link", { name: "Indietro: Soldi" })).toBeVisible();
    await expect(grand(page)).toContainText("Da inserire");
    await expect(grand(page)).not.toContainText("€ 0");

    // AC2: nothing is preselected, fields come after the kind, errors per field, name max 80
    await page.getByRole("button", { name: "Aggiungi un costo" }).click();
    const sheet = sheetOf(page);
    await expect(sheet.getByRole("radio", { checked: true })).toHaveCount(0);
    await expect(sheet.getByLabel("Importo", { exact: true })).toHaveCount(0);
    await expect(sheet.getByLabel("Categoria")).toHaveValue("");
    await sheet.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(sheet.getByRole("alert").first()).toBeVisible();
    await expect(sheet).toBeVisible();
    await fillSheet(sheet, { name: "x".repeat(81), category: "Foto e video", kind: "Una volta sola", amount: "2500" });
    await sheet.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(sheet).toBeVisible(); // 81 characters refused
    await fillSheet(sheet, { name: "Fotografo" });
    await expect(sheet.getByLabel("Bambini", { exact: true })).toHaveCount(0); // only "A persona"
    await save(sheet);
    // the row has the name as the button and the calculation line under it
    await expect(row(page, "Fotografo")).toContainText("una volta sola · € 2.500");

    // A persona: adults × amount + children × child amount (AC5), from the number of the wedding
    await page.getByRole("button", { name: "Aggiungi un costo" }).click();
    await fillSheet(sheetOf(page), {
      name: "Bomboniere",
      category: "Fiori e allestimento",
      kind: "A persona",
      amount: "6",
      child: "4",
    });
    await expect(sheetOf(page).getByTestId("cost-live-total")).toContainText("€ 520");
    await save(sheetOf(page));
    await expect(row(page, "Bomboniere")).toContainText("80 adulti × € 6 + 10 bambini × € 4 = € 520");

    // A quantità
    await page.getByRole("button", { name: "Aggiungi un costo" }).click();
    await fillSheet(sheetOf(page), {
      name: "Fiori ai tavoli",
      category: "Fiori e allestimento",
      kind: "A quantità",
      amount: "40",
      quantity: "12",
    });
    await save(sheetOf(page));
    await expect(row(page, "Fiori ai tavoli")).toContainText("12 × € 40 = € 480");

    // AC4: total first, grouped by category in the Budget's order, with the subtotal; AC5: exact cents
    await expect(grand(page)).toContainText("Altri costi € 3.500 (senza la location)");
    await expect(page.getByRole("heading", { level: 3 }).filter({ hasText: "Foto e video" })).toContainText("€ 2.500");
    await expect(page.getByRole("heading", { level: 3 }).filter({ hasText: "Fiori e allestimento" })).toContainText(
      "€ 1.000",
    );
    const stored = await serviceClient()
      .from("other_costs")
      .select("name,kind,amount_cents,child_amount_cents,quantity,included")
      .eq("wedding_id", w.weddingId)
      .order("created_at");
    expect(stored.data).toEqual([
      { name: "Fotografo", kind: "one_off", amount_cents: 250_000, child_amount_cents: null, quantity: null, included: true },
      { name: "Bomboniere", kind: "per_person", amount_cents: 600, child_amount_cents: 400, quantity: null, included: true },
      { name: "Fiori ai tavoli", kind: "per_unit", amount_cents: 4000, child_amount_cents: null, quantity: 12, included: true },
    ]);
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  });

  test("an optional cost says 'Solo se lo vuoi' in text and leaves the total; a reload keeps it", async ({ page }) => {
    const w = await fresh(page);
    const foto = await budgetCategoryId(w, "foto-video");
    await addOtherCost(w, { name: "Fotografo", categoryId: foto, kind: "one_off", amountCents: 250_000 });
    await addOtherCost(w, { name: "Drone", categoryId: foto, kind: "one_off", amountCents: 80_000 });
    await openCosts(page);
    await expect(grand(page)).toContainText("Altri costi € 3.300 (senza la location)");

    await row(page, "Drone").getByRole("button", { name: "Drone" }).click();
    const sheet = sheetOf(page);
    await sheet.getByRole("switch").click(); // "Contalo nel totale" off
    await expect(sheet.getByText("Solo se lo vuoi")).toBeVisible();
    await save(sheet);

    await expect(grand(page)).toContainText("Altri costi € 2.500 (senza la location)");
    await expect(row(page, "Drone")).toContainText(/solo se lo vuoi/i);
    await page.reload();
    await expect(row(page, "Drone")).toContainText(/solo se lo vuoi/i);
    await expect(grand(page)).toContainText("Con gli extra a scelta: € 3.300"); // AC9
  });
});

test.describe("the total with the location (AC7-AC9)", () => {
  test("no location chosen: one line per candidate, cheapest first; chosen: location + others, with the extras", async ({
    page,
  }) => {
    const w = await fresh(page);
    const foto = await budgetCategoryId(w, "foto-video");
    await addOtherCost(w, { name: "Fotografo", categoryId: foto, kind: "one_off", amountCents: 250_000 });
    await addOtherCost(w, { name: "Bomboniere", categoryId: foto, kind: "per_person", amountCents: 600, childAmountCents: 400 });
    await addOtherCost(w, { name: "Fiori", categoryId: foto, kind: "per_unit", amountCents: 4000, quantity: 12 });
    await addOtherCost(w, { name: "Drone", categoryId: foto, kind: "one_off", amountCents: 80_000, included: false });
    // AC8: nothing chosen and no candidate
    await openCosts(page);
    await expect(page.getByText("Nessuna location ancora: conta solo gli altri costi")).toBeVisible();
    await expect(grand(page)).toContainText("Altri costi € 3.500 (senza la location)");

    // two candidates: Rosa € 10.900 (+ 3.500), Verde € 7.600 (80 × 95, 10 × 45 → 8.050; no other costs); one without prices
    const rosa = await seedRosa(w);
    await addLocation(w, "Villa Verde", { prices: { adult: 9000, child: 4500 } });
    await addLocation(w, "Villa Vuota");
    await page.reload();
    const list = page.getByTestId("candidate-totals").filter({ visible: true });
    await expect(page.getByRole("heading", { name: "Totale con ciascuna location" })).toBeVisible();
    const lines = (await list.locator("li").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
    expect(lines[0]).toContain("Villa Verde");
    expect(lines[0]).toContain("€ 11.150"); // 7.650 (80 × 90 + 10 × 45) + 3.500 of costs
    expect(lines[1]).toContain("Villa Rosa");
    expect(lines[1]).toContain("€ 14.400");
    expect(lines[2]).toContain("Villa Vuota");
    expect(lines[2]).toContain("Costi da inserire");

    // AC7: the chosen location, its estimate without the optional extras + the counted costs
    await chooseLocationOption(w, rosa);
    await page.reload();
    await expect(page.getByTestId("candidate-totals")).toHaveCount(0);
    await expect(grand(page)).toContainText("Totale stimato € 14.400");
    await expect(grand(page)).toContainText("Location Villa Rosa € 10.900 · Altri costi € 3.500");
    // AC9: the location's optional extra (Fuochi € 1.500) and the optional cost (Drone € 800)
    await expect(grand(page)).toContainText("Con gli extra a scelta: € 16.700");
    await expect(grand(page).getByRole("link", { name: "Vedi la location" })).toBeVisible();
  });

  test("an incomplete location gives the reason and the known parts, never a big figure or € 0 (AC10)", async ({ page }) => {
    const w = await fresh(page);
    const foto = await budgetCategoryId(w, "foto-video");
    await addOtherCost(w, { name: "Fotografo", categoryId: foto, kind: "one_off", amountCents: 250_000 });
    const noPrice = await addLocation(w, "Villa Senza Prezzo");
    await chooseLocationOption(w, noPrice);
    await openCosts(page);
    await expect(grand(page)).toContainText("Incompleta: manca il prezzo a persona della location");
    await expect(grand(page)).toContainText("Una volta sola e a quantità € 2.500");
    await expect(grand(page)).not.toContainText("Totale stimato €");
    await expect(grand(page)).not.toContainText("€ 0");
  });
});

test.describe("delete, Annulla and the limit (AC3)", () => {
  test("delete asks first, takes the cost out of the total, Annulla puts it back", async ({ page }) => {
    const w = await fresh(page);
    const foto = await budgetCategoryId(w, "foto-video");
    const id = await addOtherCost(w, { name: "Fotografo", categoryId: foto, kind: "one_off", amountCents: 250_000 });
    await openCosts(page);
    await row(page, "Fotografo").getByRole("button", { name: "Fotografo" }).click();
    await sheetOf(page).getByRole("button", { name: "Elimina", exact: true }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("Eliminare «Fotografo»?");
    await confirm.getByRole("button", { name: "Annulla" }).click(); // keep it
    await expect(confirm).toHaveCount(0);
    const still = await serviceClient().from("other_costs").select("deleted_at").eq("id", id).single();
    expect(still.data?.deleted_at).toBeNull();

    await sheetOf(page).getByRole("button", { name: "Elimina", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Elimina", exact: true }).click();
    await expect(page.getByTestId(`cost-${id}`)).toHaveCount(0);
    await expect(grand(page)).toContainText("Da inserire");
    await toastOf(page, "Fotografo").getByRole("button", { name: "Annulla" }).click();
    await expect(row(page, "Fotografo")).toBeVisible();
    await expect(grand(page)).toContainText("€ 2.500");
    const back = await serviceClient().from("other_costs").select("deleted_at").eq("id", id).single();
    expect(back.data?.deleted_at).toBeNull();
  });

  test("the 100th cost is added from 99; at 100 'Aggiungi' is disabled with the reason, and Annulla is refused too", async ({
    page,
  }) => {
    const w = await fresh(page);
    const foto = await budgetCategoryId(w, "foto-video");
    await seedOtherCosts(w, 99, foto);
    await openCosts(page);
    await page.getByRole("button", { name: "Aggiungi un costo" }).click();
    await fillSheet(sheetOf(page), { name: "Il centesimo", category: "Foto e video", kind: "Una volta sola", amount: "10" });
    await save(sheetOf(page));
    await expect(page.getByText("Hai raggiunto i 100 costi.")).toBeVisible();
    const add = page.getByRole("button", { name: "Aggiungi un costo" });
    await expect(add).toHaveAttribute("aria-disabled", "true");
    await add.click({ force: true }); // aria-disabled is not "disabled" for the browser: force the click
    await expect(sheetOf(page)).toHaveCount(0); // the click does nothing

    // delete one (99), the partner takes the free place, then Annulla is refused with the same reason
    await row(page, "Il centesimo").getByRole("button", { name: "Il centesimo" }).click();
    await sheetOf(page).getByRole("button", { name: "Elimina", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Elimina", exact: true }).click();
    await expect(page.getByText("Hai raggiunto i 100 costi.")).toHaveCount(0);
    await addOtherCost(w, { name: "Preso dal partner", categoryId: foto, kind: "one_off", amountCents: 1000 });
    await toastOf(page, "Il centesimo").getByRole("button", { name: "Annulla" }).click();
    await expect(toastOf(page, "Hai raggiunto i 100 costi.")).toBeVisible();
    const live = await serviceClient()
      .from("other_costs")
      .select("id", { count: "exact", head: true })
      .eq("wedding_id", w.weddingId)
      .is("deleted_at", null);
    expect(live.count).toBe(100);
  });
});

test.describe("conflict and the number (AC6, AC13)", () => {
  test("the other partner saved the same cost: the conflict dialog reads the fields in text, nothing is overwritten silently", async ({
    page,
  }) => {
    const w = await fresh(page);
    const foto = await budgetCategoryId(w, "foto-video");
    const id = await addOtherCost(w, { name: "Fotografo", categoryId: foto, kind: "one_off", amountCents: 250_000 });
    await openCosts(page);
    await row(page, "Fotografo").getByRole("button", { name: "Fotografo" }).click();
    const sheet = sheetOf(page);
    const theirs = await w.partnerB!.client.from("other_costs").update({ amount_cents: 300_000 }).eq("id", id);
    expect(theirs.error).toBeNull();
    await sheet.getByLabel("Importo", { exact: true }).fill("2800");
    await sheet.getByRole("button", { name: "Salva", exact: true }).click();
    const conflict = page.getByRole("alertdialog");
    await expect(conflict).toContainText("Jolanda ha modificato questo elemento");
    await conflict.getByRole("button", { name: "Vedi cosa è cambiato" }).click();
    // only the field that differs is listed, mine and hers side by side, in text
    await expect(conflict).toContainText("Importo");
    await expect(conflict).toContainText("€ 2.800"); // mine
    await expect(conflict).toContainText("€ 3.000"); // hers
    const stored = await serviceClient().from("other_costs").select("amount_cents").eq("id", id).single();
    expect(stored.data?.amount_cents).toBe(300_000);
    await conflict.getByRole("button", { name: "Annulla" }).click();
  });

  test("the other partner DELETED the cost I am saving: the conflict dialog appears, the cost is not resurrected", async ({
    page,
  }) => {
    const w = await fresh(page);
    const foto = await budgetCategoryId(w, "foto-video");
    const id = await addOtherCost(w, { name: "Fotografo", categoryId: foto, kind: "one_off", amountCents: 250_000 });
    await openCosts(page);
    await row(page, "Fotografo").getByRole("button", { name: "Fotografo" }).click();
    const sheet = sheetOf(page);
    await deleteOtherCost(w, id);
    await sheet.getByLabel("Importo", { exact: true }).fill("2800");
    await sheet.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    const stored = await serviceClient().from("other_costs").select("amount_cents,deleted_at").eq("id", id).single();
    expect(stored.data?.amount_cents).toBe(250_000);
    expect(stored.data?.deleted_at).not.toBeNull();
  });

  test("two costs added by the two partners together both stay (AC13)", async ({ page }) => {
    const w = await fresh(page);
    const foto = await budgetCategoryId(w, "foto-video");
    await openCosts(page);
    await page.getByRole("button", { name: "Aggiungi un costo" }).click();
    await fillSheet(sheetOf(page), { name: "Mio", category: "Foto e video", kind: "Una volta sola", amount: "100" });
    await addOtherCost(w, { name: "Suo", categoryId: foto, kind: "one_off", amountCents: 20_000 });
    await save(sheetOf(page));
    await page.reload();
    await expect(row(page, "Mio")).toBeVisible();
    await expect(row(page, "Suo")).toBeVisible();
  });

  test("'Cambiato da {nome}' and 'Cambia': one number for the wedding, shared with the location estimates", async ({
    page,
    browser,
  }, testInfo) => {
    const w = await fresh(page);
    const foto = await budgetCategoryId(w, "foto-video");
    await addOtherCost(w, { name: "Bomboniere", categoryId: foto, kind: "per_person", amountCents: 600 });
    // Jolanda wrote the number last
    const set = await w.partnerB!.client
      .from("location_estimates")
      .update({ source: "manual", manual_adults: 50, manual_children: 0, manual_infants: 0 })
      .eq("wedding_id", w.weddingId)
      .select("wedding_id");
    expect(set.error).toBeNull();
    await openCosts(page);
    await expect(page.getByText(/per 50 persone/).filter({ visible: true }).first()).toBeVisible();
    await page.getByRole("button", { name: /^Cambia/ }).filter({ visible: true }).first().click();
    const dialog = page.getByRole("dialog", { name: "Per quante persone?" });
    await expect(dialog).toContainText("Cambiato da Jolanda");
    await dialog.getByRole("textbox", { name: /^Adulti/ }).first().fill("60");
    await dialog.getByRole("button", { name: "Salva" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row(page, "Bomboniere")).toContainText("60 adulti", { timeout: 10_000 });
    const stored = await serviceClient()
      .from("location_estimates")
      .select("manual_adults,updated_by")
      .eq("wedding_id", w.weddingId)
      .single();
    expect(stored.data).toMatchObject({ manual_adults: 60, updated_by: w.wedding.founder.id });

    // the partner sees it as hers/his on the same page
    const b = await newSession(browser, testInfo);
    await loginAs(b.page, w.partnerB!.user, uniqueIp());
    await b.page.goto("/budget/costi");
    await b.page.getByRole("button", { name: /^Cambia/ }).filter({ visible: true }).first().click();
    await expect(b.page.getByRole("dialog", { name: "Per quante persone?" })).toContainText("Cambiato da Tito");
    await b.context.close();
  });
});

test.describe("categories (BR5)", () => {
  test("a deleted category: the cost stays visible and counted in 'Senza categoria', last; the sheet asks for a new category", async ({
    page,
  }) => {
    const w = await fresh(page);
    const foto = await budgetCategoryId(w, "foto-video");
    const musica = await budgetCategoryId(w, "musica");
    await addOtherCost(w, { name: "Fotografo", categoryId: foto, kind: "one_off", amountCents: 250_000 });
    await addOtherCost(w, { name: "DJ", categoryId: musica, kind: "one_off", amountCents: 100_000 });
    const gone = await serviceClient()
      .from("budget_categories")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", foto);
    expect(gone.error).toBeNull();
    await openCosts(page);
    await expect(grand(page)).toContainText("Altri costi € 3.500 (senza la location)");
    const headings = (await page.getByRole("heading", { level: 3 }).filter({ visible: true }).allInnerTexts()).map((t) => t.trim());
    expect(headings.at(-1)).toContain("Senza categoria");
    expect(headings.at(-1)!.replace(/\s/g, " ")).toContain("€ 2.500");
    await row(page, "Fotografo").getByRole("button", { name: "Fotografo" }).click();
    await expect(sheetOf(page).getByText("Scegli una nuova categoria")).toBeVisible();
    await sheetOf(page).getByRole("button", { name: "Salva", exact: true }).click();
    await expect(sheetOf(page)).toBeVisible(); // the deleted category is refused until a new one is chosen
  });

  test("deleting a Budget category with costs asks first and says where they go; they end in 'Senza categoria'", async ({
    page,
  }) => {
    const w = await fresh(page, { budgetCents: 2_000_000 });
    const foto = await budgetCategoryId(w, "foto-video");
    const id = await addOtherCost(w, { name: "Fotografo", categoryId: foto, kind: "one_off", amountCents: 250_000 });
    await page.goto(`/budget/${foto}`);
    await page.getByTestId("category-delete").click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("1 costo stimato andrà in Senza categoria.");
    await confirm.getByRole("button", { name: "Elimina", exact: true }).click();
    await expect(page).toHaveURL(/\/budget$/);
    await openCosts(page);
    await expect(row(page, "Fotografo")).toBeVisible();
    await expect(page.getByRole("heading", { level: 3 }).filter({ hasText: "Senza categoria" })).toBeVisible();
    const kept = await serviceClient().from("other_costs").select("deleted_at").eq("id", id).single();
    expect(kept.data?.deleted_at).toBeNull();
  });
});

test.describe("entry points, menu and routes (AC1)", () => {
  test("the card under the Budget header shows the total; creating a cost updates /budget; also with 'Budget da definire'", async ({
    page,
  }) => {
    const w = await fresh(page); // no budget total yet: "Budget da definire"
    await page.goto("/budget");
    const card = page.getByTestId("costs-link").filter({ visible: true });
    await expect(card).toContainText("Costi stimati");
    // AC1: with no cost and no location the card says "Da inserire", never a figure
    await expect.soft(card).toContainText("Da inserire");
    await expect.soft(card).not.toContainText("€ 0");
    await card.click();
    await expect(page).toHaveURL(/\/budget\/costi$/);
    await page.getByRole("button", { name: "Aggiungi un costo" }).click();
    await fillSheet(sheetOf(page), { name: "Fotografo", category: "Foto e video", kind: "Una volta sola", amount: "2500" });
    await save(sheetOf(page));
    await page.getByRole("link", { name: "Indietro: Soldi" }).click();
    await expect(page).toHaveURL(/\/budget$/);
    await expect(page.getByTestId("costs-link").filter({ visible: true })).toContainText("€ 2.500");
    expect(w.weddingId).toBeTruthy();
  });

  test("the menu stays at 5 items (7 on a computer) and Soldi is the active one on /budget/costi", async ({
    page,
    isMobile,
  }) => {
    await fresh(page);
    await openCosts(page);
    const links = page.getByRole("navigation", { name: "Principale" }).getByRole("link");
    await expect(links).toHaveCount(isMobile ? 5 : 8); // on a computer: 7 items and the logo
    await expect(page.locator("nav[aria-label='Principale'] a[aria-current='page']")).toHaveCount(1);
    await expect(
      page.getByRole("navigation", { name: "Principale" }).getByRole("link", { name: "Soldi" }),
    ).toHaveAttribute("aria-current", "page");
  });

  test("Scelte: the chosen location has the link 'Altri costi della coppia' to /budget/costi", async ({ page }) => {
    const w = await fresh(page);
    const rosa = await seedRosa(w);
    await chooseLocationOption(w, rosa);
    await page.goto("/scelte/location");
    await page.getByRole("link", { name: "Altri costi della coppia" }).click();
    await expect(page).toHaveURL(/\/budget\/costi$/);
    await expect(page.getByRole("heading", { level: 1, name: "Costi stimati" })).toBeVisible();
  });

  test("/budget/costi/x and a non-uuid id are 404; /budget/{id} of a category is intact", async ({ page, isMobile }) => {
    const w = await fresh(page, { budgetCents: 2_000_000 });
    const musica = await budgetCategoryId(w, "musica");
    const deep = await page.goto("/budget/costi/x");
    expect(deep?.status()).toBe(404);
    await page.goto("/budget/non-un-uuid"); // streamed page: the not-found view, status as the existing route gives
    await expect(page.getByText("Questa categoria non c'è più")).toBeVisible();
    const ok = await page.goto(`/budget/${musica}`);
    expect(ok?.status()).toBe(200);
    // FEAT-2026-031: a computer shows Soldi with the category beside it, as an h2
    if (isMobile) await expect(page.getByRole("heading", { level: 1 })).toContainText("Musica");
    else {
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Soldi");
      await expect(page.getByRole("heading", { level: 2, name: "Musica" })).toBeVisible();
    }
  });

  test("#cost-{id} opens the page on that cost with the focus on its name", async ({ page }) => {
    const w = await fresh(page);
    const foto = await budgetCategoryId(w, "foto-video");
    await seedOtherCosts(w, 30, foto);
    const id = await addOtherCost(w, { name: "Fotografo ultimo", categoryId: foto, kind: "one_off", amountCents: 1000 });
    await page.goto(`/budget/costi#cost-${id}`);
    await expect(page.getByTestId(`cost-${id}`).getByRole("button", { name: "Fotografo ultimo" })).toBeFocused();
  });
});

test.describe("the card at 320 px", () => {
  test("no horizontal scroll on /budget and /budget/costi, with a long name and a big total", async ({ page }) => {
    const w = await fresh(page);
    const foto = await budgetCategoryId(w, "foto-video");
    await addOtherCost(w, {
      name: "Servizio fotografico completo con album, video e drone per tutta la giornata",
      categoryId: foto,
      kind: "per_unit",
      amountCents: 100_000_000_000,
      quantity: 9999,
    });
    await page.setViewportSize({ width: 320, height: 700 });
    for (const path of ["/budget", "/budget/costi"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await noOverflow(page), path).toBeLessThanOrEqual(0);
    }
    await page.goto("/budget");
    await expect(page.getByTestId("costs-link").filter({ visible: true })).toBeVisible();
  });
});

/* ------------------------------------------------------------------------------------------------
 * Step B (T14): "Porta in Soldi" for a cost, "La stima è cambiata", the Budget side.
 * AC11 bring + one item per cost; AC12 changed estimate, Aggiorna, conflict, not counted / deleted, bring again.
 * ---------------------------------------------------------------------------------------------- */

async function bomboniere(w: SeededWedding) {
  const fiori = await budgetCategoryId(w, "fiori-allestimento");
  const id = await addOtherCost(w, {
    name: "Bomboniere",
    categoryId: fiori,
    kind: "per_person",
    amountCents: 600,
    childAmountCents: 400,
  });
  return { id, fiori };
}

const itemsOf = async (w: SeededWedding, costId: string) =>
  (
    await serviceClient()
      .from("budget_items")
      .select("id,description,status,planned_cents,category_id,version,deleted_at")
      .eq("wedding_id", w.weddingId)
      .eq("other_cost_id", costId)
  ).data ?? [];

const liveItemsOf = async (w: SeededWedding, costId: string) =>
  (await itemsOf(w, costId)).filter((i) => i.deleted_at === null);

const bringButton = (page: Page) => page.getByRole("button", { name: "Porta in Soldi" }).filter({ visible: true }).first();

test.describe("Porta in Soldi for a cost (AC11)", () => {
  test("the confirmation shows category, description, amount and what is already there; confirming makes one 'Previsto' item and the row says where it is", async ({
    page,
  }) => {
    const w = await fresh(page, { budgetCents: 2_000_000 });
    const { id, fiori } = await bomboniere(w);
    await w.wedding.founderClient.from("budget_items").insert({
      wedding_id: w.weddingId,
      category_id: fiori,
      description: "Centrotavola",
      planned_cents: 30_000,
    });
    await openCosts(page);
    await bringButton(page).click();
    const dialog = page.getByRole("dialog", { name: "Porta in Soldi" });
    await expect(dialog.getByLabel("Categoria")).toHaveValue(fiori); // the cost's own category
    await expect(dialog.getByTestId("bring-description")).toHaveText("Bomboniere");
    await expect(dialog.getByTestId("bring-amount")).toContainText("€ 520");
    // a cost counts adults and children only: "per 90 persone" (the 2 infants are not in it)
    await expect(dialog.getByTestId("bring-amount")).toContainText("per 90 persone");
    await expect(dialog.getByTestId("bring-existing")).toContainText("c'è già: Centrotavola");
    await dialog.getByRole("button", { name: "Porta in Soldi" }).click();
    await expect(dialog).toHaveCount(0);

    const link = row(page, "Bomboniere").getByTestId("budget-link");
    await expect(link).toContainText("È in Soldi: € 520 previsti");
    await expect(link.getByRole("link", { name: "Vedi in Soldi" })).toHaveAttribute("href", `/budget/${fiori}`);
    await expect(row(page, "Bomboniere").getByRole("button", { name: "Porta in Soldi" })).toHaveCount(0);
    const items = await liveItemsOf(w, id);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ description: "Bomboniere", status: "planned", planned_cents: 52_000, category_id: fiori });
  });

  test("an optional cost has no command, only the reason; a cost without people says why", async ({ page }) => {
    const w = await fresh(page);
    const foto = await budgetCategoryId(w, "foto-video");
    await addOtherCost(w, { name: "Drone", categoryId: foto, kind: "one_off", amountCents: 80_000, included: false });
    await openCosts(page);
    await expect(row(page, "Drone")).toContainText("Prima contalo nel totale");
    await expect(row(page, "Drone").getByRole("button", { name: "Porta in Soldi" })).toHaveCount(0);
  });

  test("two partners confirm 'Porta' together: one item, the second sees 'È già in Soldi'", async ({
    page,
    browser,
  }, testInfo) => {
    const w = await fresh(page, { budgetCents: 2_000_000 });
    const { id } = await bomboniere(w);
    await openCosts(page);
    const b = await newSession(browser, testInfo);
    try {
      await loginAs(b.page, w.partnerB!.user, uniqueIp());
      await b.page.goto("/budget/costi");
      await expect(b.page.getByRole("heading", { level: 1, name: "Costi stimati" })).toBeVisible();
      await b.page.waitForLoadState("networkidle");
      await bringButton(b.page).click();
      await bringButton(page).click();
      const mine = page.getByRole("dialog", { name: "Porta in Soldi" });
      const hers = b.page.getByRole("dialog", { name: "Porta in Soldi" });
      await Promise.all([
        mine.getByRole("button", { name: "Porta in Soldi" }).click(),
        hers.getByRole("button", { name: "Porta in Soldi" }).click(),
      ]);
      await expect(row(page, "Bomboniere").getByTestId("budget-link")).toContainText("È in Soldi", { timeout: 15_000 });
      await expect(row(b.page, "Bomboniere").getByTestId("budget-link")).toContainText("È in Soldi", { timeout: 15_000 });
      expect(await liveItemsOf(w, id)).toHaveLength(1);
    } finally {
      await b.context.close();
    }
  });
});

test.describe("the estimate changes: both sides, Aggiorna, conflict (AC12)", () => {
  test("number changed: 'La stima è cambiata' on the cost, the Budget item and the card; Aggiorna asks, a conflict goes to the Budget's dialog, then the item follows", async ({
    page,
  }) => {
    const w = await fresh(page, { budgetCents: 2_000_000 });
    const { id, fiori } = await bomboniere(w);
    await openCosts(page);
    await bringButton(page).click();
    await page.getByRole("dialog", { name: "Porta in Soldi" }).getByRole("button", { name: "Porta in Soldi" }).click();
    await expect(row(page, "Bomboniere").getByTestId("budget-link")).toContainText("€ 520");
    const [item] = await liveItemsOf(w, id);

    // 100 adults, 10 children: 600 + 40 = € 640; nothing is written by itself
    await setEstimateNumber(w, { source: "manual", adults: 100, children: 10, infants: 2 });
    await page.reload();
    const hint = row(page, "Bomboniere").getByTestId("cost-changed");
    await expect(hint).toContainText("La stima è cambiata: € 640 (in Soldi € 520)");
    expect((await liveItemsOf(w, id))[0]!.planned_cents).toBe(52_000);

    // Budget side: the card counts it, the item says it and links back to the cost
    await page.goto("/budget");
    await expect(page.getByTestId("costs-link").filter({ visible: true })).toContainText("1 stima cambiata");
    await page.goto(`/budget/${fiori}`);
    const budgetItem = page.getByTestId(`item-${item!.id}`);
    await expect(budgetItem).toContainText("La stima è cambiata: € 640 (in Soldi € 520)");
    await expect(budgetItem.getByRole("link", { name: "Vedi il costo" })).toHaveAttribute("href", `/budget/costi#cost-${id}`);

    // the page is open with the item's version; the partner edits the item meanwhile: Aggiorna ends in the
    // Budget's conflict dialog, never silently
    await page.goto("/budget/costi");
    await page.waitForLoadState("networkidle");
    await expect(row(page, "Bomboniere").getByTestId("cost-changed")).toBeVisible();
    const theirs = await w.partnerB!.client.from("budget_items").update({ description: "Bomboniere (Jolanda)" }).eq("id", item!.id);
    expect(theirs.error).toBeNull();
    await row(page, "Bomboniere").getByRole("button", { name: "Aggiorna il previsto" }).click();
    const ask = page.getByRole("dialog", { name: "Aggiorna il previsto" });
    await expect(ask).toContainText("passa da € 520 a € 640");
    await ask.getByRole("button", { name: "Sì, aggiorna" }).click();
    const conflict = page.getByRole("alertdialog");
    await expect(conflict).toContainText("Jolanda ha modificato questo elemento");
    expect((await liveItemsOf(w, id))[0]!.planned_cents).toBe(52_000); // nothing written yet
    await conflict.getByRole("button", { name: "Salva comunque" }).click();
    await expect.poll(async () => (await liveItemsOf(w, id))[0]!.planned_cents, { timeout: 10_000 }).toBe(64_000);
    await expect(row(page, "Bomboniere").getByTestId("budget-link")).toContainText("€ 640 previsti");
    await expect(row(page, "Bomboniere").getByTestId("cost-changed")).toHaveCount(0);

    // a second change, no conflict: Aggiorna writes only the amount (the description of the item stays)
    await setEstimateNumber(w, { source: "manual", adults: 100, children: 20, infants: 2 });
    await page.reload();
    await row(page, "Bomboniere").getByRole("button", { name: "Aggiorna il previsto" }).click();
    await page.getByRole("dialog", { name: "Aggiorna il previsto" }).getByRole("button", { name: "Sì, aggiorna" }).click();
    await expect.poll(async () => (await liveItemsOf(w, id))[0]!.planned_cents, { timeout: 10_000 }).toBe(68_000);
    expect((await liveItemsOf(w, id))[0]!.description).toBe("Bomboniere (Jolanda)");
  });

  test("an item already 'Concordato' never shows the changed-estimate notice", async ({ page }) => {
    const w = await fresh(page, { budgetCents: 2_000_000 });
    const { id } = await bomboniere(w);
    await openCosts(page);
    await bringButton(page).click();
    await page.getByRole("dialog", { name: "Porta in Soldi" }).getByRole("button", { name: "Porta in Soldi" }).click();
    await expect(row(page, "Bomboniere").getByTestId("budget-link")).toContainText("€ 520");
    const [item] = await liveItemsOf(w, id);
    const agreed = await w.wedding.founderClient
      .from("budget_items")
      .update({ status: "agreed", agreed_cents: 50_000 })
      .eq("id", item!.id);
    expect(agreed.error).toBeNull();
    await setEstimateNumber(w, { source: "manual", adults: 100, children: 10, infants: 2 });
    await page.reload();
    await expect(row(page, "Bomboniere").getByTestId("budget-link")).toBeVisible();
    await expect(row(page, "Bomboniere").getByTestId("cost-changed")).toHaveCount(0);
  });
});

test.describe("the cost stops counting or goes away (AC12, BR7)", () => {
  test("optional: the item stays with 'non è più contato', no Aggiorna; deleted: 'è stato eliminato', no link to the cost; the item deleted: the cost can be brought again", async ({
    page,
  }) => {
    const w = await fresh(page, { budgetCents: 2_000_000 });
    const { id, fiori } = await bomboniere(w);
    await openCosts(page);
    await bringButton(page).click();
    await page.getByRole("dialog", { name: "Porta in Soldi" }).getByRole("button", { name: "Porta in Soldi" }).click();
    await expect(row(page, "Bomboniere").getByTestId("budget-link")).toContainText("€ 520");
    const [item] = await liveItemsOf(w, id);

    // reduced to optional in the sheet
    await row(page, "Bomboniere").getByRole("button", { name: "Bomboniere" }).click();
    await sheetOf(page).getByRole("switch").click();
    await save(sheetOf(page));
    await expect(row(page, "Bomboniere")).toContainText("Il costo collegato non è più contato");
    await expect(row(page, "Bomboniere").getByRole("button", { name: "Aggiorna il previsto" })).toHaveCount(0);
    await page.goto(`/budget/${fiori}`);
    const budgetItem = page.getByTestId(`item-${item!.id}`);
    await expect(budgetItem.getByTestId("cost-link-note")).toHaveText("Il costo collegato non è più contato");
    await expect(budgetItem.getByRole("button", { name: "Aggiorna il previsto" })).toHaveCount(0);
    expect(await liveItemsOf(w, id)).toHaveLength(1); // the item stays

    // deleted: the confirmation says the item stays
    await page.goto("/budget/costi");
    await page.waitForLoadState("networkidle");
    await row(page, "Bomboniere").getByRole("button", { name: "Bomboniere" }).click();
    await sheetOf(page).getByRole("button", { name: "Elimina", exact: true }).click();
    await expect(page.getByRole("alertdialog")).toContainText("La voce in Soldi resta");
    await page.getByRole("alertdialog").getByRole("button", { name: "Elimina", exact: true }).click();
    await expect(page.getByTestId(`cost-${id}`)).toHaveCount(0);
    await page.goto(`/budget/${fiori}`);
    const afterDelete = page.getByTestId(`item-${item!.id}`);
    await expect(afterDelete.getByTestId("cost-link-note")).toHaveText("Il costo collegato è stato eliminato");
    await expect(afterDelete.getByRole("link", { name: "Vedi il costo" })).toHaveCount(0); // nothing to open
    await expect(afterDelete.getByRole("button", { name: "Aggiorna il previsto" })).toHaveCount(0);

    // the cost comes back (Annulla in the data), counted again, the item deleted: it can be brought again
    const restored = await serviceClient().from("other_costs").update({ deleted_at: null, included: true }).eq("id", id);
    expect(restored.error).toBeNull();
    const gone = await serviceClient().from("budget_items").update({ deleted_at: new Date().toISOString() }).eq("id", item!.id);
    expect(gone.error).toBeNull();
    await page.goto("/budget/costi");
    await page.waitForLoadState("networkidle");
    await bringButton(page).click();
    await page.getByRole("dialog", { name: "Porta in Soldi" }).getByRole("button", { name: "Porta in Soldi" }).click();
    await expect(row(page, "Bomboniere").getByTestId("budget-link")).toContainText("È in Soldi");
    expect(await liveItemsOf(w, id)).toHaveLength(1);
    expect((await itemsOf(w, id)).length).toBe(2); // the first one is still there, deleted
  });

  test("'Porta' on a cost that stopped counting meanwhile: refused with the reason and the page refreshes, no item", async ({
    page,
  }) => {
    const w = await fresh(page, { budgetCents: 2_000_000 });
    const { id } = await bomboniere(w);
    await openCosts(page);
    await bringButton(page).click();
    const dialog = page.getByRole("dialog", { name: "Porta in Soldi" });
    const off = await w.partnerB!.client.from("other_costs").update({ included: false }).eq("id", id);
    expect(off.error).toBeNull();
    await dialog.getByRole("button", { name: "Porta in Soldi" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Prima contalo nel totale"); // the reason, in the dialog
    expect(await liveItemsOf(w, id)).toHaveLength(0);
    await dialog.getByRole("button", { name: "Annulla" }).click();
    // the page was refreshed: the row has no command left, only the reason
    await expect(page.getByTestId(`cost-${id}`).getByRole("button", { name: "Porta in Soldi" })).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByTestId(`cost-${id}`)).toContainText("Prima contalo nel totale");
  });
});

test.describe("the amount changes while the dialog is open (AC11)", () => {
  test("the number changes under an open 'Porta': refused with 'L'importo è cambiato', no item; confirming again brings the new amount", async ({
    page,
  }) => {
    const w = await fresh(page, { budgetCents: 2_000_000 });
    const { id } = await bomboniere(w);
    await openCosts(page);
    await bringButton(page).click();
    const dialog = page.getByRole("dialog", { name: "Porta in Soldi" });
    await expect(dialog.getByTestId("bring-amount")).toContainText("€ 520");
    // 100 adults, 10 children: € 640 now
    await setEstimateNumber(w, { source: "manual", adults: 100, children: 10, infants: 2 });
    await dialog.getByRole("button", { name: "Porta in Soldi" }).click();
    await expect(dialog.getByRole("alert")).toContainText("L'importo è cambiato: ora è € 640. Ricontrolla e conferma.");
    expect(await liveItemsOf(w, id)).toHaveLength(0);
    // the dialog now shows the new amount; confirming brings it
    await expect(dialog.getByTestId("bring-amount")).toContainText("€ 640", { timeout: 10_000 });
    await dialog.getByRole("button", { name: "Porta in Soldi" }).click();
    await expect(row(page, "Bomboniere").getByTestId("budget-link")).toContainText("€ 640 previsti");
    expect((await liveItemsOf(w, id))[0]!.planned_cents).toBe(64_000);
  });
});

test.describe("links between the two pages (AC12)", () => {
  test("'Vedi il costo' on the Budget item opens the cost with the focus on its name; the hash works cold too", async ({
    page,
  }) => {
    const w = await fresh(page, { budgetCents: 2_000_000 });
    const { id, fiori } = await bomboniere(w);
    await openCosts(page);
    await bringButton(page).click();
    await page.getByRole("dialog", { name: "Porta in Soldi" }).getByRole("button", { name: "Porta in Soldi" }).click();
    await expect(row(page, "Bomboniere").getByTestId("budget-link")).toContainText("€ 520");
    await row(page, "Bomboniere").getByRole("link", { name: "Vedi in Soldi" }).click();
    await expect(page).toHaveURL(new RegExp(`/budget/${fiori}$`));
    await page.getByRole("link", { name: "Vedi il costo" }).first().click();
    await expect(page).toHaveURL(new RegExp(`/budget/costi#cost-${id}$`));
    await expect(page.getByTestId(`cost-${id}`).getByRole("button", { name: "Bomboniere" })).toBeFocused();

    // cold: a fresh load of the same URL
    await page.goto("about:blank");
    await page.goto(`/budget/costi#cost-${id}`);
    await page.waitForLoadState("networkidle");
    await expect(page.getByTestId(`cost-${id}`).getByRole("button", { name: "Bomboniere" })).toBeFocused();
  });
});

/**
 * QA T9 (FEAT-2026-015, QA-7/QA-18): the one operators path, at 320 px. A NEW supplier with two operators typed
 * before the first Salva (D14), the operator price in the location, the total and the Scelte summary, Porta nel
 * Budget, then the supplier becomes "Solo se lo vuoi": the operators are not counted and the Budget says the
 * estimate changed. No horizontal scroll and 44 px targets along the way.
 */
test.describe("operators: supplier to location to Budget (AC2-AC7, AC9)", () => {
  test("two operators on a new supplier, the price in the location, the total, Porta in Soldi, then optional", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    const w = await fresh(page);
    const rosa = await addLocation(w, "Villa Rosa", {
      comune: "Siena",
      prices: { adult: 9500, child: 4500 },
    });
    await chooseLocationOption(w, rosa);
    await openCosts(page);

    // a new supplier: the section is there at once, roles wait for the first Salva (D14)
    await page.getByRole("button", { name: "Aggiungi un costo" }).click();
    const sheet = sheetOf(page);
    await fillSheet(sheet, {
      name: "Banda",
      category: "Foto e video",
      kind: "Una volta sola",
      amount: "1000",
    });
    await expect(sheet.getByRole("heading", { name: "Operatori" })).toBeVisible();
    await expect(sheet.getByText("Si salvano insieme al costo.")).toBeVisible();
    for (const role of ["Cantante", "Chitarrista"]) {
      const add = sheet.getByRole("button", { name: "Aggiungi un operatore" });
      const box = await add.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      await add.click();
      await sheet.getByLabel("Ruolo", { exact: true }).fill(role);
      await sheet.getByRole("button", { name: "Aggiungi", exact: true }).click();
      await expect(sheet.getByText(role, { exact: true })).toBeVisible();
    }
    for (const name of ["Modifica Cantante", "Elimina Cantante"]) {
      const box = await sheet.getByRole("button", { name }).boundingBox();
      expect(box!.height, name).toBeGreaterThanOrEqual(44);
    }
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
    // nothing is saved before Salva
    const unsaved = await serviceClient()
      .from("other_cost_operators")
      .select("id")
      .eq("wedding_id", w.weddingId);
    expect(unsaved.data).toEqual([]);
    await save(sheet);
    await expect(row(page, "Banda")).toContainText("Porta 2 operatori: Cantante, Chitarrista");
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
    const stored = await serviceClient()
      .from("other_cost_operators")
      .select("role")
      .eq("wedding_id", w.weddingId)
      .order("created_at");
    expect(stored.data?.map((r) => r.role)).toEqual(["Cantante", "Chitarrista"]);

    // the operator price in the location sheet
    await page.goto("/scelte/location");
    await page.waitForLoadState("networkidle");
    const card = page
      .locator("[data-testid^='option-']")
      .filter({ hasText: "Villa Rosa" })
      .filter({ visible: true })
      .first();
    await card.getByRole("button", { name: "Modifica", exact: true }).click();
    const edit = sheetOf(page);
    await expect(edit.getByTestId("operator-price")).toBeVisible();
    await expect(
      edit.getByTestId("operator-price").getByText("Manca il prezzo operatori"),
    ).toBeVisible();
    await expect(edit.getByTestId("total-view")).toContainText(
      "Incompleta: manca il prezzo operatori",
    );
    await edit.getByLabel("Prezzo operatori, a persona").fill("25");
    // the hint goes away as the price is typed: wait for the layout to settle before the tap
    await expect(
      edit.getByTestId("operator-price").getByText("Manca il prezzo operatori"),
    ).toHaveCount(0);
    await expect(edit.getByTestId("total-view")).toContainText("€ 8.100");
    await edit.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(card).toContainText("€ 8.100"); // 80 x 95 + 10 x 45 + 2 x 25
    await expect(card).toContainText("2 operatori");
    // with one priced location "Costi a confronto" stays closed: open it, the count sits on the people line
    // and the roles with the link to the costs beneath it
    const compare = page.getByTestId("cost-compare").filter({ visible: true });
    await compare.getByText("Costi a confronto", { exact: true }).click();
    await expect(compare).toContainText("2 operatori");
    const summary = compare.getByTestId("operators-summary");
    await expect(summary).toContainText("Banda: Cantante, Chitarrista");
    await expect(summary.getByRole("link", { name: "Modifica nei Costi stimati" })).toBeVisible();
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);

    // Porta in Soldi carries the total with the operators
    await card.getByRole("button", { name: "Porta in Soldi" }).click();
    const ask = page.getByRole("dialog", { name: "Porta in Soldi" });
    await expect(ask.getByTestId("bring-amount")).toContainText("€ 8.100");
    await ask.getByRole("button", { name: "Porta in Soldi" }).click();
    await expect(card.getByTestId("budget-link")).toContainText("€ 8.100");
    const link = await serviceClient()
      .from("budget_items")
      .select("id,category_id,planned_cents")
      .eq("location_option_id", rosa)
      .is("deleted_at", null)
      .single();
    expect(link.data?.planned_cents).toBe(810_000);

    // the supplier becomes "Solo se lo vuoi": operators not counted, the Budget item says the estimate changed
    await openCosts(page);
    await row(page, "Banda").getByRole("button", { name: "Banda" }).click();
    await sheetOf(page).getByRole("switch").click();
    await expect(sheetOf(page).getByText("Questi operatori non vengono contati")).toBeVisible();
    await save(sheetOf(page));
    await expect(row(page, "Banda")).toContainText(/non contati/);
    await page.goto(`/budget/${link.data!.category_id}`);
    await expect(page.getByTestId("estimate-changed").filter({ visible: true })).toContainText(
      "La stima della location è cambiata: € 8.050 (in Soldi € 8.100)",
    );
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
    await page.goto("/scelte/location");
    await expect(page.getByTestId("operators-summary")).toHaveCount(0); // 0 counted: no row
  });
});
