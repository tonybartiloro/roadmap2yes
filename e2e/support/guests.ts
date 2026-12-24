import { expect, type Locator, type Page } from "@playwright/test";
import { tapOwned } from "./hydration";

/**
 * Invitati in the new look (FEAT-2026-031), from the point of view of a test that wants the sheet of a
 * person: on a phone the group starts closed and the row opens the sheet; on a computer the row shows
 * the person on the right and "Modifica" opens the same sheet. With more than 100 guests search first.
 */
export async function openPerson(page: Page, name: string): Promise<Locator> {
  const rows = page.getByTestId("guest-row").filter({ hasText: name });
  await expect(rows.first()).toBeAttached();
  const row = rows.first().getByRole("button").first();
  if (!(await row.isVisible())) {
    const group = page.getByTestId("guest-group").filter({ has: rows });
    await tapOwned(group.first().locator("h2 button"));
  }
  await tapOwned(row);
  if (await page.evaluate(() => window.matchMedia("(min-width: 1024px)").matches)) {
    await page
      .locator('[data-slot="side-column"]')
      .getByRole("button", { name: "Modifica", exact: true })
      .click();
  }
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  return sheet;
}

/** The chosen table in the right column of a computer: its seats, as in the sheet of a phone. */
export const tablePanel = (page: Page): Locator => page.getByTestId("table-panel");
