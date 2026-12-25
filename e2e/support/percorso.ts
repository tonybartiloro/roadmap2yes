import { expect, type Locator, type Page } from "@playwright/test";
import { owned, tapOwned } from "./hydration";

/**
 * The Percorso of FEAT-2026-032: a month is closed on a phone until "Apri" and open on a computer
 * (only once the page is alive), and a row opens the sheet on a phone, the column on a computer.
 */
const alive = (page: Page) => owned(page.getByTestId("filters-button").filter({ visible: true }));

export async function openAllGroups(page: Page): Promise<void> {
  await alive(page);
  const toggles = page.locator("[data-testid^='group-toggle-']").filter({ visible: true });
  const count = await toggles.count();
  for (let i = 0; i < count; i += 1) {
    const toggle = toggles.nth(i);
    if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
  }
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
