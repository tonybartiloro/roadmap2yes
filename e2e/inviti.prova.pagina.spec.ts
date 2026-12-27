/**
 * The test page of "Manda una prova" shows what a guest sees (FEAT-2026-039), on the phone and on the computer.
 * Invented data only: Jolanda and Tito, Villa dei Cipressi, Fiesole. Nothing is ever written: every table of the
 * wedding is compared before and after. The tickets made before the wedding id, and the party's, are sealed in
 * `support/prova.ts`; the first test takes the link from the couple's own sheet.
 */
import type { Page } from "@playwright/test";
import { expect, test, uniqueIp } from "./support/fixtures";
import { loginAs } from "./support/auth";
import { clipboard } from "./support/chat";
import { tapOwned } from "./support/hydration";
import { layerOf, noSidewaysScroll } from "./support/inviti";
import { ADDRESS, seedPage, STORY, VENUE } from "./support/pagina";
import { CEREMONY, DANCE, fillWeddingPage, fingerprint, GIFT, sealTicket } from "./support/prova";
import { romeDate } from "./support/seed";

test.describe.configure({ timeout: 180_000 });
test.use({ contextOptions: { reducedMotion: "reduce" } });

const FOOT = "È una prova: questo link vale solo 72 ore.";
const NOTHING = "È una prova: non viene salvato nulla.";

const heading = (page: Page, name: string) => page.getByRole("heading", { level: 2, name });

async function open(page: Page, ticket: string) {
  await page.goto(`/rsvp/prova/${ticket}`);
  const skip = layerOf(page).getByRole("link", { name: "Salta" });
  if (await skip.isVisible()) await skip.click();
  await expect(page.getByRole("button", { name: "Vengono tutti" })).toBeVisible();
}

async function answerYes(page: Page) {
  await page.getByRole("button", { name: "Vengono tutti" }).click();
  await page.getByRole("button", { name: "Invia le risposte" }).click();
  await expect(page.getByTestId("rsvp-summary")).toContainText("Prova: non ho salvato nulla");
}

