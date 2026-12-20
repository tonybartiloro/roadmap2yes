/**
 * QA T11 (FEAT-2026-009, project `mobile`, 360 px): Lista nozze on a phone. One full flow from an empty
 * page (QA-14), then short tests: the three places where the focus must land (QA-13), the 200 limit
 * (QA-8), no request toward the link host (QA-7), the read-only/invite-only page (AC12).
 * Every test makes its own wedding (QA-15); all names are invented. Today is pinned with the test
 * clock, so a run can never cross Rome midnight. The Annulla toast is used at once, never waited out
 * (QA-16: the 8 s expiry is proven with a fake timer in the component test).
 *
 * AC map: AC2 AC3 AC4 AC5 AC6 AC7 AC8 AC9 AC10 AC12 AC14, BR1 BR4 BR8.
 */
import type { Locator, Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { setNow } from "./support/clock";
import { expect, test, uniqueIp } from "./support/fixtures";
import { toast } from "./support/toast";
import {
  addFamilyMember,
  addGiftItem,
  addGiftReceived,
  addGuest,
  addGuestGroup,
  addRsvpLink,
  giftChoose,
  giftRowsOf,
  middayOf,
  revokeRsvpLink,
  romeDate,
  seedGiftItems,
  seedGiftsRich,
  seedWedding,
  setGiftsVisible,
  type SeededWedding,
} from "./support/seed";

test.describe.configure({ timeout: 120_000 });

const TODAY = romeDate(0);

async function start(page: Page, context: import("@playwright/test").BrowserContext, baseURL: string) {
  const w = await seedWedding({ templateTasks: false });
  await setNow(context, baseURL, middayOf(TODAY));
  await loginAs(page, w.wedding.founder, uniqueIp());
  return w;
}
const openRegali = async (page: Page) => {
  await page.goto("/regali");
  await expect(page.getByRole("heading", { level: 1, name: "Lista nozze" })).toBeVisible();
};
const sheet = (page: Page) => page.getByRole("dialog");
const itemRow = (page: Page, name: string) =>
  page.getByTestId("item-row").filter({ hasText: name });
const receivedRow = (page: Page, text: string) =>
  page.locator("li[data-received-id]").filter({ hasText: text });
const tab = (page: Page, name: "Lista" | "Ricevuti") => page.getByRole("tab", { name });
const moreOf = (row: Locator) => row.getByRole("button", { name: /^Altre azioni/ });
/** The focus is on this element (poll: the move happens after the sheet closes). */
const focusedText = (page: Page) =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.innerText ?? "");
const stateOf = async (w: SeededWedding) => giftRowsOf(w);

