import type { Locator, Page } from "@playwright/test";
import { loginAs } from "./auth";
import { expect, serviceClient, uniqueIp } from "./fixtures";
import type { SeededWedding } from "./seed";

/** Helpers of the Sala specs (FEAT-2026-010 T12). Fake data only; the room opens with `?vista=sala`. */

export const ROOM_URL = "/invitati?vista=sala";

/** Signs in and opens the Sala directly by URL (AC1), never by clicking a tab the width may hide. */
export async function openRoom(
  page: Page,
  w: SeededWedding,
  user: { email: string; code: string } = w.wedding.founder,
): Promise<void> {
  await loginAs(page, user as never, uniqueIp());
  await page.goto(ROOM_URL);
  await expect(page.getByTestId("room-view").or(page.getByTestId("room-not-ready"))).toBeVisible();
}

/** The button of a table on the map, by the label the map shows ("Tavolo 1"). */
export const mapTable = (page: Page, label: string): Locator =>
  page
    .locator("button[data-table-id]")
    .and(page.getByRole("button", { name: new RegExp(`^${label}\\b`) }));

export const tableById = (page: Page, id: string): Locator => page.locator(`[data-table-id="${id}"]`);

export const roomMap = (page: Page): Locator => page.getByTestId("room-map");

/** What the database says about a table's position. */
export async function posOf(id: string): Promise<{ x: number | null; y: number | null }> {
  const r = await serviceClient().from("guest_tables").select("pos_x,pos_y").eq("id", id).single();
  if (r.error) throw new Error(r.error.message);
  return { x: r.data.pos_x, y: r.data.pos_y };
}

export const setPos = async (id: string, x: number | null, y: number | null) => {
  const r = await serviceClient().from("guest_tables").update({ pos_x: x, pos_y: y }).eq("id", id);
  if (r.error) throw new Error(r.error.message);
};

/** One cell of the map in CSS pixels (the map is 48 columns wide). */
export async function cellPx(page: Page): Promise<number> {
  const box = await roomMap(page).boundingBox();
  if (!box) throw new Error("no map");
  return box.width / 48;
}

/**
 * Drags a table by `dx`, `dy` cells with the mouse in small steps (a real drag, pointer events with
 * capture). `release: false` leaves the button down so the caller can look at the state first.
 */
export async function drag(
  page: Page,
  table: Locator,
  dx: number,
  dy: number,
  options: { release?: boolean } = {},
): Promise<void> {
  const box = await table.boundingBox();
  if (!box) throw new Error("table not visible");
  const cell = await cellPx(page);
  const sx = box.x + box.width / 2;
  const sy = box.y + box.height / 2;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  const steps = 8;
  for (let i = 1; i <= steps; i += 1) {
    await page.mouse.move(sx + (dx * cell * i) / steps, sy + (dy * cell * i) / steps);
  }
  if (options.release !== false) await page.mouse.up();
}

export const toastOf = (page: Page, text: string | RegExp): Locator =>
  page.locator("[data-sonner-toaster]").getByText(text).first();

export const undoButton = (page: Page): Locator =>
  page.getByRole("region", { name: /Notifications/ }).getByRole("button", { name: "Annulla" });
