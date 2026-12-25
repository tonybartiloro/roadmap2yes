import { expect, type Locator, type Page } from "@playwright/test";
import { owned } from "./hydration";

/**
 * "Costi a confronto" (FEAT-2026-032): from 1024 px a closed row under the cards of the location, on a
 * phone the card of before (open when two locations have costs). Returns it, open on a computer.
 */
export async function costCompare(page: Page): Promise<Locator> {
  const compare = page.getByTestId("cost-compare").filter({ visible: true });
  await expect(compare).toBeVisible();
  if (page.viewportSize()!.width >= 1024) {
    const summary = compare.locator("> summary");
    await owned(compare);
    if ((await compare.getAttribute("open")) === null) await summary.click();
    await expect(compare).toHaveAttribute("open", "");
  }
  return compare;
}
