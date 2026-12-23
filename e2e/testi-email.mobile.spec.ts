/**
 * QA T12 (FEAT-2026-020), project `mobile` only (QA-15): "Testi delle email" on a phone. The project viewport is 360 px;
 * 320 px is set with `setViewportSize` on the two partners' pages. Specs of other files are not repeated: the list and
 * the menu entry are `altro.spec.ts`; the recovery from the login form (with the server log check) is `partner.spec.ts`;
 * stacked layout, counters, placeholders, the Undo timing and the old-schema panel are component tests.
 *
 * AC map
 *  - AC1  the list says "Predefinito" / "Modificato da te|<nome> il <data>" after a save, and the other partner sees it
 *  - AC3  the form starts from the text in use; the saved text is what the other partner finds
 *  - AC4  the preview shows the DRAFT (unsaved), pinned to a fixed instant (`setNow`), text only, no link, no script
 *  - AC5/6 errors under the field, the first wrong field gets the focus, nothing is saved, a long paste is not cut
 *  - AC8  an emptied field is saved as the default and shown again
 *  - AC9  restore, then Undo from the toast; AC10 conflict (never a silent overwrite), the draft stays copyable
 *  - AC15 no horizontal scroll at 320 and 360 px (also in the preview and in the dialog), keyboard to Save and Restore,
 *         errors tied to their fields, an expired session keeps the draft
 * The date of "Modificato ... il" is the database's (`now()` of the save), not the app clock: it is checked by shape.
 * The Undo expiry (10 s) is proved with fake timers in the component test, never waited out here (QA-13).
 */
import type { Locator, Page } from "@playwright/test";
import { DEFAULT_TEXTS } from "@/domain/email-texts";
import {
  CONFLICT_COPY,
  ERROR_COPY,
  FORM_COPY,
  LIST_COPY,
  PREVIEW_COPY,
  RESTORE_COPY,
  invalidSummary,
} from "@/features/email-texts/copy";
import { loginAs } from "./support/auth";
import { setNow } from "./support/clock";
import { expect, newSession, serviceClient, test, uniqueIp } from "./support/fixtures";
import { waitForMessage } from "./support/mailbox";
import { seedWedding } from "./support/seed";
import { toast } from "./support/toast";

test.describe.configure({ timeout: 120_000 });

/** A Monday: the preview's "fino al" is 7 days later, 15 March. */
const NOW = "2027-03-08T10:00:00Z";

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const textbox = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
const saveButton = (page: Page) => page.getByRole("button", { name: FORM_COPY.save, exact: true });
const restoreButton = (page: Page) => page.getByRole("button", { name: RESTORE_COPY.button });
const savedInvite = async (weddingId: string) =>
  (
    await serviceClient()
      .from("email_texts")
      .select("subject, greeting, body, version")
      .eq("wedding_id", weddingId)
      .eq("kind", "invite")
      .maybeSingle()
  ).data;

async function openPreview(page: Page) {
  await page.getByRole("tab", { name: FORM_COPY.tabPreview }).click();
  await expect(page.getByText(PREVIEW_COPY.updated)).toBeVisible();
  return page.frameLocator('iframe[title^="Anteprima"]');
}

/** Presses Tab until `target` has the focus (at most `max` times): the keyboard reaches it, in order. */
async function tabTo(page: Page, target: Locator, max: number) {
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error(`the keyboard did not reach the control in ${max} Tab presses`);
}

const DRAFT = {
  subject: "{partner} vi aspetta, {nome}!",
  greeting: "Ciao {nome}, benvenuta",
  body: "Prima riga.\nSeconda riga <b>non è grassetto</b>.",
};

