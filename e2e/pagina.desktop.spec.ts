/**
 * The wedding page on a computer (FEAT-2026-039, project `desktop`): the couple works in the side column (a pasted
 * link, two photos), looks at it as a guest would, and a guest reads it in two columns. Invented data only.
 */
import { loginAs } from "./support/auth";
import { animationsDone, axeFindings, describeFindings } from "./support/axe";
import { expect, newSession, test, uniqueIp } from "./support/fixtures";
import { layerOf, openAsGuest, recordRequests, watchProblems } from "./support/inviti";
import { ADDRESS, seedPage, STORY, VENUE } from "./support/pagina";

test.describe.configure({ timeout: 180_000 });

test("pasted link and photos in the side column; the preview and the guest's two columns show them", async ({
  page,
  browser,
  baseURL,
}, info) => {
  const f = await seedPage();
  const couple = watchProblems(page);
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/invitati/pagina");
  // a picture to upload: the app's own screen, no file in the repo
  const picture = { name: "foto.png", mimeType: "image/png", buffer: await page.screenshot() };
  const column = page.locator('[data-slot="side-column"]');

  await column.getByLabel("Indirizzo", { exact: true }).fill("nessun posto così");
  await column.getByRole("button", { name: "Cerca" }).click();
  await expect(column.getByText(/^Nessun risultato\./)).toBeVisible();
  await column.getByLabel("Indirizzo", { exact: true }).fill(ADDRESS);
  const pasted = column.getByLabel("Oppure un link di Google Maps o le coordinate");
  await pasted.fill("https://maps.app.goo.gl/abc123");
  await column.getByRole("button", { name: "Usa" }).click();
  await expect(column.getByText(/^È un link corto/)).toBeVisible();
  await pasted.fill("https://www.google.com/maps/place/Fiesole/@43.8069,11.2932,17z");
  await column.getByRole("button", { name: "Usa" }).click();
  await expect(column.getByTestId("pin-map")).toBeVisible();
  await column.getByRole("button", { name: "Sì, è qui" }).click();
  await expect(page.getByText("Salvato. Gli ospiti non la vedono ancora.")).toBeVisible();

  await page.getByRole("button", { name: "Scegli: Foto in alto" }).click();
  await column.getByTestId("file-cover").setInputFiles(picture);
  await expect(
    column.getByTestId("photo-cover").getByAltText("Come si vede sul computer"),
  ).toBeVisible();
  await column.getByRole("button", { name: "Salva" }).click();
  await expect(page.getByTestId("row-cover")).toContainText("Scelta il");

  await page.getByRole("button", { name: "Scrivi: La nostra storia" }).click();
  await column.getByLabel("La vostra storia").fill(STORY);
  await column.getByTestId("file-story").setInputFiles(picture);
  await expect(
    column.getByTestId("photo-story").getByAltText("Come si vede sul computer"),
  ).toBeVisible();
  await column.getByRole("button", { name: "Salva" }).click();
  await expect(page.getByTestId("row-story")).toContainText("Scritta, con una foto");

  for (const part of ["Foto in alto", "Luogo e mappa", "La nostra storia"]) {
    const toggle = page.getByRole("switch", { name: `Mostra agli ospiti: ${part}` });
    await toggle.click();
    await expect(toggle).toBeChecked();
  }

  // "Guardala come un ospite": the same page, with the couple's own photos.
  await page.getByRole("link", { name: "Guardala come un ospite" }).click();
  await expect(page.getByTestId("preview-band")).toBeVisible();
  await expect(page.locator("#luogo")).toContainText(ADDRESS);
  await expect(page.locator("#storia img")).toBeVisible();
  expect(couple).toEqual([]);

  const guest = await newSession(browser, info);
  const g = guest.page;
  const requests = recordRequests(g);
  const problems = watchProblems(g);
  await openAsGuest(g, f.link.path);
  await g.getByRole("link", { name: "Salta" }).click();
  await expect(g.locator('[data-layout="two"]')).toBeVisible();
  await expect(
    g.locator("#luogo").getByRole("img", { name: `Mappa della zona: ${VENUE}` }),
  ).toBeVisible();
  // the two photos come from the link's own address and load
  for (const image of [g.getByTestId("page-cover"), g.locator("#storia img")]) {
    await image.scrollIntoViewIfNeeded();
    await expect
      .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(0);
    const source = await image.evaluate((el: HTMLImageElement) => el.currentSrc);
    expect(source.startsWith(`${baseURL}${f.link.path}/immagine/`)).toBe(true);
    const file = await g.request.get(source);
    expect(file.headers()["content-type"]).toBe("image/jpeg");
    expect(file.headers()["cache-control"]).toContain("private");
  }
  const left = (await g.locator("#luogo").boundingBox())!;
  const right = (await g.getByTestId(`rsvp-person-${f.ids[0]}`).boundingBox())!;
  expect(right.x).toBeGreaterThan(left.x + left.width);
  for (const scheme of ["light", "dark"] as const) {
    await g.emulateMedia({ colorScheme: scheme });
    await animationsDone(g);
    const found = await axeFindings(g);
    expect(found, `${scheme}\n${describeFindings(found)}`).toEqual([]);
  }
  expect(requests.outside(baseURL!), "requests outside the origin").toEqual([]);
  expect(problems).toEqual([]);
  await guest.context.close();
});

/** code-12 REV-1: without JavaScript the open card must not lie over the answers. */
test.describe("invitation without JavaScript on a computer", () => {
  test.use({ javaScriptEnabled: false });

  test("the layer has its own height, the answers come after it and can be used", async ({
    page,
  }) => {
    const f = await seedPage({ partyOnly: ["Luca"] });
    const layer = layerOf(page);
    const send = page.getByRole("button", { name: "Invia le risposte" });
    for (const [width, height] of [
      [1280, 800],
      [1366, 650],
    ] as const) {
      await page.setViewportSize({ width, height });
      await openAsGuest(page, f.link.path);
      await expect(layer).toHaveCSS("position", "static");
      const card = (await layer.boundingBox())!;
      expect(card.height, `height at ${width}x${height}`).toBeGreaterThan(300);
      const answers = (await page.locator("[data-invite-page]").boundingBox())!;
      expect(card.y + card.height).toBeLessThanOrEqual(answers.y + 1);
      await send.scrollIntoViewIfNeeded();
      await send.click({ trial: true }); // fails when something lies over it
    }
    await page.getByTestId(`rsvp-person-${f.ids[0]}`).getByText("Sì, ci sono").click();
    await page.getByTestId(`rsvp-person-${f.ids[1]}`).getByText("No, non posso").click();
    await send.click();
    await expect(page.getByTestId("rsvp-summary").filter({ visible: true })).toContainText(
      "Anna Esempio: Ci sono",
    );
  });
});
