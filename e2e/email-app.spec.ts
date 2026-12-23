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
import { seedWedding, type SeededWedding } from "./support/seed";
import { sql } from "../tests/acceptance/support/sql";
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
async function fillResend(page: Page, key: string, address = RESEND_ADDRESS) {
  await field(page, "Indirizzo sul vostro dominio").fill(address);
  await field(page, "Chiave di Resend").fill(key);
  await field(page, "Indirizzo a cui rispondono").fill(REPLY_TO);
  await field(page, "Il tuo codice d'accesso").fill(couple.partnerB!.user.code); // the Resend part is done by partner B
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
    const fresh = (await listMessagesTo(email)).find((m) => !known.has(m.ID));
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
  await expect(page.locator(banner)).toContainText("Le email sono spente"); // Home says it too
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
  await expect(page.locator(banner)).toHaveCount(0); // Home no longer says the emails are off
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
  await page.getByRole("button", { name: "È arrivata, accendi Resend" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Passa a Resend" }).click();
  await expect(status(page)).toContainText(`Le email partono da Resend, da ${RESEND_ADDRESS}.`, {
    timeout: 30_000,
  });
  expect(rows()).toBe("gmail:false:true\nresend:true:true");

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
  await expect(page.locator(banner)).toContainText("Le email sono spente");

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
