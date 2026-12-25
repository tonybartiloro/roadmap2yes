/**
 * QA T11 (FEAT-2026-006, QA-11): location costs, the estimate and the Budget link, end to end.
 * Full flow on mobile 360; the desktop project repeats it (cheap) and is the one that matters for
 * "Costi a confronto" and "Confronta 2". Old schema: degraded.spec.ts. Axe and themes: a11y / themes.
 *
 * AC map
 *  - AC1, AC2, AC4-AC6  prices and costs in the sheet, one Salva, live total and calculation
 *  - AC3, AC8           "Per quante persone?" over the open sheet, "Cambiato da", lists follow the guests
 *  - AC5, AC7, AC9      card, states, "Costi a confronto" order, "Confronta 2" rows
 *  - AC10-AC12          Porta in Soldi, changed estimate and Aggiorna il previsto, states, Annulla
 *  - AC13, AC14         conflict text and history
 *  - AC16               the JSON export
 *  - BR2                a total beyond 2^53 is exact; the Budget refuses it beyond € 1 miliardo
 * Locators are by role or `.filter({ visible: true })`: a streamed page keeps a hidden `S:` copy.
 */
import { costCompare } from "./support/compare";
import type { Locator, Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { expect, newSession, serviceClient, test, uniqueIp } from "./support/fixtures";
import {
  addGuest,
  addLocation,
  bringLocation,
  chooseLocationOption,
  linkedBudgetItems,
  seedGuests,
  seedWedding,
  setEstimateNumber,
  SPOUSES,
  type SeededWedding,
  type SeedCostItem,
} from "./support/seed";

test.describe.configure({ timeout: 90_000 });

const noOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const card = (page: Page, title: string) =>
  page
    .locator("[data-testid^='option-']")
    .filter({ hasText: title })
    .filter({ visible: true })
    .first();

/** Villa Rosa: 80 adulti × € 95 + 10 bambini × € 45, Open bar, Affitto sala, Fuochi (a scelta). */
const ROSA_COSTS: SeedCostItem[] = [
  { name: "Open bar", kind: "per_person", amountCents: 1000, childAmountCents: 500 },
  { name: "Affitto sala", kind: "one_off", amountCents: 200_000 },
  { name: "Fuochi", kind: "one_off", amountCents: 150_000, included: false },
];
const ROSA_TOTAL = "€ 10.900"; // 7.600 + 450 + 850 + 2.000
const ROSA_WITH_EXTRAS = "€ 12.400";

async function seedRosa(w: SeededWedding, title = "Villa Rosa") {
  await setEstimateNumber(w, { source: "manual", adults: 80, children: 10, infants: 2 });
  return addLocation(w, title, {
    comune: "Siena",
    prices: { adult: 9500, child: 4500 },
    costItems: ROSA_COSTS,
  });
}

async function fresh(page: Page, options: { guests?: number } = {}) {
  const w = await seedWedding({ templateTasks: false });
  if (options.guests) await seedGuests(w, options.guests);
  await loginAs(page, w.wedding.founder, uniqueIp());
  return w;
}

const costRows = (sheet: Locator) => sheet.getByTestId("cost-list").locator("> li");

async function openEdit(page: Page, title: string): Promise<Locator> {
  await card(page, title).getByRole("button", { name: "Modifica", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("heading", { name: "Modifica" })).toBeVisible();
  return sheet;
}

async function chooseInUi(page: Page, title: string) {
  await card(page, title).getByRole("button", { name: "Scegli", exact: true }).click();
  await page.getByRole("button", { name: "Conferma la scelta" }).click();
  await expect(page.getByTestId("decision-status")).toHaveText("Presa");
}

test.describe("insert prices and costs (AC1, AC2, AC4-AC6)", () => {
  test("a new location: hints, three costs, live total with the calculation, one Salva, then the card", async ({
    page,
  }) => {
    const w = await fresh(page);
    await setEstimateNumber(w, { source: "manual", adults: 80, children: 10, infants: 2 });
    await page.goto("/scelte/location");
    await page.getByRole("button", { name: "Aggiungi un'opzione" }).first().click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("Nome", { exact: true }).fill("Villa Rosa");
    await expect(sheet.getByLabel(/Costo indicativo/)).toHaveCount(0); // the old field is gone

    // AC1: three optional prices, hints under the empty ones
    // (FEAT-2026-012: "Prezzo party a persona" follows with its own two hints, so each shows twice)
    await expect(sheet.getByText("Vuoto: come gli adulti")).toHaveCount(2);
    await expect(sheet.getByText("Vuoto: gratis")).toHaveCount(2);
    await sheet.getByLabel("Adulti", { exact: true }).fill("95");
    await sheet.getByLabel("Bambini", { exact: true }).fill("45");
    await expect(sheet.getByText("Vuoto: come gli adulti")).toHaveCount(1); // only the party price's is left
    await expect(
      sheet.getByText("Nessun altro costo. Aggiungi affitto sala, open bar…"),
    ).toBeVisible();

    // AC2: add a cost, the focus lands on its name; nothing is preselected in "Come si paga"
    const add = sheet.getByRole("button", { name: "Aggiungi un costo" });
    await add.click();
    const rows = costRows(sheet);
    await expect(rows.nth(0).getByLabel("Nome")).toBeFocused();
    await expect(rows.nth(0).getByRole("radio", { checked: true })).toHaveCount(0);
    await rows.nth(0).getByLabel("Nome").fill("Open bar");
    await rows.nth(0).getByRole("radio", { name: "A persona" }).click();
    await expect(rows.nth(0).getByText("Conta adulti e bambini, non i neonati.")).toBeVisible();
    await rows.nth(0).getByLabel("Importo", { exact: true }).fill("10");
    await rows.nth(0).getByLabel("Importo bambini").fill("5");

    await add.click();
    await rows.nth(1).getByLabel("Nome").fill("Affitto sala");
    await rows.nth(1).getByRole("radio", { name: "Una volta sola" }).click();
    await expect(rows.nth(1).getByLabel("Importo bambini")).toHaveCount(0); // only "A persona"
    await rows.nth(1).getByLabel("Importo", { exact: true }).fill("2000");

    await add.click();
    await rows.nth(2).getByLabel("Nome").fill("Fuochi");
    await rows.nth(2).getByRole("radio", { name: "Una volta sola" }).click();
    await rows.nth(2).getByLabel("Importo", { exact: true }).fill("1500");
    await expect(rows.nth(2).getByRole("switch")).toBeChecked(); // "Contalo nel totale" on by default
    await rows.nth(2).getByRole("switch").click();
    await expect(rows.nth(2).getByText("Solo se lo vuoi")).toBeVisible();
    await expect(sheet.getByTestId("cost-counter")).toHaveText("3 di 30 costi");

    // the live total: a polite status, after a pause, and the focus does not move
    const live = sheet.getByTestId("live-total");
    await expect(live).toHaveAttribute("aria-live", "polite");
    await expect(live).toContainText(`Totale stimato ${ROSA_TOTAL}`, { timeout: 10_000 });
    await expect(live).toContainText("per 92 persone");
    await expect(live).toContainText(`Con gli extra a scelta: ${ROSA_WITH_EXTRAS}`);
    const rent = rows.nth(1).getByLabel("Importo", { exact: true });
    await rent.fill("2500");
    await expect(live).toContainText("€ 11.400", { timeout: 10_000 });
    await expect(rent).toBeFocused();
    await rent.fill("2000");
    await expect(live).toContainText(`Totale stimato ${ROSA_TOTAL}`, { timeout: 10_000 });

    // AC5/AC6: the calculation, row by row; the rows add up to the total. It sits in the
    // visible total block, which is not a live region (DES-F5): only the total is announced.
    const view = sheet.getByTestId("total-view");
    await view.getByText("Mostra il calcolo").click();
    for (const line of [
      "80 adulti × € 95 = € 7.600",
      "10 bambini × € 45 = € 450",
      "Open bar · 80 adulti × € 10 + 10 bambini × € 5 = € 850",
      "Affitto sala · una volta sola · € 2.000",
      "Fuochi · solo se lo vuoi · € 1.500",
    ]) {
      await expect(view.getByText(line, { exact: true })).toBeVisible();
    }
    await expect(view.getByText("80 adulti, 10 bambini, 2 neonati · scritti a mano")).toBeVisible();

    // an invalid amount keeps today's message and nothing is saved
    await sheet.getByLabel("Neonati", { exact: true }).fill("abc");
    await sheet.getByRole("button", { name: "Aggiungi", exact: true }).click();
    await expect(
      sheet.getByText("Inserisci un importo in euro, ad esempio 1.500,00").first(),
    ).toBeVisible();
    expect(
      (await serviceClient().from("decision_options").select("id").eq("wedding_id", w.weddingId))
        .data,
    ).toEqual([]);
    await sheet.getByLabel("Neonati", { exact: true }).fill("");

    // one Salva for the whole location
    await sheet.getByRole("button", { name: "Aggiungi", exact: true }).click();
    const rosa = card(page, "Villa Rosa");
    await expect(rosa).toContainText(ROSA_TOTAL);
    await expect(rosa).toContainText("per 92 persone");
    await expect(rosa).toContainText(`Con gli extra a scelta: ${ROSA_WITH_EXTRAS}`);
    await rosa.getByText("Mostra il calcolo").click();
    await expect(
      rosa.getByText("Open bar · 80 adulti × € 10 + 10 bambini × € 5 = € 850"),
    ).toBeVisible();

    const saved = await serviceClient()
      .from("decision_options")
      .select("price_adult_cents,price_child_cents,price_infant_cents,cost_items,cost_cents")
      .eq("wedding_id", w.weddingId)
      .single();
    expect(saved.data).toMatchObject({
      price_adult_cents: 9500,
      price_child_cents: 4500,
      price_infant_cents: null,
      cost_cents: null,
    });
    expect(saved.data!.cost_items).toEqual([
      expect.objectContaining({
        name: "Open bar",
        kind: "per_person",
        amountCents: 1000,
        childAmountCents: 500,
        included: true,
      }),
      expect.objectContaining({
        name: "Affitto sala",
        kind: "one_off",
        amountCents: 200_000,
        childAmountCents: null,
        included: true,
      }),
      expect.objectContaining({
        name: "Fuochi",
        kind: "one_off",
        amountCents: 150_000,
        included: false,
      }),
    ]);
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  });

  test("delete a cost: the focus moves on, 'Costo eliminato' is announced, nothing is saved until Salva (AC2)", async ({
    page,
  }) => {
    const w = await fresh(page);
    const rosaId = await seedRosa(w);
    await page.goto("/scelte/location");
    const before = await serviceClient()
      .from("decision_options")
      .select("version")
      .eq("id", rosaId)
      .single();

    let sheet = await openEdit(page, "Villa Rosa");
    await expect(sheet.getByTestId("cost-counter")).toHaveText("3 di 30 costi");
    await sheet.getByRole("button", { name: "Elimina Open bar" }).click();
    await expect(sheet.getByTestId("cost-counter")).toHaveText("2 di 30 costi");
    await expect(costRows(sheet).nth(0).getByLabel("Nome")).toBeFocused(); // the row that took its place
    await expect(sheet.getByTestId("cost-announcer")).toHaveText("Costo eliminato");
    await sheet.getByRole("button", { name: "Elimina Fuochi" }).click();
    await expect(sheet.getByRole("button", { name: "Aggiungi un costo" })).toBeFocused(); // no next row

    // closing without Salva keeps every cost
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0); // the sheet closes at once, no confirmation
    const untouched = await serviceClient()
      .from("decision_options")
      .select("version,cost_items")
      .eq("id", rosaId)
      .single();
    expect(untouched.data!.version).toBe(before.data!.version);
    expect(untouched.data!.cost_items).toHaveLength(3);
    sheet = await openEdit(page, "Villa Rosa");
    await expect(sheet.getByTestId("cost-counter")).toHaveText("3 di 30 costi");

    // a real change: one Salva, one new version
    await sheet.getByRole("button", { name: "Elimina Open bar" }).click();
    await sheet.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const after = await serviceClient()
      .from("decision_options")
      .select("version,cost_items")
      .eq("id", rosaId)
      .single();
    expect(after.data!.version).toBe(before.data!.version + 1);
    expect(after.data!.cost_items).toHaveLength(2);
    await expect(card(page, "Villa Rosa")).toContainText("€ 10.050"); // 8.050 + 2.000
  });

  test("the limit of 30: the button stays focusable but disabled, with the message and no 31st row (AC2)", async ({
    page,
  }) => {
    const w = await fresh(page);
    await setEstimateNumber(w, { source: "manual", adults: 10, children: 0, infants: 0 });
    const items = Array.from({ length: 29 }, (_, i) => ({
      name: `Costo di prova ${i + 1}`,
      kind: "one_off" as const,
      amountCents: 1000,
    }));
    await addLocation(w, "Villa Piena", { prices: { adult: 1000 }, costItems: items });
    await page.goto("/scelte/location");
    const sheet = await openEdit(page, "Villa Piena");
    const add = sheet.getByRole("button", { name: "Aggiungi un costo" });
    await expect(add).not.toHaveAttribute("aria-disabled", "true");
    await add.click();
    await expect(sheet.getByTestId("cost-counter")).toHaveText("30 di 30 costi");
    await expect(add).toHaveAttribute("aria-disabled", "true");
    await expect(sheet.getByText("Hai raggiunto il massimo di 30 costi")).toBeVisible();
    await add.click({ force: true }); // aria-disabled: Playwright would wait for "enabled" forever
    await expect(costRows(sheet)).toHaveCount(30);
  });
});

test.describe("Per quante persone? (AC3, AC8)", () => {
  test("opens over the sheet without losing it, saves for the wedding, the focus returns; the partner reads 'Cambiato da'", async ({
    page,
    browser,
  }, testInfo) => {
    const w = await fresh(page, { guests: 12 });
    await addLocation(w, "Villa Rosa", {
      prices: { adult: 9500, child: 4500 },
      costItems: ROSA_COSTS,
    });
    await page.goto("/scelte/location");
    const sheet = await openEdit(page, "Villa Rosa");
    await sheet.getByLabel("Nome", { exact: true }).first().fill("Villa Rosa Alta"); // an unsaved edit
    // the estimate counts the 2 spouses (R-06): 12 seeded + 2
    await expect(sheet.getByTestId("live-total")).toContainText(`per ${12 + SPOUSES} persone`);

    const open = sheet.getByRole("button", { name: /^Cambia/ });
    await open.click();
    const dialog = page.getByRole("dialog", { name: "Per quante persone?" });
    await expect(dialog.getByText("Vale per tutte le location e per Jolanda.")).toBeVisible();
    // the default is marked; the lists show their own numbers
    await expect(dialog.getByTestId("source-guest_list")).toContainText(
      `La lista invitati (${11 + SPOUSES} adulti, 1 bambino, 0 neonati) (predefinita)`,
    );
    // the spouses have answered yes from the start: nobody else has
    await expect(dialog.getByTestId("source-rsvp_yes")).toContainText(
      `Chi ha detto sì (${SPOUSES} adulti, 0 bambini, 0 neonati)`,
    );
    await dialog.getByRole("radio", { name: /Scrivo io i numeri/ }).click();
    await expect(dialog.getByText("Quante persone pensi di invitare?")).toBeVisible();
    // with the party columns the fields have full names ("Adulti, tutto"): exact names, FEAT-2026-012 T13
    const adults = dialog.getByRole("textbox", { name: "Adulti, tutto", exact: true });
    await adults.fill("100000"); // refused: 0-9999
    await dialog.getByRole("button", { name: "Salva" }).click();
    await expect(dialog.getByText("Scrivi un numero da 0 a 9999")).toBeVisible();
    await adults.fill("100");
    await dialog.getByRole("textbox", { name: "Bambini, tutto", exact: true }).fill("0");
    await dialog.getByRole("textbox", { name: "Neonati, tutto", exact: true }).fill("0");
    await dialog.getByRole("button", { name: "Salva" }).click();
    await expect(dialog).toHaveCount(0);

    // the sheet is still open with the unsaved edit, the focus is back on "Cambia"
    await expect(sheet.getByLabel("Nome", { exact: true }).first()).toHaveValue("Villa Rosa Alta");
    await expect(open).toBeFocused();
    await expect(sheet.getByTestId("live-total")).toContainText("per 100 persone", {
      timeout: 10_000,
    });
    const row = await serviceClient()
      .from("location_estimates")
      .select("source,manual_adults,manual_children,manual_infants,updated_by")
      .eq("wedding_id", w.weddingId)
      .single();
    expect(row.data).toMatchObject({
      source: "manual",
      manual_adults: 100,
      manual_children: 0,
      manual_infants: 0,
      updated_by: w.wedding.founder.id,
    });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // every card says 100 now; the other partner opens the dialog from the card and sees who changed it
    await expect(card(page, "Villa Rosa")).toContainText("per 100 persone", { timeout: 10_000 });
    const b = await newSession(browser, testInfo);
    await loginAs(b.page, w.partnerB!.user, uniqueIp());
    await b.page.goto("/scelte/location");
    await expect(card(b.page, "Villa Rosa")).toContainText("per 100 persone");
    await card(b.page, "Villa Rosa")
      .getByRole("button", { name: /^Cambia/ })
      .click();
    await expect(b.page.getByRole("dialog", { name: "Per quante persone?" })).toContainText(
      "Cambiato da Tito",
    );
    await b.context.close();
  });

  test("from the guest list: the totals follow the guests on the next opening and nothing is stored (AC8)", async ({
    page,
  }) => {
    const w = await fresh(page, { guests: 10 }); // 9 adults and 1 child
    await setEstimateNumber(w, { source: "guest_list" });
    await addLocation(w, "Villa Rosa", { prices: { adult: 9500 }, costItems: ROSA_COSTS });
    await page.goto("/scelte/location");
    await expect(card(page, "Villa Rosa")).toContainText(`per ${10 + SPOUSES} persone`);
    await expect(card(page, "Villa Rosa")).toContainText("dalla lista invitati");
    await seedGuests(w, 2);
    await addGuest(w, { firstName: "Tolto", lastName: "Via", deleted: true });
    await page.reload();
    await expect(card(page, "Villa Rosa")).toContainText(`per ${12 + SPOUSES} persone`); // the deleted one is not counted
    const row = await serviceClient()
      .from("location_estimates")
      .select("source,manual_adults")
      .eq("wedding_id", w.weddingId)
      .single();
    expect(row.data).toEqual({ source: "guest_list", manual_adults: null });
  });
});

test.describe("states and comparison (AC5, AC7, AC9)", () => {
  test("every state of the total is reachable and readable, 'Aggiungi i costi' opens the sheet", async ({
    page,
  }) => {
    const w = await fresh(page);
    await setEstimateNumber(w, { source: "manual", adults: 80, children: 10, infants: 2 });
    await addLocation(w, "Senza costi");
    await addLocation(w, "Senza prezzo", {
      costItems: [{ name: "Open bar", kind: "per_person", amountCents: 1000 }],
    });
    await page.goto("/scelte/location");
    const empty = card(page, "Senza costi");
    await expect(empty).toContainText("Costi da inserire");
    await expect(empty).not.toContainText("€ 0");
    await expect(card(page, "Senza prezzo")).toContainText("Incompleta: manca il prezzo a persona");
    await empty.getByRole("button", { name: "Aggiungi i costi" }).click();
    await expect(page.getByRole("dialog").getByRole("heading", { name: "Modifica" })).toBeVisible();
    await page.keyboard.press("Escape");

    await setEstimateNumber(w, { source: "manual", adults: 0, children: 0, infants: 0 });
    await addLocation(w, "Solo una volta", {
      costItems: [{ name: "Affitto sala", kind: "one_off", amountCents: 200_000 }],
    });
    await page.reload();
    const once = card(page, "Solo una volta");
    await expect(once).toContainText("€ 2.000");
    await expect(once).toContainText(
      "Nessuna persona nel numero scelto: contano solo i costi che non dipendono dal numero.",
    );
    await once.getByRole("button", { name: /^Cambia/ }).click();
    await expect(page.getByRole("dialog", { name: "Per quante persone?" })).toBeVisible();
  });

  test("Costi a confronto: cheapest first, then Incompleta, then Costi da inserire; discarded closed; names link to the cards", async ({
    page,
  }) => {
    const w = await fresh(page);
    await seedRosa(w);
    const castello = await addLocation(w, "Castello Alto", {
      prices: { adult: 12000 },
      costItems: [{ name: "Affitto castello", kind: "one_off", amountCents: 100_000 }],
    });
    await addLocation(w, "Casale Verde", {
      costItems: [{ name: "Open bar", kind: "per_person", amountCents: 1000 }],
    });
    await addLocation(w, "Fienile", {});
    await page.goto("/scelte/location");

    // at least two locations have costs: open by itself on a phone, a closed row on a computer
    if (page.viewportSize()!.width < 1024) {
      await expect(page.getByTestId("cost-compare").filter({ visible: true })).toHaveJSProperty(
        "open",
        true,
      );
    }
    const compare = await costCompare(page);
    await expect(compare.getByText("per 92 persone · scritti a mano")).toBeVisible();
    await expect(compare.getByRole("button", { name: /^Cambia/ })).toBeVisible();
    const order = await compare.locator("h2, h3, li > div > a").allInnerTexts();
    expect(order).toEqual([
      "Dal più economico",
      "Villa Rosa",
      "Castello Alto",
      "Incompleta",
      "Casale Verde",
      "Costi da inserire",
      "Fienile",
    ]);
    await expect(compare.locator("li").filter({ hasText: "Villa Rosa" })).toContainText(ROSA_TOTAL);
    await expect(compare.locator("li").filter({ hasText: "Villa Rosa" })).toContainText(
      `Con gli extra a scelta: ${ROSA_WITH_EXTRAS}`,
    );
    await expect(compare.locator("li").filter({ hasText: "Villa Rosa" })).toContainText(
      "Prezzo adulti € 95",
    );
    await expect(compare.locator("li").filter({ hasText: "Villa Rosa" })).toContainText(
      "Costi fissi € 2.000",
    );
    await expect(compare.locator("li").filter({ hasText: "Castello Alto" })).toContainText(
      "€ 11.800",
    );
    await expect(compare.locator("li").filter({ hasText: "Casale Verde" })).toContainText(
      "Manca il prezzo a persona",
    );

    // the name is a link to the card
    await compare.getByRole("link", { name: "Castello Alto" }).click();
    await expect(page).toHaveURL(new RegExp(`#option-${castello}$`));

    // choosing one makes the others discarded: they leave the list for a closed part
    await chooseInUi(page, "Villa Rosa");
    const after = await costCompare(page);
    const discarded = after.getByTestId("cost-compare-discarded");
    await expect(discarded).toContainText("Scartate (3)");
    await expect(discarded).not.toHaveJSProperty("open", true);
    await discarded.locator("summary").click();
    await expect(discarded).toContainText("Castello Alto (scartata)");
    await expect(discarded).toContainText("€ 11.800"); // costs stay visible on a discarded location (BR4)
  });

  test("Confronta 2 swaps 'Costo indicativo' for the price rows and the total", async ({
    page,
  }) => {
    const w = await fresh(page);
    await seedRosa(w);
    await addLocation(w, "Castello Alto", {
      prices: { adult: 12000 },
      costItems: [{ name: "Affitto castello", kind: "one_off", amountCents: 100_000 }],
    });
    await page.goto("/scelte/location");
    await page.getByRole("checkbox", { name: "Confronta «Villa Rosa»" }).click();
    await page.getByRole("checkbox", { name: "Confronta «Castello Alto»" }).click();
    await page.getByRole("button", { name: "Confronta 2" }).click();
    const compare = page.getByTestId("compare");
    const rows = await compare.locator("th[scope=row]").allInnerTexts();
    expect(rows).not.toContain("Costo indicativo");
    for (const label of [
      "Prezzo adulti",
      "Prezzo bambini",
      "Prezzo neonati",
      "Altri costi",
      "Totale stimato",
    ]) {
      expect(rows).toContain(label);
    }
    const line = (label: string) =>
      compare
        .locator("tr")
        .filter({ has: page.locator("th[scope=row]", { hasText: new RegExp(`^${label}$`) }) });
    await expect(line("Prezzo adulti")).toContainText("€ 95");
    await expect(line("Prezzo adulti")).toContainText("€ 120");
    await expect(line("Totale stimato")).toContainText(ROSA_TOTAL);
    await expect(line("Totale stimato")).toContainText(
      `Con gli extra a scelta: ${ROSA_WITH_EXTRAS}`,
    );
    await expect(line("Totale stimato")).toContainText("€ 11.800");
    expect(await noOverflow(page)).toBeLessThanOrEqual(0); // the table scrolls in its own region
  });
});

test.describe("Porta in Soldi and the changed estimate (AC10-AC12)", () => {
  test("choose, bring (category, amount without extras), change a price, the notice, Aggiorna il previsto", async ({
    page,
  }) => {
    const w = await fresh(page);
    const rosaId = await seedRosa(w);
    await addLocation(w, "Castello Alto", { prices: { adult: 12000 } });
    await page.goto("/scelte/location");
    // before the choice there is no Budget command at all (DES-21)
    await expect(page.getByRole("button", { name: "Porta in Soldi" })).toHaveCount(0);
    await chooseInUi(page, "Villa Rosa");

    const rosa = card(page, "Villa Rosa");
    await rosa.getByRole("button", { name: "Porta in Soldi" }).click();
    const dialog = page.getByRole("dialog", { name: "Porta in Soldi" });
    await expect(dialog.getByLabel("Categoria")).toHaveValue(/.+/);
    await expect(dialog.getByLabel("Categoria").locator("option:checked")).toHaveText("Location");
    await expect(dialog.getByTestId("bring-description")).toHaveText("Location: Villa Rosa");
    await expect(dialog.getByTestId("bring-amount")).toHaveText(
      `Previsto ${ROSA_TOTAL} · per 92 persone`,
    );
    await expect(dialog.getByText("Gli extra a scelta (€ 1.500) non sono contati")).toBeVisible();
    await expect(
      dialog.getByText("Il Budget non cambia da solo: potrai aggiornarlo quando vuoi."),
    ).toBeVisible();

    // without the confirmation nothing changes
    await dialog.getByRole("button", { name: "Annulla" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(rosa.getByRole("button", { name: "Porta in Soldi" })).toBeFocused();
    expect(await linkedBudgetItems(w, rosaId)).toEqual([]);

    await rosa.getByRole("button", { name: "Porta in Soldi" }).click();
    await page
      .getByRole("dialog", { name: "Porta in Soldi" })
      .getByRole("button", { name: "Porta in Soldi" })
      .click();
    await expect(page.getByText("Portata in Soldi")).toBeVisible();
    await expect(rosa.getByTestId("budget-link")).toContainText("È in Soldi: € 10.900 previsti");
    await expect(rosa.getByRole("link", { name: "Vedi in Soldi" })).toBeVisible();
    const items = await linkedBudgetItems(w, rosaId);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      description: "Location: Villa Rosa",
      status: "planned",
      planned_cents: 1_090_000,
    });
    await expect(rosa.getByTestId("estimate-changed")).toHaveCount(0); // same figure: no notice

    // a price changes: the notice on the card, nothing written by itself
    let sheet = await openEdit(page, "Villa Rosa");
    await sheet.getByLabel("Adulti", { exact: true }).fill("105");
    await sheet.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const notice = rosa.getByTestId("estimate-changed");
    await expect(notice).toContainText(
      "La stima della location è cambiata: € 11.700 (in Soldi € 10.900)",
    );
    expect((await linkedBudgetItems(w, rosaId))[0]!.planned_cents).toBe(1_090_000);

    // Aggiorna il previsto asks first
    await notice.getByRole("button", { name: "Aggiorna il previsto" }).click();
    const ask = page.getByRole("dialog", { name: "Aggiorna il previsto" });
    await expect(ask).toContainText("Il previsto passa da € 10.900 a € 11.700?");
    await ask.getByRole("button", { name: "No" }).click();
    expect((await linkedBudgetItems(w, rosaId))[0]!.planned_cents).toBe(1_090_000);
    await notice.getByRole("button", { name: "Aggiorna il previsto" }).click();
    await page
      .getByRole("dialog", { name: "Aggiorna il previsto" })
      .getByRole("button", { name: "Sì, aggiorna" })
      .click();
    await expect(page.getByText("Previsto aggiornato a € 11.700")).toBeVisible();
    await expect(rosa.getByTestId("estimate-changed")).toHaveCount(0);
    await expect(rosa.getByTestId("budget-link")).toContainText("È in Soldi: € 11.700 previsti");
    expect((await linkedBudgetItems(w, rosaId))[0]!.planned_cents).toBe(1_170_000);
    sheet = page.getByRole("dialog");
    await expect(sheet).toHaveCount(0);

    // the same notice sits on the item in the Budget, and "Concordato" shows none
    const categoryId = (await linkedBudgetItems(w, rosaId))[0]!.category_id;
    const bump = await w.wedding.founderClient
      .from("decision_options")
      .update({ price_adult_cents: 11_000 })
      .eq("id", rosaId);
    expect(bump.error).toBeNull();
    await page.goto(`/budget/${categoryId}`);
    const inBudget = page.getByTestId("estimate-changed").filter({ visible: true });
    await expect(inBudget).toContainText(
      "La stima della location è cambiata: € 12.100 (in Soldi € 11.700)",
    );
    const itemId = (await linkedBudgetItems(w, rosaId))[0]!.id;
    const agreed = await serviceClient()
      .from("budget_items")
      .update({ status: "agreed", agreed_cents: 1_100_000 })
      .eq("id", itemId);
    expect(agreed.error).toBeNull();
    await page.reload();
    // anchor first: the item rendered as agreed, then the notice must be absent
    const agreedRow = page.getByTestId(`item-${itemId}`).filter({ visible: true });
    await expect(
      agreedRow.getByText("Concordato · dalla location scelta", { exact: true }),
    ).toBeVisible();
    await expect(agreedRow.getByText("€ 11.000", { exact: true })).toBeVisible();
    await expect(page.getByTestId("estimate-changed").filter({ visible: true })).toHaveCount(0);
  });

  test("two confirmations at once make one item: the second sees 'È già in Soldi' (AC10)", async ({
    page,
    browser,
  }, testInfo) => {
    const w = await fresh(page);
    const rosaId = await seedRosa(w);
    await chooseLocationOption(w, rosaId);
    await page.goto("/scelte/location");
    const b = await newSession(browser, testInfo);
    await loginAs(b.page, w.partnerB!.user, uniqueIp());
    await b.page.goto("/scelte/location");
    for (const p of [page, b.page]) {
      await card(p, "Villa Rosa").getByRole("button", { name: "Porta in Soldi" }).click();
    }
    await page
      .getByRole("dialog", { name: "Porta in Soldi" })
      .getByRole("button", { name: "Porta in Soldi" })
      .click();
    await expect(page.getByText("Portata in Soldi")).toBeVisible();
    await b.page
      .getByRole("dialog", { name: "Porta in Soldi" })
      .getByRole("button", { name: "Porta in Soldi" })
      .click();
    await expect(b.page.getByText("È già in Soldi")).toBeVisible();
    await expect(b.page.getByRole("dialog", { name: "Porta in Soldi" })).toHaveCount(0);
    await expect(
      card(b.page, "Villa Rosa").getByRole("link", { name: "Vedi in Soldi" }),
    ).toBeVisible();
    expect(await linkedBudgetItems(w, rosaId)).toHaveLength(1);
    await b.context.close();
  });

  test("the item changed meanwhile: Aggiorna il previsto opens the Budget's conflict dialog and writes nothing silently (AC11)", async ({
    page,
  }) => {
    const w = await fresh(page);
    const rosaId = await seedRosa(w);
    await chooseLocationOption(w, rosaId);
    const itemId = await bringLocation(w, rosaId, "Villa Rosa", 1_000_000); // stale: the estimate is € 10.900
    await page.goto("/scelte/location");
    const notice = card(page, "Villa Rosa").getByTestId("estimate-changed");
    await expect(notice).toContainText("(in Soldi € 10.000)");
    // the partner edits the item before the confirmation
    const theirs = await w
      .partnerB!.client.from("budget_items")
      .update({ description: "Location: Villa Rosa (caparra versata)" })
      .eq("id", itemId);
    expect(theirs.error).toBeNull();
    await notice.getByRole("button", { name: "Aggiorna il previsto" }).click();
    await page
      .getByRole("dialog", { name: "Aggiorna il previsto" })
      .getByRole("button", { name: "Sì, aggiorna" })
      .click();
    const conflict = page.getByRole("alertdialog");
    await expect(conflict).toContainText("Jolanda ha modificato questo elemento");
    const row = await serviceClient()
      .from("budget_items")
      .select("planned_cents")
      .eq("id", itemId)
      .single();
    expect(row.data!.planned_cents).toBe(1_000_000); // nothing was overwritten
    await conflict.getByRole("button", { name: "Salva comunque" }).click();
    await expect(page.getByText("Previsto aggiornato a € 10.900")).toBeVisible();
    const done = await serviceClient()
      .from("budget_items")
      .select("planned_cents,description")
      .eq("id", itemId)
      .single();
    expect(done.data).toEqual({
      planned_cents: 1_090_000,
      description: "Location: Villa Rosa (caparra versata)",
    }); // only the amount moved
  });

  test("reopened, discarded and deleted locations, a deleted item and Annulla (AC12)", async ({
    page,
  }) => {
    const w = await fresh(page);
    const rosaId = await seedRosa(w);
    await addLocation(w, "Castello Alto", { prices: { adult: 12000 } });
    await chooseLocationOption(w, rosaId);
    await bringLocation(w, rosaId, "Villa Rosa", 1_090_000);
    const categoryId = (await linkedBudgetItems(w, rosaId))[0]!.category_id;

    // reopened: the item stays as it is, with the state text and no "Aggiorna il previsto"
    const reopened = await w.wedding.founderClient.rpc("reopen_decision", {
      p_decision_id: (
        await w.wedding.founderClient
          .from("decisions")
          .select("id")
          .eq("wedding_id", w.weddingId)
          .eq("type", "location")
          .single()
      ).data!.id,
      p_reason: "Ripensamento",
    });
    expect(reopened.error).toBeNull();
    const change = await w.wedding.founderClient
      .from("decision_options")
      .update({ price_adult_cents: 11_000 })
      .eq("id", rosaId);
    expect(change.error).toBeNull();
    await page.goto(`/budget/${categoryId}`);
    await expect(
      page.getByText("La location collegata non è più scelta").filter({ visible: true }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Aggiorna il previsto" })).toHaveCount(0);
    expect((await linkedBudgetItems(w, rosaId))[0]!.planned_cents).toBe(1_090_000);

    // another location chosen: the confirmation reminds the previous item
    await page.goto("/scelte/location");
    await chooseInUi(page, "Castello Alto");
    await card(page, "Castello Alto").getByRole("button", { name: "Porta in Soldi" }).click();
    await expect(page.getByRole("dialog", { name: "Porta in Soldi" })).toContainText(
      "Hai già «Location: Villa Rosa» in Soldi: annullala da lì se non serve più.",
    );
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // the first location deleted: its item says so, and the reminder still names the item (REV-32)
    const gone = await w.wedding.founderClient
      .from("decision_options")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", rosaId);
    expect(gone.error).toBeNull();
    await page.reload();
    await card(page, "Castello Alto").getByRole("button", { name: "Porta in Soldi" }).click();
    await expect(page.getByRole("dialog", { name: "Porta in Soldi" })).toContainText(
      "Hai già «Location: Villa Rosa» in Soldi: annullala da lì se non serve più.",
    );
    await page.keyboard.press("Escape");
    await page.goto(`/budget/${categoryId}`);
    await expect(
      page.getByText("La location collegata è stata eliminata").filter({ visible: true }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Aggiorna il previsto" })).toHaveCount(0);

    // the item itself is untouched by all of it (BR4)
    const still = await linkedBudgetItems(w, rosaId);
    expect(still).toHaveLength(1);
    expect(still[0]!.planned_cents).toBe(1_090_000);
  });

  test("the item deleted from the Budget frees its location; Annulla brings the item and its link back (AC12)", async ({
    page,
  }) => {
    const w = await fresh(page);
    const rosaId = await seedRosa(w);
    await chooseLocationOption(w, rosaId);
    const itemId = await bringLocation(w, rosaId, "Villa Rosa", 1_090_000);
    const categoryId = (await linkedBudgetItems(w, rosaId))[0]!.category_id;
    const removeInBudget = async () => {
      await page.goto(`/budget/${categoryId}`);
      await page.getByRole("button", { name: "Elimina la voce «Location: Villa Rosa»" }).click();
      await expect.poll(async () => (await linkedBudgetItems(w, rosaId)).length).toBe(0);
    };
    const toasts = page.getByRole("region", { name: /Notifications/ });

    // Annulla (the toast of the deletion) brings the item AND its link back
    await removeInBudget();
    await toasts.getByRole("button", { name: "Annulla" }).click();
    await expect.poll(async () => (await linkedBudgetItems(w, rosaId)).length).toBe(1);
    expect((await linkedBudgetItems(w, rosaId))[0]!.id).toBe(itemId);
    await page.goto("/scelte/location");
    await expect(
      card(page, "Villa Rosa").getByRole("link", { name: "Vedi in Soldi" }),
    ).toBeVisible();

    // without Annulla the link is free: the location can be brought again
    await removeInBudget();
    await page.goto("/scelte/location");
    const rosa = card(page, "Villa Rosa");
    await expect(rosa.getByRole("button", { name: "Porta in Soldi" })).toBeVisible();
    await expect(rosa.getByRole("link", { name: "Vedi in Soldi" })).toHaveCount(0);
  });
});

test.describe("A quantità, the third kind (FEAT-2026-007 AC1-AC9)", () => {
  test("main flow: add the cost, total and calculation, Costi a confronto, Confronta 2, choose, Porta in Soldi, change the quantity, 'stima cambiata', reopen", async ({
    page,
  }) => {
    const w = await fresh(page);
    await setEstimateNumber(w, { source: "manual", adults: 80, children: 10, infants: 0 });
    await addLocation(w, "Castello Alto", {
      prices: { adult: 12000 },
      costItems: [{ name: "Affitto castello", kind: "one_off", amountCents: 100_000 }],
    });
    await page.goto("/scelte/location");
    await page.getByRole("button", { name: "Aggiungi un'opzione" }).first().click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("Nome", { exact: true }).fill("Villa Rosa");
    await sheet.getByLabel("Adulti", { exact: true }).fill("95");

    // AC1: the third radio, nothing preselected, the quantity fields appear only for it
    await sheet.getByRole("button", { name: "Aggiungi un costo" }).click();
    const row = costRows(sheet).nth(0);
    const group = row.getByRole("radiogroup", { name: "Come si paga" });
    await expect(group.getByRole("radio")).toHaveCount(3);
    await expect(group.getByRole("radio", { checked: true })).toHaveCount(0);
    await expect(row.getByLabel("Quantità", { exact: true })).toHaveCount(0);
    await row.getByLabel("Nome").fill("Ospiti solo al party");
    await group.getByRole("radio", { name: "A quantità" }).click();
    await expect(row.getByLabel("Quantità", { exact: true })).toHaveAttribute(
      "inputmode",
      "numeric",
    );
    await expect(row.getByLabel("Importo bambini")).toHaveCount(0);

    // AC2: quantity errors, then valid values
    const quantity = row.getByLabel("Quantità", { exact: true });
    await row.getByLabel("Prezzo unitario").fill("40");
    await sheet.getByRole("button", { name: "Aggiungi", exact: true }).click();
    await expect(sheet.getByText("Scrivi la quantità, ad esempio 30.")).toBeVisible();
    await quantity.fill("3.5");
    await sheet.getByRole("button", { name: "Aggiungi", exact: true }).click();
    await expect(sheet.getByText("La quantità è un numero intero da 0 a 9999.")).toBeVisible();
    await quantity.fill("30");
    await expect(row.getByTestId("unit-row-total")).toHaveText("30 × € 40 = € 1.200");

    // AC3: live total keeps "per N persone"; the quantity does not depend on the number
    const live = sheet.getByTestId("live-total");
    await expect(live).toContainText("Totale stimato € 9.750", { timeout: 10_000 }); // 7.600 + 950 + 1.200
    await expect(live).toContainText("per 90 persone");
    await sheet.getByTestId("total-view").getByText("Mostra il calcolo").click();
    await expect(
      sheet
        .getByTestId("total-view")
        .getByText("Ospiti solo al party · 30 × € 40 = € 1.200", { exact: true }),
    ).toBeVisible();
    await sheet.getByRole("button", { name: "Aggiungi", exact: true }).click();
    const rosa = card(page, "Villa Rosa");
    await expect(rosa).toContainText("€ 9.750");

    // AC6/AC7: Costi a confronto and Confronta 2
    const compare = await costCompare(page);
    await expect(compare).toContainText("Costi fissi € 1.200");
    await page.getByRole("checkbox", { name: "Confronta «Villa Rosa»" }).click();
    await page.getByRole("checkbox", { name: "Confronta «Castello Alto»" }).click();
    await page.getByRole("button", { name: "Confronta 2" }).click();
    const table = page.getByTestId("compare");
    await expect(
      table
        .locator("tr")
        .filter({ has: page.locator("th[scope=row]", { hasText: /^Altri costi$/ }) }),
    ).toContainText("Ospiti solo al party · 30 × € 40");
    await page.keyboard.press("Escape");

    // AC9/AC10: choose, bring, change the quantity -> the notice, nothing written by itself
    await chooseInUi(page, "Villa Rosa");
    await rosa.getByRole("button", { name: "Porta in Soldi" }).click();
    const dialog = page.getByRole("dialog", { name: "Porta in Soldi" });
    await expect(dialog.getByTestId("bring-amount")).toContainText("Previsto € 9.750");
    await dialog.getByRole("button", { name: "Porta in Soldi" }).click();
    await expect(rosa.getByTestId("budget-link")).toContainText("È in Soldi: € 9.750 previsti");
    const edit = await openEdit(page, "Villa Rosa");
    await edit.getByLabel("Quantità", { exact: true }).fill("40");
    await expect(edit.getByTestId("unit-row-total").first()).toHaveText("40 × € 40 = € 1.600");
    await edit.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(rosa.getByTestId("estimate-changed")).toContainText(
      "La stima della location è cambiata: € 10.150 (in Soldi € 9.750)",
    );

    // reopening shows what was saved, six keys on the old kinds and seven on per_unit
    const again = await openEdit(page, "Villa Rosa");
    await expect(again.getByLabel("Quantità", { exact: true })).toHaveValue("40");
    await expect(again.getByLabel("Prezzo unitario")).toHaveValue(/40/);
    const saved = await serviceClient()
      .from("decision_options")
      .select("cost_items")
      .eq("wedding_id", w.weddingId)
      .eq("title", "Villa Rosa")
      .single();
    expect(saved.data!.cost_items).toEqual([
      expect.objectContaining({
        kind: "per_unit",
        amountCents: 4000,
        quantity: 40,
        included: true,
      }),
    ]);
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  });

  test("a saved per_unit cost can be removed from the sheet (the sheet saw it: writer handshake), and the seed with the old guard needs the writer", async ({
    page,
  }) => {
    const w = await fresh(page);
    const id = await addLocation(w, "Villa Rosa", {
      prices: { adult: 9500 },
      costItems: [
        { name: "Torta", kind: "per_unit", amountCents: 500, quantity: 12 },
        { name: "Affitto sala", kind: "one_off", amountCents: 200_000 },
      ],
    });
    // REV-2: a writer that did not see the per_unit cost cannot remove it, not even with the secret key
    const refused = await serviceClient()
      .from("decision_options")
      .update({ cost_items: costItemsOnly("Affitto sala") })
      .eq("id", id);
    expect(refused.error?.message).toBe("cost_items_outdated");
    await page.goto("/scelte/location");
    const sheet = await openEdit(page, "Villa Rosa");
    await sheet.getByRole("button", { name: "Elimina Torta" }).click();
    await sheet.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const after = await serviceClient()
      .from("decision_options")
      .select("cost_items")
      .eq("id", id)
      .single();
    expect((after.data!.cost_items as { name: string }[]).map((c) => c.name)).toEqual([
      "Affitto sala",
    ]);
  });
});

/** An old-guard probe: one six-key one_off cost with a fixed id, so every per_unit cost is gone. */
function costItemsOnly(name: string) {
  return [
    {
      id: "00000000-0000-4000-8000-0000000000aa",
      name,
      kind: "one_off",
      amountCents: 200_000,
      childAmountCents: null,
      included: true,
    },
  ];
}

test.describe("conflict, history, export (AC13, AC14, AC16)", () => {
  test("the other partner saved the same location: the dialog reads 'Prezzi a persona' and 'Altri costi', nothing is overwritten silently (AC13)", async ({
    page,
  }) => {
    const w = await fresh(page);
    const rosaId = await seedRosa(w);
    await page.goto("/scelte/location");
    const sheet = await openEdit(page, "Villa Rosa");
    // Jolanda saves first: other prices and one cost fewer
    const theirs = await w
      .partnerB!.client.from("decision_options")
      .update({
        price_adult_cents: 11_000,
        price_child_cents: null,
        cost_items: [
          {
            id: "00000000-0000-4000-8000-000000000001",
            name: "Open bar",
            kind: "per_person",
            amountCents: 1500,
            childAmountCents: 700,
            included: true,
          },
          {
            id: "00000000-0000-4000-8000-000000000002",
            name: "Torta",
            kind: "per_unit",
            amountCents: 4000,
            childAmountCents: null,
            included: true,
            quantity: 30,
          },
        ],
      })
      .eq("id", rosaId);
    expect(theirs.error).toBeNull();
    await sheet.getByLabel("Adulti", { exact: true }).fill("100");
    await sheet.getByRole("button", { name: "Salva", exact: true }).click();
    const conflict = page.getByRole("alertdialog");
    await expect(conflict).toContainText("Jolanda ha modificato questo elemento");
    await conflict.getByRole("button", { name: "Vedi cosa è cambiato" }).click();
    await expect(conflict).toContainText("Prezzi a persona");
    await expect(conflict).toContainText("Altri costi");
    await expect(conflict).toContainText("Adulti € 100 · Bambini € 45 · Neonati gratis"); // mine
    await expect(conflict).toContainText("Adulti € 110 · Bambini come gli adulti · Neonati gratis"); // hers
    await expect(conflict).toContainText(
      "2 costi: Open bar € 15 a persona (bambini € 7), Torta 30 × € 40", // AC8: a per_unit reads as "30 × € 40"
    );
    const row = await serviceClient()
      .from("decision_options")
      .select("price_adult_cents")
      .eq("id", rosaId)
      .single();
    expect(row.data!.price_adult_cents).toBe(11_000); // still hers
    await conflict.getByRole("button", { name: "Annulla" }).click();
  });

  test("the history names the fields, never the amounts; old 'Costo indicativo' events stay readable (AC14)", async ({
    page,
  }) => {
    const w = await fresh(page);
    const rosaId = await seedRosa(w);
    await serviceClient()
      .from("decision_events")
      .insert({
        wedding_id: w.weddingId,
        decision_id: (
          await serviceClient()
            .from("decision_options")
            .select("decision_id")
            .eq("id", rosaId)
            .single()
        ).data!.decision_id,
        option_id: rosaId,
        kind: "option_updated",
        actor_id: w.wedding.founder.id,
        payload: { title: "Villa Rosa", fields: ["cost_cents"] },
      });
    // FEAT-2026-007: a per_unit cost on the same location; its quantity changes below
    const withUnit = await serviceClient()
      .from("decision_options")
      .update({
        cost_items: [
          ...((
            await serviceClient()
              .from("decision_options")
              .select("cost_items")
              .eq("id", rosaId)
              .single()
          ).data!.cost_items as Record<string, string | number | boolean | null>[]),
          {
            id: "00000000-0000-4000-8000-0000000000bb",
            name: "Torta",
            kind: "per_unit",
            amountCents: 4000,
            childAmountCents: null,
            included: true,
            quantity: 31,
          },
        ],
      })
      .eq("id", rosaId);
    expect(withUnit.error).toBeNull();
    await page.goto("/scelte/location");
    const sheet = await openEdit(page, "Villa Rosa");
    await sheet.getByLabel("Adulti", { exact: true }).fill("99");
    await sheet.getByRole("button", { name: "Elimina Fuochi" }).click();
    await sheet.getByLabel("Quantità", { exact: true }).fill("37");
    await sheet.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.reload();
    const history = page.getByTestId("history").filter({ visible: true });
    await expect(history).toContainText("Prezzi a persona");
    await expect(history).toContainText("Altri costi");
    await expect(history).toContainText("costo indicativo"); // the old event
    await expect(history).not.toContainText("€ 99");
    await expect(history).not.toContainText("Fuochi");
    await expect(history).not.toContainText("Torta"); // AC14: no names, amounts or quantities
    await expect(history).not.toContainText(/quantity|× 37|37 ×/);
    const events = await serviceClient()
      .from("decision_events")
      .select("payload")
      .eq("option_id", rosaId)
      .eq("kind", "option_updated");
    const fields = events.data!.flatMap((e) => (e.payload as { fields?: string[] }).fields ?? []);
    expect(fields).toEqual(expect.arrayContaining(["per_person_prices", "cost_items"]));
  });

  test("the stored option keeps prices, costs and costCents; six keys on the old kinds, seven on per_unit (AC16)", async ({
    page,
  }) => {
    const w = await fresh(page);
    const rosaId = await addLocation(w, "Villa Rosa", {
      costCents: 450_000,
      prices: { adult: 9500, child: 4500 },
      costItems: [
        ...ROSA_COSTS,
        { name: "Torta", kind: "per_unit", amountCents: 4000, quantity: 30 },
      ],
    });
    await setEstimateNumber(w, { source: "manual", adults: 80, children: 10, infants: 2 });
    await chooseLocationOption(w, rosaId);
    await bringLocation(w, rosaId, "Villa Rosa", 1_090_000);
    const stored = await serviceClient()
      .from("decision_options")
      .select("cost_items,cost_cents,price_adult_cents,price_child_cents,price_infant_cents")
      .eq("id", rosaId)
      .single();
    expect(stored.data).toMatchObject({
      price_adult_cents: 9500,
      price_child_cents: 4500,
      price_infant_cents: null,
      cost_cents: 450_000, // costCents keeps its old value
    });
    // storage keeps six keys on the old kinds (R-08 readers) and seven on per_unit
    expect(
      (stored.data!.cost_items as Record<string, unknown>[]).map((c) => Object.keys(c).length),
    ).toEqual([6, 6, 6, 7]);
  });
});

test.describe("big totals (BR2, AC10)", () => {
  /** 30 per-person costs of € 999.999.999,99 and the top price, for 9.999 adults: beyond 2^53 cents. */
  async function seedHuge(w: SeededWedding) {
    await setEstimateNumber(w, { source: "manual", adults: 9999, children: 0, infants: 0 });
    const items: SeedCostItem[] = Array.from({ length: 30 }, (_, i) => ({
      name: `Voce ${i + 1} `.padEnd(80, "x"), // exactly 80 characters
      kind: "per_person",
      amountCents: 99_999_999_999,
    }));
    return addLocation(w, "Reggia Immensa", {
      prices: { adult: 100_000_000_000 },
      costItems: items,
    });
  }
  // 9.999 × 1e11 + 30 × 9.999 × (1e11 - 1) = 30.996.899.999.700.030 cents
  const HUGE = "€ 309.968.999.997.000,30";

  test("a total beyond 2^53 is exact in the card; the Budget command is disabled with its reason, still focusable", async ({
    page,
  }) => {
    const w = await fresh(page);
    const id = await seedHuge(w);
    await chooseLocationOption(w, id);
    await page.goto("/scelte/location");
    const reggia = card(page, "Reggia Immensa");
    await expect(reggia).toContainText(HUGE);
    await expect(reggia).toContainText("per 9.999 persone");
    const bring = reggia.getByRole("button", { name: "Porta in Soldi" });
    await expect(bring).toHaveAttribute("aria-disabled", "true");
    await expect(
      reggia.getByText("Il totale supera il limite del budget (€ 1 miliardo)."),
    ).toBeVisible();
    await bring.focus();
    await expect(bring).toBeFocused();
    await bring.click({ force: true });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await linkedBudgetItems(w, id)).toEqual([]);
  });

  test("30 per_unit costs of 9.999 x the top price are exact in the card (30 x 9999 x 1e11); the Budget command stays disabled (FEAT-2026-007)", async ({
    page,
  }) => {
    const w = await fresh(page);
    await setEstimateNumber(w, { source: "manual", adults: 0, children: 0, infants: 0 });
    const items: SeedCostItem[] = Array.from({ length: 30 }, (_, i) => ({
      name: `Unita ${i + 1}`,
      kind: "per_unit",
      amountCents: 100_000_000_000,
      quantity: 9999,
    }));
    const id = await addLocation(w, "Palazzo Quantita", { costItems: items });
    await chooseLocationOption(w, id);
    await page.goto("/scelte/location");
    const palazzo = card(page, "Palazzo Quantita");
    // 30 x 9.999 x 1e11 cents = 29.997.000.000.000.000 cents = € 299.970.000.000.000,00
    await expect(palazzo).toContainText("€ 299.970.000.000.000");
    const bring = palazzo.getByRole("button", { name: "Porta in Soldi" });
    await expect(bring).toHaveAttribute("aria-disabled", "true");
    await bring.click({ force: true });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await linkedBudgetItems(w, id)).toEqual([]);
  });

  test("320 px: nothing scrolls sideways with 30 long names, a huge total and the sheet open", async ({
    page,
  }) => {
    const w = await fresh(page);
    await seedHuge(w);
    await addLocation(w, "Villa Rosa", { prices: { adult: 9500 }, costItems: ROSA_COSTS });
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto("/scelte/location");
    await expect(card(page, "Reggia Immensa")).toContainText(HUGE);
    expect(await noOverflow(page), "the list").toBeLessThanOrEqual(0);
    const sheet = await openEdit(page, "Reggia Immensa");
    await expect(sheet.getByTestId("live-total")).toContainText(HUGE, { timeout: 10_000 });
    expect(await noOverflow(page), "the sheet").toBeLessThanOrEqual(0);
    const wide = await sheet.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(wide).toBeLessThanOrEqual(0);
  });

  test("320 px, FEAT-2026-007: 30 mixed costs with per_unit at 9999 x € 1.000.000.000, the open sheet and the live row do not scroll sideways", async ({
    page,
  }) => {
    const w = await fresh(page);
    await setEstimateNumber(w, { source: "manual", adults: 9999, children: 0, infants: 0 });
    const kinds = ["per_person", "one_off", "per_unit"] as const;
    const items: SeedCostItem[] = Array.from({ length: 30 }, (_, i) => {
      const kind = kinds[i % 3]!;
      return {
        name: `Misto ${i + 1} `.padEnd(80, "w"),
        kind,
        amountCents: 100_000_000_000, // € 1.000.000.000
        ...(kind === "per_unit" ? { quantity: 9999 } : {}),
      };
    });
    await addLocation(w, "Palazzo Misto", { prices: { adult: 100_000_000_000 }, costItems: items });
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto("/scelte/location");
    expect(await noOverflow(page), "the list").toBeLessThanOrEqual(0);
    const sheet = await openEdit(page, "Palazzo Misto");
    await expect(sheet.getByTestId("live-total")).toContainText(/€\s(\d{1,3}\.){4,}\d{3}\b/, {
      timeout: 10_000,
    });
    await expect(costRows(sheet).filter({ has: page.getByTestId("unit-row-total") })).toHaveCount(
      10,
    );
    await expect(sheet.getByTestId("unit-row-total").first()).toContainText("9.999 ×");
    expect(await noOverflow(page), "the sheet").toBeLessThanOrEqual(0);
    expect(await sheet.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    // the live rows of the per_unit costs, scrolled into view one by one, stay inside the sheet
    for (const row of await sheet.getByTestId("unit-row-total").all()) {
      await row.scrollIntoViewIfNeeded();
      expect(await noOverflow(page), "a per_unit row").toBeLessThanOrEqual(0);
    }
  });
});

/**
 * QA T16 (FEAT-2026-012, AC11-AC17, BR6): the people who come only to the party, in the estimates. People are
 * marked with the same RPC as the bulk action "Viene a" (the UI for marking is T15's e2e). Numbers: 12 seeded
 * guests + 2 spouses = 13 adults and 1 child; 4 adults at the party leave 9 adults + 1 child "a tutto".
 */
const PARTY_ROSA = "€ 1.115"; // 9 × 90 + 1 × 50 + 4 × 40 + Open bar (9 × 10 + 1 × 5)
const PEOPLE_PARTY = "per 10 persone + 4 solo al party";

async function markParty(w: SeededWedding, ids: string[]) {
  const done = await w.wedding.founderClient.rpc("guests_bulk", {
    p_ids: ids,
    p_op: "party_on",
  } as never);
  if (done.error) throw new Error(`seed: party: ${done.error.message}`);
}

async function setPartyPrices(
  w: SeededWedding,
  optionId: string,
  prices: { adult: number | null; child?: number | null; infant?: number | null },
) {
  const r = await w.wedding.founderClient
    .from("decision_options")
    .update({
      party_price_adult_cents: prices.adult,
      party_price_child_cents: prices.child ?? null,
      party_price_infant_cents: prices.infant ?? null,
    })
    .eq("id", optionId);
  if (r.error) throw new Error(`seed: party prices: ${r.error.message}`);
}

/** Villa Rosa for a wedding with 4 of 12 guests at the party: prices 90 / 50, Open bar 10 / 5. */
async function seedPartyRosa(
  w: SeededWedding,
  partyPrice: number | null = 4000,
  extra: SeedCostItem[] = [],
) {
  const guests = await seedGuests(w, 12);
  await markParty(w, guests.ids.slice(0, 4));
  await setEstimateNumber(w, { source: "guest_list" });
  const id = await addLocation(w, "Villa Rosa", {
    prices: { adult: 9000, child: 5000 },
    costItems: [
      { name: "Open bar", kind: "per_person", amountCents: 1000, childAmountCents: 500 },
      ...extra,
    ],
  });
  if (partyPrice !== null) await setPartyPrices(w, id, { adult: partyPrice });
  return { id, guests };
}

test.describe("party: the number, the price, the total (AC11-AC14, AC17)", () => {
  test("Per quante persone?: the sources say '+ N solo al party', manual has two fieldsets with full names and 0-9999", async ({
    page,
  }) => {
    const w = await fresh(page);
    const { guests } = await seedPartyRosa(w);
    await page.goto("/scelte/location");
    await expect(card(page, "Villa Rosa")).toContainText(PEOPLE_PARTY);
    await card(page, "Villa Rosa")
      .getByRole("button", { name: /^Cambia/ })
      .click();
    const dialog = page.getByRole("dialog", { name: "Per quante persone?" });
    await expect(dialog.getByTestId("source-guest_list")).toContainText(
      "La lista invitati (per 10 persone + 4 solo al party)",
    );
    // the Sì are the 2 spouses only: with nobody at the party the detail reads as it always did
    await expect(dialog.getByTestId("source-rsvp_yes")).toContainText(
      `Chi ha detto sì (${SPOUSES} adulti, 0 bambini, 0 neonati)`,
    );
    await expect(dialog.getByTestId("source-rsvp_yes")).not.toContainText("solo al party");

    await dialog.getByRole("radio", { name: /Scrivo io i numeri/ }).click();
    const main = dialog.getByRole("group", { name: "Tutto", exact: true });
    const party = dialog.getByRole("group", { name: "Solo al party", exact: true });
    await expect(party.getByText("Lascia vuoto se non ci sono.")).toBeVisible();
    for (const name of ["Adulti", "Bambini", "Neonati"]) {
      await expect(
        main.getByRole("textbox", { name: `${name}, tutto`, exact: true }),
      ).toHaveAttribute("inputmode", "numeric");
      await expect(
        party.getByRole("textbox", { name: `${name}, solo al party`, exact: true }),
      ).toHaveAttribute("inputmode", "numeric");
    }
    await main.getByRole("textbox", { name: "Adulti, tutto", exact: true }).fill("10");
    await party.getByRole("textbox", { name: "Adulti, solo al party", exact: true }).fill("10000"); // refused: 0-9999
    await dialog.getByRole("button", { name: "Salva" }).click();
    await expect(dialog.getByText("Scrivi un numero da 0 a 9999")).toBeVisible();
    await party.getByRole("textbox", { name: "Adulti, solo al party", exact: true }).fill("30");
    await party.getByRole("textbox", { name: "Bambini, solo al party", exact: true }).fill("5");
    await party.getByRole("textbox", { name: "Neonati, solo al party", exact: true }).fill("2");
    await dialog.getByRole("button", { name: "Salva" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText("Ora le stime usano 10 persone + 37 solo al party.")).toBeVisible();
    await expect(card(page, "Villa Rosa")).toContainText("per 10 persone + 37 solo al party", {
      timeout: 10_000,
    });

    const row = await serviceClient()
      .from("location_estimates")
      .select(
        "source,manual_adults,manual_children,manual_infants,manual_party_adults,manual_party_children,manual_party_infants",
      )
      .eq("wedding_id", w.weddingId)
      .single();
    expect(row.data).toEqual({
      source: "manual",
      manual_adults: 10,
      manual_children: 0,
      manual_infants: 0,
      manual_party_adults: 30,
      manual_party_children: 5,
      manual_party_infants: 2,
    });
    // another source keeps both sets of manual numbers (BR5) and the guests are untouched
    await card(page, "Villa Rosa")
      .getByRole("button", { name: /^Cambia/ })
      .click();
    const again = page.getByRole("dialog", { name: "Per quante persone?" });
    await again.getByRole("radio", { name: /La lista invitati/ }).click();
    await again.getByRole("button", { name: "Salva" }).click();
    await expect(card(page, "Villa Rosa")).toContainText(PEOPLE_PARTY, { timeout: 10_000 });
    const kept = await serviceClient()
      .from("location_estimates")
      .select("manual_party_adults,manual_adults")
      .eq("wedding_id", w.weddingId)
      .single();
    expect(kept.data).toEqual({ manual_party_adults: 30, manual_adults: 10 });
    expect(guests.ids).toHaveLength(12);
  });

  test("the party price in the sheet: missing notice, hints, live total, the lines, one Salva, then the card", async ({
    page,
  }) => {
    const w = await fresh(page);
    const { id } = await seedPartyRosa(w, null);
    await page.goto("/scelte/location");
    await expect(card(page, "Villa Rosa")).toContainText("Incompleta: manca il prezzo party");
    const sheet = await openEdit(page, "Villa Rosa");
    const group = sheet.getByRole("group", { name: "Prezzo party a persona" });
    await expect(group.getByText("0 se il party non costa; vuoto se non lo so.")).toBeVisible();
    // the three labels are distinct from the main prices (exact names: "Adulti" is a substring of both)
    for (const name of ["Prezzo party, adulti", "Prezzo party, bambini", "Prezzo party, neonati"]) {
      await expect(sheet.getByLabel(name, { exact: true })).toBeVisible();
    }
    await expect(
      group.getByText("Manca il prezzo party: senza, il totale è incompleto."),
    ).toBeVisible();
    await expect(group.getByText("Vuoto: come gli adulti")).toBeVisible();
    await expect(group.getByText("Vuoto: gratis")).toBeVisible();
    await expect(sheet.getByTestId("live-total")).toContainText(
      "Incompleta: manca il prezzo party",
      { timeout: 10_000 },
    );

    // the type "A persona" says who it counts
    await sheet.getByRole("button", { name: "Aggiungi un costo" }).click();
    const added = costRows(sheet).last();
    await added.getByRole("radio", { name: "A persona" }).click();
    await expect(
      added.getByText(
        /Conta chi viene a tutto; con l.interruttore anche chi viene solo al party\./,
      ),
    ).toBeVisible();
    await added.getByRole("button", { name: /Elimina/ }).click();

    await sheet.getByLabel("Prezzo party, adulti", { exact: true }).fill("40");
    await expect(
      group.getByText("Manca il prezzo party: senza, il totale è incompleto."),
    ).toHaveCount(0);
    const live = sheet.getByTestId("live-total");
    await expect(live).toContainText(`Totale stimato ${PARTY_ROSA}`, { timeout: 10_000 });
    await expect(live).toContainText(PEOPLE_PARTY);
    const view = sheet.getByTestId("total-view");
    await view.getByText("Mostra il calcolo").click();
    for (const line of [
      "9 adulti × € 90 = € 810",
      "1 bambino × € 50 = € 50",
      "Party · 4 adulti × € 40 = € 160",
      "Open bar · 10 persone a tutto: 9 adulti × € 10 + 1 bambino × € 5 = € 95",
    ]) {
      await expect(view.getByText(line, { exact: true })).toBeVisible();
    }
    // 0 is not empty: a free party is a price (and the empty one stays "non lo so")
    await sheet.getByLabel("Prezzo party, adulti", { exact: true }).fill("0");
    await expect(live).toContainText("Totale stimato € 955", { timeout: 10_000 });
    await sheet.getByLabel("Prezzo party, adulti", { exact: true }).fill("40");
    await expect(live).toContainText(`Totale stimato ${PARTY_ROSA}`, { timeout: 10_000 });

    await sheet.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const rosa = card(page, "Villa Rosa");
    await expect(rosa).toContainText(PARTY_ROSA);
    await expect(rosa).toContainText(PEOPLE_PARTY);
    await rosa.getByText("Mostra il calcolo").click();
    await expect(rosa.getByText("Party · 4 adulti × € 40 = € 160", { exact: true })).toBeVisible();
    const saved = await serviceClient()
      .from("decision_options")
      .select(
        "party_price_adult_cents,party_price_child_cents,party_price_infant_cents,price_adult_cents",
      )
      .eq("id", id)
      .single();
    expect(saved.data).toEqual({
      party_price_adult_cents: 4000,
      party_price_child_cents: null,
      party_price_infant_cents: null,
      price_adult_cents: 9000,
    });
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  });

  test("manual numbers with party children and infants: every row, 'gratis', and the three Incompleta messages", async ({
    page,
  }) => {
    const w = await fresh(page);
    const id = await addLocation(w, "Villa Rosa", {
      prices: { adult: 9000 },
      costItems: [{ name: "Affitto sala", kind: "one_off", amountCents: 200_000 }],
    });
    const db = w.wedding.founderClient;
    const set = await db.from("location_estimates").insert({
      wedding_id: w.weddingId,
      source: "manual",
      manual_adults: 10,
      manual_children: 0,
      manual_infants: 0,
      manual_party_adults: 5,
      manual_party_children: 2,
      manual_party_infants: 3,
    });
    expect(set.error).toBeNull();
    await page.goto("/scelte/location");
    const rosa = card(page, "Villa Rosa");
    // only the main price: the party is missing
    await expect(rosa).toContainText("Incompleta: manca il prezzo party");
    await setPartyPrices(w, id, { adult: 4000, child: 2000 }); // infant empty = free
    await page.reload();
    await rosa.getByText("Mostra il calcolo").click();
    for (const line of [
      "10 adulti × € 90 = € 900",
      "Party · 5 adulti × € 40 = € 200",
      "Party · 2 bambini × € 20 = € 40",
      "Affitto sala · una volta sola · € 2.000",
    ]) {
      await expect(rosa.getByText(line, { exact: true })).toBeVisible();
    }
    // the free infants keep their row (count > 0); the app writes it as every row, with its total
    await expect(rosa.getByText("Party · 3 neonati × gratis = € 0", { exact: true })).toBeVisible();
    await expect(rosa).toContainText("€ 3.140"); // the rows add up: 900 + 200 + 40 + 0 + 2.000
    await expect(rosa).toContainText("per 10 persone + 10 solo al party");

    // the three states of the total
    await setPartyPrices(w, id, { adult: null });
    await page.reload();
    await expect(card(page, "Villa Rosa")).toContainText("Incompleta: manca il prezzo party");
    await db.from("decision_options").update({ price_adult_cents: null }).eq("id", id);
    await page.reload();
    await expect(card(page, "Villa Rosa")).toContainText(
      "Incompleta: mancano il prezzo a persona e il prezzo party",
    );
    await setPartyPrices(w, id, { adult: 4000 });
    await page.reload();
    await expect(card(page, "Villa Rosa")).toContainText("Incompleta: manca il prezzo a persona");
    // nobody in either part: the costs that do not depend on the number still count
    await db
      .from("location_estimates")
      .update({
        manual_adults: 0,
        manual_party_adults: 0,
        manual_party_children: 0,
        manual_party_infants: 0,
      })
      .eq("wedding_id", w.weddingId);
    await page.reload();
    await expect(card(page, "Villa Rosa")).toContainText("Nessuna persona nel numero scelto");
  });

  test("the double-counting notice: one per sheet, only with party people and an 'A quantità' cost, never blocking", async ({
    page,
  }) => {
    const w = await fresh(page);
    await seedPartyRosa(w);
    await page.goto("/scelte/location");
    const sheet = await openEdit(page, "Villa Rosa");
    const notice = sheet.getByTestId("party-double-count");
    await expect(notice).toHaveCount(0); // no "A quantità" cost yet
    for (const n of [1, 2]) {
      await sheet.getByRole("button", { name: "Aggiungi un costo" }).click();
      const row = costRows(sheet).last();
      await row.getByLabel("Nome").fill(`Ospiti al party ${n}`);
      await row.getByRole("radio", { name: "A quantità" }).click();
      await row.getByLabel("Quantità", { exact: true }).fill("4");
      await row.getByLabel("Prezzo unitario").fill("40");
    }
    await expect(notice).toHaveCount(1); // two such costs, one notice
    await expect(notice).toHaveText(
      "Hai 4 persone solo al party. Se un costo a quantità le conta già, non contarle due volte.",
    );
    // informational: Salva is not blocked and no cost changes by itself
    await sheet.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const saved = await serviceClient()
      .from("decision_options")
      .select("cost_items")
      .eq("wedding_id", w.weddingId)
      .single();
    expect(saved.data!.cost_items).toHaveLength(3);
  });

  test("with nobody at the party everything reads as today: no party words, no notice, no false 'stima cambiata' (BR6)", async ({
    page,
  }) => {
    const w = await fresh(page);
    await seedGuests(w, 12);
    await setEstimateNumber(w, { source: "guest_list" });
    const id = await addLocation(w, "Villa Rosa", {
      prices: { adult: 9000, child: 5000 },
      costItems: [
        { name: "Open bar", kind: "per_person", amountCents: 1000, childAmountCents: 500 },
        { name: "Ospiti al party", kind: "per_unit", amountCents: 4000, quantity: 4 },
      ],
    });
    await page.goto("/scelte/location");
    const rosa = card(page, "Villa Rosa");
    // 13 adults, 1 child: 13 × 90 + 50 + (130 + 5) + 160 = 1.515
    await expect(rosa).toContainText("€ 1.515");
    await expect(rosa).toContainText("per 14 persone");
    await expect(rosa).not.toContainText("solo al party");
    await rosa.getByText("Mostra il calcolo").click();
    await expect(
      rosa.getByText("Open bar · 13 adulti × € 10 + 1 bambino × € 5 = € 135", { exact: true }),
    ).toBeVisible();
    await expect(rosa).not.toContainText("a tutto");
    const sheet = await openEdit(page, "Villa Rosa");
    await expect(sheet.getByTestId("party-double-count")).toHaveCount(0);
    await page.keyboard.press("Escape");
    // Porta in Soldi, then a party price appears: still the same figure, no notice
    await chooseInUi(page, "Villa Rosa");
    await rosa.getByRole("button", { name: "Porta in Soldi" }).click();
    const dialog = page.getByRole("dialog", { name: "Porta in Soldi" });
    await expect(dialog.getByTestId("bring-amount")).toHaveText(
      "Previsto € 1.515 · per 14 persone",
    );
    await dialog.getByRole("button", { name: "Porta in Soldi" }).click();
    await expect(rosa.getByTestId("budget-link")).toContainText("È in Soldi: € 1.515 previsti");
    await setPartyPrices(w, id, { adult: 4000 });
    await page.reload();
    await expect(rosa.getByTestId("budget-link")).toContainText("È in Soldi: € 1.515 previsti");
    await expect(rosa.getByTestId("estimate-changed")).toHaveCount(0);
  });
});

test.describe("party: compare, Budget, changed estimate (AC15, AC16)", () => {
  test("Costi a confronto and Confronta 2 show the party price, the totals and the groups follow the states", async ({
    page,
  }) => {
    const w = await fresh(page);
    await seedPartyRosa(w);
    await addLocation(w, "Castello Alto", { prices: { adult: 12000 } }); // main price, no party price
    await addLocation(w, "Casale Verde", {
      costItems: [{ name: "Open bar", kind: "per_person", amountCents: 1000 }],
    });
    await page.goto("/scelte/location");
    const compare = await costCompare(page);
    await expect(compare).toContainText(PEOPLE_PARTY);
    const order = await compare.locator("h2, h3, li > div > a").allInnerTexts();
    // the complete one first, then the group "Incompleta" (the order inside it is not part of the rule)
    expect(order.slice(0, 3)).toEqual(["Dal più economico", "Villa Rosa", "Incompleta"]);
    expect([...order.slice(3)].sort()).toEqual(["Casale Verde", "Castello Alto"]);
    const rosa = compare.locator("li").filter({ hasText: "Villa Rosa" });
    await expect(rosa).toContainText(PARTY_ROSA);
    await expect(rosa).toContainText("Prezzo adulti € 90 · Prezzo party € 40");
    await expect(compare.locator("li").filter({ hasText: "Castello Alto" })).toContainText(
      "Manca il prezzo party",
    );
    await expect(compare.locator("li").filter({ hasText: "Casale Verde" })).toContainText(
      /Mancano il prezzo a persona e il prezzo party/,
    );

    await page.getByRole("checkbox", { name: "Confronta «Villa Rosa»" }).click();
    await page.getByRole("checkbox", { name: "Confronta «Castello Alto»" }).click();
    await page.getByRole("button", { name: "Confronta 2" }).click();
    const table = page.getByTestId("compare");
    const line = (label: string) =>
      table
        .locator("tr")
        .filter({ has: page.locator("th[scope=row]", { hasText: new RegExp(`^${label}$`) }) });
    await expect(line("Prezzo party")).toContainText(
      "Adulti € 40 · Bambini come gli adulti · Neonati gratis",
    );
    await expect(line("Prezzo party")).toContainText("—"); // Castello Alto: no party price
    await expect(line("Prezzo adulti")).toContainText("€ 90");
    await expect(line("Totale stimato")).toContainText(PARTY_ROSA);
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  });

  test("Porta in Soldi proposes the party total; a new sign, a party price and the party numbers each say 'stima cambiata'", async ({
    page,
  }) => {
    const w = await fresh(page);
    const { id, guests } = await seedPartyRosa(w);
    await page.goto("/scelte/location");
    await chooseInUi(page, "Villa Rosa");
    const rosa = card(page, "Villa Rosa");
    await rosa.getByRole("button", { name: "Porta in Soldi" }).click();
    const dialog = page.getByRole("dialog", { name: "Porta in Soldi" });
    await expect(dialog.getByTestId("bring-amount")).toHaveText(
      `Previsto ${PARTY_ROSA} · ${PEOPLE_PARTY}`,
    );
    await dialog.getByRole("button", { name: "Porta in Soldi" }).click();
    await expect(rosa.getByTestId("budget-link")).toContainText(
      `È in Soldi: ${PARTY_ROSA} previsti`,
    );
    expect((await linkedBudgetItems(w, id))[0]!.planned_cents).toBe(111_500);
    await expect(rosa.getByTestId("estimate-changed")).toHaveCount(0);

    // 1. one more person is marked "solo al party": 8 adults + 1 child "a tutto", 5 at the party
    await markParty(w, [guests.ids[4]!]);
    await page.reload();
    await expect(rosa.getByTestId("estimate-changed")).toContainText(
      `La stima della location è cambiata: € 1.055 (in Soldi ${PARTY_ROSA})`,
    );
    // 2. the party price changes (5 at the party × € 50)
    await setPartyPrices(w, id, { adult: 5000 });
    await page.reload();
    await expect(rosa.getByTestId("estimate-changed")).toContainText(
      `La stima della location è cambiata: € 1.105 (in Soldi ${PARTY_ROSA})`,
    );
    // 3. the number is written by hand, with party numbers
    const manual = await w.wedding.founderClient
      .from("location_estimates")
      .update({
        source: "manual",
        manual_adults: 9,
        manual_children: 1,
        manual_infants: 0,
        manual_party_adults: 4,
        manual_party_children: 0,
        manual_party_infants: 0,
      })
      .eq("wedding_id", w.weddingId);
    expect(manual.error).toBeNull();
    await page.reload();
    // 9 × 90 + 50 + 4 × 50 + (90 + 5) = 1.155 only if the party numbers count: 810 + 50 + 200 + 95
    await expect(rosa.getByTestId("estimate-changed")).toContainText(
      `La stima della location è cambiata: € 1.155 (in Soldi ${PARTY_ROSA})`,
    );
    // nothing was written by itself, and Aggiorna il previsto asks first
    expect((await linkedBudgetItems(w, id))[0]!.planned_cents).toBe(111_500);
    await rosa
      .getByTestId("estimate-changed")
      .getByRole("button", { name: "Aggiorna il previsto" })
      .click();
    await expect(page.getByRole("dialog", { name: "Aggiorna il previsto" })).toContainText(
      `Il previsto passa da ${PARTY_ROSA} a € 1.155?`,
    );
  });
});

/**
 * FEAT-2026-017 T6 (AC1-AC3, AC5, AC6, AC12): "Conta anche chi viene solo al party" on a per_person cost. Same world
 * as the party tests: 9 adults + 1 child "a tutto", 4 adults only at the party, Open bar € 10 / € 5. Lit: 4 × € 10
 * more, so € 1.115 becomes € 1.155. One path at 320 px, with the keyboard for the switch.
 */
const PARTY_ROSA_LIT = "€ 1.155";
const OPEN_BAR_SWITCH = "Conta anche chi viene solo al party: Open bar";

test.describe("alsoParty: the switch on a per-person cost (FEAT-2026-017)", () => {
  test("320 px: switch on (keyboard) → live total, line and card → Confronta 2 → Porta in Soldi → switch off → 'stima cambiata'", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    const w = await fresh(page);
    const { id } = await seedPartyRosa(w);
    await addLocation(w, "Castello Alto", {
      prices: { adult: 12000 },
      costItems: [{ name: "Affitto sala", kind: "one_off", amountCents: 100_000 }],
    });
    await page.goto("/scelte/location");
    const rosa = card(page, "Villa Rosa");
    await expect(rosa).toContainText(PARTY_ROSA);

    // AC1: off by default, a name of its own per row, a 44 px target, the help, reachable by keyboard
    let sheet = await openEdit(page, "Villa Rosa");
    const toggle = sheet.getByRole("switch", { name: OPEN_BAR_SWITCH });
    await expect(toggle).not.toBeChecked();
    await expect(
      sheet.getByText("Stesso importo, anche per i bambini. Neonati mai."),
    ).toBeVisible();
    await expect(toggle).toHaveAccessibleDescription(
      /Stesso importo, anche per i bambini\. Neonati mai\./,
    );
    const box = await sheet
      .getByText("Conta anche chi viene solo al party", { exact: true })
      .locator("xpath=ancestor::label")
      .boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await toggle.focus();
    await page.keyboard.press("Space");
    await expect(toggle).toBeChecked();
    // AC2: the live total follows (4 adults at the party × € 10)
    await expect(sheet.getByTestId("live-total")).toContainText(PARTY_ROSA_LIT);
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
    await sheet.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // AC3: the card and its line say who is counted
    await expect(rosa).toContainText(PARTY_ROSA_LIT);
    await rosa.getByText("Mostra il calcolo").click();
    await expect(
      rosa.getByText(
        "Open bar · 10 persone a tutto + 4 solo al party: 9 adulti × € 10 + 1 bambino × € 5 + 4 adulti party × € 10 = € 135",
        { exact: true },
      ),
    ).toBeVisible();
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);

    // AC5: Confronta 2 reads the choice in one parenthesis
    await page.getByRole("checkbox", { name: "Confronta «Villa Rosa»" }).click();
    await page.getByRole("checkbox", { name: "Confronta «Castello Alto»" }).click();
    await page.getByRole("button", { name: "Confronta 2" }).click();
    await expect(page.getByTestId("compare")).toContainText(
      "Open bar € 10 a persona (bambini € 5, anche solo al party)",
    );
    await expect(page.getByTestId("compare")).toContainText(PARTY_ROSA_LIT);
    // no overflow assertion here: Confronta 2 scrolls sideways by 20 px at 320 px even with no lit cost (QA-1, pre-existing)
    await page.getByRole("button", { name: "Chiudi il confronto" }).click();

    // AC6: Porta in Soldi includes the party part
    await chooseInUi(page, "Villa Rosa");
    await rosa.getByRole("button", { name: "Porta in Soldi" }).click();
    const dialog = page.getByRole("dialog", { name: "Porta in Soldi" });
    await expect(dialog.getByTestId("bring-amount")).toHaveText(
      `Previsto ${PARTY_ROSA_LIT} · ${PEOPLE_PARTY}`,
    );
    await dialog.getByRole("button", { name: "Porta in Soldi" }).click();
    await expect(rosa.getByTestId("budget-link")).toContainText(
      `È in Soldi: ${PARTY_ROSA_LIT} previsti`,
    );
    expect((await linkedBudgetItems(w, id))[0]!.planned_cents).toBe(115_500);
    await expect(rosa.getByTestId("estimate-changed")).toHaveCount(0);

    // switch it off: the estimate changed, nothing is written by itself
    sheet = await openEdit(page, "Villa Rosa");
    await sheet.getByRole("switch", { name: OPEN_BAR_SWITCH }).click();
    await expect(sheet.getByTestId("live-total")).toContainText(PARTY_ROSA);
    await sheet.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(rosa.getByTestId("estimate-changed")).toContainText(
      `La stima della location è cambiata: ${PARTY_ROSA} (in Soldi ${PARTY_ROSA_LIT})`,
    );
    expect((await linkedBudgetItems(w, id))[0]!.planned_cents).toBe(115_500);
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  });

  test("changing the kind takes the switch away; one_off and per_unit rows never have it", async ({
    page,
  }) => {
    const w = await fresh(page);
    await seedPartyRosa(w, 4000, [{ name: "Affitto sala", kind: "one_off", amountCents: 100_000 }]);
    await page.goto("/scelte/location");
    const sheet = await openEdit(page, "Villa Rosa");
    await expect(
      sheet.getByRole("switch", { name: /^Conta anche chi viene solo al party/ }),
    ).toHaveCount(1);
    await sheet.getByRole("switch", { name: OPEN_BAR_SWITCH }).click();
    await expect(sheet.getByTestId("live-total")).toContainText("€ 2.155"); // 1.155 + the one-off € 1.000
    // Open bar becomes a one-off cost: the switch is gone and the total is that of a one-off
    await costRows(sheet).first().getByRole("radio", { name: "Una volta sola" }).click();
    await expect(
      sheet.getByRole("switch", { name: /^Conta anche chi viene solo al party/ }),
    ).toHaveCount(0);
    // back to per person: it is off again, as the child amount
    await costRows(sheet).first().getByRole("radio", { name: "A persona" }).click();
    await expect(sheet.getByRole("switch", { name: OPEN_BAR_SWITCH })).not.toBeChecked();
  });
});

test("Confronta 2 at 320 px: the page does not scroll sideways, only the table does (QA-7, FEAT-2026-023)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const w = await seedWedding({ templateTasks: false });
  await addLocation(w, "Villa Rosa");
  await addLocation(w, "Castello Alto");
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/scelte/location");
  await page.getByRole("checkbox", { name: "Confronta «Villa Rosa»" }).click();
  await page.getByRole("checkbox", { name: "Confronta «Castello Alto»" }).click();
  await page.getByRole("button", { name: "Confronta 2" }).click();
  await expect(page.getByRole("button", { name: "Chiudi il confronto" })).toBeInViewport({
    ratio: 1,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});
