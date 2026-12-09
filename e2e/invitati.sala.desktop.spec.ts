/**
 * QA T12 (FEAT-2026-010, project `desktop` 1280 px): the Sala. Seeded with the helpers of `support/seed.ts`
 * and `support/sala.ts`, never through the UI; all data is invented; the room opens by URL (`?vista=sala`).
 * A real mouse drags in small steps; the touch is NOT emulated by it (the touch drag is the same pointer
 * events: the unit tests of the hook cover them, `invitati.sala.mobile` covers the phone with "Sposta").
 *
 * AC map
 *  - AC1  `?vista=sala` opens the room, a wrong value the list, reload and back keep it; "Aiuto" opens the guide
 *  - AC4  "Posiziona tutti", the first-open invitation, "Da posizionare"
 *  - AC5  drag: free, occupied ("Occupato", back where it was), Esc; toast + Annulla
 *  - AC6  keyboard: Space takes, arrows move (Shift 5), Space drops, occupied stays taken, Esc cancels
 *  - AC8  the "Sposta" bar
 *  - AC10 delete and restore, the spot taken meanwhile -> "Da posizionare"
 *  - AC11 tables that touch: banner, "Sposta il Tavolo N", dashed outline and the "⇄" sign
 *  - AC3  "Mostra nomi" (persists)
 *  - AC13 print: room first, then the list, no controls; the PDF is A4 landscape
 *  - AC20-AC25 seats: the list, "Cambia posto", swap, capacity cut, infants, witnesses, the party table
 *  - P10  Annulla toward a spot taken meanwhile is refused and the table stays
 */
import { loginAs } from "./support/auth";
import { createUser, expect, serviceClient, test, uniqueIp } from "./support/fixtures";
import { sql } from "../tests/acceptance/support/sql";
import {
  addGuest,
  addGuestTable,
  addPlacedTable,
  partyTableId,
  seedBigRoom,
  seedWedding,
  type SeededWedding,
} from "./support/seed";
import { ROOM_URL, drag, mapTable, openRoom, posOf, setPos, toastOf, undoButton } from "./support/sala";
import type { Page } from "@playwright/test";

test.describe.configure({ timeout: 90_000 });

const start = (): Promise<SeededWedding> => seedWedding({ templateTasks: false });
const dialog = (page: Page) => page.getByRole("dialog");
const guestRow = async (w: SeededWedding, first: string) =>
  (
    await serviceClient()
      .from("guests")
      .select("table_id,seat,witness")
      .eq("wedding_id", w.weddingId)
      .eq("first_name", first)
      .single()
  ).data!;

test("AC1: the room opens by URL, a wrong value shows the list, reload and Back keep the view, 'Aiuto' opens the guide", async ({
  page,
}) => {
  const w = await start();
  await addPlacedTable(w, "Tavolo 1", { x: 0, y: 0 });
  await openRoom(page, w);
  await expect(page).toHaveURL(/vista=sala/);
  await expect(mapTable(page, "Tavolo 1")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("room-view")).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Aiuto" }).click();
  await expect(page).toHaveURL(/\/guida\/sala-e-posti/);
  await page.goBack();
  await expect(page.getByTestId("room-view")).toBeVisible();
  await page.goto("/invitati?vista=boh");
  await expect(page.getByTestId("room-view")).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Persone" })).toHaveAttribute("aria-selected", "true");
});