/** The couple's names are whole, below the band. */
async function expectNamesClear(page: Page) {
  await expect(async () => {
    const band = (await page.getByTestId("test-band").boundingBox())!;
    const names = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
    expect(names.y).toBeGreaterThanOrEqual(band.y + band.height);
    expect(names.y + names.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  }).toPass({ timeout: 5_000 });
}

test("the couple's own link shows the whole page; nothing is written", async ({
  page,
  context,
}) => {
  const f = await seedPage();
  await fillWeddingPage(page, f.w);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await tapOwned(page.getByRole("tab", { name: "Inviti" }));
  await page.getByTestId("invites-tab").getByRole("button", { name: "Manda una prova" }).click();
  const sheet = page.getByTestId("test-invite");
  await sheet.getByRole("radio", { name: /^Copia/ }).click();
  // every part is on: no line about the page
  await expect(sheet).not.toContainText("Nella prova non si");
  await sheet.getByRole("button", { name: "Copia messaggio e link" }).click();
  await expect(page.getByTestId("test-invite-result")).toContainText("Copiato.");
  const path = new URL(
    /https?:\/\/\S+\/rsvp\/prova\/[A-Za-z0-9_-]+/.exec(await clipboard(page))![0],
  ).pathname;
  const ticket = path.split("/").pop()!;
  const before = fingerprint(f.w.weddingId);

  await context.clearCookies();
  await open(page, ticket);

  await test.step("before the yes: place, map, story, clothes, gifts; no programme, no photos", async () => {
    for (const name of ["Il luogo", "La nostra storia", "Come vestirsi", "Lista nozze"]) {
      await expect(heading(page, name)).toBeVisible();
    }
    await expect(page.getByText(ADDRESS)).toBeVisible();
    await expect(page.getByText(STORY)).toBeVisible();
    await expect(page.getByText("© OpenStreetMap")).toBeVisible();
    for (const app of ["Google", "Apple", "Waze"]) {
      await expect(page.getByRole("link", { name: app })).toBeVisible();
    }
    await expect(page.getByText(GIFT)).toBeVisible();
    await expect(heading(page, "Il programma")).toHaveCount(0);
    await expect(heading(page, "Foto e video")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(CEREMONY);
    await expect(page.getByText(FOOT)).toBeVisible();
    expect(await page.content()).not.toContain(f.w.weddingId);
    await noSidewaysScroll(page);
  });

  await test.step("photos of the page and calendar come from under the ticket", async () => {
    const photos = page.locator(`img[src^="/rsvp/prova/${ticket}/immagine/"]`);
    await expect(photos).toHaveCount(2);
    for (const photo of await photos.all()) {
      await photo.scrollIntoViewIfNeeded();
      await expect(photo).toHaveJSProperty("complete", true);
      expect(await photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    }
    const src = (await photos.first().getAttribute("src"))!;
    const image = await page.request.get(src);
    expect(image.headers()["cache-control"]).toBe("private, max-age=31536000, immutable");
    const href = await page.getByRole("link", { name: /calendario/i }).getAttribute("href");
    const ics = await page.request.get(href!);
    expect(ics.headers()["content-type"]).toBe("text/calendar; charset=utf-8");
    const file = (await ics.text()).replaceAll("\r\n ", "");
    expect(file).toContain(VENUE);
    expect(file).not.toContain(f.w.weddingId);
    expect((await page.request.get(src.replace(ticket, `${ticket}A`))).status()).toBe(404);
  });

  await test.step("choosing a gift says that nothing is saved", async () => {
    await page.getByRole("button", { name: `Lo regalo io: ${GIFT}` }).click();
    await expect(page.getByText(NOTHING)).toBeVisible();
    expect(fingerprint(f.w.weddingId)).toEqual(before);
  });

  await test.step("after the yes: programme and photos, the names whole under the band", async () => {
    await answerYes(page);
    await expectNamesClear(page);
    await expect(heading(page, "Il programma")).toBeVisible();
    await expect(page.getByText(CEREMONY)).toBeVisible();
    await expect(page.locator("body")).not.toContainText(DANCE);
    await expect(heading(page, "Foto e video")).toBeVisible();
    await noSidewaysScroll(page);
    expect(fingerprint(f.w.weddingId)).toEqual(before);
  });
});

test("party only, a ticket made before, and parts switched off", async ({ page }) => {
  const f = await seedPage();
  await fillWeddingPage(page, f.w);
  const { weddingId } = f.w;
  const date = romeDate(200);
  const before = fingerprint(weddingId);

  await test.step("party: its moments only, and nothing hints at more", async () => {
    await open(page, sealTicket({ weddingId, party: true, date }));
    await expect(page.locator("body")).not.toContainText(CEREMONY);
    await answerYes(page);
    await expectNamesClear(page);
    await expect(page.getByText(DANCE)).toBeVisible();
    await expect(page.locator("body")).not.toContainText(CEREMONY);
    await expect(page.locator("body")).not.toContainText("16.37");
    expect(fingerprint(weddingId)).toEqual(before);
  });

  await test.step("a ticket made before: the page of before, and the new foot", async () => {
    const ticket = sealTicket({ date });
    await open(page, ticket);
    await expect(page.getByRole("heading", { level: 2 })).toHaveCount(1); // the answers
    await expect(page.getByRole("link", { name: /calendario/i })).toHaveCount(0);
    await expect(page.getByText(FOOT)).toBeVisible();
    await answerYes(page);
    await expectNamesClear(page);
    expect((await page.request.get(`/rsvp/prova/${ticket}/calendario`)).status()).toBe(404);
    expect(fingerprint(weddingId)).toEqual(before);
  });

  await test.step("switched off: not there, no title and no jump", async () => {
    const db = f.w.wedding.founderClient;
    for (const part of ["cover", "place", "story", "dress"]) {
      expect(
        (await db.rpc("wedding_page_show", { p_part: part, p_visible: false })).error,
      ).toBeNull();
    }
    expect((await db.rpc("programme_set_visible", { p_visible: false })).error).toBeNull();
    await open(page, sealTicket({ weddingId, date }));
    await answerYes(page);
    for (const name of ["Il luogo", "La nostra storia", "Come vestirsi", "Il programma"]) {
      await expect(heading(page, name)).toHaveCount(0);
    }
    await expect(page.locator("img")).toHaveCount(0);
    await expect(heading(page, "Lista nozze")).toBeVisible();
  });

  await test.step("and the couple's sheet names what is missing", async () => {
    await loginAs(page, f.w.wedding.founder, uniqueIp());
    await page.goto("/invitati");
    await tapOwned(page.getByRole("tab", { name: "Inviti" }));
    await page.getByTestId("invites-tab").getByRole("button", { name: "Manda una prova" }).click();
    await expect(page.getByTestId("test-invite")).toContainText(
      "Nella prova non si vedono: luogo, programma, storia, vestiti e foto in alto.",
    );
  });
});
