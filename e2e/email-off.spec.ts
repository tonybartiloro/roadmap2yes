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
import { EMAIL_OFF_COPY, FORM_COPY, PREVIEW_COPY, RESTORE_COPY } from "@/features/email-texts/copy";
import { loginAs, openLogin } from "./support/auth";
import { expect, newFounder, newSession, serviceClient, test, uniqueIp } from "./support/fixtures";
import { listMessagesTo } from "./support/mailbox";
import { seedWedding } from "./support/seed";
import { toast } from "./support/toast";
import { uniqueEmail } from "../tests/support/supabase";

test.describe.configure({ timeout: 60_000 });

const banner = "[data-slot=email-off-banner]";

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
  await expect(page.locator(banner)).toContainText("Le email sono spente");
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