for (const width of [360, 320]) {
  test(`main path at ${width} px: edit, preview of the draft, save, the other partner sees it, conflict, restore, Undo`, async ({
    page,
    browser,
    baseURL,
  }, testInfo) => {
    const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
    const partnerB = w.partnerB!;
    await setNow(page.context(), baseURL!, NOW);
    await page.setViewportSize({ width, height: 740 });
    await loginAs(page, w.wedding.founder, uniqueIp());
    await page.goto("/altro/testi-email/invito");
    await expect(page.locator("h1")).toHaveText("Invito al partner");
    expect(await sideways(page), "the form").toBeLessThanOrEqual(0);

    // AC3: the form starts from the text in use, defaults included
    await expect(textbox(page, "Oggetto")).toHaveValue(DEFAULT_TEXTS.invite.subject!);
    await expect(textbox(page, "Saluto")).toHaveValue(DEFAULT_TEXTS.invite.greeting);
    await expect(restoreButton(page)).toHaveCount(0); // already the defaults: no restore command

    // AC4: the preview of the DRAFT, before anything is saved
    await textbox(page, "Oggetto").fill(DRAFT.subject);
    await textbox(page, "Saluto").fill(DRAFT.greeting);
    await textbox(page, "Testo").fill(DRAFT.body);
    await expect(page.getByText(FORM_COPY.unsavedChanges)).toBeVisible();
    const frame = await openPreview(page);
    await expect(page.getByText("Luca vi aspetta, Anna!").first()).toBeVisible(); // the subject line
    await expect(frame.locator("h1")).toHaveText("Luca vi aspetta, Anna!");
    await expect(frame.locator("body")).toContainText("Ciao Anna, benvenuta");
    await expect(frame.locator("body")).toContainText("Seconda riga <b>non è grassetto</b>."); // text, not markup
    await expect(frame.locator("body")).toContainText("fino al 15 marzo"); // the pinned clock
    await expect(frame.locator("b")).toHaveCount(0);
    await expect(frame.locator("[href]")).toHaveCount(0); // AC4: no link goes anywhere
    await expect(frame.locator("script")).toHaveCount(0);
    await expect(page.locator('iframe[title^="Anteprima"]')).toHaveAttribute(
      "sandbox",
      "allow-same-origin",
    );
    expect(await sideways(page), "the preview, page").toBeLessThanOrEqual(0);
    expect(
      await frame.locator("html").evaluate((el) => el.scrollWidth - el.clientWidth),
      "the preview, inside the email",
    ).toBeLessThanOrEqual(0);
    expect(await savedInvite(w.weddingId), "the preview writes nothing").toBeNull();

    // back to the fields: the draft is still there
    await page.getByRole("tab", { name: FORM_COPY.tabText }).click();
    await expect(textbox(page, "Oggetto")).toHaveValue(DRAFT.subject);

    // AC3, AC9: save
    await saveButton(page).click();
    await expect(toast(page, FORM_COPY.savedToast)).toBeVisible();
    await expect(page.getByText(FORM_COPY.unsavedChanges)).toHaveCount(0);
    await expect(restoreButton(page)).toBeVisible();
    expect(await savedInvite(w.weddingId)).toMatchObject({
      subject: DRAFT.subject,
      greeting: DRAFT.greeting,
      body: DRAFT.body,
    });

    // AC1: the list, and the other partner
    await page.goto("/altro/testi-email");
    const editable = page.getByRole("region", { name: "Le puoi riscrivere" });
    await expect(editable.getByRole("link", { name: /Invito al partner/ })).toContainText(
      /Modificato da te il \d{1,2} \p{L}{3}/u,
    );
    await expect(editable.getByText("Predefinito")).toHaveCount(3);
    await expect(page.getByText(LIST_COPY.intro)).toBeVisible();
    expect(await sideways(page), "the list").toBeLessThanOrEqual(0);

    const b = await newSession(browser, testInfo);
    try {
      await b.page.setViewportSize({ width, height: 740 });
      await loginAs(b.page, partnerB.user, uniqueIp());
      await b.page.goto("/altro/testi-email");
      await expect(
        b.page
          .getByRole("region", { name: "Le puoi riscrivere" })
          .getByRole("link", { name: /Invito al partner/ }),
      ).toContainText(/Modificato da Tito il \d{1,2} \p{L}{3}/u);
      await b.page.goto("/altro/testi-email/invito");
      await expect(textbox(b.page, "Oggetto")).toHaveValue(DRAFT.subject);
      expect(await sideways(b.page), "the other partner's form").toBeLessThanOrEqual(0);
    } finally {
      await b.context.close();
    }

    // AC10: the other partner saves while A has the form open; A writes something else and presses Salva
    await page.goto("/altro/testi-email/invito");
    await expect(textbox(page, "Oggetto")).toHaveValue(DRAFT.subject);
    const theirs = "Jolanda: {nome}, ci siamo";
    const wrote = await partnerB.client
      .from("email_texts")
      .update({ subject: theirs })
      .eq("wedding_id", w.weddingId)
      .eq("kind", "invite");
    expect(wrote.error).toBeNull();
    const mine = "Tito: {nome}, ci siamo";
    await textbox(page, "Oggetto").fill(mine);
    await saveButton(page).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(/Jolanda ha modificato questo testo/);
    await dialog.getByRole("button", { name: /cosa è cambiato/i }).click();
    await expect(dialog).toContainText(mine);
    await expect(dialog).toContainText(theirs);
    expect(await sideways(page), "the conflict dialog, page").toBeLessThanOrEqual(0);
    expect(
      await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
      "the conflict dialog, inside",
    ).toBeLessThanOrEqual(0);
    expect((await savedInvite(w.weddingId))?.subject, "never a silent overwrite").toBe(theirs);
    await dialog.getByRole("button", { name: "Annulla" }).click();
    await expect(dialog).toHaveCount(0);
    // the other partner's text is now in the field; what I wrote stays readable and copyable
    await expect(textbox(page, "Oggetto")).toHaveValue(theirs);
    await expect(page.getByText(CONFLICT_COPY.draftSummary)).toBeVisible();
    await expect(page.getByText(CONFLICT_COPY.draftSummary)).toBeFocused();
    await expect(
      page.locator("details[open]").getByLabel(CONFLICT_COPY.draftAria("subject")),
    ).toBeVisible();
    expect(await page.getByLabel(CONFLICT_COPY.draftAria("subject")).inputValue()).toBe(mine);
    expect((await savedInvite(w.weddingId))?.subject).toBe(theirs);

    // AC9: restore, then Undo from the toast
    await restoreButton(page).click();
    await expect(toast(page, RESTORE_COPY.done)).toBeVisible();
    await expect(textbox(page, "Oggetto")).toHaveValue(DEFAULT_TEXTS.invite.subject!);
    await expect(restoreButton(page)).toHaveCount(0);
    expect(await savedInvite(w.weddingId)).toMatchObject({
      subject: null,
      greeting: null,
      body: null,
    });
    await toast(page, RESTORE_COPY.done).getByRole("button", { name: RESTORE_COPY.undo }).click();
    await expect(toast(page, RESTORE_COPY.undone)).toBeVisible();
    await expect(textbox(page, "Oggetto")).toHaveValue(theirs); // the saved texts, not my draft
    await expect(textbox(page, "Testo")).toHaveValue(DRAFT.body);
    expect(await savedInvite(w.weddingId)).toMatchObject({ subject: theirs, body: DRAFT.body });
    expect(await sideways(page), "after Undo").toBeLessThanOrEqual(0);
  });
}

