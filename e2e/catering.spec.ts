/**
 * "Foglio per il catering" (FEAT-2026-039), phone and computer. Invented data only.
 *
 *  - entries from Tavoli and from "Riepilogo alimentare"; the numbers are the ones of Presenze
 *  - the two choices start off; no diet in the console, in the address or in the storage of the browser
 *  - "Manda" warns, then shares a PDF (or downloads it where files cannot be shared); "Copia il testo"
 *  - the printed page, axe, no sideways scroll at 320 px
 */
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { animationsDone, axeFindings, describeFindings } from "./support/axe";
import { phone } from "./support/chat";
import { expect, test, uniqueIp } from "./support/fixtures";
import {
  addGuest,
  addGuestTable,
  coupleAnswer,
  seedWedding,
  type SeededWedding,
} from "./support/seed";

test.describe.configure({ timeout: 120_000 });

const DIET_CANARY = "noci-canarino-7f3a";

async function seed(): Promise<SeededWedding> {
  const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  const two = await addGuestTable(w, "Tavolo 2", { capacity: 8 });
  const ten = await addGuestTable(w, "Tavolo 10", { capacity: 8 });
  const add = (firstName: string, tableId: string | null, category?: "child" | "infant") =>
    addGuest(w, {
      firstName,
      lastName: "Esempio",
      tableId,
      notes: "NOTA-PRIVATA",
      ...(category ? { category } : {}),
    });
  const mario = await add("Mario", two);
  const bimbo = await add("Bimbo", two, "child");
  const neonato = await add("Neonato", ten, "infant");
  const sola = await add("Sola", null);
  const no = await add("Rinuncia", ten);
  await add("Attesa", ten);
  await coupleAnswer(w, mario, "yes", { diet: ["vegetarian", "gluten_free"], note: DIET_CANARY });
  await coupleAnswer(w, bimbo, "yes", { diet: ["vegetarian"] });
  await coupleAnswer(w, neonato, "yes");
  await coupleAnswer(w, sola, "yes");
  await coupleAnswer(w, no, "no");
  return w;
}

const sheetOf = (page: Page) => page.getByTestId("catering-sheet");
const rowOf = (page: Page, title: string) =>
  sheetOf(page).getByRole("row").filter({ hasText: title }).first();
const numbers = async (page: Page, title: string) =>
  (await rowOf(page, title).getByRole("cell").allTextContents()).join(" ");

async function open(page: Page, w: SeededWedding) {
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/invitati/catering");
  await expect(
    page.getByRole("heading", { level: 1, name: "Foglio per il catering" }),
  ).toBeVisible();
  // the title is also in the skeleton: wait for the sheet itself
  await expect(sheetOf(page)).toBeVisible();
}

