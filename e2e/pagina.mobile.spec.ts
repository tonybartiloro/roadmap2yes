/**
 * The wedding page on a phone (FEAT-2026-039, project `mobile`): the couple writes it, a guest reads it. A few long
 * journeys. Invented data only; the address search and the map tiles are the local stand-in.
 */
import type { Page } from "@playwright/test";
import { hashRsvpToken } from "../src/features/rsvp/token";
import { loginAs } from "./support/auth";
import { animationsDone, axeFindings, describeFindings } from "./support/axe";
import { expect, newSession, test, uniqueIp } from "./support/fixtures";
import { noSidewaysScroll, openAsGuest, recordRequests, watchProblems } from "./support/inviti";
import {
  ADDRESS,
  DRESS,
  PARKING,
  POINT,
  seedPage,
  STORY,
  VENUE,
  writeParts,
} from "./support/pagina";
import { addMoments, showProgramme } from "./support/programma";
import { withPlannerReads } from "./support/reader";
import {
  addLocation,
  chooseLocationOption,
  decisionId,
  romeDate,
  setDeadlineOf,
} from "./support/seed";
import { createUser, serviceClient } from "../tests/support/supabase";

test.describe.configure({ timeout: 180_000 });

const axeClean = async (page: Page, label: string) => {
  await animationsDone(page);
  const found = await axeFindings(page);
  expect(found, `${label}\n${describeFindings(found)}`).toEqual([]);
};

/** The sheet of one part, from the list of the couple. */
async function openPart(page: Page, button: string) {
  await page.getByRole("button", { name: button }).click();
  return page.getByRole("dialog");
}

const switchOn = async (page: Page, part: string) => {
  const toggle = page.getByRole("switch", { name: `Mostra agli ospiti: ${part}` });
  // the switch turns at once: the guest sees the part only when the write is done
  const saved = page.waitForResponse((answer) => answer.request().method() === "POST");
  await toggle.click();
  await expect(toggle).toBeChecked();
  expect((await saved).ok()).toBe(true);
};