test("errors sit under their fields, the first wrong one takes the focus, nothing is saved and a long paste is not cut (AC5, AC6, AC15)", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  await page.setViewportSize({ width: 320, height: 740 });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro/testi-email/invito");

  // a paste over the limit: the counter says so and the text is whole
  const long = "a".repeat(101);
  await textbox(page, "Oggetto").fill(long);
  await expect(page.getByText(/101\/100/)).toBeVisible();
  await expect(page.getByText("1 carattere di troppo").first()).toBeVisible();
  expect(await textbox(page, "Oggetto").inputValue()).toBe(long);

  await textbox(page, "Oggetto").fill("{nmoe}, ci siamo");
  await textbox(page, "Testo").fill("Scrivi su www.sito.test");
  await saveButton(page).click();
  await expect(page.getByRole("alert").filter({ hasText: invalidSummary(2) })).toBeVisible();
  await expect(textbox(page, "Oggetto")).toBeFocused();
  await expect(textbox(page, "Oggetto")).toHaveAttribute("aria-invalid", "true");
  await expect(textbox(page, "Testo")).toHaveAttribute("aria-invalid", "true");
  await expect(textbox(page, "Oggetto")).toHaveAccessibleDescription(/\{nmoe\}.*non si può usare/);
  await expect(textbox(page, "Testo")).toHaveAccessibleDescription(/indirizzi web/);
  // the message sits right under its field (before the next field), not only in the summary
  const under = await textbox(page, "Oggetto").evaluate((el) => {
    const id = el
      .getAttribute("aria-describedby")!
      .split(" ")
      .find((x) => x.endsWith("-error"))!;
    const msg = document.getElementById(id)!.getBoundingClientRect();
    const field = el.getBoundingClientRect();
    return msg.top >= field.bottom - 1 && msg.top - field.bottom < 120;
  });
  expect(under).toBe(true);
  expect(await savedInvite(w.weddingId), "an invalid save writes nothing").toBeNull();

  await textbox(page, "Oggetto").fill("{nome}, ci siamo");
  await textbox(page, "Testo").fill("Scrivi su di noi");
  await expect(textbox(page, "Oggetto")).not.toHaveAttribute("aria-invalid", "true");
  await saveButton(page).click();
  await expect(toast(page, FORM_COPY.savedToast)).toBeVisible();
  expect(await savedInvite(w.weddingId)).toMatchObject({
    subject: "{nome}, ci siamo",
    body: "Scrivi su di noi",
  });
});