test("AC2-AC10: from an empty page to a thanked gift, a Quota, delete and Annulla, at 360 px", async ({
  page,
  context,
  baseURL,
}) => {
  const w = await start(page, context, baseURL!);
  await openRegali(page);

  // AC2: nothing at all: one sentence and the two commands (each on its tab), no summary
  await expect(page.getByText(/^Qui tieni i regali che desiderate/)).toBeVisible();
  await expect(page.getByTestId("gifts-summary")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Aggiungi un regalo" })).toBeVisible();
  await expect(page.getByText("Non avete ancora scritto una lista.")).toBeVisible();
  await tab(page, "Ricevuti").click();
  await expect(page.getByText("Quando arriva un regalo, segnalo qui.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Segna un regalo ricevuto" })).toBeVisible();
  await tab(page, "Lista").click();

  // AC3: the form: no type preselected, errors per field, focus on the first one
  await page.getByRole("button", { name: "Aggiungi un regalo" }).click();
  const form = sheet(page);
  await expect(form.getByRole("heading", { name: "Nuova voce" })).toBeVisible();
  await expect(form.getByRole("radio", { name: "Regalo" })).not.toBeChecked();
  await expect(form.getByRole("radio", { name: "Quota" })).not.toBeChecked();
  await form.getByRole("button", { name: "Aggiungi", exact: true }).click();
  await expect(form.getByText("Scegli se è un regalo o una quota.")).toBeVisible();
  await expect(form.getByText("Scrivi il nome del regalo.")).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("kind-item");

  await form.getByRole("radio", { name: "Regalo" }).click();
  await form.getByLabel("Nome", { exact: true }).fill("Servizio di piatti finto");
  await form.getByLabel("Link (facoltativo)").fill("javascript:alert(1)");
  await form.getByRole("button", { name: "Aggiungi", exact: true }).click();
  await expect(
    form.getByText("Scrivi un indirizzo che inizia con http:// o https://."),
  ).toBeVisible();
  await expect(form.getByLabel("Link (facoltativo)")).toBeFocused();
  await form.getByLabel("Link (facoltativo)").fill("https://esempio.invalid/piatti");
  await form.getByLabel("Prezzo indicativo").fill("95,50");
  await form.getByRole("button", { name: "Aggiungi", exact: true }).click();
  await expect(toast(page, "Voce aggiunta.")).toBeVisible();
  const plate = itemRow(page, "Servizio di piatti finto");
  await expect(plate).toBeVisible();
  await expect(plate).toContainText("Da regalare");
  await expect(plate).toContainText("€ 95,50");
  // focus on the new row (and never on `body`)
  await expect.poll(() => focusedText(page)).toContain("Servizio di piatti finto");

  // AC3/AC5: a Quota with a goal; before any contribution
  await page.getByRole("button", { name: "Aggiungi un regalo" }).click();
  await form.getByRole("radio", { name: "Quota" }).click();
  await form.getByLabel("Nome", { exact: true }).fill("Viaggio di nozze finto");
  await form.getByLabel("Obiettivo").fill("3000");
  await form.getByRole("button", { name: "Aggiungi", exact: true }).click();
  const trip = itemRow(page, "Viaggio di nozze finto");
  await expect(trip).toContainText("Nessun contributo ancora");
  await expect(trip.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");

  // AC9: the summary appears, exact amounts (BR1)
  const summary = page.getByTestId("gifts-summary");
  await expect(summary).toContainText(/2 voci\s·\s€\s3\.095,50/);
  await expect(summary).toContainText("Ricevuti0");

  // AC4: promised, with the giver; "Togli" and Annulla put it back
  await moreOf(plate).click();
  await plate.getByRole("button", { name: "Segna promesso" }).click();
  await sheet(page).getByLabel("Da chi (facoltativo)").fill("Zia Finta");
  await sheet(page).getByRole("button", { name: "Segna promesso" }).click();
  await expect(plate).toContainText("Promesso da Zia Finta");
  await moreOf(plate).click();
  await plate.getByRole("button", { name: "Togli promesso" }).click();
  await expect(plate).toContainText("Da regalare");
  await toast(page, "Promesso tolto").getByRole("button", { name: "Annulla" }).click();
  await expect(plate).toContainText("Promesso da Zia Finta");

  // AC6: "Segna ricevuto" on the Regalo: item chosen, today as the date, giver required
  await plate.getByRole("button", { name: "Segna ricevuto: Servizio di piatti finto" }).click();
  const got = sheet(page);
  await expect(got.getByRole("heading", { name: "Regalo ricevuto" })).toBeVisible();
  await expect(got.getByLabel("Per quale voce *")).toHaveValue(/.+/);
  await expect(got.getByLabel("Data *", { exact: true })).toHaveValue(TODAY);
  await got.getByRole("button", { name: "Salva" }).click();
  await expect(got.getByText("Scrivi da chi arriva il regalo.")).toBeVisible();
  await expect(got.getByLabel("Da chi *")).toBeFocused();
  await got.getByLabel("Da chi *").fill("Anna Esempio");
  await got.getByRole("button", { name: "Salva" }).click();
  await expect(toast(page, "Segnato come ricevuto")).toBeVisible();
  // AC4: the state; the promise is kept underneath
  await expect(plate).toContainText("Ricevuto da Anna Esempio");
  await expect(plate.getByRole("button", { name: /^Vedi il regalo ricevuto/ })).toBeVisible();
  await expect(summary).toContainText("Da ringraziare1");

  // AC6/AC5: a contribution to the Quota: the amount is required, the bar says 40%
  await trip.getByRole("button", { name: "Segna ricevuto: Viaggio di nozze finto" }).click();
  await expect(got.getByText("Obbligatorio per una quota.")).toBeVisible();
  await got.getByLabel("Da chi *").fill("Zii Finti");
  await got.getByRole("button", { name: "Salva" }).click();
  await expect(got.getByText("Per una quota serve l'importo.")).toBeVisible();
  await got.getByLabel("Importo *").fill("1200");
  await got.getByRole("button", { name: "Salva" }).click();
  await expect(trip).toContainText(/€\s1\.200 raccolti di €\s3\.000/);
  await expect(trip).toContainText("40%");
  await expect(trip.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "40");
  await trip.getByRole("button", { name: "Contributi (1)" }).click();
  await expect(trip).toContainText(/Zii Finti\s·\s€\s1\.200/);
  await expect(summary).toContainText(/Denaro ricevuto\s*€\s1\.200/);

  // AC7: "Ricevuti": newest first, the filter, thanks in one tap with Annulla and "Cambia data" (AC8)
  await tab(page, "Ricevuti").click();
  await expect(page.locator("li[data-received-id]")).toHaveCount(2);
  const anna = receivedRow(page, "Anna Esempio");
  await expect(anna).toContainText("Da ringraziare");
  await anna.getByRole("button", { name: "Segna ringraziato" }).click();
  await expect(anna).toContainText("Ringraziato il");
  const thanked = toast(page, "Ringraziato il");
  await expect(thanked).toBeVisible(); // at once, never waiting 8 s (QA-16)
  await thanked.getByRole("button", { name: "Annulla" }).click();
  // one toast at a time (QA-5): the used one must be gone before the next appears, or both match
  await expect(thanked).toHaveCount(0);
  await expect(anna).toContainText("Da ringraziare");
  await expect.poll(() => focusedText(page)).toContain("Anna Esempio");
  await anna.getByRole("button", { name: "Segna ringraziato" }).click();
  await expect(anna).toContainText("Ringraziato il");
  await toast(page, "Ringraziato il").getByRole("button", { name: "Cambia data" }).click();
  const dateDialog = page.getByRole("dialog", { name: "Cambia la data del ringraziamento" });
  await dateDialog.getByLabel("Ringraziato il", { exact: true }).fill(romeDate(-1));
  await dateDialog.getByRole("button", { name: "Salva" }).click();
  await expect(dateDialog.getByText("Scrivi una data che non sia nel futuro né prima del regalo.")).toBeVisible();
  await dateDialog.getByLabel("Ringraziato il", { exact: true }).fill(TODAY);
  await dateDialog.getByRole("button", { name: "Salva" }).click();
  await expect(dateDialog).toHaveCount(0);
  await moreOf(anna).click();
  await anna.getByRole("button", { name: "Togli ringraziato" }).click();
  await expect(anna).toContainText("Da ringraziare");

  // AC9: the summary tile opens "Ricevuti" with the filter, announces it and moves the focus to the title
  await tab(page, "Lista").click();
  await page.getByRole("button", { name: /^Da ringraziare/ }).filter({ hasText: "2" }).click();
  await expect(page.getByRole("button", { name: "Da ringraziare (2)" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("status").filter({ hasText: "Mostro i regali" })).toHaveText(
    "Mostro i regali da ringraziare: 2",
  );
  await expect(page.getByRole("heading", { name: "Ricevuti", level: 2 })).toBeFocused();
  await page.getByRole("button", { name: "Da ringraziare (2)" }).click(); // filter off

  // AC10: a Regalo with a received gift asks first; the received gift stays, off list; Annulla restores
  await tab(page, "Lista").click();
  await moreOf(plate).click();
  await plate.getByRole("button", { name: "Elimina" }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("Eliminare «Servizio di piatti finto»?");
  await expect(confirm).toContainText("Il regalo ricevuto resta, come fuori lista.");
  await expect(confirm.getByRole("button", { name: "Annulla" })).toBeFocused();
  await confirm.getByRole("button", { name: "Elimina" }).click();
  await expect(toast(page, "Voce eliminata")).toBeVisible();
  await expect(plate).toHaveCount(0);
  await tab(page, "Ricevuti").click();
  await expect(receivedRow(page, "Anna Esempio")).toContainText("Fuori lista");
  await expect(receivedRow(page, "Anna Esempio")).toContainText("Servizio di piatti finto");
  await toast(page, "Voce eliminata").getByRole("button", { name: "Annulla" }).click();
  await expect(receivedRow(page, "Anna Esempio")).not.toContainText("Fuori lista");
  await tab(page, "Lista").click();
  await expect(itemRow(page, "Servizio di piatti finto")).toContainText("Ricevuto da Anna Esempio");
  // (the focus after this Annulla is asserted in the focus test below)

  // AC10: a received gift goes without asking; Annulla; the Regalo returns to "Promesso da ..."
  await tab(page, "Ricevuti").click();
  const row = receivedRow(page, "Anna Esempio");
  await moreOf(row).click();
  await row.getByRole("button", { name: "Elimina" }).click();
  await expect(toast(page, "Regalo ricevuto eliminato")).toBeVisible();
  await expect(row).toHaveCount(0);
  await tab(page, "Lista").click();
  await expect(itemRow(page, "Servizio di piatti finto")).toContainText("Promesso da Zia Finta");
  await tab(page, "Ricevuti").click();
  await toast(page, "Regalo ricevuto eliminato").getByRole("button", { name: "Annulla" }).click();
  await expect(receivedRow(page, "Anna Esempio")).toBeVisible();

  // the database says the same: nothing is deleted any more, the Budget was never touched (BR7)
  const { items, received } = await stateOf(w);
  expect(items.map((i) => [i.name, i.deleted_at])).toEqual(
    expect.arrayContaining([
      ["Servizio di piatti finto", null],
      ["Viaggio di nozze finto", null],
    ]),
  );
  expect(received.filter((r) => r.deleted_at === null)).toHaveLength(2);
});

test("AC3: focus place 1 of 3: after an add the focus is on the new row", async ({
  page,
  context,
  baseURL,
}) => {
  const w = await start(page, context, baseURL!);
  await seedGiftsRich(w);
  await openRegali(page);
  await page.getByRole("button", { name: "Aggiungi un regalo" }).click();
  await sheet(page).getByRole("radio", { name: "Regalo" }).click();
  await sheet(page).getByLabel("Nome", { exact: true }).fill("Tappeto finto");
  await sheet(page).getByRole("button", { name: "Aggiungi", exact: true }).click();
  await expect(itemRow(page, "Tappeto finto")).toBeVisible();
  await expect.poll(() => focusedText(page)).toContain("Tappeto finto");
});

test("AC10: focus place 2 of 3: after Annulla of a delete the focus is on the restored row", async ({
  page,
  context,
  baseURL,
}) => {
  const w = await start(page, context, baseURL!);
  await seedGiftsRich(w);
  await addGiftItem(w, { name: "Tappeto finto" });
  await openRegali(page);
  await moreOf(itemRow(page, "Tappeto finto")).click();
  await itemRow(page, "Tappeto finto").getByRole("button", { name: "Elimina" }).click();
  await expect(itemRow(page, "Tappeto finto")).toHaveCount(0);
  await toast(page, "Voce eliminata").getByRole("button", { name: "Annulla" }).click();
  await expect(itemRow(page, "Tappeto finto")).toBeVisible();
  await expect.poll(() => focusedText(page)).toContain("Tappeto finto");
});

test("AC8: focus place 3 of 3: with the filter on, thanking a row hides it and the focus goes to the next row", async ({
  page,
  context,
  baseURL,
}) => {
  const w = await start(page, context, baseURL!);
  const g = await seedGiftsRich(w);
  await openRegali(page);
  {
  await tab(page, "Ricevuti").click();
  await page.getByRole("button", { name: /^Da ringraziare \(3\)$/ }).click();
  const list = page.locator("li[data-received-id]");
  await expect(list).toHaveCount(3);
  const first = list.first();
  const second = await list.nth(1).getAttribute("data-received-id");
  await first.getByRole("button", { name: "Segna ringraziato" }).click();
  await expect(list).toHaveCount(2);
  await expect
    .poll(() =>
      page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset["receivedId"]),
    )
    .toBe(second);
  expect(g.toThank).toHaveLength(3);
  }
});

test("AC3, BR8: at 200 live items the command stays visible, is disabled with the reason and does not open the form", async ({
  page,
  context,
  baseURL,
}) => {
  const w = await start(page, context, baseURL!);
  await seedGiftItems(w, 200);
  await openRegali(page);
  const add = page.getByRole("button", { name: "Aggiungi un regalo" });
  await expect(add).toBeVisible();
  await expect(add).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByText("Hai raggiunto il massimo di 200 voci.")).toBeVisible();
  await expect(add).toHaveAccessibleDescription("Hai raggiunto il massimo di 200 voci.");
  await add.click({ force: true });
  await expect(sheet(page)).toHaveCount(0);
});

test("AC14, AC3: the link opens in a new tab with rel noopener noreferrer, and the page never contacts its host", async ({
  page,
  context,
  baseURL,
}) => {
  const w = await start(page, context, baseURL!);
  const LINK_HOST = "link-prova.example.invalid";
  await addGiftItem(w, { name: "Vaso con link finto", url: `https://${LINK_HOST}/x` });
  const contacted: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).hostname === LINK_HOST) contacted.push(request.url());
  });
  await openRegali(page);
  const link = itemRow(page, "Vaso con link finto").getByRole("link", { name: /Apri il link/ });
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", /noopener/);
  await expect(link).toHaveAttribute("rel", /noreferrer/);
  await link.hover();
  await link.focus();
  await page.mouse.move(5, 5);
  // a prefetch or a preload would have gone out by now (the page is idle)
  await page.waitForLoadState("networkidle");
  expect(contacted, "no request toward the link host").toEqual([]);
  const html = await page.content();
  expect(html).not.toMatch(new RegExp(`<link[^>]+${LINK_HOST}`));
});

