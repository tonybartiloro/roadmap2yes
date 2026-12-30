import { expect, type Locator, type Page } from "@playwright/test";

/** The sheet that "Aggiungi come fornitore" opens from the card of the chosen location. */
export async function openSupplierOf(page: Page, card: Locator): Promise<Locator> {
  await card.getByRole("link", { name: "Aggiungi come fornitore" }).click();
  const sheet = page.getByRole("dialog", { name: "Aggiungi un fornitore" });
  await expect(sheet).toBeVisible();
  return sheet;
}

/**
 * The chosen location to Soldi the way the couple does it: its only command, no price yet. The
 * sheet says `planned` before saving; the page then goes back to the location.
 */
export async function addToSoldi(page: Page, card: Locator, planned: string) {
  const sheet = await openSupplierOf(page, card);
  await expect(sheet).toContainText(
    `resta previsto, ${planned}, e si aggiorna da solo se cambia la stima.`,
  );
  await sheet.getByRole("button", { name: "Salva il fornitore" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/scelte/location");
  await expect(card.getByTestId("budget-link")).toContainText(`È in Soldi: ${planned} previsti`);
}