test("an emptied field says it will use the default, is saved as the default and shown again (AC8)", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro/testi-email/invito");
  await textbox(page, "Oggetto").fill("Un oggetto mio");
  await textbox(page, "Saluto").fill("");
  await expect(page.getByText(FORM_COPY.emptyHelp)).toBeVisible();
  await saveButton(page).click();
  await expect(toast(page, FORM_COPY.savedToast)).toBeVisible();
  await expect(textbox(page, "Saluto")).toHaveValue(DEFAULT_TEXTS.invite.greeting);
  expect(await savedInvite(w.weddingId)).toMatchObject({
    subject: "Un oggetto mio",
    greeting: null,
  });
});

test("keyboard only: Tab reaches Salva and Torna al testo predefinito, Enter works them (AC15)", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro/testi-email/invito");
  await textbox(page, "Oggetto").focus();
  await page.keyboard.press("Control+A");
  await page.keyboard.type("Da tastiera, {nome}");
  await tabTo(page, saveButton(page), 30);
  await page.keyboard.press("Enter");
  await expect(toast(page, FORM_COPY.savedToast)).toBeVisible();
  await expect(restoreButton(page)).toBeVisible();
  await tabTo(page, restoreButton(page), 5);
  await expect(restoreButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(toast(page, RESTORE_COPY.done)).toBeVisible();
  expect(await savedInvite(w.weddingId)).toMatchObject({ subject: null });
});

