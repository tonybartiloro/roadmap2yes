/**
 * QA T30 (FEAT-2026-026): the NEW code on the database of release 3: chat, archive and marks are there, the emails to
 * guests are not (migration M4 not applied: `supabase db reset --version 20261224100000`). While a deploy runs ahead of
 * its migration, or if that migration fails, everything of release 3 works and nothing speaks of emails to guests, although
 * the email service is on: no command, no texts, no reason. The route, asked by a page left open, says it is not ready.
 *
 * Only project `old-schema-3` runs this file, only on that database; on another one it FAILS at the guard, it never
 * skips. The older schemas are `inviti.old-schema.spec.ts` and `inviti.old-schema-2.spec.ts`. Invented data only.
 */
import type { Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { archiveOf, expectVideo, guestSees, lastShared, linkMarks, openInviteSheet, phone, videoReady } from "./support/chat";
import { postEmail } from "./support/email";
import { expect, test, uniqueIp } from "./support/fixtures";
import { tapOwned } from "./support/hydration";
import { seedInvited, watchProblems, type InvitedFamily } from "./support/inviti";

test.describe.configure({ timeout: 120_000 });
test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const GROUP = "Famiglia Esempio";
const row = (page: Page) => page.getByTestId("guest-group").filter({ hasText: GROUP });

async function enter(page: Page, f: InvitedFamily) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await expect(row(page)).toBeVisible();
}

/** Nothing of release 4 on this screen. */
async function noEmails(page: Page) {
  await expect(page.getByRole("button", { name: /^Manda per email|^Manda a tutti|^Riprendi|^Manda gli inviti/ })).toHaveCount(0);
  await expect(page.getByText(/email agli invitati|per email/i)).toHaveCount(0);
}

test("the guard: the database really is the one of release 3", async () => {
  const { w } = await seedInvited({ names: ["Anna"], sent: false });
  const db = w.wedding.founderClient;
  expect((await db.from("sent_invites").select("id").limit(1)).error, "release 3 is there").toBeNull();
  const status = await db.from("sent_invites").select("status").limit(1);
  expect(status.error?.code, "no emails in the archive: reset the database before M4").toBe("42703");
  const usage = await db.rpc("invite_email_usage", { p_service: "smtp" });
  expect(usage.error?.code).toBe("PGRST202");
});

test("the list and the Inviti tab open with no error, the numbers are right, and nothing speaks of emails to guests", async ({
  page,
}) => {
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  const problems = watchProblems(page);
  await enter(page, f);
  await noEmails(page);
  await tapOwned(page.getByRole("tab", { name: "Inviti" }));
  await expect(page.getByTestId("invite-counts")).toHaveText("Mandati 0 · Da mandare 1");
  // chat alone: one button, no menu
  await expect(page.getByRole("button", { name: "Manda in chat", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Modifica il messaggio" }).click();
  await expect(page.getByLabel("Messaggio in chat")).toBeVisible();
  await expect(page.getByLabel(/dell'email/)).toHaveCount(0);
  await noEmails(page);
  // FEAT-2026-028: this database has no archive of the save the date either, so no entry point, also from its address
  await expect(page.getByTestId("std-entry")).toHaveCount(0);
  await page.goto("/invitati?scheda=save-the-date");
  await expect(page.getByTestId("invite-counts")).toBeVisible();
  await expect(page.getByTestId("std-entry")).toHaveCount(0);
  await expect(page.getByTestId("save-the-date")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("sending in chat is the one of release 3: the video, the copy in Inviti mandati, Annulla", async ({
  page,
  browser,
}, info) => {
  await phone(page);
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  const problems = watchProblems(page);
  await enter(page, f);
  const sheet = await openInviteSheet(page, GROUP);
  await noEmails(page);
  await videoReady(sheet);
  await sheet.getByRole("button", { name: "Manda l'invito", exact: true }).click();
  expectVideo(await lastShared(page, 1));
  const done = sheet.getByRole("status").filter({ hasText: /Condiviso il \d/ });
  await expect(done).toBeVisible();
  expect(await guestSees(browser, info, f.link.path)).toBe("invite for Anna e Luca");
  await sheet.getByRole("button", { name: /^Inviti mandati/ }).click();
  await expect(sheet.getByRole("button", { name: /Chat · per Anna e Luca · da Jolanda/ })).toBeVisible();
  await sheet.getByRole("button", { name: "Annulla l'invio" }).click();
  await expect.poll(() => linkMarks(f, f.link.linkId)).toBe("-/-");
  expect(await archiveOf(f)).toEqual([]);
  expect(problems).toEqual([]);
});

test("the route is asked all the same: nothing leaves, and the answer is that it is not ready yet", async ({ page }) => {
  const f = await seedInvited({ names: ["Anna"], sent: false });
  await enter(page, f);
  const to = { linkId: f.link.linkId, guestId: f.ids[0]!, address: "anna@example.test" };
  expect(await postEmail(page, f, to)).toEqual({ kind: "stop", why: "not_migrated" });
  expect(await linkMarks(f, f.link.linkId)).toBe("-/-");
});
