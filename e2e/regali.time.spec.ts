/**
 * QA T11 (FEAT-2026-009, project `time`, serial): the dates of Lista nozze against a moved clock
 * (cookie `r2y-test-now`). "Today" is the Europe/Rome calendar day (BR2), also around midnight, in
 * winter and summer time and on 29 February; a future date is refused (AC6, AC8).
 *
 * AC map: AC6 (default date, not in the future), AC8 (thanked today, "Cambia data"), BR2.
 */
import type { Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { setNow } from "./support/clock";
import { expect, test, uniqueIp } from "./support/fixtures";
import { addGiftItem, addGiftReceived, giftRowsOf, seedWedding } from "./support/seed";

test.describe.configure({ mode: "serial", timeout: 90_000 });

const sheet = (page: Page) => page.getByRole("dialog");

/** [instant, the Rome day it is]: 23:30 and 00:30 Rome, winter, DST change day, summer, leap day. */
const CASES: Array<[string, string]> = [
  ["2027-01-14T22:30:00Z", "2027-01-14"], // 23:30 CET
  ["2027-01-14T23:30:00Z", "2027-01-15"], // 00:30 CET: already the next day
  ["2027-03-27T23:30:00Z", "2027-03-28"], // 00:30 on the day of the DST switch
  ["2027-07-14T21:30:00Z", "2027-07-14"], // 23:30 CEST
  ["2027-07-14T22:30:00Z", "2027-07-15"], // 00:30 CEST
  ["2028-02-29T10:00:00Z", "2028-02-29"], // 29 February
];

test("AC6, BR2: the default date of 'Segna ricevuto' is the Rome day at midnight, DST and 29 February", async ({
  page,
  context,
  baseURL,
}) => {
  const w = await seedWedding({ templateTasks: false });
  await addGiftItem(w, { name: "Vaso finto", kind: "fund", amountCents: 100_000 });
  await loginAs(page, w.wedding.founder, uniqueIp());
  for (const [instant, day] of CASES) {
    await setNow(context, baseURL!, instant);
    await page.goto("/regali");
    await page.getByRole("button", { name: /^Segna ricevuto/ }).first().click();
    await expect(
      sheet(page).getByLabel("Data *", { exact: true }),
      `default at ${instant}`,
    ).toHaveValue(day);
    await sheet(page).getByRole("button", { name: "Annulla" }).click();
    await expect(sheet(page)).toHaveCount(0);
  }
});

test("AC6: a date after the Rome day is refused on the field, the Rome day itself is accepted", async ({
  page,
  context,
  baseURL,
}) => {
  const w = await seedWedding({ templateTasks: false });
  await addGiftItem(w, { name: "Vaso finto", kind: "fund", amountCents: 100_000 });
  await loginAs(page, w.wedding.founder, uniqueIp());
  // 23:30 UTC on 14 Jan is 00:30 on the 15th in Rome: the 15th is today, the 16th is the future
  await setNow(context, baseURL!, "2027-01-14T23:30:00Z");
  await page.goto("/regali");
  await page.getByRole("button", { name: /^Segna ricevuto/ }).first().click();
  const form = sheet(page);
  await form.getByLabel("Da chi *").fill("Zii Finti");
  await form.getByLabel("Importo *").fill("50");
  await form.getByLabel("Data *", { exact: true }).fill("2027-01-16");
  await form.getByRole("button", { name: "Salva" }).click();
  await expect(form.getByText("Scrivi una data che non sia nel futuro.")).toBeVisible();
  await expect(form.getByLabel("Data *", { exact: true })).toBeFocused();
  await form.getByLabel("Data *", { exact: true }).fill("2027-01-15");
  await form.getByRole("button", { name: "Salva" }).click();
  await expect(sheet(page)).toHaveCount(0);
  const rows = await giftRowsOf(w);
  expect(rows.received.map((r) => r.received_on)).toEqual(["2027-01-15"]);
});

test("AC8, BR2: 'Segna ringraziato' saves the Rome day, and 'Cambia data' refuses the future and a day before the gift", async ({
  page,
  context,
  baseURL,
}) => {
  const w = await seedWedding({ templateTasks: false });
  const item = await addGiftItem(w, { name: "Vaso finto" });
  const id = await addGiftReceived(w, { itemId: item, giver: "Anna Esempio", receivedOn: "2027-07-10" });
  await loginAs(page, w.wedding.founder, uniqueIp());
  // 22:30 UTC in July is 00:30 on the 15th in Rome
  await setNow(context, baseURL!, "2027-07-14T22:30:00Z");
  await page.goto("/regali");
  await page.getByRole("tab", { name: "Ricevuti" }).click();
  const row = page.locator("li[data-received-id]").filter({ hasText: "Anna Esempio" });
  await row.getByRole("button", { name: /^Segna ringraziato/ }).click();
  await expect
    .poll(async () => (await giftRowsOf(w)).received.find((r) => r.id === id)?.thanked_on)
    .toBe("2027-07-15");

  // "Cambia data": the future (16th) and a day before the gift (9th) are refused; the 12th is saved
  await page.locator("[data-sonner-toast]").filter({ hasText: "Ringraziato il" }).getByRole("button", { name: "Cambia data" }).click();
  const dialog = page.getByRole("dialog", { name: "Cambia la data del ringraziamento" });
  const field = dialog.getByLabel("Ringraziato il", { exact: true });
  for (const bad of ["2027-07-16", "2027-07-09"]) {
    await field.fill(bad);
    await dialog.getByRole("button", { name: "Salva" }).click();
    await expect(dialog.getByText("Scrivi una data che non sia nel futuro né prima del regalo.")).toBeVisible();
  }
  await field.fill("2027-07-12");
  await dialog.getByRole("button", { name: "Salva" }).click();
  await expect(dialog).toHaveCount(0);
  await expect
    .poll(async () => (await giftRowsOf(w)).received.find((r) => r.id === id)?.thanked_on)
    .toBe("2027-07-12");
});