test("the couple writes place, story and dress; a guest finds them, answers, and nothing leaves the origin", async ({
  page,
  browser,
  baseURL,
}, info) => {
  const f = await seedPage();
  const couple = watchProblems(page);
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/invitati/pagina");

  // The place: searched, chosen, the pin moved with the arrows, confirmed; saved it is still off.
  let sheet = await openPart(page, "Scrivi: Luogo e mappa");
  await sheet.getByLabel("Indirizzo", { exact: true }).fill(ADDRESS);
  await sheet.getByRole("button", { name: "Cerca" }).click();
  await sheet
    .getByTestId("search-results")
    .getByRole("button", { name: `${VENUE}, Via delle Querce, Fiesole` })
    .click();
  const pin = sheet.getByRole("button", { name: /^Il segno sulla mappa/ });
  await expect(pin).toBeVisible();
  const at = () => pin.evaluate((el) => [el.style.left, el.style.top]);
  const [left, top] = await at();
  await pin.focus();
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("ArrowDown");
  await expect.poll(at).not.toEqual([left, top]);
  await sheet.getByLabel("Nota per gli ospiti (facoltativa)").fill(PARKING);
  await sheet.getByRole("button", { name: "Sì, è qui" }).click();
  await expect(page.getByText("Salvato. Gli ospiti non la vedono ancora.")).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await switchOn(page, "Luogo e mappa");

  sheet = await openPart(page, "Scrivi: La nostra storia");
  await sheet.getByLabel("La vostra storia").fill(STORY);
  await sheet.getByRole("button", { name: "Salva" }).click();
  await expect(sheet).toHaveCount(0);
  await switchOn(page, "La nostra storia");

  sheet = await openPart(page, "Scrivi: Come vestirsi");
  await sheet.getByLabel("Il consiglio").fill(DRESS);
  await sheet.getByRole("button", { name: "Aggiungi un colore" }).click();
  await sheet.getByLabel("Nome del colore 1").fill("Salvia");
  await sheet.getByRole("button", { name: "Salva" }).click();
  await expect(sheet).toHaveCount(0);
  await switchOn(page, "Come vestirsi");
  await noSidewaysScroll(page);
  expect(couple).toEqual([]);

  const stored = await serviceClient().rpc("rsvp_info", {
    p_token_hash: hashRsvpToken(f.link.token),
    p_now: new Date().toISOString(),
  });
  const place = (stored.data as unknown as { info: { place: { lat: number; lon: number } } }).info
    .place;
  expect(place.lon).toBeGreaterThan(POINT.lon); // moved east with the arrows
  expect(place.lat).toBeLessThan(POINT.lat); // and south

  // The guest, on a clean phone: everything is there and every request stays at home.
  const guest = await newSession(browser, info);
  const requests = recordRequests(guest.page);
  const problems = watchProblems(guest.page);
  await openAsGuest(guest.page, f.link.path);
  await guest.page.getByRole("link", { name: "Salta" }).click();
  const g = guest.page;
  await expect(g.getByRole("heading", { level: 1 })).toHaveText("Jolanda & Tito");
  const where = g.locator("#luogo");
  await expect(where).toContainText(VENUE);
  await expect(where).toContainText(ADDRESS);
  await expect(where).toContainText(PARKING);
  await expect(where.getByRole("img", { name: `Mappa della zona: ${VENUE}` })).toBeVisible();
  for (const app of ["Google", "Apple", "Waze"]) {
    const link = where.getByRole("link", { name: new RegExp(`^${app}`) });
    await expect(link).toHaveAttribute("href", new RegExp(`43\\.80\\d+(,|%2C)11\\.29`));
    await expect(link).toHaveAttribute("rel", "noreferrer");
  }
  await expect(g.locator("#storia")).toContainText(STORY);
  await expect(g.locator("#vestiti")).toContainText(DRESS);
  await expect(g.locator("#vestiti")).toContainText("Salvia");
  const pills = g.getByRole("navigation", { name: "In questa pagina" });
  await expect(pills).toHaveCount(0); // nobody has answered: the form first
  await axeClean(g, "guest page, light");
  await g.emulateMedia({ colorScheme: "dark" });
  await axeClean(g, "guest page, dark");
  await g.emulateMedia({ colorScheme: "light" });
  await g.setViewportSize({ width: 320, height: 640 });
  await noSidewaysScroll(g);

  // Yes for one and no for the other.
  await expect(g.getByText("Solo se vieni")).toHaveCount(0);
  await g.getByTestId(`rsvp-person-${f.ids[0]}`).getByText("Sì, ci sono").click();
  await g.getByTestId(`rsvp-person-${f.ids[1]}`).getByText("No, non posso").click();
  await g.getByRole("button", { name: "Invia le risposte" }).click();
  const summary = g.getByTestId("rsvp-summary").filter({ visible: true });
  await expect(summary).toContainText("Anna Esempio: Ci sono");
  await expect(summary).toContainText("Luca Esempio: Non ci sono");
  await expect(where).toBeVisible();
  // answered: the jump links, "Risposte" only where the answers are not already at the top
  await expect(pills.getByRole("link")).toHaveText(["Luogo", "Storia", "Vestiti"]);
  await noSidewaysScroll(g);

  // The calendar the guest saves: the wedding, at the address, with the personal link and no one else's.
  const calendar = g.getByRole("link", { name: "Metti in Calendario" });
  const file = await g.request.get((await calendar.getAttribute("href"))!);
  expect(file.headers()["content-type"]).toContain("text/calendar");
  const text = (await file.text()).replace(/\r\n /g, "");
  expect(text).toContain("SUMMARY:Matrimonio di Jolanda e Tito");
  expect(text).toContain("Villa dei Cipressi\\, Via delle Querce 12\\, Fiesole");

  expect(requests.outside(baseURL!), "requests outside the origin").toEqual([]);
  expect(problems).toEqual([]);

  // A corrected address: the old map never stays under it, in the form or on the guest's page.
  const moved = "Via dei Mandorli 3, Fiesole";
  await page.reload();
  sheet = await openPart(page, "Modifica: Luogo e mappa");
  await expect(sheet.getByTestId("pin-map")).toBeVisible();
  await sheet.getByLabel("Indirizzo", { exact: true }).fill(moved);
  await expect(sheet.getByTestId("address-changed")).toBeVisible();
  await expect(sheet.getByTestId("pin-map")).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: "Cerca il nuovo punto" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Sì, è qui" })).toHaveCount(0);
  await sheet.getByRole("button", { name: "Salva senza mappa" }).click();
  await expect(sheet).toHaveCount(0);
  await g.reload();
  await expect(where).toContainText(moved);
  await expect(where.getByRole("img", { name: `Mappa della zona: ${VENUE}` })).toHaveCount(0);
  await expect(where.getByRole("link", { name: /^Google/ })).toHaveAttribute("href", /Mandorli/);

  // Another place chosen in Scelte: the old address and map are not shown with the new name.
  const reopened = await f.w.wedding.founderClient.rpc("reopen_decision", {
    p_decision_id: await decisionId(f.w, "location"),
    p_reason: "Prova",
  });
  expect(reopened.error).toBeNull();
  await chooseLocationOption(f.w, await addLocation(f.w, "Podere delle Rose"));
  await g.reload();
  await expect(g.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(g.locator("#luogo")).toHaveCount(0);
  await expect(g.locator("body")).not.toContainText(moved);
  await expect(g.locator("#storia")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("row-place")).toContainText("Il luogo è cambiato: confermatelo");
  await guest.context.close();
});

test("a link of party guests only never carries the rest of the day: page, data, answer, calendar", async ({
  page,
}) => {
  const f = await seedPage({ names: ["Paolo"], partyOnly: ["Paolo"] });
  await writeParts(f.w);
  await addMoments(f.w, [
    { starts: "16:37", title: "Cerimonia in Comune", audience: "wedding" },
    { starts: "18:10", title: "Cena in giardino", audience: "wedding" },
    { starts: "22:43", title: "Balli in terrazza", audience: "party" },
  ]);
  await showProgramme(f.w);
  const onlyTheParty = (text: string, what: string) => {
    for (const trace of ["16:37", "16.37", "T143700", "Cerimonia in Comune", "Cena in giardino"]) {
      expect(text.includes(trace), `${what}: ${trace}`).toBe(false);
    }
    expect(text, what).not.toMatch(/solo al party/i);
  };

  await openAsGuest(page, f.link.path);
  await page.getByRole("link", { name: "Salta" }).click();
  await expect(page.getByText("Ti aspettiamo al party")).toBeVisible();
  await expect(page.getByText("Invito al party")).toBeVisible();
  await expect(page.locator("#luogo")).toContainText(ADDRESS);
  onlyTheParty(await page.content(), "HTML");

  await expect(page.getByText("Solo se vieni")).toHaveCount(0);
  await page.getByTestId(`rsvp-person-${f.ids[0]}`).getByText("Sì, ci sono").click();
  const answered = page.waitForResponse((r) => r.request().method() === "POST");
  await page.getByRole("button", { name: "Invia la risposta" }).click();
  onlyTheParty(await (await answered).text(), "answer of the form");
  await expect(page.getByTestId("programme")).toContainText("Balli in terrazza");
  onlyTheParty(await page.content(), "HTML after the yes");

  const payload = await page.request.get(f.link.path, { headers: { RSC: "1" } });
  expect(payload.headers()["content-type"]).toContain("text/x-component");
  const data = await payload.text();
  expect(data).toContain("Balli in terrazza");
  onlyTheParty(data, "page data");

  for (const query of ["", "?per=wedding", "?per=matrimonio"]) {
    const file = (
      await (await page.request.get(`${f.link.path}/calendario${query}`)).text()
    ).replace(/\r\n /g, "");
    expect(file).toContain("SUMMARY:Party di Jolanda e Tito");
    onlyTheParty(file, `calendar${query}`);
  }
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the parts are read and the answer is sent; after the last day everything is read only", async ({
    page,
  }) => {
    const f = await seedPage();
    await writeParts(f.w);
    await openAsGuest(page, f.link.path);
    await page.setViewportSize({ width: 320, height: 640 });
    await expect(page.locator("#luogo")).toContainText(ADDRESS);
    await expect(page.locator("#storia")).toContainText(STORY);
    await expect(page.locator("#vestiti")).toContainText(DRESS);
    await noSidewaysScroll(page);
    await page.getByTestId(`rsvp-person-${f.ids[0]}`).getByText("Sì, ci sono").click();
    await page.getByTestId(`rsvp-person-${f.ids[1]}`).getByText("No, non posso").click();
    await page.getByRole("button", { name: "Invia le risposte" }).click();
    await expect(page.getByTestId("rsvp-summary").filter({ visible: true })).toContainText(
      "Anna Esempio: Ci sono",
    );

    await setDeadlineOf(f.w, romeDate(-1), null, `${romeDate(-5)}T10:00:00Z`);
    await openAsGuest(page, f.link.path);
    await expect(page.getByTestId("rsvp-closed-banner").filter({ visible: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Invia le risposte" })).toHaveCount(0);
    await expect(page.locator("#luogo")).toContainText(ADDRESS);
    await expect(page.locator("#storia")).toContainText(STORY);
    await noSidewaysScroll(page);
  });
});

test("who may only read sees the parts and cannot change them", async ({ page }) => {
  const f = await seedPage();
  await writeParts(f.w);
  await withPlannerReads(async () => {
    const reader = await createUser();
    const joined = await serviceClient()
      .from("memberships")
      .insert({ wedding_id: f.w.weddingId, user_id: reader.id, role: "planner" });
    expect(joined.error).toBeNull();
    await loginAs(page, reader, uniqueIp());
    await page.goto("/invitati/pagina");
    await expect(page.getByTestId("row-story")).toContainText("Accesa");
    await expect(page.getByRole("switch")).toHaveCount(0);
    const sheet = await openPart(page, "Vedi: La nostra storia");
    await expect(sheet.getByText("Potete guardare, non modificare.")).toBeVisible();
    await expect(sheet.getByLabel("La vostra storia")).toHaveValue(STORY);
    await expect(sheet.getByLabel("La vostra storia")).not.toBeEditable();
    await expect(sheet.getByRole("button", { name: "Salva" })).toHaveCount(0);
  });
});
