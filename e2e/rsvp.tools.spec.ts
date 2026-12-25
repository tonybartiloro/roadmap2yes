/**
 * QA T6 (FEAT-2026-005 PR1, projects `mobile` 360 px and `desktop` 1280 px, plus a 320 px block): the
 * couple's RSVP tools in Invitati: the Presenze card, the "Risposte" filters, the dietary summary
 * and the "Invia i link" queue. The numbers and the rules are proved by unit and
 * component tests; here only what needs a real browser, a real database and the real server actions.
 * Answers come from `seed.ts` (the secret-key RPC, as the public page would save them). Invented data.
 *
 * AC map
 *  - AC1  card numbers (Sì + No + In attesa = 42), detail line, "Ancora nessun sì", no link yet
 *  - AC2  toggle = single-choice filter, chip, "12 di 42", tap on the active one clears it, numbers
 *         unchanged under other filters, "No 0" is text
 *  - AC3  "Risposte" section of the filters: Presenza, preferences, Link; chips; "Mostra N"
 *  - AC8  dietary summary: closed, never remembered, nested names, the note in full, "Mostra nell'elenco"
 *  - AC13 queue: step 1, copy / WhatsApp / Condividi mark and move on, Salta / Ricomincia, singular,
 *         Annulla, the "Appena segnato" strip survives a refresh but not a reload, focus.
 *         With the names of the couple each send is an invitation ("Copia messaggio", "Manda solo il messaggio",
 *         FEAT-2026-026 T22); without them it is the one of before, with the three buttons. No date here, so no
 *         video: the queue with the video is in `inviti.chat.mobile.spec.ts`
 * Not here: the read-only user (only the partner role holds `guests` permissions, so no member can read
 * Invitati without writing: component tests cover it), expired links (test clock: in
 * `rsvp.tools.time.spec.ts`) and the real iPhone (Gate C).
 */
