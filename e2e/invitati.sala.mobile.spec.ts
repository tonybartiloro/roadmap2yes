/**
 * QA T12 (FEAT-2026-010, project `mobile` 360 px; the first test also sets 320): the Sala on a phone.
 * Fake data; the room opens by URL. A phone does not drag (AC8): "Sposta" is the way, so this spec proves the
 * bar, the 24 px targets measured with `boundingBox`, the focus not covered, and "Cambia posto" in a Drawer.
 *
 * AC map
 *  - AC2  the whole room at 320 and 360, no sideways scroll, container >= 288 px, every footprint step >= 24 px
 *  - AC8  "Sposta": the bar under the map, the table and the focus not covered by the bar or the toast
 *  - AC15 below 768: no drag text, no "Mostra nomi", the rest in words
 *  - AC17 the bulk actions skip the spouses and say how many
 *  - AC23 "Cambia posto" from the panel (Drawer) and from the person's sheet, which stays open (REV-34)
 */
import type { Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { expect, serviceClient, test, uniqueIp } from "./support/fixtures";
import { addGuest, addPlacedTable, seedWedding, type SeededWedding } from "./support/seed";
import { mapTable, openRoom, posOf, toastOf } from "./support/sala";

test.describe.configure({ timeout: 90_000 });

const start = (): Promise<SeededWedding> => seedWedding({ templateTasks: false });
const dialog = (page: Page) => page.getByRole("dialog");
const noSideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** Every footprint step of the design table, round and rect, vertical too: (capacity, shape, x, y). */
const STEPS: [number, "round" | "rect" | "rect_v", number, number][] = [
  [4, "round", 0, 0],
  [8, "round", 5, 0],
  [12, "round", 11, 0],
  [20, "round", 18, 0],
  [25, "round", 27, 0],
  [4, "rect", 0, 10],
  [8, "rect", 7, 10],
  [4, "rect_v", 16, 10],
  [8, "rect_v", 21, 10],
  [12, "rect", 27, 10],
];

for (const width of [320, 360]) {
  test(`AC2, AC15: at ${width} px the room is whole, nothing scrolls sideways, every table is at least 24 px, no drag and no names`, async ({
    page,
  }) => {
    const w = await start();
    for (const [i, [capacity, shape, x, y]] of STEPS.entries()) {
      await addPlacedTable(w, `Tavolo ${i + 1}`, { capacity, shape, x, y });
    }
    await page.setViewportSize({ width, height: 740 });
    await openRoom(page, w);
    await expect(mapTable(page, "Tavolo 1")).toBeVisible();
    expect(await noSideScroll(page)).toBe(true);
    const map = (await page.getByTestId("room-map").boundingBox())!;
    if (width === 320) expect(map.width).toBeGreaterThanOrEqual(288);
    for (const [i, [capacity, shape]] of STEPS.entries()) {
      const box = (await mapTable(page, `Tavolo ${i + 1}`).boundingBox())!;
      const side = Math.min(box.width, box.height);
      expect(side, `Tavolo ${i + 1} (${capacity} posti, ${shape}) at ${width}px`).toBeGreaterThanOrEqual(24 - 0.01);
    }
    await expect(page.getByText("Per spostare un tavolo aprilo e scegli Sposta.")).toBeVisible();
    await expect(page.getByLabel("Mostra nomi")).toHaveCount(0);
    await expect(page.getByText("Oltre la capienza · ○ Posto libero")).toBeVisible();
  });
}

test("AC8: 'Sposta' on a phone: the bar is under the map, the table and the focus stay uncovered, a toast follows 'Fatto'", async ({
  page,
}) => {
  const w = await start();
  const t1 = await addPlacedTable(w, "Tavolo 1", { x: 20, y: 25, capacity: 8 });
  await openRoom(page, w);
  await mapTable(page, "Tavolo 1").click();
  await dialog(page).getByRole("button", { name: "Sposta", exact: true }).click();
  const bar = page.getByTestId("move-bar");
  await expect(bar).toBeVisible();
  const covers = async () => {
    const t = (await page.locator(`[data-table-box="${t1}"]`).boundingBox())!;
    const b = (await bar.boundingBox())!;
    return !(t.y + t.height <= b.y || b.y + b.height <= t.y || t.x + t.width <= b.x || b.x + b.width <= t.x);
  };
  for (const name of ["Su", "Su", "Sinistra", "Giù"]) {
    await bar.getByRole("button", { name }).click();
    expect(await covers(), `bar over the table after ${name}`).toBe(false);
    const arrow = (await bar.getByRole("button", { name }).boundingBox())!;
    expect(Math.min(arrow.width, arrow.height)).toBeGreaterThanOrEqual(44 - 0.01);
  }
  await bar.getByRole("button", { name: "Fatto" }).click();
  await expect.poll(() => posOf(t1)).toEqual({ x: 19, y: 24 });
  const toast = toastOf(page, "Tavolo 1 spostato");
  await expect(toast).toBeVisible();
  const toastBox = (await page.locator("[data-sonner-toast]").first().boundingBox())!;
  const tableBox = (await page.locator(`[data-table-box="${t1}"]`).boundingBox())!;
  const hit = !(
    tableBox.y + tableBox.height <= toastBox.y ||
    toastBox.y + toastBox.height <= tableBox.y ||
    tableBox.x + tableBox.width <= toastBox.x ||
    toastBox.x + toastBox.width <= tableBox.x
  );
  expect(hit, "the toast does not cover the table").toBe(false);
});

test("AC23: 'Cambia posto' from the panel opens a Drawer; the seat is changed and swapped", async ({
  page,
}) => {
  const w = await start();
  const t1 = await addPlacedTable(w, "Tavolo 1", { x: 0, y: 0, capacity: 4 });
  for (const first of ["Anna", "Bruno"]) await addGuest(w, { firstName: first, lastName: "Prova", tableId: t1 });
  await openRoom(page, w);
  await mapTable(page, "Tavolo 1").click();
  await dialog(page).getByRole("button", { name: "Cambia posto Anna Prova" }).click();
  const change = dialog(page).last();
  await expect(change.getByRole("heading", { name: "Cambia posto" })).toBeVisible();
  await change.getByText("Posto 2 · occupato da Bruno: vi scambiate").click();
  await change.getByRole("button", { name: "Conferma" }).click();
  const seatOf = async (first: string) =>
    (await serviceClient().from("guests").select("seat").eq("wedding_id", w.weddingId).eq("first_name", first).single()).data!.seat;
  await expect.poll(() => seatOf("Anna")).toBe(2);
  expect(await seatOf("Bruno")).toBe(1);
});

test("AC23, REV-34: 'Cambia posto' from the person's sheet keeps the sheet open and shows the new seat", async ({
  page,
}) => {
  const w = await start();
  const t1 = await addPlacedTable(w, "Tavolo 1", { x: 0, y: 0, capacity: 4 });
  await addGuest(w, { firstName: "Anna", lastName: "Prova", tableId: t1 });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await page.getByRole("button", { name: /^Anna Prova/ }).click();
  const sheet = dialog(page);
  await expect(sheet.getByRole("textbox", { name: "Nome", exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "Cambia posto" }).click();
  await dialog(page).last().getByText("Posto 3 · libero").click();
  await dialog(page).last().getByRole("button", { name: "Conferma" }).click();
  await expect.poll(async () => (await serviceClient().from("guests").select("seat").eq("first_name", "Anna").eq("wedding_id", w.weddingId).single()).data!.seat).toBe(3);
  // the change dialog closed, the person's sheet is still there
  await expect(page.getByRole("heading", { name: "Cambia posto" })).toHaveCount(0);
  await expect(dialog(page)).toHaveCount(1);
  await expect(dialog(page).getByRole("textbox", { name: "Nome", exact: true })).toBeVisible();
});

test("AC17: a bulk move with the two spouses in the selection skips them and says so (select all)", async ({
  page,
}) => {
  const w = await start();
  await addPlacedTable(w, "Tavolo 1", { x: 0, y: 0, capacity: 8 });
  for (const first of ["Anna", "Bruno", "Carla"]) await addGuest(w, { firstName: first, lastName: "Prova" });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await dialog(page).getByRole("button", { name: "Seleziona" }).click();
  await page.getByRole("button", { name: /^Seleziona tutti/ }).click();
  const bar = page.getByTestId("selection-bar");
  await bar.getByRole("button", { name: "Assegna…" }).click();
  await dialog(page).getByRole("button", { name: "Assegna a tavolo" }).click();
  await dialog(page).getByLabel("Tavolo").selectOption({ label: "Tavolo 1" });
  await dialog(page).getByRole("button", { name: /^Assegna/ }).last().click();
  await expect(toastOf(page, /2 sposi saltati/)).toBeVisible();
  const rows = await serviceClient().from("guests").select("table_id,spouse").eq("wedding_id", w.weddingId);
  expect(rows.data!.filter((g) => g.spouse === null && g.table_id !== null)).toHaveLength(3);
});