test("the sheet counts who comes, without names until asked, and leaves no diet behind", async ({
  page,
}) => {
  const said: string[] = [];
  page.on("console", (message) => said.push(message.text()));
  const w = await seed();
  await open(page, w);

  // the couple, Mario, Bimbo, Neonato and Sola
  await expect(page.getByTestId("catering-summary")).toHaveText(
    "6 persone confermate · 1 non ha ancora risposto",
  );
  expect(await numbers(page, "Totale a tavola")).toBe("4 1 1 6");
  expect(await numbers(page, "Tavolo 2")).toBe("1 1 0 2");
  expect(await numbers(page, "Tavolo 10")).toBe("0 0 1 1");
  expect(await numbers(page, "Senza tavolo")).toBe("1 0 0 1");
  await expect(sheetOf(page)).toContainText(`Allergie o altro: ${DIET_CANARY} (posto `);
  await expect(sheetOf(page)).not.toContainText(/Mario|NOTA-PRIVATA/);
  await expect(page.getByText("1 persona che ha detto no ha ancora un posto.")).toBeVisible();
  expect(describeFindings(await axeFindings(page))).toBe("no axe violations");

  await page.getByRole("switch", { name: "Conta anche chi non ha risposto" }).click();
  await page.getByRole("switch", { name: "Scrivi i nomi" }).click();
  expect(await numbers(page, "Totale a tavola")).toBe("5 1 1 7");
  await expect(sheetOf(page)).toContainText("Mario Esempio, posto ");
  await expect(sheetOf(page)).toContainText("In attesa: 1 (Attesa Esempio");

  const stored = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
  );
  for (const where of [stored, said.join("\n"), page.url()]) {
    expect(where).not.toMatch(new RegExp(`${DIET_CANARY}|vegetarian`, "i"));
  }

  // nothing is remembered
  await page.reload();
  await expect(page.getByRole("switch", { name: "Scrivi i nomi" })).not.toBeChecked();

  // the paper: only the sheet, in one A4 page
  await page.emulateMedia({ media: "print" });
  await expect(sheetOf(page)).toBeVisible();
  await expect(page.getByRole("switch", { name: "Scrivi i nomi" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Stampa" })).toBeHidden();
  // in dark mode too the paper is white, margins included
  await page.emulateMedia({ media: "print", colorScheme: "dark" });
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(
    "light",
  );
  await page.emulateMedia({ media: "screen", colorScheme: "light" });

  await page.setViewportSize({ width: 320, height: 700 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
});

test("Manda warns, then shares the PDF and copies the text", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await phone(page);
  const w = await seed();
  await open(page, w);
  await page.getByRole("button", { name: "Manda", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(
    "Contiene le diete e le allergie di 2 persone. Mandatelo solo a chi cucina.",
  );
  const send = dialog.getByRole("button", { name: "Manda il PDF" });
  await expect(send).toBeVisible();
  await animationsDone(page);
  expect(describeFindings(await axeFindings(page, { include: '[role="dialog"]' }))).toBe(
    "no axe violations",
  );
  await send.click();
  const shared = await page.evaluate(async () => {
    const state = (window as unknown as { __phone: { shared: { files: File[] }[] } }).__phone;
    const file = state.shared.at(-1)!.files[0]!;
    return {
      count: state.shared.length,
      name: file.name,
      type: file.type,
      head: (await file.text()).slice(0, 8),
    };
  });
  expect(shared).toEqual({
    count: 1,
    name: "foglio-catering.pdf",
    type: "application/pdf",
    head: "%PDF-1.4",
  });

  await dialog.getByRole("button", { name: "Copia il testo" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Testo copiato");
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain("Totale a tavola: 6 persone (4 adulti, 1 bambino, 1 neonato)");
  expect(text).toContain(DIET_CANARY);
  expect(text).not.toMatch(/Mario|NOTA-PRIVATA/);

  // closing gives the keyboard its place back
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Manda", exact: true })).toBeFocused();
});

test("where files cannot be shared the PDF is downloaded", async ({ page }) => {
  await phone(page, { share: "none" });
  const w = await seed();
  await open(page, w);
  await page.getByRole("button", { name: "Manda", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("dialog").getByRole("button", { name: "Scarica il PDF" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("foglio-catering.pdf");
  expect((await readFile((await file.path())!)).subarray(0, 8).toString()).toBe("%PDF-1.4");
});

test("is reached from Tavoli and from Riepilogo alimentare", async ({ page }) => {
  const w = await seed();
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/invitati?vista=tavoli");
  await page.getByRole("link", { name: "Foglio per il catering" }).click();
  await expect(sheetOf(page)).toBeVisible();

  await page.goto("/invitati");
  const phoneWide = page.viewportSize()!.width < 768;
  if (phoneWide) await page.getByRole("button", { name: "Dettagli" }).first().click();
  await page
    .getByRole("button", { name: /Riepilogo alimentare/ })
    .first()
    .click();
  await page.getByRole("link", { name: "Foglio per il catering" }).click();
  await expect(sheetOf(page)).toBeVisible();
});