import type { Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { axeFindings, describeFindings } from "./support/axe";
import { expect, serviceClient, test, uniqueIp } from "./support/fixtures";
import { queueAt } from "./support/chat";
import { openSearch, summaryDetail } from "./support/guests";
import { queueTitle, STILL_PREVIEW, whatsappTextOf, withoutShare } from "./support/inviti";
import {
  addGuest,
  addRsvpLink,
  currentRsvpLink,
  RSVP_CANARY,
  seedQueueRecipients,
  seedRsvpTools,
  seedWedding,
  existingWedding,
  SPOUSES,
  submitRsvp,
  type SeededWedding,
} from "./support/seed";

test.describe.configure({ timeout: 120_000 });
test.use(STILL_PREVIEW);

const start = (): Promise<SeededWedding> =>
  seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
const open = async (page: Page, w: SeededWedding) => {
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await expect(page.getByRole("heading", { level: 1, name: "Invitati" })).toBeVisible();
};
const dialog = (page: Page) => page.getByRole("dialog");
const db = () => serviceClient();
const noScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const count = (page: Page) => page.getByTestId("guests-count").filter({ visible: true });
const card = (page: Page) => page.getByTestId("presence-card").filter({ visible: true });
const row = (page: Page, name: string) => page.getByTestId("guest-row").filter({ hasText: name });
const altro = (page: Page) => page.getByRole("button", { name: "Altro", exact: true });

async function openMenu(page: Page, item: string | RegExp) {
  await altro(page).click();
  await dialog(page).getByRole("button", { name: item }).click();
}
async function openFilters(page: Page) {
  await page.getByTestId("filters-button").filter({ visible: true }).click();
  await expect(dialog(page).getByRole("heading", { name: "Filtri" })).toBeVisible();
}
const diet = (page: Page) =>
  page.getByRole("button", { name: "Riepilogo alimentare" }).filter({ visible: true });
const openDiet = async (page: Page) => {
  await summaryDetail(page);
  await diet(page).click();
};
/** Closes the "Dettagli" sheet of a phone; nothing to close from 768 px. */
const closeDetail = async (page: Page) => {
  if (page.viewportSize()!.width >= 768) return;
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
};

// ----------------------------------------------------------------------------- the queue's bits
const queue = (page: Page) => page.getByRole("dialog", { name: "Invia i link" });
const current = (page: Page) => queueTitle(queue(page));
const left = (page: Page) => queue(page).getByText(/^Ne (resta|restano) \d+ su \d+$/);
const strip = (page: Page) => queue(page).getByText(/^Appena segnato: /);
const sharedAt = async (linkId: string) =>
  (await db().from("rsvp_links").select("shared_at").eq("id", linkId).single()).data?.shared_at;
/** What leaves: the couple's text, then the link on its own line (FEAT-2026-026, BR6). */
const DEFAULT_TEXT = /^Ciao [^\n]+\nhttps?:\/\/[^/\s]+\/rsvp\/[A-Za-z0-9_-]{43}$/;
const whatsappText = (page: Page) => whatsappTextOf(queue(page));

test("Presenze card: the numbers add up, the detail line, the toggles filter with a chip and '12 di 42' (AC1, AC2)", async ({
  page,
}) => {
  const w = await start();
  const d = await seedRsvpTools(w);
  await open(page, w);

  await expect(card(page).getByRole("heading", { level: 2, name: "Presenze" })).toBeVisible();
  const toggle = (word: string, n: number) =>
    card(page).getByRole("button", { name: `${n} ${word.toLowerCase()}, mostra solo loro` });
  for (const [word, n] of [
    ["Sì", d.counts.yes],
    ["No", d.counts.no],
    ["In attesa", d.counts.pending],
  ] as const) {
    await expect(toggle(word, n)).toHaveAttribute("aria-pressed", "false");
  }
  expect(d.counts.yes + d.counts.no + d.counts.pending).toBe(d.counts.total);
  // the 2 spouses are in the Sì (R-06): 11 adults; infants are in the Sì, and now take a seat
  await expect(await summaryDetail(page)).toContainText(
    new RegExp(
      `${d.counts.yesAdults} adulti\\s*·\\s*${d.counts.yesChildren} bambini\\s*·\\s*${d.counts.yesInfants} neonato\\s*·\\s*${d.counts.seats} posti`,
    ),
  );
  await closeDetail(page);
  await expect(count(page)).toHaveText(`${d.counts.total} persone`);

  // a tap filters: chip, "14 di 44", the other numbers do not move
  await toggle("Sì", d.counts.yes).click();
  await expect(toggle("Sì", d.counts.yes)).toHaveAttribute("aria-pressed", "true");
  await expect(count(page)).toHaveText(`${d.counts.yes} di ${d.counts.total} persone`);
  await expect(page.getByRole("button", { name: "Rimuovi filtro Presenza: Sì" })).toBeVisible();
  await expect(toggle("No", 5)).toBeVisible();
  await expect(toggle("In attesa", 25)).toBeVisible();
  await expect(row(page, "Prova10 Esempio10")).toBeVisible();
  await expect(row(page, "Prova11 Esempio11")).toHaveCount(0);

  // single choice: another toggle replaces it
  await toggle("No", 5).click();
  await expect(count(page)).toHaveText(`5 di ${d.counts.total} persone`);
  await expect(toggle("Sì", d.counts.yes)).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: "Rimuovi filtro Presenza: No" })).toBeVisible();
  await toggle("In attesa", 25).click();
  await expect(count(page)).toHaveText(`25 di ${d.counts.total} persone`);

  // the numbers are the whole list's, whatever else is filtered (D3)
  await toggle("Sì", d.counts.yes).click();
  await openFilters(page);
  await dialog(page).getByRole("radio", { name: "Bambino" }).click();
  await page.keyboard.press("Escape");
  await expect(count(page)).toHaveText(`2 di ${d.counts.total} persone`); // the two children who said Sì
  await expect(toggle("Sì", d.counts.yes)).toBeVisible();
  await expect(toggle("No", 5)).toBeVisible();

  // a tap on the active toggle clears it, the chip goes, the other filter stays
  await toggle("Sì", d.counts.yes).click();
  await expect(page.getByRole("button", { name: /^Rimuovi filtro Presenza/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Rimuovi filtro Tipo: Bambino" })).toBeVisible();
  await expect(count(page)).toHaveText(`4 di ${d.counts.total} persone`); // the four children of the group
  await page.getByRole("button", { name: "Rimuovi filtro Tipo: Bambino" }).click();
  await expect(count(page)).toHaveText(`${d.counts.total} persone`);
});

test("a zero is text, not a button; an empty card says 'Ancora nessun sì' and, with no link, offers 'Invia i link' (AC1, AC2, AC13)", async ({
  page,
}) => {
  const w = await start();
  // "no Sì at all" can only be a wedding that existed before R-06 (no spouses: AC28); a new wedding
  // starts with the 2 spouses as Sì, see the next test
  existingWedding(w.weddingId);
  for (const [firstName, lastName] of [
    ["Mario", "Verdi"],
    ["Sara", "Neri"],
    ["Gino", "Esposito"],
  ] as const) {
    await addGuest(w, { firstName, lastName });
  }
  await open(page, w);

  await expect(
    card(page).getByRole("button", { name: "3 in attesa, mostra solo loro" }),
  ).toBeVisible();
  for (const word of ["Sì", "No"]) {
    await expect(card(page).getByTestId(`presence-${word === "Sì" ? "yes" : "no"}`)).toHaveText(
      new RegExp(`0\\s*${word.toLowerCase()}`),
    );
    await expect(card(page).getByRole("button", { name: new RegExp(`^0 ${word.toLowerCase()}`) })).toHaveCount(0);
  }
  await expect((await summaryDetail(page)).getByText("Ancora nessun sì").first()).toBeVisible();
  await closeDetail(page);
  await expect(card(page).getByText("Non hai ancora mandato nessun link")).toBeVisible();

  await openDiet(page);
  await expect(
    page.getByTestId("diet-summary").filter({ visible: true }).getByText("Ancora nessun sì"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Mostra nell'elenco" })).toHaveCount(0);

  // the empty state leads to the queue, whose step 1 says what is missing; "Non ora" closes it
  await closeDetail(page);
  await card(page).getByRole("button", { name: "Invia i link" }).click();
  const q = queue(page);
  await expect(q.getByText("3 destinatari non hanno un link che funziona.")).toBeVisible();
  await expect(q.getByText(/^Continua con quelli pronti/)).toHaveCount(0);
  await q.getByRole("button", { name: "Non ora" }).click();
  await expect(dialog(page)).toHaveCount(0);
});

test("a new wedding: the card starts with the 2 spouses as Sì, 'No' is a zero in text, and there is no link yet (R-06 AC17)", async ({
  page,
}) => {
  const w = await start();
  await addGuest(w, { firstName: "Mario", lastName: "Verdi" });
  await open(page, w);
  await expect(
    card(page).getByRole("button", { name: `${SPOUSES} sì, mostra solo loro` }),
  ).toBeVisible();
  await expect(card(page).getByTestId("presence-no")).toHaveText(/0\s*no/);
  await expect(
    card(page).getByRole("button", { name: "1 in attesa, mostra solo loro" }),
  ).toBeVisible();
  await expect(await summaryDetail(page)).toContainText(/2 adulti\s*·\s*0 bambini\s*·\s*0 neonati\s*·\s*2 posti/);
  await closeDetail(page);
  await expect(card(page).getByText("Non hai ancora mandato nessun link")).toBeVisible();
  // the spouses are no recipient: the queue holds only Mario
  await card(page).getByRole("button", { name: "Invia i link" }).click();
  await expect(queue(page).getByText("1 destinatario non ha un link che funziona.")).toBeVisible();
});

test("a Sì with no preference says so; once a link exists the 'no link yet' line is gone (AC1, AC8)", async ({
  page,
}) => {
  const w = await start();
  const mario = await addGuest(w, { firstName: "Mario", lastName: "Verdi" });
  const link = await addRsvpLink(w, { guestId: mario }, { shared: true });
  await submitRsvp(link, [{ id: mario, status: "yes" }]);
  await open(page, w);
  // Mario and the 2 spouses
  await expect(
    card(page).getByRole("button", { name: `${1 + SPOUSES} sì, mostra solo loro` }),
  ).toBeVisible();
  await expect(await summaryDetail(page)).toContainText(/3 adulti\s*·\s*0 bambini\s*·\s*0 neonati\s*·\s*3 posti/);
  await closeDetail(page);
  await expect(card(page).getByText("Non hai ancora mandato nessun link")).toHaveCount(0);
  await openDiet(page);
  await expect(
    page
      .getByTestId("diet-summary")
      .filter({ visible: true })
      .filter({ visible: true })
      .getByText("Nessuna preferenza indicata"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Mostra nell'elenco" })).toHaveCount(0);
});

test("filters 'Risposte': presence, preferences and link, with 'Mostra N', chips and a reset (AC3)", async ({
  page,
}) => {
  const w = await start();
  const d = await seedRsvpTools(w);
  await open(page, w);

  await openFilters(page);
  const sheet = dialog(page);
  await expect(sheet.getByRole("heading", { name: "Risposte" })).toBeVisible();
  const show = (n: number) =>
    sheet.getByRole("button", { name: `Mostra ${n} ${n === 1 ? "persona" : "persone"}` });
  await expect(show(d.counts.total)).toBeVisible();

  await sheet
    .getByRole("radiogroup", { name: "Presenza" })
    .getByRole("radio", { name: "Sì" })
    .click();
  await expect(show(d.counts.yes)).toBeVisible();
  await sheet.getByRole("checkbox", { name: "Con preferenze alimentari" }).check();
  await expect(show(d.withPrefs)).toBeVisible(); // only people who come, with a diet or a note
  await expect(sheet.getByText("Solo persone che vengono.")).toBeVisible();
  await expect(page.getByTestId("filters-button").filter({ visible: true })).toContainText("(2)");

  // "No" with preferences is empty: preferences exist only with Sì
  await sheet
    .getByRole("radiogroup", { name: "Presenza" })
    .getByRole("radio", { name: "No" })
    .click();
  await expect(show(0)).toBeVisible();
  await sheet.getByRole("checkbox", { name: "Con preferenze alimentari" }).uncheck();
  await expect(show(5)).toBeVisible();

  // link: the group's link is shared; the two loose people and the 2 spouses (no link, ever) have none
  const link = sheet.getByRole("radiogroup", { name: "Link" });
  await sheet
    .getByRole("radiogroup", { name: "Presenza" })
    .getByRole("radio", { name: "Tutti" })
    .click();
  await link.getByRole("radio", { name: "Condiviso", exact: true }).click();
  await expect(show(40)).toBeVisible();
  await link.getByRole("radio", { name: "Nessun link" }).click();
  await expect(show(2 + SPOUSES)).toBeVisible();
  await sheet.getByLabel("Gruppo").selectOption({ label: "Famiglia Esempio" });
  await expect(show(0)).toBeVisible();
  await sheet.getByLabel("Gruppo").selectOption({ label: "Tutti" });

  await show(2 + SPOUSES).click();
  await expect(count(page)).toHaveText(`${2 + SPOUSES} di ${d.counts.total} persone`);
  await expect(
    page.getByRole("button", { name: "Rimuovi filtro Link: Nessun link" }),
  ).toBeVisible();
  await expect(row(page, "Libera Uno")).toBeVisible();
  await expect(row(page, "Libero Due")).toBeVisible();
  await expect(row(page, "Tito")).toBeVisible();
  await expect(row(page, "Jolanda")).toBeVisible();

  await openFilters(page);
  await dialog(page).getByRole("button", { name: "Azzera filtri" }).click();
  await expect(show(d.counts.total)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(count(page)).toHaveText(`${d.counts.total} persone`);
  await expect(page.getByTestId("filter-chips").filter({ visible: true })).toHaveCount(0);
});

test("dietary summary: closed, names under each diet, notes in full, 'Mostra nell'elenco', never remembered (AC8)", async ({
  page,
}) => {
  const w = await start();
  const d = await seedRsvpTools(w);
  await open(page, w);

  await summaryDetail(page);
  await expect(diet(page)).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("diet-summary").filter({ visible: true })).toBeHidden();
  await diet(page).click();
  const panel = page.getByTestId("diet-summary").filter({ visible: true });
  await expect(diet(page)).toHaveAttribute("aria-expanded", "true");
  // infants count (D12); the 2 spouses are in the Sì, with no preference
  await expect(panel.getByText(`4 persone su ${d.counts.yes} con preferenze`)).toBeVisible();
  for (const label of ["Vegetariano · 1", "Vegano · 1", "Senza lattosio · 1"]) {
    await expect(panel.getByRole("button", { name: label })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  }
  await expect(panel.getByText("Senza glutine · 0")).toBeVisible(); // a zero is text
  await expect(panel.getByRole("button", { name: /Senza glutine/ })).toHaveCount(0);
  await expect(panel.getByText("Allergie o altro · 2")).toBeVisible();
  // the notes are whole, with their author; the people are in the list order
  await expect(
    panel.getByText(`Prova2 Esempio2: Allergia alle noci ${RSVP_CANARY}`, { exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByText("Prova3 Esempio3: Intollerante al nichel", { exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByText("Conta anche i neonati. Le note degli invitati sono a parte."),
  ).toBeVisible();
  await expect(panel.getByText("Prova1 Esempio1", { exact: true })).toBeHidden();
  await panel.getByRole("button", { name: "Vegetariano · 1" }).click();
  await expect(panel.getByText("Prova1 Esempio1", { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "Senza lattosio · 1" }).click();
  await expect(panel.getByText("Prova25 Esempio25", { exact: true })).toBeVisible(); // the infant

  // the button filters the list and leaves the summary open
  await panel.getByRole("button", { name: "Mostra nell'elenco" }).click();
  await expect(count(page)).toHaveText(`${d.withPrefs} di ${d.counts.total} persone`);
  await expect(
    page.getByRole("button", { name: "Rimuovi filtro Con preferenze alimentari" }),
  ).toBeVisible();
  // a phone closes "Dettagli" to show the list; from 768 px the summary stays open
  if (page.viewportSize()!.width >= 768) await expect(diet(page)).toHaveAttribute("aria-expanded", "true");
  else await expect(dialog(page)).toHaveCount(0);
  await expect(
    card(page).getByRole("button", { name: `${d.counts.yes} sì, mostra solo loro` }),
  ).toBeVisible();

  // health data of other people: closed again after a reload
  await page.reload();
  await summaryDetail(page);
  await expect(diet(page)).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("diet-summary").filter({ visible: true })).toBeHidden();
});

// ------------------------------------------------------------------------------------- the queue

test("queue: copy marks and moves on, Annulla goes back, the message is per recipient; the strip survives a refresh, not a reload (AC13, D12)", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(withoutShare);
  const w = await start();
  const { recipients } = await seedQueueRecipients(w);
  await open(page, w);
  expect(await page.evaluate(() => "share" in navigator)).toBe(false);
  await openMenu(page, /^Invia i link/);
  const q = queue(page);

  await expect(left(page)).toHaveText("Ne restano 3 su 3");
  await expect(current(page)).toBeFocused();
  await expect(q.getByRole("button", { name: "Copia messaggio" })).toBeVisible();
  // no Web Share: the message goes through WhatsApp, declared by a link and not a button
  await expect(q.getByRole("button", { name: "Manda solo il messaggio" })).toHaveCount(0);
  const firstName = await current(page).innerText();
  const first = recipients.find((r) => r.name === firstName)!;
  expect(first.name).toBe("Famiglia Bianchi"); // groups come first in the list's order
  await expect(q.getByText(/^[A-Z][a-z]+, [A-Z][a-z]+ e altre 2 persone$/)).toBeVisible();
  expect(await whatsappText(page)).toMatch(DEFAULT_TEXT);
  expect((await whatsappText(page)).endsWith(first.link.path)).toBe(true);

  // the message is this recipient's: edited, it goes to WhatsApp and to the clipboard as written plus the link
  await q.getByRole("button", { name: "Modifica il messaggio" }).click();
  await q.getByLabel("Messaggio").fill("Ciao a voi! Ecco il link:");
  const written = await whatsappText(page);
  const [edited, address, ...rest] = written.split("\n");
  expect(edited).toBe("Ciao a voi! Ecco il link:");
  // the origin comes from the app's site URL (env), not from the e2e port: the URL is checked by shape
  expect(address).toMatch(/^https?:\/\/[^/\s]+\/rsvp\/[A-Za-z0-9_-]{43}$/);
  expect(address!.endsWith(first.link.path)).toBe(true);
  expect(rest).toEqual([]);
  await q.getByRole("button", { name: "Copia messaggio" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(written);
  await expect(strip(page)).toHaveText(`Appena segnato: ${first.name}`);
  await expect(left(page)).toHaveText("Ne restano 2 su 3");
  await expect(current(page)).not.toHaveText(first.name);
  await expect(current(page)).toBeFocused();
  await expect(q.getByLabel("Messaggio")).toHaveCount(0); // back to the default for the next one
  expect(await whatsappText(page)).toMatch(DEFAULT_TEXT);
  expect(await whatsappText(page)).not.toContain(first.link.path);
  expect(await whatsappText(page)).not.toContain("Ecco il link:");
  await expect.poll(() => sharedAt(first.link.linkId)).not.toBeNull();

  // Annulla: back to the one that was marked, counted again, the mark is gone
  await queueAt(page, q, await current(page).innerText());
  await q.getByRole("button", { name: `Annulla l'invio di ${first.name}` }).click();
  await expect(current(page)).toHaveText(first.name);
  await expect(current(page)).toBeFocused();
  await expect(left(page)).toHaveText("Ne restano 3 su 3");
  await expect(strip(page)).toHaveCount(0);
  await expect.poll(() => sharedAt(first.link.linkId)).toBeNull();

  // mark again: the screen refreshes behind the sheet and the strip stays (no timer)
  await queueAt(page, q, first.name);
  await q.getByRole("button", { name: "Copia messaggio" }).click();
  await expect(strip(page)).toBeVisible();
  await expect(page.getByText(/Condiviso il \d/).first()).toBeAttached(); // the refreshed list says so
  await expect(strip(page)).toHaveText(`Appena segnato: ${first.name}`);
  await expect(left(page)).toHaveText("Ne restano 2 su 3");

  // a reload forgets the strip, and the queue starts again from who is still "Da condividere"
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Invitati" })).toBeVisible();
  await openMenu(page, /^Invia i link/);
  await expect(left(page)).toHaveText("Ne restano 2 su 2");
  await expect(strip(page)).toHaveCount(0);
  await expect(current(page)).not.toHaveText(first.name);
});

test("queue: Salta moves on without a mark, WhatsApp marks, 'Ricomincia dai saltati', 'Ne resta 1 su 3', the end and the empty queue (AC13)", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await context.route("https://wa.me/**", (route) => route.fulfill({ status: 200, body: "ok" }));
  await page.addInitScript(withoutShare);
  const w = await start();
  const { recipients } = await seedQueueRecipients(w);
  const link = (name: string) => recipients.find((r) => r.name === name)!.link;
  await open(page, w);
  await openMenu(page, /^Invia i link/);
  const q = queue(page);
  await expect(left(page)).toHaveText("Ne restano 3 su 3");

  const one = await current(page).innerText();
  await q.getByRole("button", { name: "Copia messaggio" }).click();
  await expect(left(page)).toHaveText("Ne restano 2 su 3");
  const two = await current(page).innerText();
  await queueAt(page, q, two);
  await q.getByRole("button", { name: "Salta" }).click(); // no mark, the number does not change
  await expect(current(page)).not.toHaveText(two);
  await expect(left(page)).toHaveText("Ne restano 2 su 3");
  const three = await current(page).innerText();
  expect(new Set([one, two, three]).size).toBe(3);
  await expect(current(page)).toBeFocused();
  expect(await sharedAt(link(two).linkId)).toBeNull();

  await queueAt(page, q, three);
  const [popup] = await Promise.all([
    context.waitForEvent("page"),
    q.getByRole("link", { name: "Manda solo il messaggio" }).click(),
  ]);
  // what really opened: WhatsApp, with the link of this person
  await popup.waitForURL(/wa\.me/);
  expect(new URL(popup.url()).searchParams.get("text")).toContain(link(three).path);
  await popup.close();
  await expect(strip(page)).toHaveText(`Appena segnato: ${three}`);
  await expect.poll(() => sharedAt(link(three).linkId)).not.toBeNull();

  // the end of the list: only the skipped one is left
  await expect(current(page)).toHaveText("Ne resta 1 che hai saltato");
  await expect(current(page)).toBeFocused();
  await q.getByRole("button", { name: "Ricomincia dai saltati" }).click();
  await expect(current(page)).toHaveText(two);
  await expect(left(page)).toHaveText("Ne resta 1 su 3");
  await queueAt(page, q, two);
  await q.getByRole("button", { name: "Copia messaggio" }).click();
  await expect(current(page)).toHaveText("Hai mandato tutti i link");
  await expect(left(page)).toHaveCount(0);
  await q.getByRole("button", { name: "Chiudi" }).first().click(); // (the sheet's X is "Chiudi" too)
  await expect(dialog(page)).toHaveCount(0);
  await expect(altro(page)).toBeFocused(); // the focus goes back to the opener

  // all sent: the queue is empty
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Invitati" })).toBeVisible();
  await openMenu(page, /^Invia i link/);
  await expect(current(page)).toHaveText("Non c'è nulla da mandare");
  await expect(queue(page).getByText("Tutti hanno già ricevuto il loro link.")).toBeVisible();
});

test("queue with Web Share and no names of the couple: 'Condividi' sits between WhatsApp and Copia; a cancelled share marks nothing, a completed one does (AC13, FEAT-2026-026 BR4)", async ({
  page,
}) => {
  const w = await start();
  const { recipients } = await seedQueueRecipients(w);
  // without a partner's name there is no invitation: the send is the one of before, with its three buttons
  const cleared = await w.wedding.founderClient
    .from("wedding_partners")
    .update({ first_name: null, label: null })
    .eq("wedding_id", w.weddingId);
  expect(cleared.error).toBeNull();
  await open(page, w);
  await page.evaluate(() => {
    const seen = window as unknown as { __texts: string[] };
    seen.__texts = [];
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: (data: { text: string }) => {
        seen.__texts.push(data.text);
        return Promise.reject(new DOMException("cancelled", "AbortError"));
      },
    });
  });
  /** What the taps ask the server to write: here the mark leaves only after a share that went through. */
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.headers()["next-action"]) writes.push(r.postData() ?? "");
  });
  await openMenu(page, /^Invia i link/);
  const q = queue(page);
  const name = await current(page).innerText();
  await expect(q.getByRole("button", { name: "Condividi" })).toBeVisible();
  const order = await q
    .locator("a:has-text('WhatsApp'), button:has-text('Condividi'), button:has-text('Copia link')")
    .allInnerTexts();
  expect(order.map((t) => t.trim())).toEqual(["WhatsApp", "Condividi", "Copia link"]);

  // the person closes the system sheet
  const { linkId, path } = recipients.find((r) => r.name === name)!.link;
  const texts = () => page.evaluate(() => (window as unknown as { __texts: string[] }).__texts);
  await q.getByRole("button", { name: "Condividi" }).click();
  await expect.poll(async () => (await texts()).length).toBe(1);
  expect((await texts())[0]!.endsWith(path)).toBe(true);
  await expect(strip(page)).toHaveCount(0);
  await expect(current(page)).toHaveText(name);
  expect(await sharedAt(linkId)).toBeNull();

  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: () => Promise.resolve(),
    });
  });
  await q.getByRole("button", { name: "Condividi" }).click();
  await expect(strip(page)).toHaveText(`Appena segnato: ${name}`);
  await expect.poll(() => sharedAt(linkId)).not.toBeNull();
  // one write about this link in all, after the second tap; the others only read its address
  const marks = writes.filter((body) => body.includes(linkId));
  expect(marks.length, "the address and one mark, never one for the cancelled share").toBe(2);
});

test("queue step 1: 'Continua con quelli pronti' leaves the missing one out, 'Crea i link mancanti' makes its link and goes on; the menu entry sits by 'Crea link per tutti' (AC13)", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(withoutShare);
  const w = await start();
  await seedQueueRecipients(w, { missing: true });
  await open(page, w);

  await altro(page).click();
  const labels = (await dialog(page).getByRole("button").allInnerTexts()).map((t) => t.trim());
  const at = labels.findIndex((l) => l.startsWith("Crea link per tutti"));
  expect(at).toBeGreaterThanOrEqual(0);
  expect(labels[at + 1]).toMatch(/^Invia i link/);
  await dialog(page)
    .getByRole("button", { name: /^Invia i link/ })
    .click();
  const q = queue(page);
  await expect(q.getByText("1 destinatario non ha un link che funziona.")).toBeVisible();
  await expect(q.getByText("La data non è ancora decisa", { exact: false })).toBeVisible();

  await q.getByRole("button", { name: "Continua con quelli pronti (3)" }).click();
  await expect(left(page)).toHaveText("Ne restano 3 su 3");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(altro(page)).toBeFocused();

  await openMenu(page, /^Invia i link/);
  await queue(page).getByRole("button", { name: "Crea i link mancanti (1)" }).click();
  await expect(left(page)).toHaveText("Ne restano 4 su 4");
  await expect(current(page)).toBeFocused();
  const gino = (
    await db().from("guests").select("id").eq("wedding_id", w.weddingId).eq("first_name", "Gino")
  ).data![0]!;
  expect(await currentRsvpLink(w, { guestId: gino.id })).not.toBeNull();
});