test("an expired session keeps the draft: save and preview say so, and saving works after signing in again (V9, AC15)", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro/testi-email/riepilogo");
  const mine = "Settimana di {nome}, con calma";
  await textbox(page, "Oggetto").fill(mine);

  await page.context().clearCookies(); // the session is gone
  await saveButton(page).click();
  await expect(
    page.getByRole("alert").filter({ hasText: ERROR_COPY.session.slice(0, 22) }),
  ).toBeVisible();
  await expect(textbox(page, "Oggetto")).toHaveValue(mine);
  expect(new URL(page.url()).pathname).toBe("/altro/testi-email/riepilogo");
  expect(
    (
      await serviceClient()
        .from("email_texts")
        .select("subject")
        .eq("wedding_id", w.weddingId)
        .eq("kind", "digest")
        .maybeSingle()
    ).data,
  ).toBeNull();

  await page.getByRole("tab", { name: FORM_COPY.tabPreview }).click();
  // The form's own alert is still there with the same first words: only the preview says "tocca Aggiorna".
  await expect(page.getByText("e poi tocca Aggiorna")).toBeVisible();
  await page.getByRole("tab", { name: FORM_COPY.tabText }).click();
  await expect(textbox(page, "Oggetto")).toHaveValue(mine);

  // "Apri Accesso in un'altra scheda": signing in there, in the same browser, and then Salva here
  const other = await page.context().newPage();
  await loginAs(other, w.wedding.founder, uniqueIp());
  await other.close();
  await saveButton(page).click();
  await expect(toast(page, FORM_COPY.savedToast)).toBeVisible();
  expect(
    (
      await serviceClient()
        .from("email_texts")
        .select("subject")
        .eq("wedding_id", w.weddingId)
        .eq("kind", "digest")
        .single()
    ).data?.subject,
  ).toBe(mine);
});

test("text typed before the page is ready is kept: counter, unsaved notice, preview, tab change and Salva all see it (hydration, FEAT-2026-020)", async ({
  page,
}) => {
  // The JS is held back so the order is certain (a slow phone, or the browser restoring a field after Back/reload):
  // the text lives only in the DOM until React takes over. Found by a CI flake in WebKit, where the preview showed the default.
  const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  await loginAs(page, w.wedding.founder, uniqueIp());
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/_next\/static\/chunks\/.*\.js(\?.*)?$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/altro/testi-email/invito", { waitUntil: "commit" });
  const typed = "Scritto presto, {nome}!";
  await textbox(page, "Oggetto").fill(typed);
  release();
  await page.waitForFunction(() => {
    const field = document.querySelector("input");
    return !!field && Object.keys(field).some((key) => key.startsWith("__reactProps"));
  });

  await expect(textbox(page, "Oggetto")).toHaveValue(typed);
  await expect(page.getByText(`${[...typed].length}/100`)).toBeVisible(); // the counter counts it
  await expect(page.getByText(FORM_COPY.unsavedChanges)).toBeVisible();
  await page.getByRole("tab", { name: FORM_COPY.tabPreview }).click();
  await expect(page.getByText(PREVIEW_COPY.updated)).toBeVisible();
  await expect(page.frameLocator('iframe[title^="Anteprima"]').locator("h1")).toHaveText(
    "Scritto presto, Anna!",
  );
  await page.getByRole("tab", { name: FORM_COPY.tabText }).click();
  await expect(textbox(page, "Oggetto")).toHaveValue(typed); // the tab change keeps it
  await saveButton(page).click();
  await expect(toast(page, FORM_COPY.savedToast)).toBeVisible();
  expect((await savedInvite(w.weddingId))?.subject).toBe(typed);
});

test("Mandami una prova: the unsaved draft arrives at the signed-in address only, marked as a test (FEAT-2026-023)", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro/testi-email/invito");
  await textbox(page, "Oggetto").fill("Vieni con noi, {nome}?");
  await page.getByRole("tab", { name: FORM_COPY.tabPreview }).click();
  // when the preview arrives its subject line pushes this button down by 36 px: a tap across that moment is lost
  await expect(page.getByText(PREVIEW_COPY.updated)).toBeVisible();
  await page.getByRole("button", { name: PREVIEW_COPY.sendTest }).click();
  await expect(page.getByTestId("send-test-outcome")).toContainText(
    `Prova inviata a ${w.wedding.founder.email}.`,
    {
      timeout: 15_000, // a real SMTP send
    },
  );
  const mail = await waitForMessage(w.wedding.founder.email);
  expect(mail.Subject).toBe("[Prova] Vieni con noi, Anna?");
  expect(mail.HTML).not.toMatch(/\shref=/i);
  expect(await savedInvite(w.weddingId)).toBeNull(); // sending saves nothing
});
