/**
 * QA E6 (FEAT-2026-026), project `email-app`: a fourth `next start` WITHOUT EMAIL_TRANSPORT, so the email service is
 * the one chosen in the app (ADR-0010). Its Gmail and Resend are diverted to a local stub that hands good mail to the
 * Mailpit (`e2e/support/mail-divert*`, plan row "Servizio email / E2E"): no production code knows about the test.
 * One couple, one story, in this order (serial): the page when nothing is set, a wrong password, a good test, switch on,
 * layout and axe, the recovery e-mail through the app's Gmail, Resend and back, two partners, switch off, remove.
 *
 * AC map
 *  - AC20  the state in words; Gmail or Resend; "Mandami una prova" goes to whoever asks; it is on only after a good
 *          test and nothing is saved before; changing keeps the other's data; "Spegni" and "Togli" ask first; once on,
 *          the recovery e-mail works at once
 *  - AC21  a saved password is never shown ("Salvata il ..."); a new one needs the access code; nothing that came back
 *          to the browser, the console or the server output holds it
 *  - BR17  Gmail and Resend are alike for the user; with Resend the reply-to is mandatory and used
 *  - BR19  the password is read by the server only (no response, log or page ever has it)
 * Known flake causes avoided: acting before hydration (`ready`), fonts (not measured), `getAnimations()` straight after
 * `emulateMedia` (not used), page-wide text locators that also match toasts (alerts are located by test id).
 */
import { type Browser, type Page, type TestInfo } from "@playwright/test";
import { axeFindings, describeFindings } from "./support/axe";
import { loginAs, openLogin } from "./support/auth";
import { expect, newSession, test, uniqueIp } from "./support/fixtures";
import {
  listMessagesTo,
  getMessage,
  waitForMessage,
  extractLinks,
  type MailSummary,
} from "./support/mailbox";
import {
  addressOf,
  emailLedger,
  enterEmails,
  mailCounts,
  mailsAt,
  openAll,
  openEmailSheet,
  postEmail,
  reasonsOf,
  seedAlone,
  sendButton,
  shownEmail,
  summaryOf,
} from "./support/email";
import { tapOwned } from "./support/hydration";
import { addGuest, addRsvpLink, seedWedding, type SeededWedding } from "./support/seed";
import { heldTransaction, sql } from "../tests/acceptance/support/sql";
import { readFileSync, existsSync } from "node:fs";

test.describe.configure({ mode: "serial", timeout: 120_000 });

const GOOD_PASSWORD = "abcd efgh ijkl mnop"; // the stub accepts abcdefghijklmnop
const BAD_PASSWORD = "wxyz wxyz wxyz wxyz";
const GOOD_KEY = "re_e2e_good_key_0123456789";
const BAD_KEY = "re_e2e_bad_key_0000000000";
// Gmail only accepts @gmail.com and the e-mail guard forbids writing it: built here (fake; the stub relays to Mailpit).
const GMAIL_ADDRESS = ["qa.coppia", "gmail.com"].join("@");
const RESEND_ADDRESS = "info@example.test";
const RESEND_UNVERIFIED = "unverified@example.test";
const REPLY_TO = "risposte@example.test";
const SECRETS = [GOOD_PASSWORD, GOOD_PASSWORD.replace(/ /g, ""), BAD_PASSWORD, GOOD_KEY, BAD_KEY];
const divertUrl = (path: string) =>
  `http://127.0.0.1:${process.env["E2E_MAIL_DIVERT_HTTP"] ?? "3205"}${path}`;
const banner = "[data-slot=email-off-banner]";
/** The Home says it with its own notice row (FEAT-2026-029), not with the banner of the other pages. */
const homeNotice = (page: Page) =>
  page.locator('main [role="status"] [data-slot="notice-row"]').filter({ hasText: "Le email" });

type Seen = { kind: string; text: string };
const seen: Seen[] = [];
let couple: SeededWedding;
let code: string;

/** What the browser received (documents, scripts of data, fetch answers) and printed; never what it sent. */
function watch(page: Page) {
  page.on("console", (message) => seen.push({ kind: "console", text: message.text() }));
  page.on("pageerror", (error) => seen.push({ kind: "pageerror", text: error.message }));
  page.on("response", async (response) => {
    const type = response.request().resourceType();
    if (!["document", "fetch", "xhr"].includes(type)) return;
    try {
      seen.push({ kind: `response ${type}`, text: await response.text() });
    } catch {
      // a redirect or an aborted answer has no body
    }
  });
}

/** React owns every field and radio of the page: acting before this loses what was typed (early typing). */
async function ready(page: Page) {
  await page.waitForFunction(() => {
    const controls = [
      ...document.querySelectorAll("main input:not([type=hidden]), main [role=radio]"),
    ];
    return (
      controls.length > 0 &&
      controls.every((control) =>
        Object.keys(control).some((key) => key.startsWith("__reactProps")),
      )
    );
  });
}

async function openService(page: Page) {
  await page.goto("/altro/servizio-email");
  await expect(page.getByRole("heading", { level: 1, name: "Servizio email" })).toBeVisible();
  await ready(page);
}

const status = (page: Page) => page.getByTestId("service-status");
const ok = (page: Page) => page.getByTestId("service-ok");
const fail = (page: Page) => page.getByTestId("service-error");
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
async function pressTest(page: Page) {
  await page.getByRole("button", { name: "Mandami una prova" }).click();
}

async function fillGmail(page: Page, password: string, accessCode = code) {
  await field(page, "Indirizzo Gmail").fill(GMAIL_ADDRESS);
  await field(page, "Password per le app").fill(password);
  await field(page, "Il tuo codice d'accesso").fill(accessCode);
  await field(page, "Nome di chi scrive").fill("Anna e Luca");
}
// the Resend part of the first story is done by partner B
async function fillResend(
  page: Page,
  key: string,
  address = RESEND_ADDRESS,
  accessCode = couple.partnerB!.user.code,
) {
  await field(page, "Indirizzo sul vostro dominio").fill(address);
  await field(page, "Chiave di Resend").fill(key);
  await field(page, "Indirizzo a cui rispondono").fill(REPLY_TO);
  await field(page, "Il tuo codice d'accesso").fill(accessCode);
  await field(page, "Nome di chi scrive").fill("Anna e Luca");
}