// ------------------------------------------------------------------------------------- 320 px

test.describe("320 px", () => {
  test.use({ viewport: { width: 320, height: 740 } });

  test("the card, the summary and the filters fit: no sideways scroll, readable text, reachable list and 'Mostra N' (design 10-11)", async ({
    page,
  }) => {
    const w = await start();
    await seedRsvpTools(w);
    await open(page, w);

    expect(await noScroll(page)).toBeLessThanOrEqual(0);
    for (const key of ["yes", "no", "pending"]) {
      const box = (await page
        .getByTestId(`presence-${key}`)
        .filter({ visible: true })
        .filter({ visible: true })
        .boundingBox())!;
      expect(box.height, key).toBeGreaterThanOrEqual(44);
      expect(box.width, key).toBeGreaterThanOrEqual(44);
    }
    // secondary text is 14 px in the approved design, never smaller; what is typed into stays 16 px (iOS zoom)
    const sizes = await card(page).evaluate((el) =>
      [...el.querySelectorAll("span, p, button")].map((n) => parseFloat(getComputedStyle(n).fontSize)),
    );
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(14);
    const typed = await (await openSearch(page)).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(typed, "search field").toBeGreaterThanOrEqual(16);
    await page.getByRole("button", { name: "Chiudi la ricerca" }).click();
    const findings = await axeFindings(page, { include: "[data-testid=presence-card]" });
    expect(findings, describeFindings(findings)).toEqual([]);

    // the list is not buried: card + the two disclosures stay within two screens
    // a phone starts with the groups closed: the list begins with the first group card
    const first = (await page.getByTestId("guest-group").first().boundingBox())!;
    test.info().annotations.push({ type: "first row y", description: String(Math.round(first.y)) });
    expect(first.y).toBeLessThan(2 * 740);

    await openDiet(page);
    await page
      .getByTestId("diet-summary")
      .filter({ visible: true })
      .filter({ visible: true })
      .getByRole("button", { name: "Vegano · 1" })
      .click();
    expect(await noScroll(page)).toBeLessThanOrEqual(0);
    await closeDetail(page);

    await openFilters(page);
    const show = dialog(page).getByRole("button", { name: /^Mostra \d+ persone$/ });
    // design 1.2: "Mostra N" is always at the bottom and visible, without scrolling the sheet
    await expect(show).toBeInViewport();
    await dialog(page).getByRole("radiogroup", { name: "Link" }).scrollIntoViewIfNeeded();
    await expect(show).toBeInViewport();
    expect(await noScroll(page)).toBeLessThanOrEqual(0);
  });

  test("the queue fits: step 2 and its buttons without sideways scroll", async ({ page }) => {
    const w = await start();
    await seedQueueRecipients(w);
    await open(page, w);
    await openMenu(page, /^Invia i link/);
    await expect(queue(page).getByRole("button", { name: "Copia messaggio" })).toBeVisible();
    await expect(
      queue(page).getByText("Manda solo il messaggio", { exact: true }),
    ).toBeInViewport();
    await expect(queue(page).getByRole("button", { name: "Salta" })).toBeInViewport();
    expect(await noScroll(page)).toBeLessThanOrEqual(0);
    const box = (await queue(page).boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(320 + 1);
  });
});
