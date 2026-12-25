/**
 * QA T9 (FEAT-2026-034, release 1): suppliers and payments on a computer.
 *
 * AC map
 *  - AC6       list and column; "Segna pagato" leaves the same supplier open (REV-8)
 *  - AC7       an item gets a supplier, then a NEW one replaces it from the same sheet (REV-5)
 *  - AC14      both pages, full and near-empty, 1024 / 1440 / 1680 px, light and dark, axe
 */
import type { Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { animationsDone, axeFindings, describeFindings } from "./support/axe";
import { expect, serviceClient, test, uniqueIp } from "./support/fixtures";
import {
  agreedItem,
  budgetCategoryId,
  romeDate,
  saveSupplier,
  seedWedding,
  type SeededWedding,
} from "./support/seed";
import { toast } from "./support/toast";

test.describe.configure({ timeout: 240_000 });

const column = (page: Page) => page.locator('[data-slot="side-column"]');
const supplierName = (page: Page, name: string) =>
  page.getByRole("heading", { level: 2, name, exact: true });
const list = (page: Page) => page.getByRole("list", { name: "Fornitori" });

/** Two suppliers with a late deposit (Fiori first: the higher price), and one item with nobody. */
async function seedTwoLate() {
  const w = await seedWedding({ templateTasks: false, budgetCents: 2_000_000 });
  await saveSupplier(
    w,
    { name: "Fiori Prova", phone: "333 000 0000" },
    await agreedItem(w, "fiori-allestimento", "Fiori e allestimento", 300_000),
    [{ kind: "deposit", amount_cents: 60_000, due_date: romeDate(-4) }],
  );
  await saveSupplier(
    w,
    { name: "Foto Prova" },
    await agreedItem(w, "foto-video", "Foto e video", 200_000),
    [{ kind: "deposit", amount_cents: 40_000, due_date: romeDate(-2) }],
  );
  const cake = await w.wedding.founderClient
    .from("budget_items")
    .insert({
      wedding_id: w.weddingId,
      category_id: await budgetCategoryId(w, "catering"),
      description: "Torta",
      status: "agreed",
      planned_cents: 50_000,
      agreed_cents: 50_000,
    })
    .select("id")
    .single();
  expect(cake.error).toBeNull();
  return { w, cake: cake.data!.id };
}

const supplierOf = async (w: SeededWedding, itemId: string) => {
  const row = await serviceClient()
    .from("budget_items")
    .select("suppliers(name)")
    .eq("wedding_id", w.weddingId)
    .eq("id", itemId)
    .single();
  expect(row.error).toBeNull();
  return (row.data as unknown as { suppliers: { name: string } | null }).suppliers?.name ?? null;
};

test("list and column: the paid supplier stays open; an item gets a supplier, then a new one", async ({
  page,
}) => {
  const { w, cake } = await seedTwoLate();
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/budget/fornitori");

  // the first late one is open beside the list
  await expect(supplierName(page, "Fiori Prova")).toBeVisible();
  await column(page)
    .getByRole("button", { name: /Segna pagato/ })
    .filter({ visible: true })
    .first()
    .click();
  await expect(toast(page, "Pagamento segnato come pagato.")).toBeVisible();
  await expect(list(page)).toContainText("senza un pagamento");
  await expect(page).toHaveURL(/\/budget\/fornitori$/);
  await expect.soft(supplierName(page, "Fiori Prova"), "REV-8: same supplier").toBeVisible();

  await list(page)
    .getByRole("link", { name: /Foto Prova/ })
    .click();
  await expect(page).toHaveURL(/\/budget\/fornitori\/[0-9a-f-]{36}$/);
  await expect(supplierName(page, "Foto Prova")).toBeVisible();
  await expect(list(page).locator('a[aria-current="true"]')).toContainText("Foto Prova");

  // an item with nobody gets a supplier
  await page.getByRole("button", { name: "Dai un fornitore a Torta" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("radio", { name: /Fiori Prova/ }).check();
  await sheet.getByRole("button", { name: "Salva" }).click();
  await expect(toast(page, "Fornitore cambiato.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Dai un fornitore a Torta" })).toHaveCount(0);
  expect(await supplierOf(w, cake)).toBe("Fiori Prova");

  // and then a new one, from the same "Cambia fornitore" sheet (REV-5)
  await list(page)
    .getByRole("link", { name: /Fiori Prova/ })
    .click();
  await page.getByRole("button", { name: "Cambia il fornitore di Torta" }).click();
  await expect(sheet.getByRole("radio", { name: /Fiori Prova/ })).toBeChecked();
  await sheet.getByRole("button", { name: "Aggiungi un fornitore nuovo" }).click();
  await sheet.getByLabel("Nome", { exact: true }).fill("Forno Prova");
  await expect(sheet).toContainText("Già in Soldi");
  await sheet.getByRole("button", { name: "Salva il fornitore" }).click();
  await expect(sheet, "REV-5: the sheet saves and closes").toHaveCount(0);
  await expect(supplierName(page, "Forno Prova")).toBeVisible();
  expect(await supplierOf(w, cake)).toBe("Forno Prova");
});

/** Sideways scroll, one h1, amounts of the payments in one column, axe. */
async function check(page: Page, at: string, amounts: number) {
  await page.waitForLoadState("networkidle");
  await expect(page.locator("h1:visible")).toHaveCount(1);
  const found = await page.evaluate(async () => {
    await document.fonts.ready;
    const rights = [...document.querySelectorAll('li[data-testid^="payment-row-"] span')]
      .filter((el) => el.children.length === 0 && /^€\s[\d.,]+$/.test(el.textContent!.trim()))
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => Math.round(el.getBoundingClientRect().right));
    // In a row of the list the amount, and a name with no category under it, sit in the middle.
    const middle = (el: Element) => {
      const box = el.getBoundingClientRect();
      return box.top + box.height / 2;
    };
    const uneven = [...document.querySelectorAll('ul[aria-label="Fornitori"] a')].flatMap((row) => {
      const cells = [...row.children].filter((el) => el.textContent!.trim() !== "");
      const name = cells.findIndex((el) => el.querySelector("[title]"));
      const alone = row.children[[...row.children].indexOf(cells[name]!) + 1]?.textContent === "";
      return [cells.at(-1)!, ...(alone ? [cells[name]!] : [])]
        .map((el) => Math.round(middle(el) - middle(row)))
        .filter((off) => Math.abs(off) > 1);
    });
    return {
      uneven,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      rights,
    };
  });
  expect.soft(found.sideways, `${at}: sideways`).toBeLessThanOrEqual(0);
  expect.soft(found.uneven, `${at}: rows of the list`).toEqual([]);
  expect.soft(found.rights.length, `${at}: amounts measured`).toBeGreaterThanOrEqual(amounts);
  expect.soft([...new Set(found.rights)].length, `${at}: ${found.rights}`).toBeLessThanOrEqual(1);
  await animationsDone(page);
  const findings = await axeFindings(page);
  expect.soft(findings, `${at}\n${describeFindings(findings)}`).toEqual([]);
}

test("Fornitori and Pagamenti, full and near-empty, 1024 to 1680 px, light and dark", async ({
  page,
}) => {
  const { w: full } = await seedTwoLate();
  await saveSupplier(
    full,
    { name: "Pasticceria Prova del Borgo Vecchio di Montebello", phone: "055 000 0001" },
    await agreedItem(full, "catering", "Torta nuziale", 1_234_550),
    [
      { kind: "deposit", amount_cents: 25_000, due_date: null, paid: true, paid_on: romeDate(-7) },
      { kind: "balance", amount_cents: 1_000_000, due_date: null },
    ],
  );
  const empty = await seedWedding({ templateTasks: false, budgetCents: null });
  await saveSupplier(empty, { name: "Trasporti Prova" });

  for (const [data, w, amounts] of [
    ["full", full, 3],
    ["near-empty", empty, 0],
  ] as const) {
    await page.context().clearCookies();
    await loginAs(page, w.wedding.founder, uniqueIp());
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      for (const width of [1024, 1440, 1680]) {
        await page.setViewportSize({ width, height: 900 });
        for (const route of ["/budget/fornitori", "/budget/pagamenti"]) {
          await page.goto(route);
          await check(
            page,
            `${data} ${route} @${width} ${scheme}`,
            route.endsWith("pagamenti") ? amounts : 0,
          );
        }
      }
    }
  }
});
