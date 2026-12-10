/**
 * QA T15 (FEAT-2026-012 part 1, "Invitati solo al party"): the long flow at 320 px on the `mobile`
 * project, one short pass at 1280 px on `desktop`. Small seeds only (never the "500 invitati" fixture);
 * Annulla is clicked at once (the 8 s window is a fake-timer unit test, QA-8); every name is invented.
 *
 * AC map
 *  - AC1  "Viene a" in the form (Tutto default, hint, kept by "Salva e aggiungi un altro"), the sign in the row
 *  - AC2  "Nuovo gruppo": a mixed group, the switch per row, "· N solo al party" in the title
 *  - AC3  bulk "Assegna… > Viene a": outcome before, "Nessuno cambia.", toast and Annulla
 *  - AC4  summary "di cui N solo al party", filter "Viene a", chip, "Nessuno viene solo al party."
 *  - AC5  Presenze "Sì N, di cui M solo al party" and "Posti a tavola"
 *  - AC6  Sala: not among the candidates, "Senza tavolo", seated person leaves the table, Annulla puts them back
 *  - AC7  public page of a mixed link and of an all-party link, with and without JavaScript
 *  - AC8  CSV export (`invito` after `note`) and import back, ` Party ` / `TUTTO` / wrong value
 */
import type { Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { expect, newSession, serviceClient, test, uniqueIp } from "./support/fixtures";
import { openRoom, ROOM_URL, tableById } from "./support/sala";
import {
  addGuest,
  addGuestGroup,
  addPlacedTable,
  addRsvpLink,
  coupleAnswer,
  seedWedding,
  SPOUSES,
  type SeededWedding,
} from "./support/seed";

test.describe.configure({ timeout: 120_000 });

const NAMES = { a: "Tito", b: "Jolanda" };
const start = (): Promise<SeededWedding> => seedWedding({ templateTasks: false, names: NAMES });
const db = () => serviceClient();
const sheet = (page: Page) => page.getByRole("dialog");
const row = (page: Page, name: string) => page.getByTestId("guest-row").filter({ hasText: name });
const toasts = (page: Page) => page.getByRole("region", { name: /Notifications/ });
const undo = (page: Page) => toasts(page).getByRole("button", { name: "Annulla" }).last();
const count = (page: Page) => page.getByTestId("guests-count");

const open = async (page: Page, w: SeededWedding, width?: number) => {
  await loginAs(page, w.wedding.founder, uniqueIp());
  if (width) await page.setViewportSize({ width, height: 760 });
  await page.goto("/invitati");
  await expect(page.getByRole("heading", { level: 1, name: "Invitati" })).toBeVisible();
};

/** The invited people (not the spouses) by first name: the sign, the table and the seat. */
const stateOf = async (w: SeededWedding) => {
  const r = await db()
    .from("guests")
    .select("first_name,party_only,table_id,seat,group_id,deleted_at")
    .eq("wedding_id", w.weddingId)
    .is("spouse", null);
  return new Map((r.data ?? []).map((g) => [g.first_name, g]));
};
/** Setup: people who come only to the party (before any table, the database refuses a seated one). */
async function markParty(ids: string[]) {
  const r = await db().from("guests").update({ party_only: true }).in("id", ids);
  if (r.error) throw new Error(`seed: party: ${r.error.message}`);
}
const partyPick = (page: Page) => sheet(page).getByRole("group", { name: "Viene a" });

test.describe("long flow at 320 px", () => {
  test.beforeEach(({ isMobile }) => test.skip(!isMobile, "the long flow runs on the mobile project (320 px)"));

  test("form: 'Viene a' (Tutto by default, hint), 'Salva e aggiungi un altro' keeps it, the sign in the row, Annulla (AC1, AC4)", async ({
    page,
  }) => {
    const w = await start();
    const anna = await addGuest(w, { firstName: "Anna", lastName: "Rossi" });
    await addGuest(w, { firstName: "Luca", lastName: "Rossi" });
    await open(page, w, 320);
    // nothing at the party: no sign, no "di cui", no party chip: the screen is as before
    await expect(count(page)).toHaveText(`${2 + SPOUSES} persone`);
    await expect(page.getByTestId("party-badge")).toHaveCount(0);

    // a person: "Tutto" is the default, the hint says what the sign means
    await page.getByRole("button", { name: "Aggiungi", exact: true }).click();
    await sheet(page).getByRole("button", { name: "Una persona" }).click();
    const add = sheet(page);
    await expect(partyPick(page).getByRole("radio", { name: "Tutto" })).toBeChecked();
    await expect(add.getByText("Chi viene solo al party non ha posto a tavola.")).toBeVisible();
    await add.getByLabel("Nome", { exact: true }).fill("Marco");
    await add.getByLabel("Cognome").fill("Verdi");
    await partyPick(page).getByText("Solo al party", { exact: true }).click();
    await add.getByRole("button", { name: "Salva e aggiungi un altro" }).click();
    await expect(add.getByLabel("Nome", { exact: true })).toHaveValue("");
    await expect(partyPick(page).getByRole("radio", { name: "Solo al party" })).toBeChecked(); // kept
    await add.getByLabel("Nome", { exact: true }).fill("Nadia");
    await add.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(page.getByText("Aggiunto.")).toBeVisible();
    await expect.poll(async () => (await stateOf(w)).get("Nadia")?.party_only).toBe(true);
    expect((await stateOf(w)).get("Marco")?.party_only).toBe(true);
    expect((await stateOf(w)).get("Luca")?.party_only).toBe(false);

    // the sign sits in text next to the name; the summary counts them; nothing sideways at 320 px
    await expect(row(page, "Nadia").getByTestId("party-badge")).toHaveText("Solo al party");
    await expect(count(page)).toContainText(`${4 + SPOUSES} persone, di cui 2 solo al party`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    // a person already there: mark and take it back with Annulla (sign, not the rest)
    await row(page, "Anna Rossi").click();
    await partyPick(page).getByText("Solo al party", { exact: true }).click();
    await sheet(page).getByRole("button", { name: "Salva", exact: true }).click();
    await expect(toasts(page).getByText("Segnato solo al party.")).toBeVisible(); // the toast that carries Annulla
    await expect.poll(async () => (await stateOf(w)).get("Anna")?.party_only).toBe(true);
    await undo(page).click();
    await expect.poll(async () => (await stateOf(w)).get("Anna")?.party_only).toBe(false);
    expect(anna).toBeTruthy();
    // the spouse has no such field
    await page.keyboard.press("Escape");
    await row(page, "Tito").first().click();
    await expect(sheet(page).getByLabel("Nome", { exact: true })).toBeVisible();
    await expect(partyPick(page)).toHaveCount(0);
  });

  test("'Nuovo gruppo' can be mixed: the group sign, a switch per row, '· N solo al party' in the title (AC2)", async ({
    page,
  }) => {
    const w = await start();
    await addGuest(w, { firstName: "Capo", lastName: "Prova" });
    await open(page, w, 320);
    await page.getByRole("button", { name: "Aggiungi", exact: true }).click();
    await sheet(page).getByRole("button", { name: "Un gruppo" }).click();
    const form = sheet(page);
    await form.getByLabel("Nome del gruppo").fill("Famiglia Verdi");
    await form.getByLabel("Nome (persona 1)", { exact: true }).fill("Gino");
    await form.getByLabel("Nome (persona 2)", { exact: true }).fill("Rita");
    await form.getByRole("button", { name: "Aggiungi un'altra riga" }).click();
    await form.getByLabel("Nome (persona 3)", { exact: true }).fill("Lulù");
    // one switch per row, with a visible label; two rows go to the party only
    await expect(form.getByText("Solo al party", { exact: true })).toHaveCount(4); // the group segment + 3 rows
    await form.getByRole("switch", { name: "Solo al party (persona 2)" }).click();
    await form.getByRole("switch", { name: "Solo al party (persona 3)" }).click();
    await form.getByRole("button", { name: "Salva il gruppo" }).click();
    await expect(page.getByText("Gruppo aggiunto: 3 persone.")).toBeVisible();

    await expect(page.getByRole("heading", { level: 2, name: /^Famiglia Verdi/ })).toContainText("2 solo al party");
    const state = await stateOf(w);
    expect(["Gino", "Rita", "Lulù"].map((n) => state.get(n)?.party_only)).toEqual([false, true, true]);
    expect(new Set(["Gino", "Rita", "Lulù"].map((n) => state.get(n)?.group_id)).size).toBe(1);

    // the group-wide sign sets every row (the same rule as the side)
    await page.getByRole("button", { name: "Aggiungi", exact: true }).click();
    await sheet(page).getByRole("button", { name: "Un gruppo" }).click();
    await partyPick(page).getByText("Solo al party", { exact: true }).click();
    await expect(sheet(page).getByRole("switch", { name: "Solo al party (persona 1)" })).toBeChecked();
  });

  test("filter 'Viene a', chip, '2 di N', 'Nessuno viene solo al party.' with 'Togli il filtro'; bulk 'Viene a' with outcome, Annulla and 'Nessuno cambia.' (AC3, AC4)", async ({
    page,
  }) => {
    const w = await start();
    const ids: string[] = [];
    for (const first of ["Anna", "Bruno", "Carla", "Dino"]) ids.push(await addGuest(w, { firstName: first, lastName: "Prova" }));
    await markParty([ids[3]!]);
    await open(page, w, 320);
    const total = 4 + SPOUSES;

    // the filter: 1 person at the party today
    await expect(count(page)).toContainText("di cui 1 solo al party");
    await page.getByTestId("filters-button").click();
    await sheet(page).getByRole("radiogroup", { name: "Viene a" }).getByRole("radio", { name: "Solo al party" }).click();
    await sheet(page).getByRole("button", { name: "Mostra 1 persona" }).click();
    await expect(count(page)).toContainText(`1 di ${total} persone`);
    await expect(page.getByTestId("filter-chips").getByRole("button", { name: /Viene a: solo al party/ })).toBeVisible();
    await expect(row(page, "Dino Prova")).toBeVisible();
    await expect(row(page, "Anna Prova")).toHaveCount(0);

    // bulk, with the filter on: Dino is the only one shown; "Tutto" for him is an outcome of its own
    await page.getByRole("button", { name: "Altro", exact: true }).click();
    await sheet(page).getByRole("button", { name: "Seleziona" }).click();
    await page.getByRole("checkbox", { name: "Seleziona Dino Prova" }).check();
    const bar = page.getByTestId("selection-bar");
    await bar.getByRole("button", { name: "Assegna…" }).click();
    await sheet(page).getByRole("button", { name: "Viene a" }).click();
    const bulk = sheet(page).last();
    await bulk.getByRole("radio", { name: "Solo al party" }).click();
    await expect(bulk.getByText(/Nessuno cambia\./)).toBeVisible();
    await expect(bulk.getByRole("button", { name: "Segna" })).toBeDisabled();
    await bulk.getByRole("radio", { name: "Tutto" }).click();
    await expect(bulk.getByText("1 cambia.")).toBeVisible();
    await bulk.getByRole("button", { name: "Segna" }).click();
    await expect(toasts(page).getByText(/1 persona ora viene a tutto/)).toBeVisible();
    await expect.poll(async () => (await stateOf(w)).get("Dino")?.party_only).toBe(false);
    // nobody is at the party now, the filter is still on: the calm empty state
    await expect(page.getByText("Nessuno viene solo al party.")).toBeVisible();
    await page.getByRole("button", { name: "Togli il filtro" }).click();
    await expect(count(page)).toHaveText(`${total} persone`);
    await undo(page).click(); // back to "solo al party"
    await expect.poll(async () => (await stateOf(w)).get("Dino")?.party_only).toBe(true);
  });

  test("bulk 'Viene a' on a selection with the spouses: the outcome in words, a toast, Annulla restores the sign (AC3)", async ({
    page,
  }) => {
    const w = await start();
    const ids: string[] = [];
    for (const first of ["Anna", "Bruno", "Carla", "Dino"]) ids.push(await addGuest(w, { firstName: first, lastName: "Prova" }));
    await markParty([ids[3]!]);
    await open(page, w, 320);
    await page.getByRole("button", { name: "Altro", exact: true }).click();
    await sheet(page).getByRole("button", { name: "Seleziona" }).click();
    await page.getByRole("button", { name: `Seleziona tutti i ${4 + SPOUSES}`, exact: true }).click();
    await page.getByTestId("selection-bar").getByRole("button", { name: "Assegna…" }).click();
    await sheet(page).getByRole("button", { name: "Viene a" }).click();
    const bulk = sheet(page).last();
    await bulk.getByRole("radio", { name: "Solo al party" }).click();
    // 3 change, Dino already has it, the 2 spouses are skipped: said BEFORE confirming
    await expect(bulk.getByText("3 cambiano, 1 ha già questo valore, 2 sposi saltati.")).toBeVisible();
    await bulk.getByRole("button", { name: "Segna" }).click();
    await expect(toasts(page).getByText(/3 persone ora vengono solo al party, 2 sposi saltati/)).toBeVisible();
    await expect.poll(async () => [...(await stateOf(w)).values()].filter((g) => g.party_only).length).toBe(4);
    await expect(count(page)).toContainText("di cui 4 solo al party");
    await undo(page).click();
    await expect
      .poll(async () => [...(await stateOf(w)).values()].filter((g) => g.party_only).map((g) => g.first_name))
      .toEqual(["Dino"]);
    // the spouses never moved
    const spouses = await db().from("guests").select("party_only").eq("wedding_id", w.weddingId).not("spouse", "is", null);
    expect(spouses.data!.every((g) => g.party_only === false)).toBe(true);
  });

  test("Presenze: 'Sì N, di cui M solo al party' and 'Posti a tavola'; a party person who says No is out of the Sì (AC5)", async ({
    page,
  }) => {
    const w = await start();
    const table = await addPlacedTable(w, "Rosa", { capacity: 6, x: 4, y: 4 });
    const anna = await addGuest(w, { firstName: "Anna", lastName: "Prova", tableId: table });
    const bruno = await addGuest(w, { firstName: "Bruno", lastName: "Prova" });
    const carla = await addGuest(w, { firstName: "Carla", lastName: "Prova" });
    const neo = await addGuest(w, { firstName: "Neo", lastName: "Prova", category: "infant" });
    await addGuest(w, { firstName: "Dino", lastName: "Prova" });
    await markParty([bruno, carla, neo]);
    for (const [id, status] of [[anna, "yes"], [bruno, "yes"], [carla, "no"], [neo, "yes"]] as const) await coupleAnswer(w, id, status);
    await open(page, w, 320);
    const card = page.getByTestId("presence-card").filter({ visible: true });
    // Sì = 2 spouses + Anna + Bruno + Neo; 2 of them at the party; seats = the other 3 (the infant at the party has none)
    await expect(card.getByTestId("presence-party")).toHaveText("Sì 5, di cui 2 solo al party");
    await expect(card).toContainText("Posti a tavola 3");
    await expect(card).toContainText("1 neonato"); // the detail stays on every Sì
    await expect(card.getByRole("button", { name: "No 1, mostra solo loro" })).toBeVisible();
    // the sign is in the row, and "Segna presenza" still takes them
    await expect(row(page, "Bruno Prova").getByTestId("party-badge")).toBeVisible();
    await page.getByRole("button", { name: "Altro", exact: true }).click();
    await sheet(page).getByRole("button", { name: "Seleziona" }).click();
    await page.getByRole("checkbox", { name: "Seleziona Bruno Prova" }).check();
    await expect(page.getByTestId("selection-bar").getByRole("button", { name: "Segna presenza" })).toBeEnabled();
  });

  test("Sala: party people are not candidates, 'Senza tavolo' skips them, a mixed group seats only the others; a seated person leaves the table on mark and Annulla puts them back (AC6)", async ({
    page,
  }) => {
    const w = await start();
    const rosa = await addPlacedTable(w, "Rosa", { capacity: 6, x: 4, y: 4 });
    const verdi = await addGuestGroup(w, "Famiglia Verdi");
    const neri = await addGuestGroup(w, "Famiglia Neri");
    const anna = await addGuest(w, { firstName: "Anna", lastName: "Prova", tableId: rosa });
    const bruno = await addGuest(w, { firstName: "Bruno", lastName: "Prova" });
    const eva = await addGuest(w, { firstName: "Eva", lastName: "Verdi", groupId: verdi });
    const fabio = await addGuest(w, { firstName: "Fabio", lastName: "Verdi", groupId: verdi });
    const gina = await addGuest(w, { firstName: "Gina", lastName: "Verdi", groupId: verdi });
    const ugo = await addGuest(w, { firstName: "Ugo", lastName: "Neri", groupId: neri });
    await markParty([bruno, fabio, gina, ugo]);
    expect(eva).toBeTruthy();

    // 1. the table's "Aggiungi persone": Eva yes, the party people never
    await openRoom(page, w);
    await page.setViewportSize({ width: 320, height: 760 });
    await tableById(page, rosa).click(); // at 320 px the map has no names
    await sheet(page).getByRole("button", { name: "Aggiungi persone" }).click();
    const add = sheet(page).last();
    await expect(add.getByRole("checkbox", { name: "Aggiungi Eva Verdi" })).toBeVisible();
    for (const name of ["Bruno Prova", "Fabio Verdi", "Gina Verdi", "Ugo Neri"]) {
      await expect(add.getByRole("checkbox", { name: `Aggiungi ${name}` })).toHaveCount(0);
    }
    await expect(add.getByText("4 persone solo al party non hanno tavolo.")).toBeVisible();
    await add.getByRole("button", { name: "Annulla" }).click();

    // 2. a whole group: the all-party one is disabled with the reason, the mixed one seats 1 and says so
    await sheet(page).getByRole("button", { name: "Aggiungi un gruppo intero" }).click();
    const group = sheet(page).last();
    await expect(group.getByRole("option", { name: /Famiglia Neri — Sono tutti solo al party\./ })).toBeDisabled();
    await group.getByLabel("Gruppo", { exact: true }).selectOption({ label: "Famiglia Verdi" });
    await group.getByRole("button", { name: "Aggiungi il gruppo" }).click();
    await expect(toasts(page).getByText("Aggiunte 1 persona; 2 solo al party non hanno posto.")).toBeVisible();
    await expect.poll(async () => (await stateOf(w)).get("Eva")?.table_id).toBe(rosa);
    expect((await stateOf(w)).get("Fabio")?.table_id).toBeNull();

    // 3. the list: "Senza tavolo" never shows a party person, and the line says how many have no table
    await page.goto("/invitati");
    await expect(page.getByRole("heading", { level: 1, name: "Invitati" })).toBeVisible();
    await expect(page.getByTestId("party-no-table")).toHaveCount(0); // only under "Senza tavolo"
    await page.getByTestId("filters-button").click();
    await sheet(page).getByLabel("Tavolo").selectOption({ label: "Senza tavolo" });
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("party-no-table")).toHaveText("4 persone solo al party non hanno tavolo.");
    await expect(row(page, "Bruno Prova")).toHaveCount(0);
    await expect(row(page, "Gina Verdi")).toHaveCount(0);
    await page.getByRole("button", { name: /Rimuovi filtro/ }).first().click();

    // 4. mark a seated person from the form: the table is named first, then Annulla puts them back
    const seat = (await stateOf(w)).get("Anna")!.seat;
    await row(page, "Anna Prova").click();
    await partyPick(page).getByText("Solo al party", { exact: true }).click();
    await expect(sheet(page).getByLabel("Tavolo")).toHaveCount(0); // the field gives way to the hint
    await sheet(page).getByRole("button", { name: "Salva", exact: true }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("Anna Prova lascia il tavolo «Rosa».");
    await confirm.getByRole("button", { name: "Segna comunque" }).click();
    await expect.poll(async () => (await stateOf(w)).get("Anna")).toMatchObject({ party_only: true, table_id: null, seat: null });
    await undo(page).click();
    await expect.poll(async () => (await stateOf(w)).get("Anna")).toMatchObject({ party_only: false, table_id: rosa, seat });

    // 5. in bulk, with the seat taken meanwhile: said in words, the person is back at the table
    await page.getByRole("button", { name: "Altro", exact: true }).click();
    await sheet(page).getByRole("button", { name: "Seleziona" }).click();
    await page.getByRole("checkbox", { name: "Seleziona Anna Prova" }).check();
    await page.getByTestId("selection-bar").getByRole("button", { name: "Assegna…" }).click();
    await sheet(page).getByRole("button", { name: "Viene a" }).click();
    const bulk = sheet(page).last();
    await bulk.getByRole("radio", { name: "Solo al party" }).click();
    await expect(bulk.getByText("Lascia il tavolo: Anna Prova.")).toBeVisible();
    await bulk.getByRole("button", { name: "Segna" }).click();
    await expect.poll(async () => (await stateOf(w)).get("Anna")).toMatchObject({ party_only: true, table_id: null });
    const taken = await db().from("guests").update({ table_id: rosa, seat }).eq("id", eva);
    expect(taken.error).toBeNull();
    await undo(page).click();
    await expect(toasts(page).getByText("Ho rimesso 1 persona; 1 posto era già occupato.")).toBeVisible();
    const back = (await stateOf(w)).get("Anna")!;
    expect(back).toMatchObject({ party_only: false, table_id: rosa });
    expect(back.seat).not.toBe(seat);
  });

  test("public page: a mixed link says 'Invito: tutto' and 'Invito: solo al party'; an all-party link never speaks of lunch or ceremony; no JavaScript needed (AC7)", async ({
    page,
    browser,
  }) => {
    const w = await start();
    const verdi = await addGuestGroup(w, "Famiglia Verdi");
    const eva = await addGuest(w, { firstName: "Eva", lastName: "Verdi", groupId: verdi });
    const fabio = await addGuest(w, { firstName: "Fabio", lastName: "Verdi", groupId: verdi });
    const gina = await addGuest(w, { firstName: "Gina", lastName: "Bianchi" });
    const olga = await addGuest(w, { firstName: "Olga", lastName: "Rossi" }); // a plain link: no party at all
    await markParty([fabio, gina]);
    const mixed = await addRsvpLink(w, { groupId: verdi }, { shared: true });
    const allParty = await addRsvpLink(w, { guestId: gina }, { shared: true });
    const plain = await addRsvpLink(w, { guestId: olga }, { shared: true });
    const ip = uniqueIp();
    await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ip });

    await page.setViewportSize({ width: 320, height: 760 });
    await page.goto(mixed.path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId(`rsvp-invite-${eva}`)).toHaveText("Invito: tutto");
    const invite = page.getByTestId(`rsvp-invite-${fabio}`);
    await expect(invite).toContainText("Invito: solo al party");
    await expect(invite).toContainText("Ti aspettano al party.");
    await expect(invite).toContainText("Ora e luogo te li dicono gli sposi.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    // the all-party link: the header stays, no word about lunch, dinner, ceremony or reception
    await page.goto(allParty.path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tito e Jolanda si sposano");
    await expect(page.getByTestId(`rsvp-invite-${gina}`)).toContainText("Invito: solo al party");
    expect(await page.locator("body").innerText()).not.toMatch(/pranzo|cena|cerimonia|ricevimento/i);
    // the guest can still answer: the answer is saved and the sign does not move (BR3)
    await page.getByTestId(`rsvp-person-${gina}`).getByText("Sì, ci sono").click();
    await page.getByRole("button", { name: "Invia le risposte" }).click();
    await expect(page.getByRole("heading", { name: "Grazie! Abbiamo ricevuto le risposte" })).toBeVisible();
    const saved = await db().from("rsvp_responses").select("status").eq("id", gina).single();
    expect(saved.data?.status).toBe("yes");
    expect((await stateOf(w)).get("Gina")?.party_only).toBe(true);

    // no party at all: the card has no "Invito" line, as before
    await page.goto(plain.path);
    await expect(page.getByTestId(`rsvp-person-${olga}`)).toBeVisible();
    await expect(page.getByText(/Invito:/)).toHaveCount(0);

    // without JavaScript (18 px type is checked by the unit and axe suites): the same words
    const bare = await browser.newContext({ javaScriptEnabled: false, extraHTTPHeaders: { "x-forwarded-for": uniqueIp() }, locale: "it-IT" });
    const plainPage = await bare.newPage();
    await plainPage.goto(mixed.path);
    await expect(plainPage.getByTestId(`rsvp-invite-${fabio}`)).toContainText("Invito: solo al party");
    await expect(plainPage.getByTestId(`rsvp-invite-${eva}`)).toHaveText("Invito: tutto");
    await bare.close();
  });

  test("CSV: the export has `invito` after `note`, imports back in a second wedding, and ' Party ', 'TUTTO', empty and a wrong value are read as said (AC8)", async ({
    page,
    browser,
  }, testInfo) => {
    const w = await start();
    const verdi = await addGuestGroup(w, "Famiglia Verdi");
    const anna = await addGuest(w, { firstName: "Anna", lastName: "Esempio", side: "A", groupId: verdi, notes: "Nota finta" });
    await addGuest(w, { firstName: "Bruno", lastName: "Esempio", side: "B", groupId: verdi });
    await addGuest(w, { firstName: "Carla", lastName: "Prova", category: "child" });
    await markParty([anna]);
    await open(page, w, 320);
    await page.getByRole("button", { name: "Altro", exact: true }).click();
    const waiting = page.waitForEvent("download");
    await sheet(page).getByRole("button", { name: "Esporta CSV" }).click();
    const file = await waiting;
    const chunks: Buffer[] = [];
    for await (const chunk of await file.createReadStream()) chunks.push(chunk as Buffer);
    const bytes = Buffer.concat(chunks);
    const lines = bytes.toString("utf8").replace(/^﻿/, "").split("\r\n").filter(Boolean);
    // `invito` sits right after `note` and before the answer columns
    expect(lines[0]).toMatch(/^nome;cognome;tipo;lato;gruppo;telefono;email;note;invito;presenza/);
    expect(lines.filter((l) => /^[^;]*;[^;]*;[^;]*;[^;]*;[^;]*;[^;]*;[^;]*;[^;]*;party;/.test(l))).toHaveLength(1);
    expect(lines.filter((l) => /^[^;]*;[^;]*;[^;]*;[^;]*;[^;]*;[^;]*;[^;]*;[^;]*;tutto;/.test(l))).toHaveLength(2);

    // into a second wedding with the same partner names: same people, same signs
    const w2 = await start();
    const b = await newSession(browser, testInfo);
    await open(b.page, w2, 320);
    await b.page.getByRole("button", { name: "Importa", exact: true }).click();
    await b.page.getByLabel("File CSV").setInputFiles({ name: "invitati.csv", mimeType: "text/csv", buffer: bytes });
    await sheet(b.page).getByRole("button", { name: "Vedi l'anteprima" }).click();
    await expect(sheet(b.page).getByText("Pronte 3 · Da correggere 0 · Avvisi 0")).toBeVisible();
    await expect(sheet(b.page).getByText(/Adulto · solo al party/)).toHaveCount(1); // the preview shows the sign
    await sheet(b.page).getByRole("button", { name: "Importa 3 invitati" }).click();
    await expect(b.page.getByTestId("guests-count")).toContainText(`${3 + SPOUSES} persone, di cui 1 solo al party`);
    const shape = (m: Awaited<ReturnType<typeof stateOf>>) => [...m.values()].map((g) => [g.first_name, g.party_only]).sort();
    expect(shape(await stateOf(w2))).toEqual(shape(await stateOf(w)));

    // the words of the column, from pasted text (header named: any case, spaces around, empty = tutto)
    const text = [
      "nome;cognome;tipo;lato;gruppo;telefono;email;note;invito",
      "Ada;Prova;adulto;;;;;; Party ",
      "Bea;Prova;adulto;;;;;;TUTTO",
      "Cleo;Prova;adulto;;;;;;",
      "Dora;Prova;adulto;;;;;;forse",
    ].join("\n");
    await b.page.getByRole("button", { name: "Altro", exact: true }).click();
    await sheet(b.page).getByRole("button", { name: "Importa" }).click();
    await sheet(b.page).getByLabel("Una persona per riga").fill(text);
    await sheet(b.page).getByRole("button", { name: "Vedi l'anteprima" }).click();
    await expect(sheet(b.page).getByText("Pronte 3 · Da correggere 1 · Avvisi 0")).toBeVisible();
    await expect(sheet(b.page).getByText("Riga 5: «invito» deve essere «tutto» o «party»")).toBeVisible();
    await sheet(b.page).getByRole("button", { name: "Importa 3 invitati" }).click();
    await expect.poll(async () => (await stateOf(w2)).get("Ada")?.party_only).toBe(true);
    expect((await stateOf(w2)).get("Bea")?.party_only).toBe(false);
    expect((await stateOf(w2)).get("Cleo")?.party_only).toBe(false);
    expect((await stateOf(w2)).has("Dora")).toBe(false);
    await b.context.close();
  });
});

test("desktop pass: the sign in the row, the candidate list and the confirmation in the Sala at 1280 px (AC1, AC6)", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile === true, "the desktop pass runs on the desktop project");
  const w = await start();
  const rosa = await addPlacedTable(w, "Rosa", { capacity: 6, x: 4, y: 4 });
  await addGuest(w, { firstName: "Anna", lastName: "Prova", tableId: rosa });
  const bruno = await addGuest(w, { firstName: "Bruno", lastName: "Prova" });
  await markParty([bruno]);
  await open(page, w);
  await expect(row(page, "Bruno Prova").getByTestId("party-badge")).toHaveText("Solo al party");
  await expect(row(page, "Anna Prova").getByTestId("party-badge")).toHaveCount(0);

  await row(page, "Anna Prova").click();
  await partyPick(page).getByText("Solo al party", { exact: true }).click();
  await sheet(page).getByRole("button", { name: "Salva", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Anna Prova lascia il tavolo «Rosa».");
  await page.getByRole("alertdialog").getByRole("button", { name: "Annulla" }).click(); // keep her at the table
  expect((await stateOf(w)).get("Anna")).toMatchObject({ party_only: false, table_id: rosa });
  await page.keyboard.press("Escape");

  await page.goto(ROOM_URL); // already signed in
  await expect(page.getByTestId("room-view")).toBeVisible();
  await tableById(page, rosa).click();
  await sheet(page).getByRole("button", { name: "Aggiungi persone" }).click();
  const add = sheet(page).last();
  await expect(add.getByRole("checkbox", { name: "Aggiungi Bruno Prova" })).toHaveCount(0);
  await expect(add.getByText("1 persona solo al party non ha tavolo.")).toBeVisible();
});
