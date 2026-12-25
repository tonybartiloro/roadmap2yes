import { expect, type Locator, type Page } from "@playwright/test";

const CHUNKS = /\/_next\/static\/chunks\/.*\.js(\?.*)?$/;

/**
 * Opens a page with its scripts held back (a slow phone), lets `act` use the server HTML, then lets
 * React take over. Resolves once every field on the page belongs to React.
 */
export async function beforeHydration(
  page: Page,
  path: string,
  act: () => Promise<void>,
): Promise<void> {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(CHUNKS, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(path, { waitUntil: "commit" });
  await act();
  release();
  await page.waitForFunction(() => {
    const fields = [...document.querySelectorAll("main input:not([type=hidden]), main textarea")];
    return (
      fields.length > 0 &&
      fields.every((field) => Object.keys(field).some((key) => key.startsWith("__reactProps")))
    );
  });
  await page.unroute(CHUNKS);
}

/** Taps a control that comes with the server's HTML, once React owns it: before that a tap is lost, and a test is fast. */
export async function tapOwned(control: Locator): Promise<void> {
  await owned(control);
  await control.click();
}

/**
 * Waits until React owns the control. A page also arrives in pieces: what is not in place yet is in the document,
 * hidden and owned by nobody, so whether something is visible or open is read only after this.
 */
export async function owned(control: Locator): Promise<void> {
  await expect
    .poll(() => control.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps"))))
    .toBe(true);
}
