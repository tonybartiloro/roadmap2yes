/**
 * QA T9 (FEAT-2026-034, release 1): suppliers and payments on a phone, through the real pages.
 *
 * AC map
 *  - AC1       one tap from Soldi; how many and what is left
 *  - AC2-AC4   one sheet: price, category, deposit, the balance that follows
 *  - AC6       the supplier's page: figures, "Segna pagato", the contacts
 *  - AC9       "Pagamenti": the same "Da pagare" as Soldi and Fornitori
 *  - AC11      delete and "Annulla"
 *  - AC5       from a counted cost, and from a location already in Soldi
 *  - AC14      nothing sideways at 320 px, sheet open included
 */
import type { Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { expect, serviceClient, test, uniqueIp } from "./support/fixtures";
import {
  addLocation,
  addOtherCost,
  bringLocation,
  budgetCategoryId,
  chooseLocationOption,
  romeDate,
  seedWedding,
  type SeededWedding,
} from "./support/seed";
import { toast } from "./support/toast";

test.describe.configure({ timeout: 120_000 });

const euro = (digits: string) => new RegExp(`€\\s${digits.replace(".", "\\.")}(?![\\d.,])`);

const itemsOf = async (w: SeededWedding) => {
  const rows = await serviceClient()
    .from("budget_items")
    .select("id, status, planned_cents, agreed_cents, supplier_id, description")
    .eq("wedding_id", w.weddingId)
    .is("deleted_at", null);
  expect(rows.error).toBeNull();
  return rows.data!;
};

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("Soldi, Fornitori, a supplier with deposit and balance, paid, Pagamenti, delete and Annulla", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false, budgetCents: 1_000_000 });
  await loginAs(page, w.wedding.founder, uniqueIp());

  await page.goto("/budget");
  const row = page.getByTestId("suppliers-link").filter({ visible: true });
  await expect(row).toContainText("Nessuno ancora");
  await row.click();
  await expect(page).toHaveURL(/\/budget\/fornitori$/);

  await page.getByRole("button", { name: "Aggiungi un fornitore", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Nome", { exact: true }).fill("Fiori Prova");
  await sheet.getByLabel("Prezzo concordato").fill("1.900");
  await sheet.getByLabel("Categoria").selectOption(await budgetCategoryId(w, "fiori-allestimento"));
  await sheet.getByLabel("Acconto", { exact: true }).fill("600");
  await sheet.getByRole("textbox", { name: "Entro il" }).first().fill(romeDate(10));
  await sheet.getByRole("textbox", { name: "Entro il" }).last().fill(romeDate(90));
  await expect(sheet.getByLabel("Saldo")).toHaveValue(/^1\.?300(,00)?$/);
  await expect(sheet.getByText(/Acconto .*600 \+ saldo .*1\.300 = .*1\.900/)).toBeVisible();
  await sheet.getByLabel("Telefono").fill("333 000 0000");
  await sheet.getByLabel("Email").fill("fiori@example.test");
  await sheet.getByRole("button", { name: "Salva il fornitore" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await expect(page.getByTestId("suppliers-left")).toHaveText(euro("1.900"));
  await page.getByRole("list", { name: "Fornitori" }).getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: "Fiori Prova" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Chiama Fiori Prova" })).toHaveAttribute(
    "href",
    /^tel:\+?[\d]+$/,
  );
  await expect(page.getByRole("link", { name: "WhatsApp, scrivi a Fiori Prova" })).toHaveAttribute(
    "href",
    "https://wa.me/393330000000",
  );
  await expect(page.getByRole("link", { name: "Email a Fiori Prova" })).toHaveAttribute(
    "href",
    "mailto:fiori@example.test",
  );

  // the next payment is the deposit
  await page
    .getByRole("button", { name: /Segna pagato/ })
    .first()
    .click();
  await expect(toast(page, "Pagamento segnato come pagato.")).toBeVisible();
  const figures = page.locator("main dl").filter({ hasText: "Concordato" }).first();
  await expect(figures).toContainText(euro("600"));
  await expect(figures).toContainText(euro("1.300"));

  await page.goto("/budget/pagamenti");
  await expect(page.getByTestId("to-pay")).toHaveText(euro("1.300"));
  await expect(page.getByRole("main")).toContainText("Fiori Prova");
  await page.goto("/budget");
  await expect(page.getByTestId("sum-remaining")).toHaveText(euro("1.300"));
  await expect(page.getByTestId("upcoming-payments")).toContainText("Fiori Prova");
  await expect(page.getByRole("link", { name: "Tutti i pagamenti" })).toBeVisible();
  await row.click();
  await expect(page.getByTestId("suppliers-left")).toHaveText(euro("1.300"));

  await page.getByRole("list", { name: "Fornitori" }).getByRole("link").click();
  await page.getByRole("button", { name: "Elimina Fiori Prova" }).click();
  const confirm = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await expect(confirm).toContainText("I contatti si cancellano per sempre");
  await confirm.getByRole("button", { name: "Elimina", exact: true }).click();
  const gone = toast(page, "«Fiori Prova» eliminato.");
  await expect(gone).toBeVisible();
  await expect(page).toHaveURL(/\/budget\/fornitori$/);
  await gone.getByRole("button", { name: "Annulla" }).click();
  await expect(page.getByRole("list", { name: "Fornitori" })).toContainText("Fiori Prova");
  await expect(page.getByTestId("suppliers-left")).toHaveText(euro("1.300"));
  const items = await itemsOf(w);
  expect(items, "one item, still agreed, back with its supplier").toHaveLength(1);
  expect(items[0]).toMatchObject({ status: "agreed", agreed_cents: 190_000 });
  expect(items[0]!.supplier_id).not.toBeNull();
});

test("from a counted cost and from a location already in Soldi; nothing sideways at 320 px", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false, budgetCents: 3_000_000 });
  await addOtherCost(w, {
    name: "Fotografo di prova",
    categoryId: await budgetCategoryId(w, "foto-video"),
    kind: "one_off",
    amountCents: 240_000,
  });
  const villa = await addLocation(w, "Tenuta di Prova");
  await chooseLocationOption(w, villa);
  const item = await bringLocation(w, villa, "Tenuta di Prova", 1_480_000);
  const db = w.wedding.founderClient;
  const agreed = await db
    .from("budget_items")
    .update({ status: "agreed", agreed_cents: 1_500_000 })
    .eq("id", item);
  expect(agreed.error).toBeNull();
  const payment = await db.from("payments").insert({
    wedding_id: w.weddingId,
    item_id: item,
    kind: "deposit",
    amount_cents: 300_000,
    due_date: romeDate(30),
  });
  expect(payment.error).toBeNull();
  await loginAs(page, w.wedding.founder, uniqueIp());

  // the cost: the estimate is written as the price, to be replaced by the agreement
  await page.goto("/budget/costi");
  await page
    .getByRole("link", { name: "Aggiungi come fornitore" })
    .filter({ visible: true })
    .click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByLabel("Prezzo concordato")).toHaveValue(/^2\.?400(,00)?$/);
  await expect(sheet).toContainText("È la stima: scrivete la cifra dell'accordo");
  await sheet.getByLabel("Nome", { exact: true }).fill("Foto Prova");
  await sheet.getByLabel("Prezzo concordato").fill("2.000");
  await expect(sheet).not.toContainText("È la stima");
  await sheet.getByRole("button", { name: "Salva il fornitore" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/budget/costi");
  await expect(
    page.getByRole("link", { name: "Vedi il fornitore" }).filter({ visible: true }),
  ).toBeVisible();

  // the location is already agreed: only the supplier is saved
  await page.goto("/scelte/location");
  await page
    .getByRole("link", { name: "Aggiungi come fornitore" })
    .filter({ visible: true })
    .click();
  await expect(sheet).toContainText("Già in Soldi");
  await expect(sheet.getByLabel("Prezzo concordato")).toHaveCount(0);
  await expect(sheet.getByLabel("Nome", { exact: true })).toHaveCount(0); // it is the location
  await expect(sheet).toHaveAccessibleDescription("Tenuta di Prova");
  await sheet.getByRole("button", { name: "Salva il fornitore" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const items = await itemsOf(w);
  expect(items).toHaveLength(2);
  expect(items.find((i) => i.id === item)).toMatchObject({
    status: "agreed",
    planned_cents: 1_480_000,
    agreed_cents: 1_500_000,
  });
  const photo = items.find((i) => i.id !== item)!;
  expect(photo).toMatchObject({ agreed_cents: 200_000, description: "Fotografo di prova" });
  expect(items.every((i) => i.supplier_id !== null)).toBe(true);

  await page.setViewportSize({ width: 320, height: 640 });
  const routes = [
    "/budget",
    "/budget/fornitori",
    `/budget/fornitori/${photo.supplier_id}`,
    "/budget/pagamenti",
  ];
  for (const route of routes) {
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("h1:visible")).toHaveCount(1);
    expect.soft(await sideways(page), `${route}: sideways`).toBeLessThanOrEqual(0);
  }
  await page.goto("/budget/fornitori");
  await page.getByRole("button", { name: "Aggiungi un fornitore", exact: true }).click();
  await expect(sheet.getByLabel("Nome", { exact: true })).toBeFocused();
  const spill = await sheet.evaluate((el) =>
    Math.max(...[el, ...el.querySelectorAll("*")].map((n) => n.scrollWidth - el.clientWidth)),
  );
  expect(spill, "the sheet at 320 px").toBeLessThanOrEqual(0);
});

test("the chosen location as a supplier: its name and link are there, and it takes two deposits", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false, budgetCents: 3_000_000 });
  const villa = await addLocation(w, "Villa Aurora", { prices: { adult: 10_000 } });
  const link = "https://villa-aurora.example.test/matrimoni";
  const linked = await w.wedding.founderClient
    .from("decision_options")
    .update({ link })
    .eq("id", villa);
  expect(linked.error).toBeNull();
  await chooseLocationOption(w, villa);
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/scelte/location");
  await page
    .getByRole("link", { name: "Aggiungi come fornitore" })
    .filter({ visible: true })
    .click();
  const sheet = page.getByRole("dialog", { name: "Aggiungi un fornitore" });
  await expect(sheet).toHaveAccessibleDescription("Villa Aurora");
  await expect(sheet.getByLabel("Nome", { exact: true })).toHaveCount(0);
  await expect(sheet.getByLabel("Sito", { exact: true })).toHaveValue(link);
  const shot = async (name: string) => {
    if (process.env["E2E_SHOTS"])
      await page.screenshot({ path: `${process.env["E2E_SHOTS"]}/${name}.png` });
  };
  await shot("foglio-aperto");

  await sheet.getByLabel("Prezzo concordato").fill("9.000");
  await sheet.getByLabel("Acconto", { exact: true }).fill("2.000");
  await sheet.getByLabel("Già pagato").check();
  await sheet.getByRole("button", { name: "Aggiungi un altro acconto" }).click();
  await expect(sheet.getByLabel("Acconto 2", { exact: true })).toBeFocused();
  await sheet.getByLabel("Acconto 2", { exact: true }).fill("3.000");
  const second = sheet.getByRole("group", { name: "Dati dell'acconto 2" });
  await second.getByRole("textbox", { name: "Entro il" }).fill(romeDate(40));
  await expect(sheet.getByLabel("Saldo")).toHaveValue(/^4\.000(,00)?$/);
  await expect(sheet.getByText(/Acconti .*5\.000 \+ saldo .*4\.000 = .*9\.000/)).toBeVisible();

  // amount, date and "Togli" share their edges with the fields around them, at every width
  for (const width of [320, 390, 820, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(
        () =>
          sheet.evaluate((el) => {
            const label = (text: string) =>
              [...el.querySelectorAll("label")].find((l) => l.textContent === text)!;
            const box = (text: string) =>
              document.getElementById(label(text).htmlFor)!.getBoundingClientRect();
            const [one, two] = [box("Acconto 1"), box("Acconto 2")];
            const remove = [...el.querySelectorAll("button")].filter((b) =>
              b.textContent?.includes("Togli"),
            );
            const words = document.createRange();
            words.selectNodeContents(remove[1]!);
            const money = el.querySelector<HTMLElement>('section[aria-label="Soldi"]')!;
            const right = money.getBoundingClientRect().right;
            return {
              left: Math.round(two.left - one.left),
              width: Math.round(two.width - one.width),
              balance: Math.round(box("Saldo").left - one.left),
              togli: Math.abs(Math.round(words.getBoundingClientRect().right - right)) <= 1,
              tall: remove.every((b) => b.getBoundingClientRect().height >= 44),
              spill: el.scrollWidth - el.clientWidth,
            };
          }),
        { message: `at ${width}` },
      )
      .toEqual({ left: 0, width: 0, balance: 0, togli: true, tall: true, spill: 0 });
    await second.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot(`acconti-${width}`);
  }

  await sheet.getByRole("button", { name: "Salva il fornitore" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const [item] = await itemsOf(w);
  expect(item).toMatchObject({ status: "agreed", agreed_cents: 900_000 });
  const paid = await serviceClient()
    .from("payments")
    .select("kind, amount_cents, paid")
    .eq("item_id", item!.id)
    .order("amount_cents");
  expect(paid.data).toEqual([
    { kind: "deposit", amount_cents: 200_000, paid: true },
    { kind: "deposit", amount_cents: 300_000, paid: false },
    { kind: "balance", amount_cents: 400_000, paid: false },
  ]);
  const supplier = await w.wedding.founderClient
    .from("suppliers")
    .select("name, site")
    .eq("id", item!.supplier_id!)
    .single();
  expect(supplier.data).toEqual({ name: "Villa Aurora", site: link });
});
