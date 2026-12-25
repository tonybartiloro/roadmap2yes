/**
 * QA T11 (FEAT-2026-009, project `desktop`, 1280 px): two columns, the edit conflict between the two
 * partners (AC11), a Quota fed by both partners. Fake data only; one wedding per test (QA-15).
 *
 * AC map: AC2 (two columns), AC5, AC11 (conflict on an item and on a received gift, a deleted item,
 * a second "Segna ricevuto" on the same Regalo), AC9 (four tiles in a row).
 */
import type { Browser, BrowserContext, Page, TestInfo } from "@playwright/test";
import { loginAs } from "./support/auth";
import { setNow } from "./support/clock";
import { expect, newSession, test, uniqueIp } from "./support/fixtures";
import {
  addGiftItem,
  addGiftReceived,
  giftRowsOf,
  middayOf,
  romeDate,
  seedGiftsRich,
  seedWedding,
  type SeededWedding,
} from "./support/seed";

test.describe.configure({ timeout: 120_000 });

const TODAY = romeDate(0);
const itemRow = (page: Page, name: string) =>
  page.getByTestId("item-row").filter({ hasText: name });
const receivedRow = (page: Page, text: string) =>
  page.locator("li[data-received-id]").filter({ hasText: text });
const moreOf = (row: import("@playwright/test").Locator) =>
  row.getByRole("button", { name: /^Altre azioni/ });
const sheet = (page: Page) => page.getByRole("dialog");

/** Two sessions (the partners) on /regali of the same wedding, the clock pinned to today. */
async function twoPartners(
  page: Page,
  context: BrowserContext,
  baseURL: string,
  browser: Browser,
  testInfo: TestInfo,
  w: SeededWedding,
) {
  await setNow(context, baseURL, middayOf(TODAY));
  await loginAs(page, w.wedding.founder, uniqueIp());
  const b = await newSession(browser, testInfo);
  await setNow(b.context, baseURL, middayOf(TODAY));
  await loginAs(b.page, w.partnerB!.user, uniqueIp());
  for (const p of [page, b.page]) await p.goto("/regali");
  return b;
}

