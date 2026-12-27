/**
 * QA T17d (project `webkit-smoke`: Playwright WebKit, iPhone 13, 390 px; "Playwright WebKit", not
 * Safari): a short smoke of the three flows that decide whether the app is usable on an iPhone.
 *
 * AC map
 *  - AC12/AC54 login, then the first onboarding steps (password field, radio cards, date input)
 *  - AC30      the Percorso at 390 px: phases, filters sheet, a task sheet
 *  - NFR       no horizontal scroll, the bottom navigation stays inside the viewport and does not
 *              cover the last content (safe-area padding), `100dvh`-based shell
 * Real Safari / iOS stays a manual check (reviews/qa-a11y-checklist.md).
 */
import { FORM_COPY, PREVIEW_COPY } from "@/features/email-texts/copy";
import { loginAs } from "./support/auth";
import { setNow } from "./support/clock";
import { expect, newFounder, serviceClient, test, uniqueIp } from "./support/fixtures";
import { openPerson, personInvite, summaryDetail } from "./support/guests";
import { beforeHydration } from "./support/hydration";
import { openQueue, phone, queueAt } from "./support/chat";
import { noSidewaysScroll, openAsGuest, queueTitle, whatsappTextOf } from "./support/inviti";
import { ADDRESS, seedPage, STORY, writeParts } from "./support/pagina";
import {
  addGiftItem,
  addGuest,
  addGuestGroup,
  addLocation,
  addRsvpLink,
  giftReservationsOf,
  setGiftsVisible,
  chooseLocationOption,
  setEstimateNumber,
  addTask,
  deadlineVersionOf,
  middayOf,
  romeDate,
  seedCoupleTools,
  setDeadlineOf,
  seedQueueRecipients,
  seedRsvpTools,
  seedWedding,
} from "./support/seed";

test.describe.configure({ timeout: 90_000 });

