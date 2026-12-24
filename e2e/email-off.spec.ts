/**
 * QA T17c (project `email-off`: a third `next start` WITHOUT EMAIL_TRANSPORT), AC59, plan row
 * "Email spente".
 *
 * AC map
 *  - AC59  no email goes out; a persistent notice says reminders are only in the app (Home and
 *          Percorso); Promemoria explains instead of offering switches; the email-only options are
 *          hidden or explained (invite by email, recovery link); login and everything else works
 *  - AC5   the invite WITH A CODE is still there
 *  - AC57  "Hai dimenticato il codice?" explains the temporary code of the partner
 *  - AC7   an invite or recovery link found anyway is just "not valid"
 */
import type { Page } from "@playwright/test";
import { EMAIL_OFF_COPY, FORM_COPY, PREVIEW_COPY, RESTORE_COPY } from "@/features/email-texts/copy";
import { loginAs, openLogin } from "./support/auth";
import { expect, newFounder, newSession, serviceClient, test, uniqueIp } from "./support/fixtures";
import { openInviteSheet, phone } from "./support/chat";
import { postEmail, seedEmails } from "./support/email";
import { tapOwned } from "./support/hydration";
import { listMessagesTo } from "./support/mailbox";
import { seedWedding } from "./support/seed";
import { toast } from "./support/toast";
import { uniqueEmail } from "../tests/support/supabase";

test.describe.configure({ timeout: 60_000 });

const banner = "[data-slot=email-off-banner]";
/** The Home says it with its own notice row (FEAT-2026-029), not with the banner of the other pages. */
const homeNotice = (page: Page) =>
  page.locator('main [role="status"] [data-slot="notice-row"]').filter({ hasText: "Le email" });

test("the login works with no email at all and the forgot-code help names the partner's temporary code", async ({
  page,
}) => {
  const w = await seedWedding();
  await openLogin(page, uniqueIp());
  await page.getByText("Hai dimenticato il codice?").click();
  await expect(page.getByTestId("forgot-code-no-email")).toContainText("codice temporaneo");
  await expect(page.getByTestId("recovery-form")).toHaveCount(0);
  await page.getByText("Hai dimenticato il codice?").click(); // close
  expect(await loginAs(page, w.wedding.founder, uniqueIp())).toBe("/");
});

test("Home and Percorso carry the persistent notice; Altro > Promemoria explains instead of offering switches", async ({
  page,
}) => {
  const w = await seedWedding();
  await loginAs(page, w.wedding.founder, uniqueIp());
  await expect(homeNotice(page)).toContainText("Le email sono spente");
  await page.goto("/percorso");
  await expect(page.locator(banner)).toContainText("i promemoria li trovi solo qui nell'app");
  await page.goto("/altro/promemoria");
  await expect(page.getByTestId("email-off-explanation")).toContainText("Le email sono spente");
  await expect(page.getByTestId("pref-reminders")).toHaveCount(0);
  await expect(page.getByTestId("pref-digest")).toHaveCount(0);
});

test("Altro > Invito: no invite by email, but the access with a code works, and nothing is mailed", async ({
  page,
  browser,
}, testInfo) => {
  const w = await seedWedding({ withPartnerB: false });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro/invito");
  await expect(page.getByTestId("invite-email-off")).toBeVisible();
  await expect(page.getByTestId("invite-by-email-form")).toHaveCount(0);

  const email = uniqueEmail("nomail");
  const form = page.getByTestId("create-with-code-form");
  await form.locator("#partner-email").fill(email);
  await form.getByRole("button", { name: "Genera" }).click();
  const code = await form.locator("#partner-code").inputValue();
  await form.getByRole("button", { name: "Crea l'accesso" }).click();
  await expect(page.getByTestId("partner-state-badge")).toHaveText("In attesa");

  const b = await newSession(browser, testInfo);
  expect(await loginAs(b.page, { email, code }, uniqueIp())).toBe("/");
  await b.context.close();
  expect(await listMessagesTo(email)).toHaveLength(0);
});

test("onboarding step 2 hides the email invite and says why", async ({ page }) => {
  const founder = await newFounder();
  await loginAs(page, founder, uniqueIp());
  await page.locator("#you-first-name").fill("Tito");
  await page.getByTestId("step-continue").click();
  await expect(page.getByTestId("partner-email-off")).toBeVisible();
  await expect(page.getByTestId("partner-mode-email")).toHaveCount(0);
  await expect(page.getByTestId("partner-mode-code")).toBeVisible();
  await expect(page.getByTestId("partner-mode-later")).toBeVisible();
});

/**
 * FEAT-2026-020 AC2: with the emails off "Testi delle email" works in full (edit, preview of the draft, save, restore)
 * and a notice says the texts will serve when the emails are switched on. Nothing is mailed. The recovery form is
 * absent here (first test) and the other screens are unchanged (the tests above).
 */
