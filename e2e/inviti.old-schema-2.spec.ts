/**
 * QA T23 (FEAT-2026-026, REV3-5): the NEW code on the database of release 2: the invitations and the division are there,
 * the archive is not (migration M3 not applied: `supabase db reset --version 20261223200000`). While a deploy runs ahead
 * of its migration, or if that migration fails, sending works as in release 2: the link opens the invitation, Annulla
 * closes it, no video and no "Inviti mandati" are offered, and nothing answers with an error.
 *
 * Only project `old-schema-2` runs this file, only on that database; on another one it FAILS at the guard, it never
 * skips. The schema of before the invitations is `inviti.old-schema.spec.ts`. Invented data only.
 */
import type { Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import {
  answerWith,
  clipboard,
  guestSees,
  lastShared,
  linkMarks,
  openQueue,
  phone,
  queueAt,
  release,
} from "./support/chat";
import { expect, test, uniqueIp } from "./support/fixtures";
import { openGroupChoice } from "./support/guests";
import { queueTitle, seedInvited, watchProblems, type InvitedFamily } from "./support/inviti";
import { addGuest, addRsvpLink } from "./support/seed";

test.describe.configure({ timeout: 120_000 });
test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const GROUP = "Famiglia Esempio";
const TODAY = "today's page";
const row = (page: Page) => page.getByTestId("guest-group").filter({ hasText: GROUP });

async function enter(page: Page, f: InvitedFamily) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await expect(row(page)).toBeVisible();
}

/** Nothing of release 3 on this screen. */
async function noArchive(page: Page) {
  await expect(page.getByText(/Inviti mandati|Da rimandare/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Manda l'invito/ })).toHaveCount(0);
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await expect(page.getByText(/Preparo il video|Scarica il video|Con il video/)).toHaveCount(0);
}

test("the guard: the database really is the one of release 2", async () => {
  const { w } = await seedInvited({ names: ["Anna"], sent: false });
  const db = w.wedding.founderClient;
  expect(
    (await db.from("invite_settings").select("wedding_id")).error,
    "release 2 is there",
  ).toBeNull();
  for (const table of ["sent_invites", "sent_invite_people"] as const) {
    const read = await db.from(table).select("id").limit(1);
    expect(read.error?.code, `${table} must not exist: reset the database before M3`).toBe(
      "PGRST205",
    );
  }
  const prepared = await db.rpc("invite_sent_latest");
  expect(prepared.error?.code).toBe("PGRST202");
});

test("the list, the Inviti tab and its numbers open with no error and nothing of the archive", async ({
  page,
}) => {
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  const problems = watchProblems(page);
  await enter(page, f);
  await expect(row(page)).toContainText(/Condiviso il \d/);
  await noArchive(page);
  await page.getByRole("tab", { name: "Inviti" }).click();
  await expect(page.getByTestId("invite-counts")).toHaveText("Mandati 1 · Da mandare 0");
  await expect(page.getByTestId("invites-tab")).toContainText("Anteprima per Anna e Luca");
  await noArchive(page);
  expect(problems).toEqual([]);
});

test("the sheet of the link sends as in release 2: Copia link and Condividi open the invitation, Annulla and a cancelled share close it, no video is offered", async ({
  page,
  browser,
}, info) => {
  await phone(page);
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  const problems = watchProblems(page);
  await enter(page, f);
  await openGroupChoice(page, GROUP, `Invia il link di ${GROUP}`);
  const sheet = page.getByRole("dialog", { name: `Link di ${GROUP}` });
  await expect(sheet.getByRole("region", { name: "Anteprima dell'invito" })).toContainText(
    "Anna e Luca",
  );
  await noArchive(page);

  await sheet.getByRole("button", { name: "Copia link" }).click();
  const done = sheet.getByRole("status").filter({ hasText: /Link copiato · Condiviso il \d/ });
  await expect(done).toBeVisible();
  expect((await clipboard(page)).endsWith(f.link.path)).toBe(true);
  expect(await linkMarks(f, f.link.linkId)).toBe("shared/open");
  expect(await guestSees(browser, info, f.link.path)).toBe("invite for Anna e Luca");
  await done.getByRole("button", { name: "Annulla" }).click();
  await expect(done).toHaveCount(0);
  await expect.poll(() => linkMarks(f, f.link.linkId)).toBe("-/-");
  expect(await guestSees(browser, info, f.link.path)).toBe(TODAY);

  // the panel is open: the link opens already; cancelled: it does not any more
  await answerWith(page, "hold");
  await sheet.getByRole("button", { name: "Condividi" }).click();
  await lastShared(page, 1);
  await expect.poll(() => linkMarks(f, f.link.linkId)).toBe("shared/open");
  await release(page, "cancel");
  await expect.poll(() => linkMarks(f, f.link.linkId)).toBe("-/-");
  expect(await guestSees(browser, info, f.link.path)).toBe(TODAY);

  await answerWith(page, "done");
  // a tap while the cancelled send is still being closed is ignored: it is repeated until one is taken
  await expect(async () => {
    await sheet.getByRole("button", { name: "Condividi" }).click();
    await lastShared(page, 2);
  }).toPass({ timeout: 20_000 });
  const left = await lastShared(page, 2);
  expect(left.files).toEqual([]);
  expect(left.text).toContain("Ciao Anna e Luca");
  expect(left.text).toContain(f.link.path);
  await expect(
    sheet.getByRole("status").filter({ hasText: /Link condiviso · Condiviso il \d/ }),
  ).toBeVisible();
  expect(await guestSees(browser, info, f.link.path)).toBe("invite for Anna e Luca");
  expect(problems).toEqual([]);
});

test("the queue sends the message alone, person after person, with Annulla; no switch and no video", async ({
  page,
  browser,
}, info) => {
  await phone(page);
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  const marta = await addGuest(f.w, { firstName: "Marta", lastName: "Esempio" });
  const own = await addRsvpLink(f.w, { guestId: marta });
  const problems = watchProblems(page);
  await enter(page, f);
  const queue = await openQueue(page);
  await queueAt(page, queue, GROUP);
  await expect(queue.getByRole("switch")).toHaveCount(0);
  await noArchive(page);
  await queue.getByRole("button", { name: "Manda solo il messaggio" }).click();
  expect((await lastShared(page, 1)).text).toContain(f.link.path);
  await queueAt(page, queue, "Marta Esempio");
  await queue.getByRole("button", { name: "Manda solo il messaggio" }).click();
  const second = await lastShared(page, 2);
  expect(second.files).toEqual([]);
  expect(second.text).toContain(own.path);
  await expect(queueTitle(queue)).toHaveText("Hai mandato tutti i link");
  expect(await guestSees(browser, info, own.path)).toBe("invite for Marta");
  await queue.getByRole("button", { name: "Annulla l'invio di Marta Esempio" }).click();
  await expect(queueTitle(queue)).toHaveText("Marta Esempio");
  await expect.poll(() => linkMarks(f, own.linkId)).toBe("-/-");
  expect(await guestSees(browser, info, own.path)).toBe(TODAY);
  expect(await linkMarks(f, f.link.linkId)).toBe("shared/open");
  expect(problems).toEqual([]);
});