test("AC2, AC9: from 1024 px the Lista and the Ricevuti sit side by side, no tabs; four numbers in a row, at the left from 1280", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false });
  await seedGiftsRich(w);
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/regali");
  await expect(page.getByRole("tab")).toHaveCount(0);
  const lista = await page.getByRole("heading", { name: "Lista", level: 2 }).boundingBox();
  const ricevuti = await page.getByRole("heading", { name: "Ricevuti", level: 2 }).boundingBox();
  expect(Math.abs(lista!.y - ricevuti!.y), "same row").toBeLessThan(24);
  expect(ricevuti!.x, "Ricevuti to the right of Lista").toBeGreaterThan(lista!.x + 300);
  const tiles = page.getByTestId("gifts-summary").locator("> *");
  await expect(tiles).toHaveCount(4);
  const measure = () =>
    tiles.evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width) };
      }),
    );
  // FEAT-2026-032: at 1280 px one under the other in the left column, all as wide
  const stacked = await measure();
  expect(new Set(stacked.map((t) => t.x)).size, "four numbers on one edge").toBe(1);
  expect(new Set(stacked.map((t) => t.width)).size, "four numbers as wide").toBe(1);
  expect(stacked[0]!.x + stacked[0]!.width, "the column is left of Lista").toBeLessThan(lista!.x);
  // at 1024 px one card on top: the gifts to thank, then three numbers on one row
  await page.setViewportSize({ width: 1024, height: 800 });
  await expect.poll(async () => new Set((await measure()).slice(1).map((t) => t.y)).size).toBe(1);
  await page.setViewportSize({ width: 1280, height: 800 });
  // both lists are readable together
  await expect(itemRow(page, "Servizio di piatti finto")).toBeVisible();
  await expect(receivedRow(page, "Anna Esempio")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test("AC11: the other partner saved the same item: conflict dialog with readable values, nothing overwritten silently", async ({
  page,
  context,
  baseURL,
  browser,
}, testInfo) => {
  const w = await seedWedding({ templateTasks: false });
  const id = await addGiftItem(w, { name: "Vaso finto", amountCents: 5_000 });
  const b = await twoPartners(page, context, baseURL!, browser, testInfo, w);

  // Tito opens "Modifica", Jolanda promises the item to Anna Finta and saves first
  await moreOf(itemRow(page, "Vaso finto")).click();
  await itemRow(page, "Vaso finto").getByRole("button", { name: "Modifica" }).click();
  await expect(sheet(page).getByRole("heading", { name: "Modifica la voce" })).toBeVisible();
  await moreOf(itemRow(b.page, "Vaso finto")).click();
  await itemRow(b.page, "Vaso finto").getByRole("button", { name: "Segna promesso" }).click();
  await sheet(b.page).getByLabel("Da chi (facoltativo)").fill("Anna Finta");
  await sheet(b.page).getByRole("button", { name: "Segna promesso" }).click();
  await expect(itemRow(b.page, "Vaso finto")).toContainText("Promesso da Anna Finta");

  // Tito saves a new price on the old version
  await sheet(page).getByLabel("Prezzo indicativo").fill("95,50");
  await sheet(page).getByRole("button", { name: "Salva", exact: true }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("ha modificato questo elemento");
  await dialog.getByRole("button", { name: "Vedi cosa è cambiato" }).click();
  await expect(dialog).toContainText("Promesso da Anna Finta");
  // nothing was written yet
  let rows = await giftRowsOf(w);
  expect(rows.items.find((i) => i.id === id)?.amount_cents).toBe(5_000);

  await dialog.getByRole("button", { name: "Salva comunque" }).click();
  await expect
    .poll(async () => (await giftRowsOf(w)).items.find((i) => i.id === id)?.amount_cents)
    .toBe(9_550);
  rows = await giftRowsOf(w);
  // the partner's promise survived "Salva comunque" (only Tito's changed field was written)
  expect(rows.items.find((i) => i.id === id)?.promised_by).toBe("Anna Finta");
  await b.context.close();
});

test("AC11: conflict on a received gift shows the amount readable (€ 95,50) and 'Annulla' keeps the partner's version", async ({
  page,
  context,
  baseURL,
  browser,
}, testInfo) => {
  const w = await seedWedding({ templateTasks: false });
  const fund = await addGiftItem(w, { name: "Viaggio finto", kind: "fund", amountCents: 300_000 });
  const rid = await addGiftReceived(w, {
    itemId: fund,
    giver: "Zii Finti",
    amountCents: 10_000,
    receivedOn: romeDate(-2),
  });
  const b = await twoPartners(page, context, baseURL!, browser, testInfo, w);
  for (const p of [page, b.page]) {
    const row = receivedRow(p, "Zii Finti");
    await moreOf(row).click();
    await row.getByRole("button", { name: "Modifica" }).click();
    await expect(
      sheet(p).getByRole("heading", { name: "Modifica il regalo ricevuto" }),
    ).toBeVisible();
  }
  await sheet(b.page).getByLabel("Importo *").fill("95,50");
  await sheet(b.page).getByRole("button", { name: "Salva" }).click();
  await expect(b.page.locator("[data-sonner-toast]").filter({ hasText: "Salvato" })).toBeVisible();

  await sheet(page).getByLabel("Da chi *").fill("Cugini Finti");
  await sheet(page).getByRole("button", { name: "Salva" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("ha modificato questo elemento");
  await dialog.getByRole("button", { name: "Vedi cosa è cambiato" }).click();
  await expect(dialog).toContainText(/€\s95,50/);
  await dialog.getByRole("button", { name: "Annulla" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  const stored = (await giftRowsOf(w)).received.find((r) => r.id === rid)!;
  expect(stored.giver).toBe("Zii Finti");
  expect(stored.amount_cents).toBe(9_550);
  await b.context.close();
});

test("AC11: the item was deleted meanwhile: 'Questa voce non c'è più', the sheet stays open; and a second 'Segna ricevuto' on the same Regalo says it is already received", async ({
  page,
  context,
  baseURL,
  browser,
}, testInfo) => {
  const w = await seedWedding({ templateTasks: false });
  await addGiftItem(w, { name: "Piatto finto" });
  await addGiftItem(w, { name: "Tazza finta" });
  const b = await twoPartners(page, context, baseURL!, browser, testInfo, w);

  // Tito opens "Segna ricevuto" on both items
  await itemRow(page, "Piatto finto")
    .getByRole("button", { name: /^Segna ricevuto/ })
    .click();
  await sheet(page).getByLabel("Da chi *").fill("Anna Esempio");
  // Jolanda deletes the Piatto, then Tito saves
  await moreOf(itemRow(b.page, "Piatto finto")).click();
  await itemRow(b.page, "Piatto finto").getByRole("button", { name: "Elimina" }).click();
  await expect(itemRow(b.page, "Piatto finto")).toHaveCount(0);
  await sheet(page).getByRole("button", { name: "Salva" }).click();
  await expect(
    sheet(page).getByText("Questa voce non c'è più. Scegline un'altra o «Fuori lista»."),
  ).toBeVisible();
  await expect(sheet(page).getByRole("heading", { name: "Regalo ricevuto" })).toBeVisible();
  await sheet(page).getByRole("button", { name: "Annulla" }).click();

  // Tito opens the Tazza, Jolanda marks it received first: Tito's save is refused with the clear text
  await itemRow(page, "Tazza finta")
    .getByRole("button", { name: /^Segna ricevuto/ })
    .click();
  await sheet(page).getByLabel("Da chi *").fill("Amici Finti");
  await itemRow(b.page, "Tazza finta")
    .getByRole("button", { name: /^Segna ricevuto/ })
    .click();
  await sheet(b.page).getByLabel("Da chi *").fill("Zii Finti");
  await sheet(b.page).getByRole("button", { name: "Salva" }).click();
  await expect(
    b.page.locator("[data-sonner-toast]").filter({ hasText: "Segnato come ricevuto" }),
  ).toBeVisible();
  await sheet(page).getByRole("button", { name: "Salva" }).click();
  await expect(sheet(page).getByText(/È già segnato come ricevuto/)).toBeVisible();
  const rows = await giftRowsOf(w);
  expect(rows.received.filter((r) => r.deleted_at === null)).toHaveLength(1);
  await b.context.close();
});

test("AC5, AC11: both partners add contributions to the same Quota; the total is the exact sum", async ({
  page,
  context,
  baseURL,
  browser,
}, testInfo) => {
  const w = await seedWedding({ templateTasks: false });
  await addGiftItem(w, { name: "Viaggio finto", kind: "fund", amountCents: 300_000 });
  const b = await twoPartners(page, context, baseURL!, browser, testInfo, w);
  const add = async (p: Page, who: string, amount: string) => {
    await itemRow(p, "Viaggio finto")
      .getByRole("button", { name: /^Segna ricevuto/ })
      .click();
    await sheet(p).getByLabel("Da chi *").fill(who);
    await sheet(p).getByLabel("Importo *").fill(amount);
    await sheet(p).getByRole("button", { name: "Salva" }).click();
    await expect(sheet(p)).toHaveCount(0);
  };
  await add(page, "Zii Finti", "1000");
  await add(b.page, "Cugini Finti", "250,50");
  await page.reload();
  const trip = itemRow(page, "Viaggio finto");
  await expect(trip).toContainText(/€\s1\.250,50 raccolti di €\s3\.000/);
  await expect(trip).toContainText("41%");
  await expect(trip.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "41");
  await b.context.close();
});
