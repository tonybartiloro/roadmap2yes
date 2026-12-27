/**
 * QA T11 (FEAT-2026-004, project `time`, serial): the expiry of the RSVP links against a moved clock
 * (cookie `r2y-test-now`, honoured only with E2E_CLOCK=1 and never on Vercel). The link works until
 * the end of the Europe/Rome day of "chosen date + 1 year" and not after (BR7); moving the date
 * wakes the links up again (BR4).
 *
 * AC map
 *  - AC12  expired = the neutral 404 (and, on a submit, the neutral view); the sheet says "Scade il"
 *          then "Scaduto il ... Se sposti la data, i link tornano a funzionare da soli." with no
 *          creation or rotation; "Crea link per tutti" is off with its reason; a moved date revives
 *  - AC6   an expired link looks like any dead link
 */
import type { Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { setNow } from "./support/clock";
import { expect, test, uniqueIp } from "./support/fixtures";
import { personInvite } from "./support/guests";
import {
  addGuest,
  addGuestGroup,
  addRsvpLink,
  chooseDate,
  moveDate,
  seedWedding,
  setDeadlineOf,
  storedAnswers,
  type SeededWedding,
} from "./support/seed";

test.describe.configure({ mode: "serial", timeout: 90_000 });

// A dead link counts against the caller's address and `next start` gives every local request the
// same one unless `x-forwarded-for` says otherwise (BR9): each test gets its own fake address.
test.beforeEach(async ({ context, ip }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
});

/**
 * Date 3 Sep 2027: answers close after date + 30 (3 Oct 2027), the link dies after date + 1 year (3 Sep 2028).
 * Rome is on CEST (UTC+2) on both days.
 */
const DATE = "2027-09-03";
const LATER = "2027-12-01";
const LAST_ANSWER_EVENING = "2027-10-03T21:30:00Z"; // 23:30 in Rome on 3 October: still takes answers
const LAST_DAY_EVENING = "2028-09-03T21:30:00Z"; // 23:30 in Rome on 3 September 2028: still opens
const NEXT_DAY_AFTER_MIDNIGHT = "2028-09-03T22:30:00Z"; // 00:30 in Rome on 4 September 2028: expired

const seed = (): Promise<SeededWedding> =>
  seedWedding({
    templateTasks: false,
    names: { a: "Tito", b: "Jolanda" },
    scenarios: [
      { kind: "fixed", date_from: DATE, label: "Settembre" },
      { kind: "fixed", date_from: LATER, label: "Dicembre" },
    ],
  });
const send = (page: Page) => page.getByRole("button", { name: /^Invia (le risposte|la risposta)$/ });

test("the link works until the end of the Rome day of date + 1 year and is neutral after; a moved date revives it (AC6, AC12)", async ({
  page,
  context,
  baseURL,
}) => {
  const w = await seed();
  const sara = await addGuest(w, { firstName: "Sara", lastName: "Bianchi" });
  // the link first, the date after: with the date taken, the DB clock (real today) would refuse to
  // create a link once 2027-10-03 has passed (REV-41); the injected clock does the rest
  const link = await addRsvpLink(w, { guestId: sara });
  await chooseDate(w, DATE);

  await setNow(context, baseURL!, LAST_ANSWER_EVENING);
  const open = await page.goto(link.path);
  expect(open?.status()).toBe(200);
  await expect(page.getByTestId(`rsvp-person-${sara}`)).toBeVisible();
  await expect(page.getByText(/3 settembre 2027/)).toBeVisible();

  // the link dies while the form is still open: the submit gets the neutral view
  await expect(page.getByText("Solo se vieni")).toHaveCount(0);
  await page.getByTestId(`rsvp-person-${sara}`).getByText("Sì, ci sono").click();
  await setNow(context, baseURL!, NEXT_DAY_AFTER_MIDNIGHT);
  await send(page).click();
  await expect(page.getByTestId("rsvp-unavailable")).toContainText("Questo link non funziona più");

  // the last day of the year it still opens, read only
  await setNow(context, baseURL!, LAST_DAY_EVENING);
  expect((await page.goto(link.path))?.status()).toBe(200);
  await expect(page.getByTestId("rsvp-closed-banner").filter({ visible: true })).toBeVisible();
  await expect(send(page)).toHaveCount(0);

  // opening it after: the same neutral 404 as any dead link
  await setNow(context, baseURL!, NEXT_DAY_AFTER_MIDNIGHT);
  const expired = await page.goto(link.path);
  expect(expired?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Questo link non funziona più");

  // the couple moves the date: the same link works again, with no new link and nothing resent
  await moveDate(w, LATER);
  const revived = await page.goto(link.path);
  expect(revived?.status()).toBe(200);
  // past the new date + 30: the same person, read only
  await expect(page.getByTestId("rsvp-summary").filter({ visible: true })).toContainText("Sara Bianchi");
  await expect(page.getByText(/1 dicembre 2027/).first()).toBeVisible();
});

test("couple side: 'Scade il', then 'Scaduto il' with no creation or rotation; moving the date revives the state (AC12)", async ({
  page,
  context,
  baseURL,
}) => {
  const w = await seed();
  const sara = await addGuest(w, { firstName: "Sara", lastName: "Bianchi" });
  await addGuest(w, { firstName: "Mario", lastName: "Verdi" }); // no link yet
  const link = await addRsvpLink(w, { guestId: sara }); // before the date: see the first test
  await chooseDate(w, DATE);
  await loginAs(page, w.wedding.founder, uniqueIp());

  await setNow(context, baseURL!, "2028-09-03T10:00:00Z");
  await page.goto("/invitati");
  // a person on their own: the invitation and its state are in their column (their sheet on a phone)
  const openSaraLink = async () =>
    (await personInvite(page, "Sara Bianchi")).getByRole("button", { name: "Invia il link di Sara Bianchi" }).click();
  await openSaraLink();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText(/Da condividere\. Scade il 3 settembre 2028\./)).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Nuovo link" })).toBeVisible();
  await page.keyboard.press("Escape");

  await setNow(context, baseURL!, "2028-09-04T10:00:00Z");
  await page.goto("/invitati");
  const expired = await personInvite(page, "Sara Bianchi");
  await expect(expired).toContainText(/scaduto il 3 settembre 2028/i);
  await expired.getByRole("button", { name: "Invia il link di Sara Bianchi" }).click();
  await expect(
    sheet.getByText(
      "Scaduto il 3 settembre 2028. Se sposti la data, i link tornano a funzionare da soli.",
    ),
  ).toBeVisible();
  for (const name of [
    "Crea link",
    "Crea un nuovo link",
    "Nuovo link",
    "Revoca link",
    "Copia link",
  ]) {
    await expect(sheet.getByRole("button", { name, exact: true })).toHaveCount(0);
  }
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await expect(sheet.getByRole("button", { name: /^Crea link per tutti/ })).toBeDisabled();
  // two entries say it now: "Crea link per tutti" and "Invia i link" (R-07)
  await expect(
    sheet.getByText("I link sono scaduti: sposta la data per riattivarli."),
  ).toHaveCount(2);
  await expect(sheet.getByRole("button", { name: /^Invia i link/ })).toBeDisabled();
  await page.keyboard.press("Escape");

  // the date moves: the list says the link works again (still "Da condividere"), the link opens
  await moveDate(w, LATER);
  await page.goto("/invitati");
  const invite = await personInvite(page, "Sara Bianchi");
  await expect(invite).toContainText(/da condividere/i);
  await expect(invite).not.toContainText(/scaduto/i);
  expect((await page.request.get(link.path)).status()).toBe(200);
});

/**
 * FEAT-2026-005 T17 (QA-33): the deadline against the moved clock. The last open day ends at the end
 * of its Europe/Rome day: 23:30 on the day still works, 00:30 after is closed, in summer (UTC+2) and
 * in winter (UTC+1). The cookie is set BEFORE the page opens and again between "open" and "send".
 */
const CASES = [
  { name: "summer", day: "2027-06-12", before: "2027-06-12T21:30:00Z", after: "2027-06-12T22:30:00Z", set: "2027-06-01T10:00:00Z", words: "12 giugno" },
  { name: "winter", day: "2027-12-10", before: "2027-12-10T22:30:00Z", after: "2027-12-10T23:30:00Z", set: "2027-12-01T10:00:00Z", words: "10 dicembre" },
] as const;

for (const c of CASES) {
  test(`public page (${c.name}): 23:30 of the last day still takes the answer, 00:30 refuses it with the banner and writes nothing (AC10, AC11)`, async ({
    page,
    context,
    baseURL,
  }) => {
    const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
    const sara = await addGuest(w, { firstName: "Sara", lastName: "Bianchi" });
    const mario = await addGuest(w, { firstName: "Mario", lastName: "Verdi" });
    const link = await addRsvpLink(w, { guestId: sara });
    const other = await addRsvpLink(w, { guestId: mario });
    await setDeadlineOf(w, c.day, null, c.set);

    // 23:30: open, "Rispondi entro il ...", and an answer is taken
    await setNow(context, baseURL!, c.before);
    const open = await page.goto(link.path);
    expect(open?.status()).toBe(200);
    await expect(
      page.locator("p").filter({ has: page.getByTestId("rsvp-deadline") }).filter({ visible: true }),
    ).toHaveText(`Dicci se ci sei, entro il ${c.words}.`);
    await expect(page.getByText("Solo se vieni")).toHaveCount(0);
    await page.getByTestId(`rsvp-person-${sara}`).getByText("Sì, ci sono").click();
    await send(page).click();
    await expect(
      page.getByRole("heading", { name: "Grazie! Abbiamo ricevuto le risposte" }),
    ).toBeVisible();
    expect((await storedAnswers(w)).map((r) => r.status)).toEqual(["yes"]);

    // Mario's form is open at 23:30 and midnight passes before he sends it
    const guest = await context.newPage();
    await guest.goto(other.path);
    await expect(guest.getByText("Solo se vieni")).toHaveCount(0);
    await guest.getByTestId(`rsvp-person-${mario}`).getByText("Sì, ci sono").click();
    await setNow(context, baseURL!, c.after);
    await send(guest).click();
    const banner = guest.getByRole("alert").filter({ hasText: "Quello che hai appena scelto non è stato salvato" });
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(
      `Le risposte si sono chiuse il ${c.words}. Quello che hai appena scelto non è stato salvato. Per cambiare qualcosa scrivi a chi ti ha invitato.`,
    );
    await expect(banner).toBeFocused();
    // the banner comes before the title, and the page is read-only
    const order = await guest.evaluate(() => {
      const b = document.querySelector('[data-testid="rsvp-closed-banner"]');
      const h = document.querySelector("h1");
      return !!b && !!h && !!(b.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    expect(order).toBe(true);
    await expect(guest.getByRole("button", { name: /^Invia (le risposte|la risposta)$/ })).toHaveCount(0);
    expect((await storedAnswers(w)).map((r) => r.id)).toEqual([sara]); // nothing of Mario's

    // opened now (00:30): closed, the saved answer read-only, "Nessuna risposta" for who has none
    await page.goto(link.path);
    await expect(page.getByTestId("rsvp-closed-banner").filter({ visible: true })).toContainText(
      `Le risposte si sono chiuse il ${c.words}.`,
    );
    await expect(page.getByRole("button", { name: /^Invia (le risposte|la risposta)$/ })).toHaveCount(0);
    await expect(page.getByTestId("rsvp-summary").filter({ visible: true })).toContainText("Ci sono");
    await guest.goto(other.path);
    await expect(guest.getByTestId("rsvp-summary").filter({ visible: true })).toContainText("Nessuna risposta");
  });
}

test("couple side: 'stasera alle 23:59' at 23:30, 'Risposte chiuse il 12 giu' at 00:30; today is accepted at 23:30 and a past day is refused at 00:30 (AC9)", async ({
  page,
  context,
  baseURL,
}) => {
  const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  const group = await addGuestGroup(w, "Famiglia Rossi");
  await addGuest(w, { firstName: "Anna", lastName: "Rossi", groupId: group });
  await addRsvpLink(w, { groupId: group }, { shared: true });
  await loginAs(page, w.wedding.founder, uniqueIp());
  const card = page.getByTestId("presence-card").filter({ visible: true });

  // 23:30 of the 12th (Rome): "today" is accepted
  await setNow(context, baseURL!, "2027-06-12T21:30:00Z");
  await page.goto("/invitati");
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Scadenza delle risposte" }).click();
  await page.getByLabel("Rispondono entro il", { exact: true }).fill("2027-06-12");
  await expect(page.getByText("Le risposte si chiudono stasera alle 23:59.")).toBeVisible();
  await page.getByRole("button", { name: "Salva", exact: true }).click();
  await expect(card.getByText("Le risposte si chiudono stasera alle 23:59").filter({ visible: true })).toBeVisible();

  // 00:30 of the 13th: the same deadline reads as closed
  await setNow(context, baseURL!, "2027-06-12T22:30:00Z");
  await page.goto("/invitati");
  await expect(card.getByText("Risposte chiuse il 12 giu").filter({ visible: true })).toBeVisible();

  // and the 12th cannot be chosen any more: the field refuses it with the fixed text
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Scadenza delle risposte" }).click();
  await page.getByRole("button", { name: "Togli la scadenza" }).click();
  await expect(card.getByText(/Nessuna scadenza/).filter({ visible: true })).toBeVisible();
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Scadenza delle risposte" }).click();
  await page.getByLabel("Rispondono entro il", { exact: true }).fill("2027-06-12");
  await page.getByRole("button", { name: "Salva", exact: true }).click();
  await expect(
    page.getByText("Questa data è già passata. Scegline una da oggi in poi."),
  ).toBeVisible();
});