test("AC5, AC6, P10: drag onto a free spot (Annulla), onto a taken one, Esc; Annulla toward a spot taken meanwhile is refused", async ({
  page,
}) => {
  const w = await start();
  const t1 = await addPlacedTable(w, "Tavolo 1", { x: 0, y: 0 });
  const t2 = await addPlacedTable(w, "Tavolo 2", { x: 10, y: 0 });
  await openRoom(page, w);

  // free spot: saved, with Annulla
  await drag(page, mapTable(page, "Tavolo 1"), 20, 10);
  await expect(toastOf(page, "Tavolo 1 spostato")).toBeVisible();
  await expect.poll(() => posOf(t1)).toEqual({ x: 20, y: 10 });
  await undoButton(page).last().click();
  await expect.poll(() => posOf(t1)).toEqual({ x: 0, y: 0 });

  // a taken spot: the label while held, back where it was on release, the text says why
  await drag(page, mapTable(page, "Tavolo 1"), 10, 0, { release: false });
  await expect(page.getByText("Occupato", { exact: true })).toBeVisible();
  await page.mouse.up();
  await expect(toastOf(page, "Qui c'è già un altro tavolo")).toBeVisible();
  expect(await posOf(t1)).toEqual({ x: 0, y: 0 });

  // Esc during the drag puts it back and writes nothing
  await drag(page, mapTable(page, "Tavolo 1"), 15, 8, { release: false });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  expect(await posOf(t1)).toEqual({ x: 0, y: 0 });

  // P10: move it, someone takes its old spot, Annulla is refused and the table stays
  await drag(page, mapTable(page, "Tavolo 1"), 20, 10);
  await expect.poll(() => posOf(t1)).toEqual({ x: 20, y: 10 });
  await setPos(t2, 0, 0);
  await undoButton(page).last().click();
  await expect(toastOf(page, "Non posso rimetterlo lì: c'è già un altro tavolo")).toBeVisible();
  expect(await posOf(t1)).toEqual({ x: 20, y: 10 });
});

test("QA-9, BR8: with 80 tables, dragging one changes only that table's box style", async ({ page }) => {
  const w = await start();
  await seedBigRoom(w, { tables: 80, placed: 36, seated: 40 });
  await openRoom(page, w);
  const table = mapTable(page, "Tavolo 36");
  const id = await table.getAttribute("data-table-id");
  expect(id).not.toBeNull();
  // Not a timing: which boxes had their `style` attribute written, by a MutationObserver on the map.
  await page.evaluate(() => {
    const touched = new Set<string>();
    (window as unknown as { __styled: Set<string> }).__styled = touched;
    new MutationObserver((records) => {
      for (const r of records) {
        const box = (r.target as Element).closest("[data-table-box]");
        if (box) touched.add(box.getAttribute("data-table-box")!);
      }
    }).observe(document.querySelector('[data-testid="room-map"]')!, {
      subtree: true,
      attributes: true,
      attributeFilter: ["style"],
    });
  });
  await drag(page, table, 12, 0);
  await expect.poll(() => posOf(id!)).toEqual({ x: 30, y: 24 });
  const touched = await page.evaluate(() => [...(window as unknown as { __styled: Set<string> }).__styled]);
  expect(touched).toEqual([id]);
});

test("AC6: keyboard: Space takes, arrows and Shift move, a taken spot stays taken, Esc cancels, Space drops", async ({
  page,
}) => {
  const w = await start();
  const t1 = await addPlacedTable(w, "Tavolo 1", { x: 0, y: 0 });
  await addPlacedTable(w, "Tavolo 2", { x: 10, y: 0 });
  await openRoom(page, w);
  const live = page.getByTestId("room-live");
  await expect(page.getByTestId("room-view").locator("[aria-live]"), "one live region of the room").toHaveCount(1);

  await mapTable(page, "Tavolo 1").focus();
  await page.keyboard.press("Space");
  await expect(live).toHaveText("Tavolo 1 preso: colonna 1, riga 1");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(live).toContainText("colonna 3");
  await page.keyboard.press("Shift+ArrowRight"); // 5 cells: now over Tavolo 2 (column 8..12 overlaps 10)
  await expect(live).toContainText("occupato");
  await page.keyboard.press("Space");
  // the keyboard refusal is said once, in the room's live region (a refused drop is the toast: DESV-11)
  await expect(live).toHaveText("Qui c'è già un altro tavolo.");
  expect(await posOf(t1)).toEqual({ x: 0, y: 0 }); // nothing written, still taken
  await page.keyboard.press("Escape");
  await expect(live).toHaveText("Spostamento annullato");
  expect(await posOf(t1)).toEqual({ x: 0, y: 0 });

  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  await expect.poll(() => posOf(t1)).toEqual({ x: 0, y: 3 });
});

