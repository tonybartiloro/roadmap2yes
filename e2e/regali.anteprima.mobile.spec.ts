/**
 * FEAT-2026-023: "Guarda come la vede un invitato". The preview must show what the real guest page shows
 * (the rule lives twice: SQL `rsvp_gifts_json` and `guestView`), and its buttons must reserve nothing.
 */
import type { Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { axeFindings, animationsDone, describeFindings } from "./support/axe";
import { expect, test, uniqueIp } from "./support/fixtures";
import {
  addFamilyMember, addGiftItem, addGuest, addRsvpLink, giftChoose, giftReservationsOf, seedGiftsRich, seedWedding, setGiftsVisible,
} from "./support/seed"; // prettier-ignore

test.describe.configure({ timeout: 90_000 });

/** Every row, in order: name, state, price and command, plus whether it sits in "Già presi". */
const rows = (page: Page) =>
  page.getByTestId("gift-section").locator("li[id^='voce-']").evaluateAll((all) =>
    all.map((li) => `${li.closest("details") ? "presi" : "lista"}: ${(li.textContent ?? "").replace(/\s+/g, " ").trim()}`),
  );

test("the preview equals the page of a guest who has chosen nothing, and reserves nothing", async ({ page, browser, baseURL }) => {
  const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  const gifts = await seedGiftsRich(w);
  await addGiftItem(w, { name: "Tazze finte", amountCents: 4_000 }); // the only Regalo still free
  await setGiftsVisible(w, true);
  const [anna, luca] = [await addGuest(w, { firstName: "Anna" }), await addGuest(w, { firstName: "Luca" })];
  expect(await giftChoose(await addRsvpLink(w, { guestId: luca }), gifts.lamp)).toBe("reserved");
  const link = await addRsvpLink(w, { guestId: anna });

  const guest = await browser.newPage({ baseURL: baseURL!, extraHTTPHeaders: { "x-forwarded-for": uniqueIp() } });
  await guest.goto(link.path);
  await expect(guest.getByTestId("gift-section")).toHaveAttribute("data-hydrated", "true");
  const real = await rows(guest);
  await guest.close();
  expect(real.length).toBeGreaterThan(4);

  await page.setViewportSize({ width: 320, height: 740 });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/regali");
  await page.getByRole("link", { name: "Guarda come la vede un invitato" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Come la vede un invitato");
  expect(await rows(page)).toEqual(real);
  await expect(page.getByText("Tito e Jolanda").first()).toBeVisible();

  const before = await giftReservationsOf(w);
  const command = page.getByTestId("gift-section").getByRole("button", { name: /^Lo regalo io/ }).first();
  await expect(command).toHaveAttribute("aria-disabled", "true");
  await command.click({ force: true });
  await expect(page.getByTestId("gift-status")).toBeEmpty();
  expect(await giftReservationsOf(w)).toEqual(before);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await animationsDone(page);
  const findings = await axeFindings(page);
  expect(findings, describeFindings(findings)).toEqual([]);

  await setGiftsVisible(w, false);
  await page.reload();
  await expect(page.getByText("Ora la lista è spenta: gli invitati non la vedono.")).toBeVisible();
});

test("without gifts it says the section does not appear", async ({ page }) => {
  const w = await seedWedding({ templateTasks: false });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/regali/anteprima");
  await expect(page.getByTestId("guest-preview-empty")).toBeVisible();
});

test("who cannot read the gift list never gets the preview: 'Questo spazio è su invito'", async ({ page }) => {
  const w = await seedWedding({ templateTasks: false });
  await addGiftItem(w, { name: "Vaso riservato" });
  const member = await addFamilyMember(w);
  await loginAs(page, member.user, uniqueIp());
  await page.goto("/regali/anteprima");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Questo spazio è su invito");
  await expect(page.getByTestId("guest-preview")).toHaveCount(0);
  await expect(page.getByText("Vaso riservato")).toHaveCount(0);
});
