/**
 * FEAT-2026-021: what a person types or taps while the page is still loading is kept. The scripts are
 * held back, so the order is certain. Controlled fields used to lose it when React took over; on the
 * guest page the whole answer disappeared. One test per kind of field; the shared hook has unit tests.
 */
import { loginAs } from "./support/auth";
import { expect, test, uniqueIp } from "./support/fixtures";
import { beforeHydration } from "./support/hydration";
import {
  addGuest,
  addGuestGroup,
  addRsvpLink,
  seedWedding,
  storedAnswers,
  submitRsvp,
} from "./support/seed";

test.describe.configure({ timeout: 90_000 });

test.describe("guest page", () => {
  test.beforeEach(async ({ context, ip }) => {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  });

  test("answers, preferences and note given early stay and are saved", async ({ page }) => {
    const w = await seedWedding();
    const groupId = await addGuestGroup(w, "Gruppo Finto");
    const anna = await addGuest(w, { firstName: "Anna", groupId });
    const luca = await addGuest(w, { firstName: "Luca", groupId });
    const link = await addRsvpLink(w, { groupId });
    const card = (id: string) => page.getByTestId(`rsvp-person-${id}`);

    await beforeHydration(page, link.path, async () => {
      await card(anna).getByText("Sì, ci sono").click();
      await card(anna).getByLabel("Vegetariano").check();
      await card(anna)
        .getByLabel(/Allergie o altro/)
        .fill("Nota finta");
      await card(luca).getByText("No, non posso").click();
    });

    await expect(page.getByText("Hai scelto per 2 di 2 persone")).toBeVisible();
    await expect(card(anna).getByRole("radio", { name: "Sì, ci sono" })).toBeChecked();
    await expect(card(anna).getByLabel("Vegetariano")).toBeChecked();
    await expect(card(anna).getByLabel(/Allergie o altro/)).toHaveValue("Nota finta");
    await expect(card(luca).getByRole("radio", { name: "No, non posso" })).toBeChecked();
    await page.getByRole("button", { name: /^Invia (le risposte|la risposta)$/ }).click();
    await expect(page.getByText("Grazie!")).toBeVisible();
    const saved = await storedAnswers(w);
    expect(saved).toHaveLength(2);
    expect(saved).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: anna,
          status: "yes",
          diet: ["vegetarian"],
          diet_note: "Nota finta",
        }),
        expect.objectContaining({ id: luca, status: "no" }),
      ]),
    );
  });

  test("Modifica: an answer changed early replaces the saved one on the page", async ({ page }) => {
    const w = await seedWedding();
    const anna = await addGuest(w, { firstName: "Anna" });
    const link = await addRsvpLink(w, { guestId: anna });
    await submitRsvp(link, [{ id: anna, status: "yes" }]);
    const card = page.getByTestId(`rsvp-person-${anna}`);
    await beforeHydration(page, link.path, async () => {
      await page.getByText("Modifica", { exact: true }).click();
      await card.getByText("No, non posso").click();
    });
    await expect(card.getByRole("radio", { name: "No, non posso" })).toBeChecked();
    await expect(card.getByLabel("Vegetariano")).toHaveCount(0);
  });
});

test("email text: the long message field keeps the early text", async ({ page }) => {
  const w = await seedWedding({ templateTasks: false });
  await loginAs(page, w.wedding.founder, uniqueIp());
  const message = page.locator("main textarea").filter({ visible: true });
  await beforeHydration(page, "/altro/testi-email/invito", () => message.fill("Scritto presto"));
  await expect(page.getByText("Modifiche non salvate")).toBeVisible();
  await expect(message).toHaveValue("Scritto presto");
});

test("partner access: early fields survive typing in another one", async ({ page }) => {
  const w = await seedWedding({ withPartnerB: false, templateTasks: false });
  await loginAs(page, w.wedding.founder, uniqueIp());
  const form = page.getByTestId("create-with-code-form");
  await beforeHydration(page, "/altro/invito", async () => {
    await form.locator("#partner-email").fill("jolanda@example.test");
    await form.locator("#partner-code").fill("prestissimo 27");
  });
  await expect(form.getByText("Lettere e cifre: ok")).toBeVisible(); // the hints see the code
  await form.locator("#partner-first-name").pressSequentially("Jo");
  await expect(form.locator("#partner-email")).toHaveValue("jolanda@example.test");
  await expect(form.locator("#partner-code")).toHaveValue("prestissimo 27");
});

test("guest search and decision note see the early text", async ({ page }) => {
  const w = await seedWedding({ templateTasks: false });
  await addGuest(w, { firstName: "Anna" });
  await addGuest(w, { firstName: "Luca" });
  await loginAs(page, w.wedding.founder, uniqueIp());
  // on a phone the field is behind the lens (plan FEAT-2026-031): same check from 768 px, where it shows at once
  await page.setViewportSize({ width: 768, height: 900 });
  await beforeHydration(page, "/invitati", () => page.locator("#guest-search").fill("Luca"));
  await expect(page.locator("#guest-search")).toHaveValue("Luca");
  await expect(page.getByText("Anna", { exact: true }).filter({ visible: true })).toHaveCount(0);

  const note = page.getByLabel("Aggiungi nota");
  await beforeHydration(page, "/scelte/date", () => note.fill("Nota presto"));
  await expect(page.getByText(/^11\/\d+ · La nota resta/)).toBeVisible();
});
