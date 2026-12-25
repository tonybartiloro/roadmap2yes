import { expect, type Locator, type Page } from "@playwright/test";
import { owned, tapOwned } from "./hydration";

/**
 * The Percorso of FEAT-2026-032: a month is closed on a phone until "Apri" and open on a computer
 * (only once the page is alive), and a row opens the sheet on a phone, the column on a computer.
 */
const alive = (page: Page) => owned(page.getByTestId("filters-button").filter({ visible: true }));

export async function openAllGroups(page: Page): Promise<void> {
  await alive(page);
  // one at a time, asked again after each: a group can come or go while the page is being drawn
  const closed = page
    .locator("[data-testid^='group-toggle-'][aria-expanded='false']")
    .filter({ visible: true });
  await expect(async () => {
    while ((await closed.count()) > 0) await closed.first().click({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
}

/** Opens a task by its title (or a part of it) and returns where its detail is shown. */
export async function openTask(page: Page, title: string | RegExp | Locator): Promise<Locator> {
  await alive(page);
  const button =
    typeof title === "string" || title instanceof RegExp
      ? page
          .getByTestId("task-row")
          .filter({ hasText: title })
          .filter({ visible: true })
          .getByTestId("task-title")
      : title;
  await tapOwned(button);
  const detail = page.getByTestId(page.viewportSize()!.width >= 1024 ? "task-panel" : "task-sheet");
  await expect(detail).toBeVisible();
  return detail;
}
