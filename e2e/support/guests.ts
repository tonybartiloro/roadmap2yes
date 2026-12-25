import { expect, type Locator, type Page } from "@playwright/test";
import { owned, tapOwned } from "./hydration";

/**
 * Opens one closed group. On a computer a group is drawn open and its button says so only a moment after React
 * takes over: a click decided before that would close it, so the state is read again until it is open.
 */
async function openToggle(toggle: Locator): Promise<void> {
  await owned(toggle);
  await expect(async () => {
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true", { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

/**
 * Invitati in the new look (FEAT-2026-031), from the point of view of a test that wants the sheet of a
 * person: on a phone the group starts closed and the row opens the sheet; on a computer the row shows
 * the person on the right and "Modifica" opens the same sheet. With more than 100 guests search first.
 */
export async function openPerson(page: Page, name: string): Promise<Locator> {
  const rows = page.getByTestId("guest-row").filter({ hasText: name });
  // not by role: the row of a closed group is in the document but hidden
  const row = rows.first().locator("button").first();
  await owned(row);
  if (!(await row.isVisible())) {
    const group = page.getByTestId("guest-group").filter({ has: rows });
    await openToggle(group.first().locator("h2 button"));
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

const widthOf = (page: Page) => page.viewportSize()!.width;

/** Opens a group by its name: on a phone the groups start closed, their actions and rows with them. */
export async function openGroup(page: Page, name: string): Promise<void> {
  const toggle = page
    .getByRole("heading", { level: 2, name: new RegExp(`^${name}\\b`) })
    .getByRole("button");
  await openToggle(toggle);
}

/** The search field; on a phone it is behind the "Cerca" lens. */
export async function openSearch(page: Page): Promise<Locator> {
  const field = page.getByRole("searchbox", { name: "Cerca per nome" });
  if (widthOf(page) < 768 && !(await field.isVisible())) {
    await tapOwned(page.getByRole("button", { name: "Cerca", exact: true }));
  }
  await expect(field).toBeVisible();
  return field;
}

/**
 * Where the detail of the summary is (totals, "Per lato", "Riepilogo alimentare", the yes in detail):
 * the card from 768 px, the "Presenze" sheet behind "Dettagli" on a phone.
 */
export async function summaryDetail(page: Page): Promise<Locator> {
  if (widthOf(page) >= 768) return page.getByTestId("guests-summary");
  const sheet = page.getByRole("dialog", { name: "Presenze" });
  if (!(await sheet.isVisible())) {
    await tapOwned(page.getByRole("button", { name: "Dettagli", exact: true }));
  }
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Where the invitation of one person is: the column on a computer, their sheet on a phone. */
export async function personInvite(page: Page, name: string): Promise<Locator> {
  if (widthOf(page) < 1024) return openPerson(page, name);
  await tapOwned(page.getByTestId("guest-row").filter({ hasText: name }).getByRole("button").first());
  const column = page.locator('[data-slot="side-column"]');
  await expect(column.getByRole("heading", { name })).toBeVisible();
  return column;
}

/** Opens every closed group of the list: on a phone they start closed, with their buttons and rows. */
export async function openAllGroups(page: Page): Promise<void> {
  await expect(page.getByTestId("guest-group").first()).toBeVisible();
  const toggles = page.getByTestId("guest-group").locator("h2 button").filter({ visible: true });
  await expect(toggles.first()).toBeVisible();
  for (let i = 0; i < (await toggles.count()); i++) await openToggle(toggles.nth(i));
}

/** One action of a group: its first button in the open header, otherwise inside its "Azioni". */
export async function openGroupChoice(page: Page, group: string, label: string): Promise<void> {
  await openAllGroups(page);
  const button = page.getByRole("button", { name: label, exact: true });
  if ((await page.getByTestId("guest-group").getByRole("button", { name: label, exact: true }).count()) === 0) {
    await tapOwned(page.getByRole("button", { name: `Azioni del gruppo ${group}` }));
  }
  await tapOwned(button.filter({ visible: true }).first());
}

/**
 * One action of an invitation: of a group (its header, or its "Azioni"), or of a person on their own
 * (their sheet on a phone, their column on a computer). `person` is the button's name there.
 */
export async function openInvitationChoice(page: Page, name: string, label: string, person: string | RegExp): Promise<void> {
  await openAllGroups(page);
  if (await page.getByRole("heading", { level: 2, name: new RegExp(`^${name}\\b`) }).count()) {
    return openGroupChoice(page, name, label);
  }
  await tapOwned((await personInvite(page, name)).getByRole("button", { name: person, exact: true }));
}