test("Testi delle email with the emails off: the page works in full and says the texts will serve later (FEAT-2026-020 AC2)", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  await loginAs(page, w.wedding.founder, uniqueIp());

  await page.goto("/altro/testi-email");
  await expect(page.getByTestId("email-off-explanation")).toContainText(EMAIL_OFF_COPY.title);
  await expect(page.getByTestId("email-off-explanation")).toContainText(EMAIL_OFF_COPY.long);
  await expect(
    page.getByRole("region", { name: "Le puoi riscrivere" }).getByRole("link"),
  ).toHaveCount(4);
  await expect(page.getByRole("region", { name: "Restano come sono" }).getByRole("link")).toHaveCount(2);

  await page.goto("/altro/testi-email/invito");
  await expect(page.getByText(EMAIL_OFF_COPY.short)).toBeVisible();
  const subject = page.getByRole("textbox", { name: "Oggetto", exact: true });
  await subject.fill("{partner} vi aspetta, {nome}!");
  await page.getByRole("tab", { name: FORM_COPY.tabPreview }).click();
  await expect(page.getByText(PREVIEW_COPY.updated)).toBeVisible();
  await expect(page.getByText(PREVIEW_COPY.sendTestOff)).toBeVisible(); // no "Mandami una prova" yet
  await expect(page.getByRole("button", { name: PREVIEW_COPY.sendTest })).toHaveCount(0);
  await expect(page.frameLocator('iframe[title^="Anteprima"]').locator("h1")).toHaveText(
    "Luca vi aspetta, Anna!",
  );
  await page.getByRole("tab", { name: FORM_COPY.tabText }).click();
  await page.getByRole("button", { name: FORM_COPY.save, exact: true }).click();
  await expect(toast(page, FORM_COPY.savedToast)).toBeVisible();
  const stored = () =>
    serviceClient()
      .from("email_texts")
      .select("subject")
      .eq("wedding_id", w.weddingId)
      .eq("kind", "invite")
      .single();
  expect((await stored()).data?.subject).toBe("{partner} vi aspetta, {nome}!");

  await page.getByRole("button", { name: RESTORE_COPY.button }).click();
  await expect(toast(page, RESTORE_COPY.done)).toBeVisible();
  expect((await stored()).data?.subject).toBeNull();

  // the two security emails open as a preview with the reason, and carry the same notice
  await page.goto("/altro/testi-email/codice-temporaneo");
  await expect(page.getByText(EMAIL_OFF_COPY.short)).toBeVisible();
  await expect(page.getByTestId("security-reason")).toBeVisible();
  expect(await listMessagesTo(w.wedding.founder.email)).toHaveLength(0);
});

test("an invite link or a recovery link has no effect without emails (AC7)", async ({ page }) => {
  await page.goto("/invito/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
  await expect(page.getByTestId("invite-invalid")).toBeVisible();
  await page.goto("/auth/conferma?type=recovery&token_hash=abcdef");
  await expect(page.getByTestId("recovery-link-invalid")).toBeVisible();
  await expect(page.getByTestId("recovery-confirm-form")).toHaveCount(0);
});

/** FEAT-2026-026 AC13, AC3: no command that sends, one line that says why and where, the words can be prepared anyway. */
test("invitations by email: no Manda per email and no Manda a tutti, the reason with the way to switch them on, the texts can still be written, and the route refuses (FEAT-2026-026 AC13)", async ({
  page,
}) => {
  await phone(page); // the video of the sheet is not what is looked at: no pixels
  const f = await seedEmails({ names: ["Anna", "Luca"] });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  const why =
    "Le email agli invitati non sono accese. Puoi mandare il link in chat; le accendi in Opzioni.";
  await expect(page.getByTestId("guest-group").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Manda per email/ })).toHaveCount(0);
  const sheet = await openInviteSheet(page, "Famiglia Esempio");
  await expect(sheet.getByRole("note").filter({ hasText: why })).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Vai a Servizio email" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Manda per email" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await tapOwned(page.getByRole("tab", { name: "Inviti" }));
  const tab = page.getByTestId("invites-tab");
  await expect(tab.getByRole("note").filter({ hasText: why })).toBeVisible();
  // chat is the only way left: one button that says so, and no menu
  await expect(tab.getByRole("button", { name: "Manda in chat", exact: true })).toBeVisible();
  await expect(tab.getByRole("button", { name: "Manda gli inviti" })).toHaveCount(0);
  await tab.getByRole("tab", { name: "Email" }).click();
  await tab.getByRole("button", { name: "Modifica il messaggio" }).click();
  await tab.getByLabel("Oggetto dell'email").fill("Il nostro giorno, {nomi}");
  await tab.getByRole("button", { name: "Salva l'oggetto" }).click();
  const saved = () =>
    f.w.wedding.founderClient.from("invite_texts").select("value").eq("field", "subject").maybeSingle();
  await expect.poll(async () => (await saved()).data?.value).toBe("Il nostro giorno, {nomi}");

  // a page left open since before they were switched off
  const address = `anna.${f.w.weddingId.slice(0, 8)}@example.test`;
  const to = { linkId: f.link.linkId, guestId: f.ids[0]!, address };
  expect(await postEmail(page, f, to)).toEqual({ kind: "stop", why: "off" });
  expect(await listMessagesTo(address)).toHaveLength(0);
});
