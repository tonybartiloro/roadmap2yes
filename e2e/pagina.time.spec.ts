/**
 * The year of a link (FEAT-2026-039, rule 13, project `time`): after 30 days the answers, the gift list and the
 * uploads stop, the page stays readable; after one year the link is dead. The clock is moved with the test cookie.
 */
import { setNow } from "./support/clock";
import { expect, test } from "./support/fixtures";
import { layerOf, openAsGuest } from "./support/inviti";
import { ADDRESS, seedPage, STORY, writeParts } from "./support/pagina";
import { addGiftItem, middayOf, romeDate, setGiftsVisible, submitRsvp } from "./support/seed";

test.describe.configure({ timeout: 120_000 });

/** The chosen date is 200 days from today (`seedInvited`). */
const WEDDING = romeDate(200);
const after = (days: number) => middayOf(romeDate(days, new Date(`${WEDDING}T10:00:00Z`)));

test("day +31: read only, no gift list; after one year the link says nothing", async ({
  page,
  context,
  baseURL,
}) => {
  const f = await seedPage();
  await writeParts(f.w);
  await addGiftItem(f.w, { name: "Macchina per il caffè finta" });
  await setGiftsVisible(f.w, true);
  await submitRsvp(f.link, [{ id: f.ids[0]!, status: "yes" }]);
  const image = `${f.link.path}/immagine/cover-large-00000000.jpg`;

  await setNow(context, baseURL!, after(30));
  await openAsGuest(page, f.link.path);
  await expect(page.getByTestId("gift-section")).toBeVisible();

  await setNow(context, baseURL!, after(31));
  await openAsGuest(page, f.link.path);
  await expect(page.getByTestId("rsvp-closed-banner").filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Invia le risposte" })).toHaveCount(0);
  await expect(page.getByTestId("gift-section")).toHaveCount(0);
  await expect(page.locator("#luogo")).toContainText(ADDRESS);
  await expect(page.locator("#storia")).toContainText(STORY);
  expect((await page.request.get(`${f.link.path}/calendario`)).status()).toBe(200);

  // the last day of the year still opens
  await setNow(context, baseURL!, after(365));
  const last = await page.goto(f.link.path);
  expect(last?.status()).toBe(200);
  await expect(page.locator("#luogo")).toContainText(ADDRESS);

  await setNow(context, baseURL!, after(367));
  const dead = await page.goto(f.link.path);
  expect(dead?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Questo link non funziona più");
  await expect(page.locator("body")).not.toContainText(ADDRESS);
  for (const address of [`${f.link.path}/calendario`, image]) {
    expect((await page.request.get(address)).status(), address).toBe(404);
  }
});

test("from the day after the wedding the link opens the page at once: no calendar, nobody awaited", async ({
  page,
  context,
  baseURL,
}) => {
  const f = await seedPage({ names: ["Paolo"], partyOnly: ["Paolo"] });
  await writeParts(f.w);
  const calendar = page.getByRole("link", { name: "Metti in Calendario" });

  await setNow(context, baseURL!, after(0));
  await openAsGuest(page, f.link.path);
  await expect(layerOf(page)).toHaveCount(1);
  await expect(page.getByText("Ti aspettiamo al party")).toBeAttached();
  await expect(page.locator(`a[href^="${f.link.path}/calendario"]`)).toHaveCount(1);

  await setNow(context, baseURL!, after(1));
  await openAsGuest(page, f.link.path);
  await expect(page.locator("#luogo")).toContainText(ADDRESS);
  await expect(layerOf(page)).toHaveCount(0);
  await expect(page.getByText("Ti aspettiamo al party")).toHaveCount(0);
  await expect(calendar).toHaveCount(0);
  await expect(page.locator(`a[href^="${f.link.path}/calendario"]`)).toHaveCount(0);
});
