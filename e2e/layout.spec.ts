/**
 * FEAT-2026-027: the layout faults found on the couple's own data and on every width (320 to 1920 px). One case each, so
 * that a new screen that breaks them says which one.
 */
import type { Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { expect, serviceClient, test, uniqueIp } from "./support/fixtures";
import {
  addGuest,
  addGuestGroup,
  addLocation,
  addPlacedTable,
  chooseLocationOption,
  partyTableId,
  seatGuests,
  seedWedding,
} from "./support/seed";

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.screen.width);

test("a long address of the location breaks inside its card, at 320 and 390 px", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false });
  const id = await addLocation(w, "Antico Casale", { comune: "Tivoli" });
  await serviceClient()
    .from("decision_options")
    .update({ link: "https://www.ristoranteanticocasaledeglisposi.example.test/" })
    .eq("id", id);
  await chooseLocationOption(w, id);
  await loginAs(page, w.wedding.founder, uniqueIp());
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/scelte/location");
    const link = page.getByRole("link", { name: /ristoranteanticocasale/ }).first();
    await expect(link).toBeVisible();
    const box = (await link.boundingBox())!;
    expect(box.x + box.width, `${width} px`).toBeLessThanOrEqual(width - 16);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  }
  // on a wide screen the link of the costs and the button do not touch
  await page.setViewportSize({ width: 1280, height: 800 });
  const costs = page.getByRole("link", { name: "Altri costi della coppia" });
  const reopen = page.getByRole("button", { name: "Riapri la scelta" });
  await expect(costs).toBeVisible();
  await expect(reopen).toBeVisible();
  // read again while the page goes from its phone shape to the wide one: the link is put somewhere else
  await expect(async () => {
    const [a, b] = [await costs.boundingBox(), await reopen.boundingBox()];
    if (!a || !b) throw new Error("the link or the button is being moved");
    // FEAT-2026-032: the link of the costs is beside the choices, to whichever side of the button
    const gap = Math.max(
      b.x - (a.x + a.width),
      a.x - (b.x + b.width),
      b.y - (a.y + a.height),
      a.y - (b.y + b.height),
    );
    expect(gap).toBeGreaterThanOrEqual(8);
  }).toPass({ timeout: 5_000 });
});

test("a phone held sideways: every section of the menu can be reached", async ({ page }) => {
  const w = await seedWedding({ templateTasks: false });
  await loginAs(page, w.wedding.founder, uniqueIp());
  for (const [width, height] of [
    [844, 390],
    [780, 360],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    // below 1024 px the menu ends with "Altro", which holds Regali, Data e location and Opzioni
    const last = page
      .getByRole("navigation", { name: "Principale" })
      .getByRole("link", { name: "Altro", exact: true });
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 1 });
  }
  await page
    .getByRole("navigation", { name: "Principale" })
    .getByRole("link", { name: "Altro", exact: true })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Altro" })).toBeVisible();
});

test("the round + is part of the header and floats over nothing", async ({ page }) => {
  const w = await seedWedding({ budgetCents: 2_000_000 });
  await addGuest(w, { firstName: "Anna", lastName: "Rossi" });
  await loginAs(page, w.wedding.founder, uniqueIp());
  for (const [path, name] of [
    ["/percorso", "Aggiungi un compito"],
    ["/budget", "Aggiungi una categoria"],
    ["/invitati", "Aggiungi"],
  ] as const) {
    await page.goto(path);
    const add = page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
    await expect(add).toBeVisible();
    expect(await add.evaluate((e) => getComputedStyle(e).position), path).toBe("static");
    const [button, title] = [
      (await add.boundingBox())!,
      (await page.getByRole("heading", { level: 1 }).boundingBox())!,
    ];
    expect(
      Math.abs(button.y + button.height / 2 - (title.y + title.height / 2)),
      path,
    ).toBeLessThan(12);
  }
});

test("the Sala opened from its address says it is the Sala, and small tables show which one they are", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false });
  const group = await addGuestGroup(w, "Rossi");
  const anna = await addGuest(w, { firstName: "Anna", lastName: "Rossi", groupId: group });
  const three = await addPlacedTable(w, "Tavolo 3", { capacity: 8, x: 10, y: 12 });
  await seatGuests(w, [anna], three);
  await addPlacedTable(w, "Tavolo 5", { capacity: 2, x: 24, y: 12 });
  const party = await serviceClient()
    .from("guest_tables")
    .update({ pos_x: 20, pos_y: 2 })
    .eq("id", await partyTableId(w));
  expect(party.error).toBeNull();
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/invitati?vista=sala");
  await expect(page.getByRole("radio", { name: "Sala" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Elenco" })).not.toBeChecked();
  const label = page.locator("label").filter({ hasText: /^Sala$/ });
  const other = page.locator("label").filter({ hasText: /^Elenco$/ });
  const colour = (l: typeof label) => l.evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(await colour(label)).not.toBe(await colour(other));
  const table = page.getByRole("button", { name: /^Tavolo 3, 1\/8 posti/ });
  // beside the button, so that its visible text is still only what its name says
  await expect(
    page.locator("[data-table-box]").filter({ has: table }).locator("[data-table-mark]"),
  ).toHaveText("3");
  // the smallest ones too, on the smallest phone: a table for two, and the couple's own with its heart
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 700 });
    const mark = (name: RegExp) =>
      page
        .locator("[data-table-box]")
        .filter({ has: page.getByRole("button", { name }) })
        .locator("[data-table-mark]");
    await expect(mark(/^Tavolo 5, /), `${width} px`).toHaveText("5");
    await expect(mark(/Sposi/).locator("svg"), `${width} px`).toBeVisible();
  }
});