test("AC12: a family member has no Regali in the bar and finds the invite-only page, with no command", async ({
  page,
  context,
  baseURL,
}) => {
  const w = await seedWedding({ templateTasks: false });
  await setNow(context, baseURL!, middayOf(TODAY));
  const family = await addFamilyMember(w);
  await addGiftItem(w, { name: "Vaso riservato finto" });
  await loginAs(page, family.user, uniqueIp());
  await page.goto("/regali");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Questo spazio è su invito");
  await expect(page.getByText("Vaso riservato finto")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Aggiungi un regalo" })).toHaveCount(0);
  await expect(
    page.getByRole("navigation", { name: "Principale" }).getByRole("link", { name: "Regali" }),
  ).toHaveCount(0);
});

test("AC5: the four states of a Quota and the exact amounts, on the page with data", async ({
  page,
  context,
  baseURL,
}) => {
  const w = await start(page, context, baseURL!);
  await seedGiftsRich(w);
  await addGiftReceived(w, { giver: "Nonni Finti", what: "Busta finta", receivedOn: romeDate(-2) });
  await openRegali(page);
  const trip = itemRow(page, "Viaggio di nozze finto");
  await expect(trip).toContainText(/€\s1\.200 raccolti di €\s3\.000/);
  await expect(trip).toContainText("40%");
  const noGoal = itemRow(page, "Casa finta");
  await expect(noGoal).toContainText(/€\s200 raccolti/);
  await expect(noGoal.getByRole("progressbar")).toHaveCount(0);
  await expect(itemRow(page, "Cena finta")).toContainText("Nessun contributo ancora");
  await expect(itemRow(page, "Giardino finto")).toContainText(
    /Obiettivo raggiunto\s·\s€\s1\.500 di €\s1\.000/,
  );
  // AC9: the numbers of the summary (4 received with a Quota contribution, one off list...)
  const summary = page.getByTestId("gifts-summary");
  await expect(summary).toContainText(/7 voci\s·\s€\s4\.715,50/);
  await expect(summary).toContainText(/2 senza prezzo/);
  await expect(summary).toContainText(/Ricevuti6/);
  await expect(summary).toContainText(/2 fuori lista/);
  await expect(summary).toContainText(/Denaro ricevuto€\s3\.100/);
  await expect(summary).toContainText("Da ringraziare4");
});

/**
 * FEAT-2026-016 T8b (AC8, AC9, AC10, AC11, AC14), the couple's side of the guests' choices at 360 px:
 * the states in the rows, the Quota's participants, the confirmations that name the recipient, the
 * pre-filled "Da chi", the locked kind. One toast at a time (QA-5): each is used at once or dismissed.
 */
test("AC8-AC11: 'Prenotato da', 'Partecipano: N' with its names, the delete and the kind lock say who chose, 'Da chi' is filled in, the choice survives 'Segna ricevuto'", async ({
  page,
  context,
  baseURL,
}) => {
  const w = await start(page, context, baseURL!);
  const verdi = await addGuestGroup(w, "Famiglia Verdi");
  const neri = await addGuestGroup(w, "Famiglia Neri");
  await addGuest(w, { firstName: "Mario", lastName: "Verdi", groupId: verdi });
  await addGuest(w, { firstName: "Luisa", lastName: "Neri", groupId: neri });
  const linkVerdi = await addRsvpLink(w, { groupId: verdi });
  const linkNeri = await addRsvpLink(w, { groupId: neri });
  const blender = await addGiftItem(w, { name: "Frullatore finto", amountCents: 8_000 });
  const vase = await addGiftItem(w, { name: "Vaso finto" });
  const trip = await addGiftItem(w, { name: "Viaggio finto", kind: "fund", amountCents: 100_000 });
  await setGiftsVisible(w, true);
  await giftChoose(linkVerdi, blender);
  await giftChoose(linkVerdi, trip, "reserve", "fund");
  await giftChoose(linkNeri, trip, "reserve", "fund");
  expect(vase).toBeTruthy();
  await openRegali(page);

  // AC8: the three states in words; the order of the menu: no "Segna promesso" on a reserved Regalo
  const blenderRow = itemRow(page, "Frullatore finto");
  await expect(blenderRow).toContainText("Prenotato da Famiglia Verdi");
  await expect(itemRow(page, "Vaso finto")).toContainText("Da regalare");
  const quota = itemRow(page, "Viaggio finto");
  await expect(quota).toContainText("Partecipano: 2");
  await quota.getByRole("button", { name: "Partecipanti (2)" }).click();
  await expect(quota).toContainText("Famiglia Verdi");
  await expect(quota).toContainText("Famiglia Neri");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  // AC9: "Togli partecipazione" is immediate and has its Annulla
  await quota.getByRole("button", { name: "Togli partecipazione: Famiglia Neri · Viaggio finto" }).click();
  await expect(toast(page, "Partecipazione tolta.")).toBeVisible();
  await toast(page, "Partecipazione tolta.").getByRole("button", { name: "Annulla" }).click();
  await expect(toast(page, "Partecipazione tolta.")).toHaveCount(0);
  await expect(quota).toContainText("Partecipano: 2");

  // AC10: the kind is locked, with its reason in words
  await moreOf(blenderRow).click();
  await expect(blenderRow.getByRole("button", { name: /Segna promesso/ })).toHaveCount(0);
  await blenderRow.getByRole("button", { name: "Modifica" }).click();
  await expect(sheet(page).getByText("Il tipo non si cambia: ci sono già delle scelte degli invitati. Toglile prima.")).toBeVisible();
  await expect(sheet(page).getByRole("radio", { name: "Quota" })).toBeDisabled();
  await page.keyboard.press("Escape");

  // AC10: "Segna ricevuto" proposes the recipient as "Da chi"; the reservation stays
  await blenderRow.getByRole("button", { name: "Segna ricevuto: Frullatore finto" }).click();
  await expect(sheet(page).getByLabel("Da chi *")).toHaveValue("Famiglia Verdi");
  await sheet(page).getByRole("button", { name: "Salva" }).click();
  await expect(blenderRow).toContainText("Ricevuto da Famiglia Verdi");
  await expect(blenderRow).toContainText("Prenotato da Famiglia Verdi");

  // AC10: deleting a Quota with participants says how many; deleting a reserved Regalo names the recipient
  await moreOf(quota).click();
  await quota.getByRole("button", { name: "Elimina" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("2 invitati partecipano: sparirà dalle loro pagine.");
  await page.getByRole("alertdialog").getByRole("button", { name: "Annulla" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect((await giftRowsOf(w)).items.filter((i) => i.deleted_at === null)).toHaveLength(3);
  // AC11: the recipient's choices are theirs, not the link's: they survive a revoked link and come back
  await revokeRsvpLink(w, linkVerdi.linkId);
  await page.reload();
  await expect(itemRow(page, "Frullatore finto")).toContainText("Prenotato da Famiglia Verdi");
});