/**
 * The test button's limit (5 in 10 minutes, per wedding, kept in the database) is real; the story below sends more
 * tests than that in a minute. Between phases the window is cleared, as ten quiet minutes would; the brake test does
 * not use it in the middle: it clears once and then counts all five slots.
 */
const freshTestWindow = () =>
  sql(`delete from private.email_service_tests where wedding_id = '${couple.weddingId}'`);

const rows = () =>
  sql(
    `select service || ':' || is_active || ':' || (secret_saved_at is not null) from public.email_services where wedding_id = '${couple.weddingId}' order by service`,
  );

async function divert(): Promise<Array<Record<string, unknown>>> {
  return (await (await fetch(divertUrl("/_requests"))).json()) as Array<Record<string, unknown>>;
}

/** How many times both partners have been told that somebody turned the emails on. */
async function onNotices(): Promise<number> {
  const boxes = [couple.wedding.founder.email, couple.partnerB!.user.email].map(async (email) =>
    (await listMessagesTo(email)).filter((m) => m.Subject.includes("Hanno acceso le email")).length,
  );
  return Math.min(...(await Promise.all(boxes)));
}

/** Asks for the recovery link as a visitor and returns the NEW message to that address. */
async function recoveryMail(browser: Browser, testInfo: TestInfo, email: string) {
  const known = new Set((await listMessagesTo(email)).map((m: MailSummary) => m.ID));
  const visitor = await newSession(browser, testInfo);
  try {
    await openLogin(visitor.page, uniqueIp());
    await visitor.page.getByText("Hai dimenticato il codice?").click();
    const form = visitor.page.getByTestId("recovery-form");
    await form.locator("#recovery-email").fill(email);
    await form.getByRole("button", { name: "Mandami il link" }).click();
    await expect(visitor.page.getByTestId("recovery-feedback")).toContainText(
      "Se questo indirizzo può entrare",
    );
  } finally {
    await visitor.context.close();
  }
  const deadline = Date.now() + 30_000;
  for (;;) {
    // the notices of a change of service leave after the answer and may come in the middle
    const fresh = (await listMessagesTo(email)).find(
      (m) => !known.has(m.ID) && !/^(Hanno|Sono cambiati)/.test(m.Subject),
    );
    if (fresh) return getMessage(fresh.ID);
    if (Date.now() > deadline) throw new Error("no recovery e-mail arrived");
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

async function wholeMessage(id: string) {
  const response = await fetch(
    `${process.env["MAILPIT_API_URL"] ?? "http://127.0.0.1:54426"}/api/v1/message/${id}`,
  );
  return (await response.json()) as {
    From: { Address: string; Name: string };
    ReplyTo: Array<{ Address: string }>;
    To: Array<{ Address: string }>;
  };
}

/** Targets of the page (design §6): controls of 44 px, nothing wider than the screen. */
async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > width)
      problems.push(`sideways scroll: ${document.documentElement.scrollWidth} > ${width}`);
    const targets = [
      ...document.querySelectorAll<HTMLElement>(
        "main input:not([type=hidden]), main button:not([role=radio]), main a[href]",
      ),
      ...[...document.querySelectorAll<HTMLElement>("main [role=radio]")].map(
        (radio) => radio.closest("div") ?? radio,
      ),
    ];
    for (const element of targets) {
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      const name = (
        element.getAttribute("aria-label") ??
        element.textContent ??
        element.getAttribute("name") ??
        element.tagName
      )
        .trim()
        .slice(0, 30);
      if (box.height < 44 - 0.5) problems.push(`${name}: ${Math.round(box.height)} px high`);
      if (box.right > width + 0.5 || box.left < -0.5) problems.push(`${name}: outside the screen`);
    }
    return problems;
  });
}

test.beforeAll(async () => {
  sql("delete from public.email_services"); // one service per installation: start from nothing
  await fetch(divertUrl("/_reset"), { method: "POST" });
  couple = await seedWedding({ templateTasks: false });
  code = couple.wedding.founder.code;
});

test.afterAll(() => {
  sql("delete from public.email_services"); // leave no service on for the next run
});