test("login and the first onboarding steps", async ({ page }) => {
  const founder = await newFounder();
  expect(await loginAs(page, founder, uniqueIp())).toBe("/onboarding");
  await expect(page.getByTestId("onboarding-progress-text")).toHaveText("Passo 1 di 8");
  await page.locator("#you-first-name").fill("Tito");
  await page.getByTestId("step-continue").click();
  await expect(page.getByTestId("onboarding-progress-text")).toHaveText("Passo 2 di 8");
  // the partner step: radio cards, the code field with show/hide and "Genera"
  await page.getByTestId("partner-mode-code").click();
  await page.getByRole("button", { name: "Genera" }).click();
  expect((await page.locator("#partner-code").inputValue()).length).toBeGreaterThanOrEqual(10);
  await page.getByTestId("step-skip").click();
  await expect(page.getByTestId("onboarding-progress-text")).toHaveText("Passo 3 di 8");
  await page.getByTestId("choice-civile").click();
  await page.getByTestId("step-continue").click();
  // step 4: the native date input with the prefilled 3 Sep 2027
  await expect(page.locator("input[type=date]").first()).toHaveValue("2027-09-03");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test("the Percorso at 390 px: phases, filters and a task sheet", async ({ page }) => {
  const w = await seedWedding({ templateTasks: false });
  await addTask(w, { title: "Prenotare il fotografo", due: romeDate(10) });
  await addTask(w, { title: "Scegliere le fedi", due: romeDate(-5) });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/percorso");
  await expect(page.getByTestId("group-adesso")).toBeVisible();
  await expect(page.getByTestId("group-da-recuperare")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);

  // the bottom navigation is inside the viewport and visible
  const nav = page.getByRole("navigation", { name: "Principale" });
  await expect(nav).toBeVisible();
  const box = (await nav.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);

  await page.getByTestId("filters-button").filter({ visible: true }).click();
  await expect(page.getByTestId("filters-panel")).toBeVisible();
  await page.keyboard.press("Escape");
  await page
    .getByTestId("task-row")
    .filter({ hasText: "Prenotare il fotografo" })
    .getByTestId("task-title")
    .click();
  await expect(page.getByTestId("task-sheet")).toBeVisible();
  await expect(page.getByTestId("task-sheet")).toContainText("Prenotare il fotografo");
});

/**
 * FEAT-2026-004 T11 (AC1, AC2): the two RSVP flows that decide whether the guest page and the link
 * sheet work on an iPhone's engine. The clipboard is NOT exercised here: it is proved on a real
 * device (WebKit in Playwright does not grant it), as the plan says.
 */
test("RSVP: the public page opens and a guest sends the answers", async ({ page }) => {
  const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  const group = await addGuestGroup(w, "Famiglia Rossi");
  const anna = await addGuest(w, { firstName: "Anna", lastName: "Rossi", groupId: group });
  const marta = await addGuest(w, {
    firstName: "Marta",
    lastName: "Rossi",
    category: "child",
    groupId: group,
  });
  const link = await addRsvpLink(w, { groupId: group });
  await page.goto(link.path);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tito & Jolanda");
  await expect(page.getByText("Solo se vieni")).toHaveCount(0); // hydrated
  await page.getByRole("button", { name: "Vengono tutti" }).click();
  await page.getByTestId(`rsvp-person-${anna}`).getByLabel("Vegetariano").check();
  await page.getByRole("button", { name: /^Invia (le risposte|la risposta)$/ }).click();
  await expect(
    page.getByRole("heading", { name: "Grazie! Abbiamo ricevuto le risposte" }),
  ).toBeVisible();
  await expect(page.getByTestId("rsvp-summary").filter({ visible: true })).toContainText(
    "Anna Rossi: Ci sono, Vegetariano",
  );
  await expect(page.getByTestId("rsvp-summary").filter({ visible: true })).toContainText(
    "Marta Rossi: Ci sono",
  );
  const saved = await serviceClient()
    .from("rsvp_responses")
    .select("id, status")
    .eq("wedding_id", w.weddingId);
  // the form saves the 2 guests; the 2 spouses' starting "yes" are there too (R-06)
  const spouseIds = (
    (
      await serviceClient()
        .from("guests")
        .select("id")
        .eq("wedding_id", w.weddingId)
        .not("spouse", "is", null)
    ).data ?? []
  ).map((g) => g.id);
  expect(spouseIds).toHaveLength(2);
  expect(
    saved.data
      ?.map((r) => r.id)
      .filter((id) => !spouseIds.includes(id))
      .sort(),
  ).toEqual([anna, marta].sort());
  expect(saved.data?.filter((r) => spouseIds.includes(r.id)).map((r) => r.status)).toEqual([
    "yes",
    "yes",
  ]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

/**
 * FEAT-2026-016 T8b (AC3, AC14), WebKit: the guests' gift list on the short path. Two tests, one link each:
 * with JavaScript (the choice stays on the page, status line, focus on the row) and without (the item's
 * own form posts and the 303 brings the page back to the row, the case of the in-app browsers).
 */
async function giftWorld() {
  const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  const group = await addGuestGroup(w, "Famiglia Verdi");
  await addGuest(w, { firstName: "Mario", lastName: "Verdi", groupId: group });
  const link = await addRsvpLink(w, { groupId: group });
  await setGiftsVisible(w, true);
  const id = await addGiftItem(w, { name: "Frullatore finto", amountCents: 12_000 });
  return { w, link, id };
}

test("RSVP gift list: with JavaScript a guest chooses a gift, the row says so and keeps the focus, no sideways scroll", async ({
  page,
}) => {
  const { w, link } = await giftWorld();
  await page.goto(link.path);
  const section = page.getByTestId("gift-section");
  await expect(section).toHaveAttribute("data-hydrated", "true");
  await section.getByRole("button", { name: "Lo regalo io: Frullatore finto" }).click();
  await expect(page.getByTestId("gift-status")).toContainText("Fatto: lo regali tu.");
  await expect(
    section.getByRole("button", { name: "Non lo regalo più: Frullatore finto" }),
  ).toBeVisible();
  await expect(section.locator("li[id^='voce-']").first()).toBeFocused();
  expect((await giftReservationsOf(w)).length).toBe(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test("RSVP gift list: without JavaScript the form posts, the 303 comes back to the row with the outcome", async ({
  browser,
  baseURL,
}) => {
  const { w, link, id } = await giftWorld();
  const context = await browser.newContext({
    baseURL: baseURL!,
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
    locale: "it-IT",
    timezoneId: "Europe/Rome",
  });
  try {
    const page = await context.newPage();
    await page.goto(link.path);
    await page.getByRole("button", { name: "Lo regalo io: Frullatore finto" }).click();
    await page.waitForURL(/esito=preso/);
    expect(new URL(page.url()).hash).toBe(`#voce-${id}`);
    await expect(page.getByTestId("gift-status")).toContainText("Fatto: lo regali tu.");
    expect((await giftReservationsOf(w)).length).toBe(1);
    await page.reload(); // the permalink: a reload never re-sends the POST
    await expect(page.getByTestId("gift-status")).toContainText("Fatto: lo regali tu.");
    expect((await giftReservationsOf(w)).length).toBe(1);
  } finally {
    await context.close();
  }
});

test("RSVP: the link sheet of Invitati opens and loads the link without errors", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  const mario = await addGuest(w, { firstName: "Mario", lastName: "Verdi" });
  const made = await addRsvpLink(w, { guestId: mario });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await expect(page.getByRole("heading", { level: 1, name: "Invitati" })).toBeVisible();
  // The listeners start here: the goto above cancels the login action that was still in flight, and
  // WebKit logs that cancel as "TypeError: Load failed" (QA-23). Only the sheet opening is checked.
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`console: ${message.text()}`);
  });
  // a person on their own: the link is in their sheet
  await (await personInvite(page, "Mario Verdi")).getByRole("button", { name: "Invia il link di Mario Verdi" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("heading", { name: "Link di Mario Verdi" })).toBeVisible();
  await expect(sheet.getByLabel("Messaggio")).toHaveValue(
    "Ciao Mario, questo è il nostro invito! Per aprirlo e rispondere:",
  );
  await expect(sheet.getByRole("button", { name: "Copia link" })).toBeVisible();
  // the link is not in the box: it is in what leaves, after the text
  const whatsapp = sheet.getByRole("link", { name: "WhatsApp" });
  await expect(whatsapp).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=/);
  const href = (await whatsapp.getAttribute("href"))!;
  const [text, address, ...rest] = decodeURIComponent(
    href.slice("https://wa.me/?text=".length),
  ).split("\n");
  expect(text).toBe("Ciao Mario, questo è il nostro invito! Per aprirlo e rispondere:");
  expect(address!.endsWith(made.path)).toBe(true);
  expect(rest).toEqual([]);
  await expect(sheet.getByRole("button", { name: "Nuovo link" })).toBeVisible();
  expect(problems).toEqual([]);
});

/**
 * FEAT-2026-005 T6 (AC1, AC2, AC8, AC13): the couple's tools on the engine of an iPhone. The clipboard
 * is NOT exercised (Playwright WebKit does not grant it; real device at Gate C). What decides on iOS:
 * the card toggles, the summary, and the queue's taps without an `await` before them.
 */
test("RSVP tools: the Presenze card filters, the dietary summary opens, the sheets fit", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  const d = await seedRsvpTools(w);
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await expect(page.getByRole("heading", { level: 1, name: "Invitati" })).toBeVisible();
  const card = page.getByTestId("presence-card").filter({ visible: true });
  // the 2 spouses are Sì too (R-06): 11 adults, and the infant takes a seat
  // on a phone the detail of the yes and the dietary summary are in "Dettagli"
  await expect(await summaryDetail(page)).toContainText(
    new RegExp(
      `${d.counts.yesAdults} adulti\\s*·\\s*${d.counts.yesChildren} bambini\\s*·\\s*${d.counts.yesInfants} neonato\\s*·\\s*${d.counts.seats} posti`,
    ),
  );
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await card.getByRole("button", { name: `${d.counts.yes} sì, mostra solo loro` }).click();
  await expect(page.getByTestId("guests-count").filter({ visible: true })).toHaveText(
    `${d.counts.yes} di ${d.counts.total} persone`,
  );
  await summaryDetail(page);
  await page.getByRole("button", { name: "Riepilogo alimentare" }).filter({ visible: true }).click();
  await expect(page.getByText(`4 persone su ${d.counts.yes} con preferenze`).filter({ visible: true })).toBeVisible();
  await page.getByRole("button", { name: "Mostra nell'elenco" }).click();
  await expect(page.getByTestId("guests-count").filter({ visible: true })).toHaveText(
    `4 di ${d.counts.total} persone`,
  );
  await page.getByTestId("filters-button").filter({ visible: true }).click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Risposte" })).toBeVisible();
  // design 1.2: "Mostra N" always at the bottom and visible
  await expect(
    page.getByRole("dialog").getByRole("button", { name: "Mostra 4 persone" }),
  ).toBeInViewport();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test("RSVP queue: Manda solo il messaggio is WhatsApp only where there is no Web Share; it and Salta move on, a tap marks, the strip stays", async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await context.route("https://wa.me/**", (route) => route.fulfill({ status: 200, body: "ok" }));
  const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  const { recipients } = await seedQueueRecipients(w);
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await expect(page.getByRole("heading", { level: 1, name: "Invitati" })).toBeVisible();
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  // the phone's own panel where the browser has one, WhatsApp where it has not
  const hasShare = await page.evaluate(() => typeof navigator.share === "function");
  const asIs = await openQueue(page);
  await expect(
    asIs.getByRole(hasShare ? "button" : "link", { name: "Manda solo il messaggio" }),
  ).toBeVisible();
  await expect(
    asIs.getByRole(hasShare ? "link" : "button", { name: "Manda solo il messaggio" }),
  ).toHaveCount(0);

  // the panel of the system cannot be answered from here: the taps are tried without it
  // the videos of the queue are not looked at here: a machine with no GPU would hold the page for seconds at each one
  await phone(page, { share: "none" });
  await page.reload();
  const queue = await openQueue(page);
  const heading = queueTitle(queue);
  const counter = queue.getByText(/^Ne (resta|restano) \d+ su \d+$/);
  await expect(counter).toHaveText("Ne restano 3 su 3");
  expect(await whatsappTextOf(queue)).toMatch(/^Ciao [^\n]+\nhttps?:\/\/[^/\s]+\/rsvp\//);

  const first = await heading.innerText();
  await queue.getByRole("button", { name: "Salta" }).click();
  await expect(heading).not.toHaveText(first);
  await expect(counter).toHaveText("Ne restano 3 su 3");
  const second = await heading.innerText();
  await queueAt(page, queue, second);
  const [popup] = await Promise.all([
    context.waitForEvent("page"),
    queue.getByRole("link", { name: "Manda solo il messaggio" }).click(),
  ]);
  await popup.close();
  await expect(queue.getByText(`Appena segnato: ${second}`)).toBeVisible();
  await expect(counter).toHaveText("Ne restano 2 su 3");
  const shared = await serviceClient()
    .from("rsvp_links")
    .select("shared_at")
    .eq("id", recipients.find((r) => r.name === second)!.link.linkId)
    .single();
  expect(shared.data?.shared_at).not.toBeNull();
  expect(problems).toEqual([]);
});

/**
 * FEAT-2026-005 T17 (PR2): the couple's writes and the closed guest page on the engine of an iPhone:
 * the deadline sheet (native date input), "Segna presenza" and the manual answer, then the guest page
 * after the deadline (read-only, banner first). No clipboard, no share sheet (Gate C).
 */
test("RSVP PR2: deadline sheet, Segna presenza, manual answer, and the closed guest page", async ({
  page,
  baseURL,
}) => {
  const w = await seedWedding({
    templateTasks: false,
    names: { a: "Tito", b: "Jolanda" },
    scenarios: [{ kind: "fixed", date_from: romeDate(200) }],
  });
  const t = await seedCoupleTools(w);
  await setNow(page.context(), baseURL!, middayOf(t.today)); // pinned: the run cannot cross Rome midnight
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await expect(page.getByRole("heading", { level: 1, name: "Invitati" })).toBeVisible();
  await expect(page.getByTestId("presence-card").filter({ visible: true })).toContainText(
    "Le risposte si chiudono stasera alle 23:59",
  );
  await expect(page.getByTestId("date-notice").filter({ visible: true })).toContainText(
    "2 persone hanno risposto prima che la data fosse scelta",
  );

  // deadline sheet: remove and set again
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Scadenza delle risposte" }).click();
  await page.getByRole("button", { name: "Togli la scadenza" }).click();
  await expect(page.getByTestId("presence-card").filter({ visible: true })).toContainText(
    "Nessuna scadenza delle risposte",
  );

  // Segna presenza on three people, then the manual answer of one
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Seleziona" }).click();
  await page.getByRole("button", { name: /^Seleziona tutti i 5/ }).click(); // 3 people + the 2 spouses
  await page.getByTestId("selection-bar").getByRole("button", { name: "Segna presenza" }).click();
  await page.getByRole("alertdialog").getByRole("radio", { name: "Sì" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Segna Sì" }).click();
  await expect(page.getByText("2 persone segnate Sì. 1 era già Sì, non toccata.")).toBeVisible();
  // the list behind has refreshed: the sheet then carries the token of the answer just written
  await expect(page.getByTestId("guest-row").filter({ hasText: "Marta Rossi" })).toContainText(
    "Viene",
  );
  await openPerson(page, "Marta Rossi");
  const presence = page.getByRole("dialog").getByRole("group", { name: "Presenza" });
  await presence.locator("label").filter({ hasText: /^No$/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Salva", exact: true }).click();
  await expect(page.getByText("Modifiche salvate.")).toBeVisible();
  const saved = await serviceClient()
    .from("rsvp_responses")
    .select("id,status,source")
    .eq("id", t.marta)
    .single();
  expect(saved.data).toMatchObject({ status: "no", source: "couple" });

  // the guest page after the deadline
  await setDeadlineOf(w, romeDate(-1, new Date(middayOf(t.today))), await deadlineVersionOf(w));
  await page.goto(t.link.path);
  await expect(page.getByTestId("rsvp-closed-banner").filter({ visible: true })).toContainText(
    /Le risposte si sono chiuse (il |l')/,
  );
  await expect(page.getByRole("button", { name: /^Invia (le risposte|la risposta)$/ })).toHaveCount(0);
  await expect(page.getByTestId("rsvp-summary").filter({ visible: true })).toContainText(
    "Marta Rossi: Non ci sono",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test("Home, Scelte and Budget open without horizontal scroll", async ({ page }) => {
  const w = await seedWedding({
    budgetCents: 2_000_000,
    scenarios: [{ kind: "fixed", date_from: romeDate(400) }],
  });
  await loginAs(page, w.wedding.founder, uniqueIp());
  for (const route of ["/", "/scelte", "/scelte/date", "/budget", "/altro"]) {
    await page.goto(route);
    await expect(page.getByRole("navigation", { name: "Principale" })).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
      `${route} scrolls sideways`,
    ).toBeLessThanOrEqual(0);
  }
});

/**
 * FEAT-2026-006 T11 (QA-2f): a total beyond 2^53 cents on the engine of an iPhone. BigInt arithmetic and
 * its formatting must give the exact digits (a float would print ...700.040 or similar), the cost
 * sheet opens with its live total, and the Budget command is disabled with its reason.
 */
test("Location costs: a total beyond 2^53 is exact, the sheet and the live total work, no horizontal scroll", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false });
  await setEstimateNumber(w, { source: "manual", adults: 9999, children: 0, infants: 0 });
  // 9.999 x 1e11 + 30 x 9.999 x (1e11 - 1) = 30.996.899.999.700.030 cents
  const huge = await addLocation(w, "Reggia Immensa", {
    prices: { adult: 100_000_000_000 },
    costItems: Array.from({ length: 30 }, (_, i) => ({
      name: `Voce ${i + 1}`,
      kind: "per_person" as const,
      amountCents: 99_999_999_999,
    })),
  });
  await chooseLocationOption(w, huge);
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/scelte/location");
  const card = page
    .locator("[data-testid^='option-']")
    .filter({ hasText: "Reggia Immensa" })
    .filter({ visible: true })
    .first();
  await expect(card).toContainText("€ 309.968.999.997.000,30");
  await expect(card).toContainText("per 9.999 persone");
  await expect(card.getByRole("button", { name: "Porta in Soldi" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await expect(
    card.getByText("Il totale supera il limite del budget (€ 1 miliardo)."),
  ).toBeVisible();
  await card.getByRole("button", { name: "Modifica", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByTestId("cost-counter")).toHaveText("30 di 30 costi");
  await expect(sheet.getByTestId("live-total")).toContainText("€ 309.968.999.997.000,30", {
    timeout: 10_000,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

/**
 * FEAT-2026-020 (AC4, B11) on the engine of an iPhone: the preview is an `<iframe srcdoc sandbox="allow-same-origin">`
 * whose height follows the email (ResizeObserver). WebKit decides whether the srcdoc loads under the sandbox, whether
 * the frame can be measured, and whether the draft (not saved) is what is shown. Nothing is written.
 */
test("Testi delle email: the preview of an unsaved draft loads in WebKit, sized to its content, no link, no sideways scroll", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro/testi-email/invito");
  // the tab click below does nothing before React has taken over: wait for that, not for a delay
  await page.waitForFunction(() => {
    const field = document.querySelector("input");
    return !!field && Object.keys(field).some((key) => key.startsWith("__reactProps"));
  });
  await page
    .getByRole("textbox", { name: "Oggetto", exact: true })
    .fill("{partner} vi aspetta, {nome}!");
  await page
    .getByRole("textbox", { name: "Testo", exact: true })
    .fill("Prima riga.\nSeconda riga <b>no</b>.");
  await page.getByRole("tab", { name: FORM_COPY.tabPreview }).click();
  await expect(page.getByText(PREVIEW_COPY.updated)).toBeVisible();

  const iframe = page.locator('iframe[title^="Anteprima"]');
  await expect(iframe).toHaveAttribute("sandbox", "allow-same-origin");
  const frame = page.frameLocator('iframe[title^="Anteprima"]');
  await expect(frame.locator("h1")).toHaveText("Luca vi aspetta, Anna!");
  await expect(frame.locator("body")).toContainText("Seconda riga <b>no</b>.");
  await expect(frame.locator("b")).toHaveCount(0);
  await expect(frame.locator("[href]")).toHaveCount(0);

  // the height follows the content: no second scrollbar inside the frame, never below the 320 px floor
  await expect
    .poll(async () => {
      const box = await iframe.boundingBox();
      const content = await frame.locator("html").evaluate((el) => el.scrollHeight);
      return box !== null && box.height >= 320 && box.height + 1 >= content;
    })
    .toBe(true);
  expect(
    await frame.locator("html").evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);

  // the preview wrote nothing
  const rows = await serviceClient().from("email_texts").select("id").eq("wedding_id", w.weddingId);
  expect(rows.data).toEqual([]);
});

test("RSVP: answers given while the page is still loading are kept (FEAT-2026-021)", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false });
  const anna = await addGuest(w, { firstName: "Anna" });
  const link = await addRsvpLink(w, { guestId: anna });
  const card = page.getByTestId(`rsvp-person-${anna}`);
  await beforeHydration(page, link.path, async () => {
    await card.getByText("Sì, ci sono").click();
    await card.getByLabel("Vegetariano").check();
    await card.getByLabel(/Allergie o altro/).fill("Nota finta");
  });
  await expect(page.getByText("Solo se vieni")).toHaveCount(0); // React is in charge
  await expect(card.getByRole("radio", { name: "Sì, ci sono" })).toBeChecked();
  await expect(card.getByLabel("Vegetariano")).toBeChecked();
  await expect(card.getByLabel(/Allergie o altro/)).toHaveValue("Nota finta");
});

/** FEAT-2026-039: the wedding page on an iPhone: parts, jump links, no sideways scroll, no ring on the title. */
test("the wedding page: after the invitation the parts are there and the answers work", async ({ page }) => {
  const f = await seedPage();
  await writeParts(f.w);
  await openAsGuest(page, f.link.path);
  await page.getByRole("link", { name: "Salta" }).click();
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toHaveText("Jolanda & Tito");
  await expect(title).toBeFocused();
  expect(await title.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("none");
  await expect(page.locator("#luogo")).toContainText(ADDRESS);
  await expect(page.locator("#storia")).toContainText(STORY);
  await expect(page.getByText("Solo se vieni")).toHaveCount(0);
  await page.getByRole("button", { name: "Vengono tutti" }).click();
  await page.getByRole("button", { name: "Invia le risposte" }).click();
  await page
    .getByRole("navigation", { name: "In questa pagina" })
    .getByRole("link", { name: "Luogo" })
    .click();
  await expect(page.locator("#luogo-titolo")).toBeInViewport();
  await noSidewaysScroll(page);
});
