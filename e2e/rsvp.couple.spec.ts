/**
 * QA T17 (FEAT-2026-005 PR2, QA-35; projects `mobile` 360 px and `desktop` 1280 px): the couple's
 * write side of RSVP in Invitati, with two browser contexts where two partners meet. What the pgTAP,
 * integration and acceptance tests cannot show: the screens, the copy, the conflict dialog, the
 * toasts with "Annulla", the deadline seen by both partners, the date notice. Fake data only.
 *
 * AC map
 *  - AC4   a manual answer from the guest sheet (also with the deadline closed), origin "da voi"
 *  - AC5   two partners on the same answer: a dialog names "Il tuo partner" / "L'invitato"
 *  - AC6   preferences cleared by No / In attesa: the warning, and "Annulla" brings back answer,
 *          preferences, origin and date; saving only the surname does not touch origin or date
 *  - AC7   "Segna presenza": the consequences with real numbers, the true outcome in the toast,
 *          "Annulla" restores; "In attesa" removes and the undo recreates
 *  - AC9   the deadline "today": "stasera alle 23:59" for BOTH partners (card and link sheet),
 *          refused past date, `deadline_changed` for the partner who saw the old one, removal
 *  - AC13  the queue with closed answers (D9) and the message with "Risposte entro il ..."
 *  - AC14  the date notice: count, "Ho capito" for both partners, the same date chosen again, reset
 * Not here: the read-only member (cannot exist in e2e), the clock cases (rsvp.time.spec.ts), the public
 * page (rsvp.public.spec.ts) and the old schema (degraded.spec.ts).
 */