test("AC8: the 'Sposta' bar from the panel moves a table step by step and 'Fatto' saves once", async ({
  page,
}) => {
  const w = await start();
  const t1 = await addPlacedTable(w, "Tavolo 1", { x: 0, y: 0 });
  await openRoom(page, w);
  await mapTable(page, "Tavolo 1").click();
  await dialog(page).getByRole("button", { name: "Sposta", exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  const bar = page.getByTestId("move-bar");
  await expect(bar).toBeVisible();
  for (const name of ["Destra", "Destra", "Giù"]) await bar.getByRole("button", { name }).click();
  expect(await posOf(t1)).toEqual({ x: 0, y: 0 }); // nothing written until "Fatto"
  await bar.getByRole("button", { name: "Fatto" }).click();
  await expect.poll(() => posOf(t1)).toEqual({ x: 2, y: 1 });
  await expect(toastOf(page, "Tavolo 1 spostato")).toBeVisible();
  await expect(bar).toHaveCount(0);
});

test("AC4: the first open invites to place the party table; 'Posiziona tutti' places the rest", async ({
  page,
}) => {
  const w = await start();
  await addPlacedTable(w, "Tavolo A", { x: null, y: null });
  await addPlacedTable(w, "Tavolo B", { x: null, y: null });
  await openRoom(page, w);
  await expect(page.getByTestId("room-empty")).toContainText("Metti il Tavolo degli sposi per cominciare");
  await page.getByTestId("room-empty").getByRole("button", { name: "Posiziona" }).click();
  const party = await partyTableId(w);
  await expect.poll(async () => (await posOf(party)).x).not.toBeNull();
  const unplaced = page.getByTestId("unplaced");
  await expect(unplaced).toContainText("Da posizionare (2)");
  await unplaced.getByRole("button", { name: "Posiziona tutti" }).click();
  await expect(toastOf(page, "2 tavoli posizionati")).toBeVisible();
  await expect(unplaced).toHaveCount(0);
});

test("AC11, D26: tables that touch: banner with 'Sposta il Tavolo N', dashed sign, and it clears when one moves", async ({
  page,
}) => {
  const w = await start();
  await addPlacedTable(w, "Tavolo 1", { x: 0, y: 0 });
  const t2 = await addPlacedTable(w, "Tavolo 2", { x: 3, y: 0 });
  await openRoom(page, w);
  const banner = page.getByTestId("touch-banner");
  // which of the two is named first is the order of the tables, not a rule
  await expect(banner).toContainText(/Il Tavolo [12] tocca il Tavolo [12]: spostane uno\./);
  await expect(banner.getByRole("button", { name: "Sposta il Tavolo 1" })).toBeVisible();
  await expect(page.locator('[data-badge="touch"]')).toHaveCount(2);
  await expect(page.getByText("Tocca un altro tavolo (contorno tratteggiato)")).toBeVisible();
  await expect(mapTable(page, "Tavolo 2")).toHaveAccessibleName(/tocca il Tavolo 1/);
  await banner.getByRole("button", { name: "Sposta il Tavolo 2" }).click();
  const bar = page.getByTestId("move-bar");
  for (let i = 0; i < 3; i += 1) await bar.getByRole("button", { name: "Destra" }).click();
  await bar.getByRole("button", { name: "Fatto" }).click();
  await expect.poll(() => posOf(t2)).toEqual({ x: 6, y: 0 });
  await expect(banner).toHaveCount(0);
});

/** Deletes Tavolo 2, lets Tavolo 3 take its spot, restores it from "Eliminati di recente". */
async function restoreOverTakenSpot(page: Page): Promise<string> {
  const w = await start();
  await addPlacedTable(w, "Tavolo 1", { x: 0, y: 0 });
  const t2 = await addPlacedTable(w, "Tavolo 2", { x: 10, y: 0 });
  await addGuest(w, { firstName: "Anna", lastName: "Prova" }); // a non-empty list: "Altro" is there
  await openRoom(page, w);
  await mapTable(page, "Tavolo 2").click();
  await dialog(page).getByRole("button", { name: "Elimina il tavolo" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Elimina il tavolo" }).click();
  await expect(mapTable(page, "Tavolo 2")).toHaveCount(0);
  await addPlacedTable(w, "Tavolo 3", { x: 10, y: 0 }); // somebody takes the spot
  await page.goto("/invitati"); // "Altro" is in the Persone tab
  await page.getByRole("button", { name: "Altro", exact: true }).filter({ visible: true }).click();
  await dialog(page).getByRole("button", { name: /^Eliminati di recente/ }).click();
  await dialog(page).getByRole("button", { name: "Ripristina Tavolo 2" }).click();
  return t2;
}

test("AC10, BR11: delete a table, take its spot, restore it: it comes back in 'Da posizionare'", async ({
  page,
}) => {
  const t2 = await restoreOverTakenSpot(page);
  await expect.poll(() => posOf(t2)).toEqual({ x: null, y: null });
  await page.goto(ROOM_URL);
  await expect(page.getByTestId("unplaced")).toContainText("Tavolo 2");
});

// QA-F4: the restore says only "Ripristinato." today; design.md (states, AC10) wants this sentence.
test("AC10, P10: restoring a table whose spot was taken says so", async ({ page }) => {
  await restoreOverTakenSpot(page);
  await expect(toastOf(page, "Il tavolo è tornato in Da posizionare: il suo posto è occupato.")).toBeVisible();
});

test("AC20-AC25: seats in the panel, 'Cambia posto' (free seat, swap), a capacity cut, an infant takes a seat", async ({
  page,
}) => {
  const w = await start();
  const t1 = await addPlacedTable(w, "Tavolo 1", { x: 0, y: 0, capacity: 4 });
  for (const first of ["Anna", "Bruno"]) await addGuest(w, { firstName: first, lastName: "Prova", tableId: t1 });
  await addGuest(w, { firstName: "Neo", lastName: "Prova", category: "infant", tableId: t1 });
  await openRoom(page, w);
  await mapTable(page, "Tavolo 1").click();
  const list = dialog(page).getByRole("list", { name: "Posti" });
  await expect(list).toContainText("1 · Anna Prova");
  await expect(list).toContainText("3 · Neo Prova");
  await expect(list).toContainText("Neonato");
  await expect(list).toContainText("4 · libero");

  await dialog(page).getByRole("button", { name: "Cambia posto Anna Prova" }).click();
  const change = page.getByRole("dialog").last();
  await change.getByText("Posto 4 · libero").click();
  await change.getByRole("button", { name: "Conferma" }).click();
  await expect.poll(async () => (await guestRow(w, "Anna")).seat).toBe(4);

  // swap with Bruno (seat 2); the panel closed after the change, so the Annulla toast stays reachable
  await expect(dialog(page)).toHaveCount(0);
  await mapTable(page, "Tavolo 1").click();
  await dialog(page).getByRole("button", { name: "Cambia posto Anna Prova" }).click();
  await page.getByRole("dialog").last().getByText("Posto 2 · occupato da Bruno: vi scambiate").click();
  await page.getByRole("dialog").last().getByRole("button", { name: "Conferma" }).click();
  await expect.poll(async () => [(await guestRow(w, "Anna")).seat, (await guestRow(w, "Bruno")).seat]).toEqual([2, 4]);

  // capacity 4 -> 2: the warning names who loses the seat; saved, they are "Senza posto"
  await expect(dialog(page)).toHaveCount(0);
  await mapTable(page, "Tavolo 1").click();
  await dialog(page).getByLabel("Capienza").fill("2");
  await expect(dialog(page).getByRole("alert")).toContainText("perdono il posto");
  await dialog(page).getByRole("button", { name: "Salva", exact: true }).click();
  await expect(toastOf(page, /senza posto/)).toBeVisible();
  await expect.poll(async () => (await guestRow(w, "Bruno")).seat).toBeNull();
});

test("AC16-AC19: the party table: spouses at 1-2 without 'Rimuovi', witnesses switch seats them from 3", async ({
  page,
}) => {
  const w = await start();
  const party = await partyTableId(w);
  await setPos(party, 0, 0);
  await addGuest(w, { firstName: "Teo", lastName: "Prova" });
  const db = serviceClient();
  await db.from("guests").update({ witness: true }).eq("wedding_id", w.weddingId).eq("first_name", "Teo");
  await openRoom(page, w);
  await mapTable(page, "Tavolo degli sposi").click();
  const list = dialog(page).getByRole("list", { name: "Posti" });
  await expect(list).toContainText("1 · Tony");
  await expect(list).toContainText("2 · Jessica");
  await expect(list.getByText("Sposi", { exact: true })).toHaveCount(2);
  await expect(dialog(page).getByRole("button", { name: /^Rimuovi dal tavolo (Tony|Jessica)/ })).toHaveCount(0);
  await expect(dialog(page).getByLabel("Capienza")).toHaveCount(0);
  await expect(dialog(page).getByRole("button", { name: "Elimina il tavolo" })).toHaveCount(0);
  await expect(dialog(page).getByText("1 testimone")).toBeVisible();
  await dialog(page).getByRole("switch", { name: "Fai sedere i testimoni qui" }).click();
  await expect.poll(async () => (await guestRow(w, "Teo")).seat).toBe(3);
  expect((await guestRow(w, "Teo")).table_id).toBe(party);
});

test("AC3: 'Mostra nomi' puts short names at the seats where there is room and the choice survives a reload", async ({
  page,
}) => {
  const w = await start();
  // 16 seats: side 8 cells, wide enough (96 px) for names at this width; seat 1 always has room (DESV-14)
  const t1 = await addPlacedTable(w, "Tavolo 1", { x: 0, y: 0, capacity: 16 });
  await addGuest(w, { firstName: "Anna", lastName: "Prova", tableId: t1 });
  await openRoom(page, w);
  const toggle = page.getByLabel("Mostra nomi");
  await expect(toggle).toBeVisible();
  await expect(page.getByTestId("room-map").getByText("Anna P.")).toHaveCount(0);
  await toggle.click();
  await expect(page.getByTestId("room-map").getByText("Anna P.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Mostra nomi")).toBeChecked();
  await expect(page.getByTestId("room-map").getByText("Anna P.")).toBeVisible();
});

test("AC13: print: the room first, then the list per table with the unplaced marked, no controls; the PDF is A4 landscape", async ({
  page,
}) => {
  const w = await start();
  const t1 = await addPlacedTable(w, "Tavolo 1", { x: 0, y: 0, capacity: 2 });
  await addPlacedTable(w, "Tavolo 9", { x: null, y: null, capacity: 4 });
  for (const first of ["Anna", "Bruno", "Carla"]) await addGuest(w, { firstName: first, lastName: "Prova", tableId: t1 });
  await openRoom(page, w);
  await page.emulateMedia({ media: "print" });
  const print = page.getByTestId("room-print");
  await expect(print).toBeVisible();
  await expect(print).toContainText("Tavolo 1");
  await expect(print).toContainText("1 · Anna Prova");
  await expect(print).toContainText("Senza posto");
  await expect(print).toContainText("non posizionato");
  await expect(page.getByRole("button", { name: "Stampa" })).toBeHidden();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  const pdf = await page.pdf({ preferCSSPageSize: true });
  const box = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(pdf.toString("latin1"));
  expect(box, "a page size in the PDF").not.toBeNull();
  expect(Number(box![1])).toBeGreaterThan(Number(box![2])); // landscape
});

test("read only: no handle, no 'Sposta', no 'Posiziona', no 'Crea tavolo'; the sentence says so; the table still opens", async ({
  page,
}) => {
  const w = await start();
  await addPlacedTable(w, "Tavolo 1", { x: 0, y: 0 });
  await addGuestTable(w, "Tavolo 7");
  const reader = await readOnlyMember(w);
  try {
    await loginAs(page, reader, uniqueIp());
    await page.goto("/invitati?vista=sala");
    await expect(page.getByTestId("room-view")).toBeVisible();
    await expect(page.getByRole("button", { name: "Crea tavolo" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Posiziona/ })).toHaveCount(0);
    await mapTable(page, "Tavolo 1").click();
    await expect(dialog(page).getByRole("button", { name: "Sposta", exact: true })).toHaveCount(0);
    await expect(dialog(page)).toContainText("Puoi guardare, non modificare.");
    await expect(page.locator("[data-testid^=seat-handle]")).toHaveCount(0);
  } finally {
    dropReadOnly();
  }
});

/**
 * A member with `guests/read` and no write. No such role exists in the product yet, so, as the integration
 * test of the room does, `planner` gets the read row for the length of the test (`dropReadOnly`).
 */
async function readOnlyMember(w: SeededWedding) {
  // `partners` + `wedding` read: the proxy needs the membership and the wedding to let the screen open.
  sql(
    "insert into private.role_permissions (role, area, action) values ('planner','guests','read'), ('planner','partners','read'), ('planner','wedding','read') on conflict do nothing",
  );
  const user = await createUser();
  const m = await serviceClient()
    .from("memberships")
    .insert({ wedding_id: w.weddingId, user_id: user.id, role: "planner" });
  if (m.error) throw new Error(`membership: ${m.error.message}`);
  return user;
}
const dropReadOnly = () =>
  sql("delete from private.role_permissions where role = 'planner'");