test("nothing set: the page says the emails are off, offers Gmail first, and Opzioni leads to it (AC20)", async ({
  page,
}) => {
  watch(page);
  await loginAs(page, couple.wedding.founder, uniqueIp());
  await expect(homeNotice(page)).toContainText("Le email sono spente"); // Home says it too
  await page.goto("/altro");
  await page.getByRole("link", { name: /Servizio email/ }).click();
  await page.waitForURL("**/altro/servizio-email");
  await ready(page);
  await expect(status(page)).toHaveText("Le email sono spente.");
  await expect(page.getByRole("radio", { name: "Gmail" })).toBeChecked();
  await expect(
    page.getByRole("radio", { name: "Resend, con un dominio vostro" }),
  ).not.toBeChecked();
  for (const label of [
    "Indirizzo Gmail",
    "Password per le app",
    "Il tuo codice d'accesso",
    "Nome di chi scrive",
  ]) {
    await expect(field(page, label)).toBeVisible();
  }
  await expect(
    page.getByText("Sono 16 lettere e le crea Google. Non è la password della tua casella."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Mandami una prova" })).toBeVisible();
  await expect(page.getByRole("button", { name: /accendi/ })).toHaveCount(0); // nothing to switch on yet
  await expect(page.getByRole("button", { name: "Spegni le email" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Aiuto" })).toBeVisible();
  const findings = await axeFindings(page);
  expect(findings, describeFindings(findings)).toEqual([]);
});

test("a wrong password, a wrong access code and an empty form: refused in words, nothing saved, nothing mailed (AC20, AC21)", async ({
  page,
}) => {
  watch(page);
  await loginAs(page, couple.wedding.founder, uniqueIp());
  await openService(page);
  const before = (await listMessagesTo(couple.wedding.founder.email)).length;

  await fillGmail(page, BAD_PASSWORD);
  await pressTest(page);
  await expect(fail(page)).toContainText(
    "Google non accetta questa password: ricontrolla le 16 lettere. Resta tutto com'era.",
    { timeout: 30_000 },
  );
  expect(rows()).toBe(""); // not saved: a failed test saves nothing
  // the typed password and code are gone from the screen, whatever the answer
  await expect(field(page, "Password per le app")).toHaveValue("");
  await expect(field(page, "Il tuo codice d'accesso")).toHaveValue("");

  await fillGmail(page, GOOD_PASSWORD, "NotTheRealCode99");
  await pressTest(page);
  await expect(page.getByText("Il codice attuale non è corretto.")).toBeVisible({
    timeout: 30_000,
  });
  await expect(field(page, "Il tuo codice d'accesso")).toBeFocused();
  expect(rows()).toBe("");

  await field(page, "Password per le app").fill("");
  await field(page, "Il tuo codice d'accesso").fill("");
  await pressTest(page);
  await expect(page.getByText("Scrivi la password o la chiave.")).toBeVisible({ timeout: 30_000 });
  expect(rows()).toBe("");
  expect((await listMessagesTo(couple.wedding.founder.email)).length).toBe(before);
});

test("a good test mails whoever asked, saves the password as 'Salvata il' and never shows it again (AC20, AC21)", async ({
  page,
}) => {
  watch(page);
  await loginAs(page, couple.wedding.founder, uniqueIp());
  await openService(page);
  await fillGmail(page, GOOD_PASSWORD);
  await pressTest(page);
  await expect(ok(page)).toContainText(
    `Prova mandata a ${couple.wedding.founder.email}. Se è arrivata, accendi; guarda anche nello spam.`,
    { timeout: 30_000 },
  );
  const mail = await waitForMessage(couple.wedding.founder.email, {
    subjectContains: "Prova delle email",
    timeoutMs: 20_000,
  });
  expect(mail.Text).toContain("Questa è una prova");
  const whole = await wholeMessage(mail.ID);
  expect(whole.From).toMatchObject({ Address: GMAIL_ADDRESS, Name: "Anna e Luca" });
  expect(rows()).toBe("gmail:false:true"); // saved, not on: AC20, "si accende solo dopo una prova riuscita"

  // saved: the field is gone, the page says "Salvata il ...", offers a new one and the switch
  await expect(page.getByTestId("secret-saved-gmail")).toContainText(/Salvata il \d{1,2} \p{L}+/u);
  await expect(field(page, "Password per le app")).toHaveCount(0);
  await expect(field(page, "Il tuo codice d'accesso")).toHaveCount(0); // asked only to write a new one
  await expect(page.getByRole("button", { name: "Scrivine una nuova" })).toBeVisible();
  await expect(page.getByRole("button", { name: "È arrivata, accendi Gmail" })).toBeVisible();
  await expect(status(page)).toHaveText("Le email sono spente."); // still off until it is switched on

  await page.reload();
  await ready(page);
  await expect(page.getByTestId("secret-saved-gmail")).toContainText("Salvata il");
  const html = await page.content();
  for (const secret of SECRETS) expect(html.includes(secret), "password in the page").toBe(false);
  const values = await page.$$eval("input", (inputs) =>
    inputs.map((input) => (input as HTMLInputElement).value).join("|"),
  );
  for (const secret of SECRETS) expect(values.includes(secret), "password in a field").toBe(false);

  // "Scrivine una nuova" asks for the access code; "Tieni quella salvata" goes back
  await page.getByRole("button", { name: "Scrivine una nuova" }).click();
  await expect(field(page, "Password per le app")).toBeVisible();
  await expect(field(page, "Il tuo codice d'accesso")).toBeVisible();
  await page.getByRole("button", { name: "Tieni quella salvata" }).click();
  await expect(page.getByTestId("secret-saved-gmail")).toBeVisible();
  const findings = await axeFindings(page);
  expect(findings, describeFindings(findings)).toEqual([]);
});

test("switch on: the page and Home say where the emails leave from, and Promemoria offers its switches (AC20)", async ({
  page,
}) => {
  watch(page);
  await loginAs(page, couple.wedding.founder, uniqueIp());
  await openService(page);
  await page.getByRole("button", { name: "È arrivata, accendi Gmail" }).click();
  // switching on is said by the status line alone (no second announcement, QA-E4)
  await expect(status(page)).toContainText(`Le email partono da Gmail, da ${GMAIL_ADDRESS}.`, {
    timeout: 30_000,
  });
  await expect(ok(page)).toHaveCount(0);
  await expect(status(page)).toHaveText(`Le email partono da Gmail, da ${GMAIL_ADDRESS}.`);
  expect(rows()).toBe("gmail:true:true");
  await expect(page.getByRole("button", { name: "Spegni le email" })).toBeVisible();
  await expect(page.getByRole("button", { name: /accendi/ })).toHaveCount(0);

  await page.goto("/");
  await expect(page.getByTestId("home-hero")).toBeVisible();
  await expect(homeNotice(page)).toHaveCount(0); // Home no longer says the emails are off
  await page.goto("/altro/promemoria");
  await expect(page.getByTestId("email-off-explanation")).toHaveCount(0);
  await expect(page.getByTestId("pref-reminders")).toBeVisible();
});

test("layout: axe in four states and 320 px with no sideways scroll and targets of 44 px (design 2.8)", async ({
  page,
}) => {
  watch(page);
  await loginAs(page, couple.wedding.founder, uniqueIp());
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 740 });
    await openService(page);
    const problems = await layoutProblems(page);
    expect(problems, `${width} px, saved and on: ${problems.join("; ")}`).toEqual([]);
    const findings = await axeFindings(page);
    expect(findings, describeFindings(findings)).toEqual([]);

    // the confirmation dialog, then the "write a new one" form, with a long error under it
    await page.getByRole("button", { name: "Spegni le email" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Spegnere le email?")).toBeVisible();
    const inDialog = await axeFindings(page);
    expect(inDialog, describeFindings(inDialog)).toEqual([]);
    expect(await layoutProblems(page), `${width} px, dialog open`).toEqual([]);
    await dialog.getByRole("button", { name: "Non ora" }).click();
    await expect(dialog).toBeHidden();

    await page.getByRole("button", { name: "Scrivine una nuova" }).click();
    if (width === 320) {
      // one failed test is enough for the error state (the test button has a brake of 5 per ten minutes)
      await fillGmail(page, BAD_PASSWORD);
      await pressTest(page);
      await expect(fail(page)).toContainText("Resta tutto com'era.", { timeout: 30_000 });
    }
    const afterError = await layoutProblems(page);
    expect(
      afterError,
      `${width} px, new password form and error: ${afterError.join("; ")}`,
    ).toEqual([]);
    const errorFindings = await axeFindings(page);
    expect(errorFindings, describeFindings(errorFindings)).toEqual([]);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await openService(page);
  expect(await layoutProblems(page)).toEqual([]);
  const wide = await axeFindings(page);
  expect(wide, describeFindings(wide)).toEqual([]);
});

test("'Hai dimenticato il codice?' reaches the other partner through the app's Gmail (AC20)", async ({
  browser,
}, testInfo) => {
  const partnerB = couple.partnerB!.user;
  await fetch(divertUrl("/_reset"), { method: "POST" });
  const mail = await recoveryMail(browser, testInfo, partnerB.email);
  const link = extractLinks(mail).find((l) => l.includes("token_hash"));
  expect(link, "the recovery link").toBeTruthy();
  const whole = await wholeMessage(mail.ID);
  expect(whole.From.Address).toBe(GMAIL_ADDRESS);
  expect(whole.To.map((to) => to.Address)).toEqual([partnerB.email]);
  const sent = await divert();
  expect(
    sent.filter((r) => r["service"] === "gmail" && r["event"] === "auth" && r["ok"] === true)
      .length,
  ).toBeGreaterThan(0);
  expect(
    sent.some(
      (r) =>
        r["service"] === "gmail" &&
        r["event"] === "mail" &&
        JSON.stringify(r["to"]).includes(partnerB.email),
    ),
  ).toBe(true);
});

// Partner B does the Resend part: it shows that both partners can choose the service. The limit of tests is per
// wedding (database), so the window is cleared first: the founder used most of it above.
test("Resend: a wrong key and an unverified domain are refused in words; a good test saves; switching asks first (AC20, BR17)", async ({
  page,
  browser,
}, testInfo) => {
  watch(page);
  freshTestWindow();
  await loginAs(page, couple.partnerB!.user, uniqueIp());
  await openService(page);
  await page.getByRole("radio", { name: "Resend, con un dominio vostro" }).click();
  await expect(field(page, "Chiave di Resend")).toBeVisible();
  await expect(
    page.getByText("La crei nel tuo account Resend e non si può rivedere dopo."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /accendi/ })).toHaveCount(0); // nothing saved for Resend yet

  await fillResend(page, BAD_KEY);
  await pressTest(page);
  await expect(fail(page)).toContainText("Resend non accetta questa chiave. Resta tutto com'era.", {
    timeout: 30_000,
  });
  await fillResend(page, GOOD_KEY, RESEND_UNVERIFIED);
  await pressTest(page);
  await expect(fail(page)).toContainText(
    "Il dominio non è ancora verificato in Resend. Resta tutto com'era.",
    { timeout: 30_000 },
  );
  expect(rows()).toBe("gmail:true:true"); // Resend saved nothing, Gmail untouched and still on

  await field(page, "Indirizzo a cui rispondono").fill("");
  await field(page, "Indirizzo sul vostro dominio").fill(RESEND_ADDRESS);
  await field(page, "Chiave di Resend").fill(GOOD_KEY);
  await field(page, "Il tuo codice d'accesso").fill(couple.partnerB!.user.code);
  await pressTest(page);
  await expect(page.getByText("Scrivi l'indirizzo a cui rispondono.")).toBeVisible({
    timeout: 30_000,
  }); // BR17: obbligatorio

  await fillResend(page, GOOD_KEY);
  await pressTest(page);
  await expect(ok(page)).toContainText(`Prova mandata a ${couple.partnerB!.user.email}.`, {
    timeout: 30_000,
  });
  const mail = await waitForMessage(couple.partnerB!.user.email, {
    subjectContains: "Prova delle email",
    timeoutMs: 20_000,
  });
  expect(mail.ID).toBeTruthy();
  expect(rows()).toBe("gmail:true:true\nresend:false:true");

  // switching asks first and says that the other service's data stay
  await page.getByRole("button", { name: "È arrivata, accendi Resend" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(
    "Da adesso le email partono da Resend. I dati di Gmail restano salvati.",
  );
  await dialog.getByRole("button", { name: "Non ora" }).click();
  expect(rows()).toBe("gmail:true:true\nresend:false:true"); // refused: nothing changed
  const told = await onNotices();
  await page.getByRole("button", { name: "È arrivata, accendi Resend" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Passa a Resend" }).click();
  await expect(status(page)).toContainText(`Le email partono da Resend, da ${RESEND_ADDRESS}.`, {
    timeout: 30_000,
  });
  expect(rows()).toBe("gmail:false:true\nresend:true:true");

  // both partners are told, on purpose through the service of before, a moment after the answer: only then
  // "nothing through the old service" can be checked
  await expect.poll(onNotices, { timeout: 20_000 }).toBeGreaterThan(told);

  // and the recovery e-mail leaves through Resend, with the reply-to
  await fetch(divertUrl("/_reset"), { method: "POST" });
  const partnerB = couple.partnerB!.user;
  const recovery = await recoveryMail(browser, testInfo, partnerB.email);
  const whole = await wholeMessage(recovery.ID);
  expect(whole.From.Address).toBe(RESEND_ADDRESS);
  expect(whole.ReplyTo.map((r) => r.Address)).toEqual([REPLY_TO]);
  const sent = await divert();
  const viaResend = sent.filter((r) => r["service"] === "resend" && r["event"] === "mail");
  expect(viaResend.length).toBeGreaterThan(0);
  expect(viaResend.every((r) => r["keyOk"] === true && r["inBody"] === false)).toBe(true); // the key is only in the header
  expect(sent.some((r) => r["service"] === "gmail")).toBe(false); // nothing went through the old service
});

test("the test button has a brake: the sixth test in ten minutes is refused in words and sends nothing (AC20)", async ({
  page,
}) => {
  watch(page);
  await loginAs(page, couple.partnerB!.user, uniqueIp());
  await openService(page);
  await page.getByRole("button", { name: "Scrivine una nuova" }).click();
  // a clean window: five tests are allowed (per wedding, in the database), the sixth is not
  freshTestWindow();
  const before = (await divert()).filter(
    (r) => r["service"] === "resend" && r["status"] === 401,
  ).length;
  for (const expected of [
    ...Array<string>(5).fill("Resend non accetta questa chiave."),
    "Troppe prove di fila. Riprova tra qualche minuto.",
  ]) {
    await fillResend(page, BAD_KEY);
    await pressTest(page);
    await expect(fail(page)).toContainText(`${expected} Resta tutto com'era.`, { timeout: 30_000 });
  }
  const sent = (await divert()).filter((r) => r["service"] === "resend" && r["status"] === 401);
  expect(sent.length - before).toBe(5); // five reached "Resend"; the brake sent no sixth
  expect(rows()).toBe("gmail:false:true\nresend:true:true"); // and the service in use stayed as it was
});

test("back to Gmail: its data stayed saved and one confirmation switches it back (AC20)", async ({
  page,
}) => {
  watch(page);
  await loginAs(page, couple.wedding.founder, uniqueIp());
  await openService(page);
  await expect(page.getByRole("radio", { name: "Resend, con un dominio vostro" })).toBeChecked(); // the one in use is shown
  await page.getByRole("radio", { name: "Gmail" }).click();
  await expect(page.getByTestId("secret-saved-gmail")).toContainText("Salvata il");
  await expect(field(page, "Indirizzo Gmail")).toHaveValue(GMAIL_ADDRESS);
  await expect(field(page, "Nome di chi scrive")).toHaveValue("Anna e Luca");
  await page.getByRole("button", { name: "È arrivata, accendi Gmail" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(
    "Da adesso le email partono da Gmail. I dati di Resend restano salvati.",
  );
  await dialog.getByRole("button", { name: "Passa a Gmail" }).click();
  await expect(status(page)).toContainText(`Le email partono da Gmail, da ${GMAIL_ADDRESS}.`, {
    timeout: 30_000,
  });
  expect(rows()).toBe("gmail:true:true\nresend:false:true");
  await page.getByRole("radio", { name: "Resend, con un dominio vostro" }).click();
  await expect(field(page, "Indirizzo a cui rispondono")).toHaveValue(REPLY_TO);
});

test("two partners: the other one switches off while this page is open; the stale 'Spegni' is told, nothing is overwritten (AC20)", async ({
  page,
  browser,
}, testInfo) => {
  watch(page);
  await loginAs(page, couple.wedding.founder, uniqueIp());
  await openService(page);
  await expect(page.getByRole("button", { name: "Spegni le email" })).toBeVisible();

  const other = await newSession(browser, testInfo);
  await loginAs(other.page, couple.partnerB!.user, uniqueIp());
  await openService(other.page);
  await expect(status(other.page)).toHaveText(`Le email partono da Gmail, da ${GMAIL_ADDRESS}.`); // B sees the same state
  await other.page.getByRole("button", { name: "Spegni le email" }).click();
  await other.page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Spegni le email" })
    .click();
  await expect(status(other.page)).toContainText("Le email sono spente.", { timeout: 30_000 });
  await other.context.close();
  expect(rows()).toBe("gmail:false:true\nresend:false:true");

  // A still sees "on": pressing "Spegni" now must not silently do anything
  await page.getByRole("button", { name: "Spegni le email" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Spegni le email" }).click();
  const conflict = page.getByRole("alertdialog");
  await expect(conflict).toContainText("Il tuo partner ha cambiato il servizio email", {
    timeout: 30_000,
  });
  await conflict.getByRole("button", { name: "Vedi le nuove" }).click();
  await expect(status(page)).toHaveText("Le email sono spente.");
  await expect(page.getByRole("button", { name: "Spegni le email" })).toHaveCount(0);
});

test("switch on again, then off with a confirmation that can be refused; the login falls back to the temporary-code help (AC20)", async ({
  page,
  browser,
}, testInfo) => {
  watch(page);
  await loginAs(page, couple.wedding.founder, uniqueIp());
  await openService(page);
  await page.getByRole("radio", { name: "Gmail" }).click();
  await page.getByRole("button", { name: "È arrivata, accendi Gmail" }).click();
  await expect(status(page)).toContainText("Le email partono da Gmail", { timeout: 30_000 });

  await page.getByRole("button", { name: "Spegni le email" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(
    "Niente promemoria, e «Hai dimenticato il codice?» non manderà il link.",
  );
  await page.keyboard.press("Escape"); // Esc = "Non ora"
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Spegni le email" })).toBeFocused(); // focus goes back to the button
  expect(rows()).toBe("gmail:true:true\nresend:false:true");

  await page.getByRole("button", { name: "Spegni le email" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Spegni le email" }).click();
  await expect(status(page)).toHaveText("Le email sono spente.", { timeout: 30_000 });
  expect(rows()).toBe("gmail:false:true\nresend:false:true");
  await page.goto("/");
  await expect(homeNotice(page)).toContainText("Le email sono spente");

  const visitor = await newSession(browser, testInfo);
  await openLogin(visitor.page, uniqueIp());
  await visitor.page.getByText("Hai dimenticato il codice?").click();
  await expect(visitor.page.getByTestId("forgot-code-no-email")).toContainText("codice temporaneo");
  await expect(visitor.page.getByTestId("recovery-form")).toHaveCount(0);
  await visitor.context.close();
});

test("'Togli la password' and 'Togli la chiave' ask first, then the secret field is back and the service is off (AC20, AC21)", async ({
  page,
}) => {
  watch(page);
  await loginAs(page, couple.wedding.founder, uniqueIp());
  await openService(page);
  await page.getByRole("radio", { name: "Gmail" }).click();
  await page.getByRole("button", { name: "Togli la password" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Togliere la password?");
  await expect(dialog).toContainText(
    "La cancello dall'app. Se è il servizio in uso, le email si spengono.",
  );
  await dialog.getByRole("button", { name: "Non ora" }).click();
  expect(rows()).toBe("gmail:false:true\nresend:false:true");
  await page.getByRole("button", { name: "Togli la password" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Togli" }).click();
  await expect(ok(page)).toContainText("Gmail: dati tolti.", { timeout: 30_000 });
  expect(
    sql(
      `select (secret_saved_at is null) || ':' || (secret_box is null) || ':' || is_active from public.email_services where wedding_id = '${couple.weddingId}' and service = 'gmail'`,
    ),
  ).toBe("true:true:false");
  await expect(field(page, "Password per le app")).toBeVisible();
  await expect(page.getByTestId("secret-saved-gmail")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "È arrivata, accendi Gmail" })).toHaveCount(0);

  await page.getByRole("radio", { name: "Resend, con un dominio vostro" }).click();
  await page.getByRole("button", { name: "Togli la chiave" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Togliere la chiave?");
  await page.getByRole("alertdialog").getByRole("button", { name: "Togli" }).click();
  await expect(ok(page)).toContainText("Resend: dati tolti.", { timeout: 30_000 });
  await expect(field(page, "Chiave di Resend")).toBeVisible();
  expect(rows()).toBe("gmail:false:false\nresend:false:false");
});

test("the password and the key never reached a response, the console, the page errors or the server output (AC21, BR19)", async () => {
  const reached = seen.filter((entry) => SECRETS.some((secret) => entry.text.includes(secret)));
  expect(reached.map((entry) => entry.kind)).toEqual([]);
  expect(seen.some((entry) => entry.kind.startsWith("response"))).toBe(true); // the capture worked
  expect(seen.some((entry) => entry.text.includes(code))).toBe(false); // nor the access code
  const log = process.env["E2E_EMAIL_APP_LOG"];
  if (log && existsSync(log)) {
    const output = readFileSync(log, "utf8");
    await expect.poll(() => output.length).toBeGreaterThanOrEqual(0);
    for (const secret of [...SECRETS, code])
      expect(output.includes(secret), "server output").toBe(false);
    expect(output.includes(couple.wedding.founder.email)).toBe(false);
  }
  // what the providers saw never held a password or a key either (the stub records only whether it was right)
  expect(JSON.stringify(await divert())).not.toMatch(/abcdefghijklmnop|re_e2e_good_key/);
});

test("the main server (EMAIL_TRANSPORT=smtp) shows the page read-only: 'gestite da chi ha installato l'app' (precedence)", async ({
  browser,
}) => {
  const main = await browser.newContext({
    baseURL: `http://127.0.0.1:${process.env["E2E_PORT"] ?? 3000}`,
    viewport: { width: 360, height: 740 },
    locale: "it-IT",
    timezoneId: "Europe/Rome",
  });
  try {
    const page = await main.newPage();
    await loginAs(page, couple.wedding.founder, uniqueIp());
    await page.goto("/altro/servizio-email");
    await expect(page.getByTestId("service-managed")).toHaveText(
      "Le email sono gestite da chi ha installato l'app.",
    );
    await expect(page.getByRole("button", { name: "Mandami una prova" })).toHaveCount(0);
    await expect(page.locator("input:not([type=hidden])")).toHaveCount(0);
    expect(rows()).toBe("gmail:false:false\nresend:false:false"); // the page touched nothing
  } finally {
    await main.close();
  }
});

// ------------------------------------------------------------------------------------------ the invitations to guests

/**
 * QA T30 (FEAT-2026-026, release 4): the invitation by email through the service of the app (AC14-AC16, BR17), with every
 * answer Gmail and Resend can give (plan, section 5). Another couple, after the story above: no service is left on.
 */
test.describe("invitations by email through the app's own service (T30)", () => {
  let f: Awaited<ReturnType<typeof seedAlone>>;
  /** Somebody new for each outcome: nothing sent before gets in the way. */
  let count = 0;
  const somebody = async () => {
    const firstName = `Prova ${(count += 1)}`;
    const address = addressOf(f, firstName);
    const guestId = await addGuest(f.w, { firstName, lastName: "Finta", email: address });
    const { linkId } = await addRsvpLink(f.w, { guestId });
    return { firstName, address, guestId, linkId };
  };
  const behave = (next: { gmail?: unknown[]; resend?: unknown[] }) =>
    fetch(divertUrl("/_behave"), { method: "POST", body: JSON.stringify(next) });
  const fault = () =>
    sql(
      `select coalesce(failed_code, '-') from public.email_services where wedding_id = '${f.w.weddingId}' and is_active`,
    );
  const homeWarning = (page: Page) => homeNotice(page).filter({ hasText: "non partono" });
  const enter = (page: Page) => {
    watch(page);
    return enterEmails(page, f);
  };
  /** The page "Servizio email", from a good test to the switch. */
  async function turnOn(page: Page, service: "Gmail" | "Resend") {
    await openService(page);
    const mine = f.w.wedding.founder.code;
    if (service === "Gmail") await fillGmail(page, GOOD_PASSWORD, mine);
    else {
      await page.getByRole("radio", { name: "Resend, con un dominio vostro" }).click();
      await fillResend(page, GOOD_KEY, RESEND_ADDRESS, mine);
    }
    await pressTest(page);
    await expect(ok(page)).toContainText("Prova mandata a", { timeout: 30_000 });
    await page.getByRole("button", { name: `È arrivata, accendi ${service}` }).click();
    if (service === "Resend") {
      await page.getByRole("alertdialog").getByRole("button", { name: "Passa a Resend" }).click();
    }
    await expect(status(page)).toContainText(`Le email partono da ${service}`, { timeout: 30_000 });
  }

  test.beforeAll(async () => {
    sql("delete from public.email_services");
    await fetch(divertUrl("/_reset"), { method: "POST" });
    f = await seedAlone(["Anna", "Luca", "Marta", "Paolo"]);
  });

  test("no service yet, and then the settings cannot be read: Invitati says which of the two, and offers no email (AC13)", async ({
    page,
  }) => {
    await enter(page);
    await expect(page.getByRole("button", { name: /^Manda per email/ })).toHaveCount(0);
    await tapOwned(page.getByRole("tab", { name: "Inviti" }));
    const tab = page.getByTestId("invites-tab");
    await expect(tab.getByRole("note")).toContainText(
      "Le email agli invitati non sono accese. Puoi mandare il link in chat; le accendi in Opzioni.",
    );
    await expect(tab.getByRole("link", { name: "Vai a Servizio email" })).toBeVisible();
    await expect(tab.getByRole("button", { name: "Manda in chat", exact: true })).toBeVisible();
    await expect(tab.getByRole("button", { name: "Manda gli inviti" })).toHaveCount(0);

    const locked = heldTransaction();
    await locked.run("lock table public.email_services in access exclusive mode");
    try {
      await page.reload();
      await tapOwned(page.getByRole("tab", { name: "Inviti" }));
      await expect(tab.getByRole("note")).toContainText(
        "Non riesco a leggere le impostazioni delle email. Riprova fra poco.",
      );
      await expect(tab.getByRole("button", { name: "Manda in chat", exact: true })).toBeVisible();
      await expect(tab.getByRole("button", { name: "Manda gli inviti" })).toHaveCount(0);
    } finally {
      await locked.rollback();
    }
  });

  test("Gmail: the email leaves from the mailbox with the couple's names, and every refusal is told for what it is (AC14, AC16, BR17)", async ({
    page,
  }) => {
    await enter(page);
    await turnOn(page, "Gmail");
    const good = await somebody();
    expect(await postEmail(page, f, good)).toMatchObject({ kind: "sent", used: 1, cap: 300 });
    const [mail] = await mailsAt(good.address);
    expect(mail!.from).toEqual({ Name: "Jolanda e Tito", Address: GMAIL_ADDRESS });
    expect(mail!.everybody).toEqual([good.address]);

    type Answer = Record<string, unknown>;
    const refusals: [string, object, Answer, string, number][] = [
      ["an address that does not exist", { at: "rcpt", reply: "550 5.1.1 The email account does not exist" },
        { kind: "failed", reason: "address" }, "failed:address", 0],
      ["taken for spam", { at: "data", reply: "550 5.7.1 Message rejected" },
        { kind: "failed", reason: "refused" }, "failed:refused", 0],
      ["busy", { at: "rcpt", reply: "451 4.3.0 Try again later" },
        { kind: "failed", reason: "later" }, "failed:later", 0],
      ["the limit of Google", { at: "data", reply: "550 5.4.5 Daily user sending limit exceeded" },
        { kind: "stop", why: "service_limit" }, "failed:limit", 0],
      ["too many logins", { at: "auth", reply: "454 4.7.0 Too many login attempts" },
        { kind: "stop", why: "service_limit" }, "failed:limit", 0],
      ["sign in from the browser", { at: "auth", reply: "534 5.7.14 Please log in through your web browser" },
        { kind: "stop", why: "service_refused" }, "failed:configuration", 0],
      ["dropped after the message", { at: "data", then: "drop", deliver: true },
        { kind: "uncertain" }, "uncertain:gmail_outcome_unknown", 1],
      ["silent after the message", { at: "data", then: "silence", deliver: true },
        { kind: "uncertain" }, "uncertain:gmail_outcome_unknown", 1],
    ]; // prettier-ignore
    for (const [what, turn, answer, ledger, arrived] of refusals) {
      const to = await somebody();
      await behave({ gmail: [turn] });
      expect(await postEmail(page, f, to), what).toMatchObject(answer);
      expect(emailLedger(f).at(-1), what).toBe(`${to.firstName} ${ledger}`);
      expect(await mailsAt(to.address), what).toHaveLength(arrived);
      // none of these says the password is wrong: the emails stay on (SEC4-6)
      expect(fault(), what).toBe("-");
      if (ledger.startsWith("uncertain")) {
        // asked again without the yes, it is refused and nothing leaves
        expect(await postEmail(page, f, to), what).toMatchObject({ kind: "skip" });
        expect(await mailsAt(to.address), what).toHaveLength(1);
      }
    }
  });

  test("Manda a tutti with Gmail: one refused and one uncertain do not stop the others; Google asking to sign in stops everybody without switching the emails off, and Riprendi goes on (AC15, AC16)", async ({
    page,
  }) => {
    await enter(page);
    const dialog = await openAll(page, /Riprendi|Manda a tutti per email/);
    await dialog.getByRole("button", { name: "Vedi chi riceve" }).click();
    // only the four of this story: those of the table above are taken off
    for (const box of await dialog.getByRole("checkbox", { name: /^Prova/ }).all()) await box.click();
    await behave({
      gmail: [
        { at: "rcpt", reply: "550 5.1.1 No such user" },
        { at: "data", then: "drop", deliver: true },
      ],
    });
    await dialog.getByRole("button", { name: "Manda 4 email" }).click();
    await expect(summaryOf(page)).toHaveText("Partite 2, non partite 1", { timeout: 60_000 });
    const groups = await reasonsOf(dialog);
    expect(groups.map((g) => g.split(":")[0])).toEqual([
      "Non partite (1)",
      "Non sappiamo se sono partite (1)",
      "Partite (2)",
    ]);
    expect(groups[0]).toContain("L'indirizzo non esiste o non riceve email");
    // that address refuses emails: no "Riprova" until it is corrected
    await expect(dialog.getByRole("button", { name: /Riprova/ })).toHaveCount(0);
    const counts = await mailCounts(f, f.names);
    expect(Object.values(counts).sort()).toEqual([0, 1, 1, 1]);
    await dialog.getByRole("button", { name: "Chiudi" }).click();

    // two more people; Google wants somebody to sign in
    const more = [await somebody(), await somebody()];
    await page.reload();
    const next = await openAll(page, /^Riprendi/);
    await next.getByRole("button", { name: "Vedi chi riceve" }).click();
    for (const box of await next.getByRole("checkbox", { name: /^Prova/ }).all()) {
      const name = (await box.evaluate((el) => el.closest("label")!.textContent))!;
      if (!more.some((m) => name.includes(`· ${m.address}`))) await box.click();
    }
    await behave({ gmail: [{ at: "auth", reply: "534 5.7.14 Please log in via your browser" }] });
    await next.getByRole("button", { name: "Manda 2 email" }).click();
    await expect(next.getByRole("heading", { name: "Mi sono fermato" })).toBeVisible({ timeout: 60_000 });
    await expect(next.getByRole("alert")).toContainText(
      "Il servizio di posta non accetta più le nostre email",
    );
    await expect(next).toContainText("Fermo a 0 di 2.");
    expect(fault()).toBe("-");
    await next.getByRole("button", { name: "Riprendi (2 rimasti)" }).click();
    await expect(summaryOf(page)).toHaveText("Partite 2, non partite 0", { timeout: 60_000 });
    for (const { address } of more) expect(await mailsAt(address)).toHaveLength(1);
    await page.goto("/");
    await expect(homeWarning(page)).toHaveCount(0);
  });

  test("Resend: same email, answers go to the reply address; one new attempt with the same key and the same bytes, never two; every refusal told for what it is (AC14, AC16, BR17)", async ({
    page,
  }) => {
    await enter(page);
    await turnOn(page, "Resend");
    const good = await somebody();
    // changing service starts the count of the day again (BR8), with the limit of Resend
    expect(await postEmail(page, f, good)).toMatchObject({ kind: "sent", used: 1, cap: 80 });
    const [mail] = await mailsAt(good.address);
    expect(mail!.from).toEqual({ Name: "Jolanda e Tito", Address: RESEND_ADDRESS });
    expect(mail!.replyTo).toEqual([REPLY_TO]);

    const okay = { status: 200, body: { id: "finto" } };
    const cases: [string, object[], Record<string, unknown>, string, number][] = [
      ["too fast, then accepted", [{ status: 429, body: { name: "rate_limit_exceeded" } }],
        { kind: "sent" }, "sent", 1],
      ["an error after taking it, then accepted", [{ status: 500, body: {}, deliver: true }, okay],
        { kind: "sent" }, "sent", 1],
      ["still at work on the first, then accepted",
        [{ status: 409, body: { name: "concurrent_idempotent_requests" }, deliver: true }, okay],
        { kind: "sent" }, "sent", 1],
      ["two errors", [{ status: 500, body: {}, deliver: true }, { status: 503, html: "<p>down</p>" }],
        { kind: "uncertain" }, "uncertain:resend_http_500", 1],
      ["dropped twice", [{ drop: true, deliver: true }, { drop: true }],
        { kind: "uncertain" }, "uncertain:resend_network_error", 1],
      ["an error, then refused", [{ status: 500, body: {} }, { status: 422, body: { name: "validation_error" } }],
        { kind: "uncertain" }, "uncertain:resend_http_500", 0],
      ["the limit of the day", [{ status: 429, body: { name: "daily_quota_exceeded" } }],
        { kind: "stop", why: "service_limit" }, "failed:limit", 0],
      ["refused", [{ status: 422, body: { name: "validation_error" } }],
        { kind: "failed", reason: "refused" }, "failed:refused", 0],
      ["a page of a firewall", [{ status: 403, html: "<html><body>Access denied</body></html>" }],
        { kind: "failed", reason: "later" }, "failed:later", 0],
    ]; // prettier-ignore
    for (const [what, resend, answer, ledger, arrived] of cases) {
      const to = await somebody();
      await behave({ resend });
      const before = (await divert()).length;
      expect(await postEmail(page, f, to), what).toMatchObject(answer);
      const tries = (await divert()).slice(before);
      expect(tries.length, what).toBeLessThanOrEqual(2);
      expect(tries[0]!["idempotencyKey"], what).toMatch(/^r2y-guest\/[0-9a-f-]{36}$/);
      expect(new Set(tries.map((t) => `${t["idempotencyKey"]} ${t["sha"]}`)).size, what).toBe(1);
      expect(emailLedger(f).at(-1), what).toBe(`${to.firstName} ${ledger}`);
      expect(await mailsAt(to.address), what).toHaveLength(arrived);
      expect(fault(), what).toBe("-");
    }
    // the firewall's page said nothing of the key: Home is quiet (SEC4-2)
    await page.goto("/");
    await expect(homeWarning(page)).toHaveCount(0);
  });

  test("Resend says 403 for the domain: the person reads it, everything stops, Home warns, and Invitati offers no more emails (AC16, AC20)", async ({
    page,
  }) => {
    const to = await somebody();
    await enter(page);
    const sheet = await openEmailSheet(page, `${to.firstName} Finta`);
    await shownEmail(sheet);
    await behave({ resend: [{ status: 403, body: { name: "validation_error" } }] });
    await sendButton(sheet).click();
    await expect(sheet.getByRole("alert")).toContainText(
      "Il servizio di posta non accetta più le nostre email: controlla password, chiave o dominio.",
    );
    await expect(sheet.getByRole("link", { name: "Vai a Servizio email" })).toBeVisible();
    expect(await mailsAt(to.address)).toEqual([]);
    expect(emailLedger(f).at(-1)).toBe(`${to.firstName} failed:configuration`);
    expect(fault()).toBe("resend_http_403");
    await page.goto("/");
    await expect(homeWarning(page)).toContainText("Le email non partono.");
    await page.goto("/invitati");
    await tapOwned(page.getByRole("tab", { name: "Inviti" }));
    await expect(page.getByTestId("invites-tab").getByRole("note")).toContainText(
      "Le email agli invitati non sono accese.",
    );
    const invites = page.getByTestId("invites-tab");
    await expect(invites.getByRole("button", { name: "Manda in chat", exact: true })).toBeVisible();
    await expect(invites.getByRole("button", { name: "Manda gli inviti" })).toHaveCount(0);
  });

  test("nothing of the invitations in the output of the server: no name, address, link or key (BR12)", () => {
    const reached = seen.filter((entry) => SECRETS.some((secret) => entry.text.includes(secret)));
    expect(reached.map((entry) => entry.kind)).toEqual([]);
    const output = readFileSync(process.env["E2E_EMAIL_APP_LOG"]!, "utf8");
    expect(output).toContain("[invite-email]"); // the refusals are there, as codes
    expect(output).not.toMatch(/@example\.test|Prova \d|Jolanda|\/rsvp\/[\w-]{20}/);
  });
});