import type { Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { setNow } from "./support/clock";
import { expect, newSession, serviceClient, test, uniqueIp } from "./support/fixtures";
import { openGroup, openPerson } from "./support/guests";
import { queueTitle, STILL_PREVIEW, whatsappTextOf, withoutShare } from "./support/inviti";
import {
  addGuest,
  addGuestGroup,
  addRsvpLink,
  chooseDate,
  coupleAnswer,
  middayOf,
  moveDate,
  romeDate,
  seedQueueRecipients,
  seedWedding,
  setDeadlineOf,
  storedAnswers,
  storedSpouseAnswers,
  submitRsvp,
  type SeededWedding,
} from "./support/seed";

test.describe.configure({ timeout: 120_000 });
test.use(STILL_PREVIEW);

const DATE = romeDate(200);
const start = (withDate = false): Promise<SeededWedding> =>
  seedWedding({
    templateTasks: false,
    names: { a: "Tito", b: "Jolanda" },
    ...(withDate ? { scenarios: [{ kind: "fixed" as const, date_from: DATE }] } : {}),
  });
const as = async (page: Page, user: { email: string; code: string }) => {
  await loginAs(page, user, uniqueIp());
  await page.goto("/invitati");
  await expect(page.getByRole("heading", { level: 1, name: "Invitati" })).toBeVisible();
};
const dialog = (page: Page) => page.getByRole("dialog");
const alertDialog = (page: Page) => page.getByRole("alertdialog");
const altro = (page: Page) => page.getByRole("button", { name: "Altro", exact: true });
const card = (page: Page) => page.getByTestId("presence-card").filter({ visible: true });
const toasts = (page: Page) => page.getByRole("region", { name: /Notifications/ });
/** The deadline as this width writes it (the other one is in the page, hidden). */
const deadlineText = (page: Page, text: string | RegExp) =>
  card(page).getByText(text).filter({ visible: true });
const openMenu = async (page: Page, item: string | RegExp) => {
  await altro(page).click();
  await dialog(page).getByRole("button", { name: item }).click();
};
/** The answer of one person in the sheet, picked by its visible label. */
const choose = (page: Page, word: "In attesa" | "Sì" | "No") =>
  dialog(page)
    .getByRole("group", { name: "Presenza" })
    .locator("label")
    .filter({ hasText: new RegExp(`^${word}$`) })
    .click();

async function family(w: SeededWedding, names = ["Anna", "Luca"]) {
  const group = await addGuestGroup(w, "Famiglia Rossi");
  const ids: string[] = [];
  for (const name of names)
    ids.push(await addGuest(w, { firstName: name, lastName: "Rossi", groupId: group }));
  const link = await addRsvpLink(w, { groupId: group }, { shared: true });
  return { group, ids, link };
}

test("the Presenze chips: dot, number and word on one line; nothing spills out", async ({
  page,
  isMobile,
}) => {
  const w = await start();
  await addGuest(w, { firstName: "Anna", lastName: "Rossi" });
  await as(page, w.wedding.founder);
  const chips = card(page).getByTestId(/^presence-(yes|no|pending)$/);
  await expect(chips).toHaveCount(3);
  await page.evaluate(() => document.fonts.ready);
  // Large weddings: three digits in every chip (only the drawing is under test, not the counts).
  await chips.evaluateAll((all) =>
    all.forEach((chip) => {
      const pill = chip.firstElementChild!;
      const word = { "presence-yes": "sì", "presence-no": "no", "presence-pending": "in attesa" }[
        chip.getAttribute("data-testid")!
      ];
      [...pill.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).forEach((n) => n.remove());
      pill.append(`200 ${word}`);
    }),
  );
  const measure = async (width: number, textSize: string) => {
    await page.setViewportSize({ width, height: 800 });
    // Two frames: the new size is drawn before it is measured.
    await page.evaluate((size) => {
      document.documentElement.style.fontSize = size;
      return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    }, textSize);
    return chips.evaluateAll((all) =>
      all.map((chip) => {
        const pill = chip.firstElementChild!;
        const outer = chip.closest("[data-testid=presence-card]")!.getBoundingClientRect();
        const dot = pill.firstElementChild!.getBoundingClientRect();
        // The drawn text, not its element: a word can stick out of a box that is wide enough.
        const range = document.createRange();
        range.selectNodeContents(pill.lastChild!);
        const lines = [...range.getClientRects()];
        const box = pill.getBoundingClientRect();
        return {
          oneLine:
            lines.length === 1 &&
            dot.right <= lines[0]!.left &&
            Math.abs(dot.top + dot.height / 2 - (lines[0]!.top + lines[0]!.height / 2)) <= 1.5,
          inside:
            pill.scrollWidth <= pill.clientWidth &&
            lines.every((r) => r.left >= box.left && r.right <= box.right + 0.5) &&
            box.left >= outer.left &&
            box.right <= outer.right,
        };
      }),
    );
  };
  for (const width of isMobile ? [320, 360, 390] : [768, 1280]) {
    for (const size of ["100%", "150%"]) {
      for (const chip of await measure(width, size)) {
        expect(chip, `at ${width} px, text at ${size}`).toEqual({ oneLine: true, inside: true });
      }
    }
  }
});

test("a manual answer from the guest sheet: saved as 'da voi', also with the deadline closed; saving the surname alone touches nothing (AC4, AC6)", async ({
  page,
}) => {
  const w = await start();
  const { ids, link } = await family(w);
  const [anna] = ids as [string, string];
  await submitRsvp(link, [{ id: anna, status: "no" }]);
  await setDeadlineOf(w, romeDate(-1)); // closed: the couple can still write (AC4)
  await as(page, w.wedding.founder);

  await openPerson(page, "Anna Rossi");
  await expect(dialog(page).getByText(/^Ultima risposta: .+, dall'invitato$/)).toBeVisible();
  const before = (await storedAnswers(w))[0]!;
  await dialog(page).getByLabel("Cognome").fill("Rossi-Bianchi");
  await dialog(page).getByRole("button", { name: "Salva", exact: true }).click();
  await expect(toasts(page).getByText("Modifiche salvate.")).toBeVisible();
  // the surname is not the answer: origin, date and token stay as the guest left them
  expect((await storedAnswers(w))[0]).toEqual(before);

  await openPerson(page, "Anna Rossi-Bianchi");
  await choose(page, "Sì");
  await dialog(page).getByLabel("Vegano").check();
  await dialog(page).getByLabel("Allergie o altro").fill("Niente arachidi");
  await dialog(page).getByRole("button", { name: "Salva", exact: true }).click();
  await expect(toasts(page).getByText("Modifiche salvate.").last()).toBeVisible();
  await expect
    .poll(async () => (await storedAnswers(w))[0])
    .toMatchObject({
      status: "yes",
      diet: ["vegan"],
      diet_note: "Niente arachidi",
      source: "couple",
    });
  await openPerson(page, "Anna Rossi-Bianchi");
  await expect(dialog(page).getByText(/^Ultima risposta: .+, da voi$/)).toBeVisible();
});

test("two partners answer the same person: the second gets a dialog naming the first; 'Salva comunque' writes (AC5)", async ({
  page,
  browser,
}, testInfo) => {
  const w = await start();
  const { ids } = await family(w);
  const [, luca] = ids as [string, string];
  await as(page, w.wedding.founder);
  const jolanda = await newSession(browser, testInfo);
  await as(jolanda.page, w.partnerB!.user);

  for (const p of [page, jolanda.page]) await openPerson(p, "Luca Rossi");
  await choose(jolanda.page, "No");
  await dialog(jolanda.page).getByRole("button", { name: "Salva", exact: true }).click();
  await expect(toasts(jolanda.page).getByText("Modifiche salvate.")).toBeVisible();

  await choose(page, "Sì");
  await dialog(page).getByRole("button", { name: "Salva", exact: true }).click();
  const conflict = alertDialog(page);
  await expect(conflict).toContainText("Il tuo partner");
  await conflict.getByRole("button", { name: "Vedi cosa è cambiato" }).click();
  await expect(conflict).toContainText("Presenza");
  await expect(conflict.getByText("No", { exact: true })).toBeVisible(); // Jolanda's saved answer
  await expect(conflict.getByText("Sì", { exact: true })).toBeVisible(); // Tito's
  // nothing was overwritten yet
  expect((await storedAnswers(w))[0]).toMatchObject({ id: luca, status: "no" });
  await conflict.getByRole("button", { name: "Salva comunque" }).click();
  await expect.poll(async () => (await storedAnswers(w))[0]?.status).toBe("yes");
  await jolanda.context.close();
});

test("the guest answered meanwhile: the dialog says 'L'invitato' and the guest's answer is not lost until 'Salva comunque' (AC5)", async ({
  page,
}) => {
  const w = await start();
  const { ids, link } = await family(w);
  const [anna] = ids as [string, string];
  await as(page, w.wedding.founder);
  await openPerson(page, "Anna Rossi");
  await choose(page, "Sì");
  await submitRsvp(link, [{ id: anna, status: "no" }]); // the guest answers while the sheet is open
  await dialog(page).getByRole("button", { name: "Salva", exact: true }).click();
  await expect(alertDialog(page)).toContainText("L'invitato");
  await alertDialog(page).getByRole("button", { name: "Annulla" }).click();
  expect((await storedAnswers(w))[0]).toMatchObject({ status: "no", source: "guest" });
});

test("No clears the preferences with a warning; 'Annulla' brings back answer, preferences, origin and date (AC6, D7)", async ({
  page,
}) => {
  const w = await start();
  const { ids, link } = await family(w);
  const [anna] = ids as [string, string];
  await submitRsvp(link, [
    { id: anna, status: "yes", diet: ["vegetarian"], diet_note: "Senza uova" },
  ]);
  const original = (await storedAnswers(w))[0]!;
  await as(page, w.wedding.founder);

  await openPerson(page, "Anna Rossi");
  await choose(page, "No");
  await expect(
    dialog(page).getByText("Le preferenze di Anna Rossi verranno cancellate."),
  ).toBeVisible();
  await dialog(page).getByRole("button", { name: "Salva", exact: true }).click();
  const saved = toasts(page).getByText(
    "Modifiche salvate. Le preferenze di Anna Rossi sono state cancellate.",
  );
  await expect(saved).toBeVisible();
  await expect
    .poll(async () => (await storedAnswers(w))[0])
    .toMatchObject({ status: "no", diet: [] });
  await toasts(page).getByRole("button", { name: "Annulla" }).click();
  await expect(toasts(page).getByText("Risposta di Anna Rossi ripristinata.")).toBeVisible();
  const back = (await storedAnswers(w))[0]!;
  // everything of the answer is as the guest left it, origin "dall'invitato" and the original date
  expect({ ...back, updated_at: null }).toEqual({ ...original, updated_at: null });
  expect(back.source).toBe("guest");
});

test("'Segna presenza': the consequences with real numbers, the true outcome in the toast, Annulla restores, In attesa removes (AC7)", async ({
  page,
}) => {
  const w = await start();
  const { ids, link } = await family(w, ["Anna", "Luca", "Marta", "Nico", "Olga", "Piero", "Rita"]);
  const [anna, luca, marta, nico, olga] = ids as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  await submitRsvp(link, [
    { id: anna, status: "yes", diet: ["vegan"] }, // the guest's, with a preference
    { id: luca, status: "no" }, // already No
    { id: marta, status: "yes" },
  ]);
  await coupleAnswer(w, nico, "yes", { diet: ["gluten_free"] }); // the couple's own
  void olga; // olga, Piero and Rita: no answer
  await as(page, w.wedding.founder);
  const before = await storedAnswers(w);
  expect(before).toHaveLength(4);

  await openMenu(page, "Seleziona");
  // the list holds the 7 people plus the 2 spouses; "tutti" selects all 9, the action skips the spouses
  await page.getByRole("button", { name: "Seleziona tutti i 9", exact: true }).click();
  const bar = page.getByTestId("selection-bar");
  await expect(bar).toContainText("9 selezionati");
  await expect(bar.getByRole("button", { name: "Segna presenza" })).toBeVisible();
  await expect(bar.getByRole("button", { name: "Assegna…" })).toBeVisible();
  await bar.getByRole("button", { name: "Segna presenza" }).click();

  const mark = alertDialog(page);
  await expect(mark.getByRole("heading", { name: "Segna presenza di 7 persone" })).toBeVisible();
  await expect(mark.getByText("Scegli cosa segnare.")).toBeVisible();
  await expect(mark.getByRole("button", { name: "Segna", exact: true })).toBeDisabled();
  await mark.getByRole("radio", { name: "No" }).click();
  await expect(mark.getByText("Segno No per 6 persone.")).toBeVisible(); // one is already No
  await expect(mark.getByText("3 avevano già risposto, 2 dall'invitato.")).toBeVisible();
  await expect(mark.getByText("2 preferenze verranno cancellate.")).toBeVisible();
  await expect(mark.getByText("1 ha già detto No: resta come è.")).toBeVisible();
  await expect(mark.getByText("2 sposi saltati.")).toBeVisible();
  await mark.getByRole("button", { name: "Segna No" }).click();
  await expect(alertDialog(page)).toHaveCount(0);
  // (the dialog said "2 sposi saltati"; the spouses never reach the server, so the outcome has none)
  const done = toasts(page).getByText("6 persone segnate No. 1 era già No, non toccata.");
  await expect(done).toBeVisible();
  await expect
    .poll(async () => (await storedAnswers(w)).filter((r) => r.status === "no").length)
    .toBe(7);
  expect((await storedAnswers(w)).every((r) => r.diet.length === 0 && r.diet_note === null)).toBe(
    true,
  );

  // Annulla: every answer as it was, origin and date included (the one already No was not touched)
  await toasts(page).getByRole("button", { name: "Annulla" }).click();
  await expect(toasts(page).getByText("Ripristinate 6 persone.")).toBeVisible();
  const strip = (rows: Awaited<ReturnType<typeof storedAnswers>>) =>
    rows.map(({ updated_at: _u, ...rest }) => rest);
  await expect.poll(async () => strip(await storedAnswers(w))).toEqual(strip(before));

  // "In attesa" removes the answers; the undo recreates them
  await openMenu(page, "Seleziona");
  await page.getByRole("button", { name: "Seleziona tutti i 9", exact: true }).click();
  await bar.getByRole("button", { name: "Segna presenza" }).click();
  await alertDialog(page).getByRole("radio", { name: "In attesa" }).click();
  await expect(alertDialog(page).getByText("Tolgo la risposta a 4 persone.")).toBeVisible();
  await alertDialog(page).getByRole("button", { name: "Segna in attesa" }).click();
  await expect(toasts(page).getByText(/^Tolta la risposta a 4 persone\./)).toBeVisible();
  await expect.poll(async () => (await storedAnswers(w)).length).toBe(0);
  await toasts(page).getByRole("button", { name: "Annulla" }).click();
  await expect.poll(async () => strip(await storedAnswers(w))).toEqual(strip(before));
  // the spouses were skipped by every step: their answers are still the 2 starting "yes"
  expect((await storedSpouseAnswers(w)).map((r) => [r.status, r.source])).toEqual([
    ["yes", "couple"],
    ["yes", "couple"],
  ]);
});

test("the deadline 'today': both partners read 'stasera alle 23:59' in the card and in the link sheet; a past date is refused; a stale sheet is told; it can be removed (AC9)", async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  const w = await start();
  await family(w);
  // "today" is a day of the e2e clock, pinned at midday: the run cannot cross Rome midnight (REV-86)
  const TODAY = romeDate(0);
  const day = (n: number) => romeDate(n, new Date(middayOf(TODAY)));
  await setNow(page.context(), baseURL!, middayOf(TODAY));
  await as(page, w.wedding.founder);
  const jolanda = await newSession(browser, testInfo);
  await setNow(jolanda.context, baseURL!, middayOf(TODAY));
  await as(jolanda.page, w.partnerB!.user);
  await expect(deadlineText(page, /Nessuna scadenza/)).toBeVisible();

  // Jolanda opens the sheet on the old state (no deadline) and keeps it open
  await openMenu(jolanda.page, "Scadenza delle risposte");
  const stale = dialog(jolanda.page);
  await expect(stale.getByRole("heading", { name: "Scadenza delle risposte" })).toBeVisible();

  // Tito sets TODAY: the only extra line is "stasera alle 23:59", no confirmation
  await openMenu(page, "Scadenza delle risposte");
  const sheet = dialog(page);
  await sheet.getByLabel("Rispondono entro il", { exact: true }).fill(TODAY);
  await expect(sheet.getByText("Le risposte si chiudono stasera alle 23:59.")).toBeVisible();
  await sheet.getByRole("button", { name: "Salva", exact: true }).click();
  await expect(toasts(page).getByText("Scadenza salvata.")).toBeVisible();
  await expect(deadlineText(page, "Le risposte si chiudono stasera alle 23:59")).toBeVisible();

  // Jolanda's sheet was opened before: her save is refused with the new date, nothing is overwritten
  await stale.getByLabel("Rispondono entro il", { exact: true }).fill(day(3));
  await stale.getByRole("button", { name: "Salva", exact: true }).click();
  await expect(
    stale.getByText(/^Il tuo partner ha appena cambiato la scadenza: ora è (?:il |l')/),
  ).toBeVisible();
  await expect(
    deadlineText(jolanda.page, "Le risposte si chiudono stasera alle 23:59"),
  ).toBeVisible();
  await jolanda.page.keyboard.press("Escape");

  // the link sheet says it too, to both
  for (const p of [page, jolanda.page]) {
    await p.reload();
    await expect(deadlineText(p, "Le risposte si chiudono stasera alle 23:59")).toBeVisible();
    await openGroup(p, "Famiglia Rossi");
    // the invitation is the group's first button: the link sheet is in its "Azioni"
    await p.getByRole("button", { name: "Azioni del gruppo Famiglia Rossi" }).click();
    await dialog(p).getByRole("button", { name: "Invia il link di Famiglia Rossi" }).click();
    await expect(dialog(p).getByText("Le risposte si chiudono stasera alle 23:59.")).toBeVisible();
    await p.keyboard.press("Escape");
  }

  // a past date is refused with the fixed text, and nothing is saved
  await openMenu(page, "Scadenza delle risposte");
  await dialog(page).getByLabel("Rispondono entro il", { exact: true }).fill(day(-1));
  await dialog(page).getByRole("button", { name: "Salva", exact: true }).click();
  await expect(
    dialog(page).getByText("Questa data è già passata. Scegline una da oggi in poi."),
  ).toBeVisible();
  const kept = await serviceClient()
    .from("rsvp_settings")
    .select("responses_until")
    .eq("wedding_id", w.weddingId)
    .single();
  expect(kept.data?.responses_until).toBe(TODAY);

  // removing it
  await dialog(page).getByRole("button", { name: "Togli la scadenza" }).click();
  await expect(toasts(page).getByText("Scadenza tolta.")).toBeVisible();
  await expect(deadlineText(page, /Nessuna scadenza/)).toBeVisible();
  await jolanda.context.close();
});

test("the queue with closed answers says so (D9) and the message carries 'Risposte entro il ...' only while open (AC13, AC10)", async ({
  page,
}) => {
  await page.addInitScript(withoutShare); // then the message leaves through WhatsApp, where it can be read
  const w = await start();
  const { recipients } = await seedQueueRecipients(w);
  const first = await setDeadlineOf(w, romeDate(10));
  await as(page, w.wedding.founder);
  await openMenu(page, /^Invia i link/);
  const queue = page.getByRole("dialog", { name: "Invia i link" });
  await expect(queueTitle(queue)).toBeVisible();
  await expect(queue.getByRole("link", { name: "Manda solo il messaggio" })).toBeVisible();
  const text = await whatsappTextOf(queue);
  // the couple's text, then the link on its own line, then the deadline: once, and last (FEAT-2026-026, BR6)
  expect(text).toMatch(
    /^Ciao [^\n]+\nhttps?:\/\/[^/\s]+\/rsvp\/[A-Za-z0-9_-]{43}\nRisposte entro (il |l')\d{1,2} [a-z]+\.$/,
  );
  expect(text.match(/ entro /g)).toHaveLength(1);
  // still open: the only notes are the warnings on what the invitation lacks (here the place), never "closed"
  await expect(
    queue.getByRole("note").filter({ hasText: "Il luogo non è ancora scelto" }),
  ).toBeVisible();
  await expect(queue.getByRole("note").filter({ hasText: "Le risposte sono chiuse" })).toHaveCount(
    0,
  );
  await page.keyboard.press("Escape");

  await setDeadlineOf(w, romeDate(-1), first.version); // closed
  await page.reload();
  await openMenu(page, /^Invia i link/);
  const closed = page.getByRole("dialog", { name: "Invia i link" });
  await expect(
    closed.getByRole("note").filter({
      hasText: "Le risposte sono chiuse: chi apre il link vede solo le risposte.",
    }),
  ).toBeVisible();
  // the queue still works: copy and WhatsApp are there and the message no longer asks to answer by a date
  await expect(closed.getByRole("button", { name: "Copia messaggio" })).toBeEnabled();
  const closedText = await whatsappTextOf(closed);
  expect(closedText).toMatch(/^Ciao [^\n]+\nhttps?:\/\/[^/\s]+\/rsvp\/[A-Za-z0-9_-]{43}$/);
  expect(closedText).not.toContain(" entro ");
  expect(recipients).toHaveLength(3);
});

test("the date notice: shown to both partners, 'Ho capito' hides it for both, the same date chosen again brings it back, a newer answer resets it (AC14, BR9)", async ({
  page,
  browser,
}, testInfo) => {
  const w = await start(true);
  const { ids, link } = await family(w, ["Anna", "Luca", "Marta"]);
  const [anna, luca] = ids as [string, string, string];
  // they answered BEFORE the date was chosen: the date is chosen only now
  await submitRsvp(link, [
    { id: anna, status: "yes" },
    { id: luca, status: "no" },
  ]);
  await chooseDate(w);
  await as(page, w.wedding.founder);
  const jolanda = await newSession(browser, testInfo);
  await as(jolanda.page, w.partnerB!.user);

  const notice = (p: Page) => p.getByTestId("date-notice").filter({ visible: true });
  const text =
    "2 persone hanno risposto prima che la data fosse scelta: forse non la conoscevano, rimanda il link se serve.";
  await expect(notice(page)).toContainText(text);
  await expect(notice(jolanda.page)).toContainText(text);

  await notice(page).getByRole("button", { name: "Ho capito" }).click();
  await expect(notice(page)).toHaveCount(0);
  await expect(page.getByText("Avviso nascosto")).toBeAttached();
  await expect(card(page).getByRole("heading", { name: "Presenze" })).toBeFocused();
  await jolanda.page.reload();
  await expect(card(jolanda.page)).toBeVisible();
  await expect(notice(jolanda.page)).toHaveCount(0); // hidden for both: one row per wedding

  // choosing the SAME date again is a new decision moment: the notice is back
  await moveDate(w, DATE);
  await jolanda.page.reload();
  await expect(notice(jolanda.page)).toContainText(text);

  // a guest answers again after the date: that person no longer counts
  await submitRsvp(link, [{ id: anna, status: "no" }]);
  await jolanda.page.reload();
  await expect(notice(jolanda.page)).toContainText(
    "1 persona ha risposto prima che la data fosse scelta: forse non la conosceva, rimanda il link se serve.",
  );
  await submitRsvp(link, [{ id: luca, status: "yes" }]);
  await jolanda.page.reload();
  await expect(card(jolanda.page)).toBeVisible();
  await expect(notice(jolanda.page)).toHaveCount(0); // zero: it goes away by itself
  await jolanda.context.close();
});
