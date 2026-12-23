/**
 * QA T13 (FEAT-2026-026, f2-qa QA-1): the NEW code on the database of BEFORE the invitations (migrations M1 and M2 not
 * applied: `supabase db reset --version 20261222200000`). For the minutes in which a deploy runs ahead of its
 * migration (and for a rollback of the database), the app must behave as it does today: the guest page is today's page,
 * the list opens, the card "Inviti" and "Scegli tu" and the archive are not there, sending is the one of today, and
 * nothing answers with an error.
 *
 * Only project `old-schema` runs this file (`playwright.config.ts`), and only in the CI step that resets the database
 * to the old version; run on the current schema it FAILS at the first assertion (the guard), it never skips.
 * Invented data only.
 */
import type { Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { expect, serviceClient, test, uniqueIp } from "./support/fixtures";
import {
  addGuest,
  addGuestGroup,
  addRsvpLink,
  currentRsvpLink,
  seedWedding,
  type SeededWedding,
} from "./support/seed";

test.describe.configure({ timeout: 120_000 });

const start = (): Promise<SeededWedding> =>
  seedWedding({ templateTasks: false, names: { a: "Jolanda", b: "Tito" } });

async function family(w: SeededWedding) {
  const group = await addGuestGroup(w, "Famiglia Rossi");
  const ids: string[] = [];
  for (const name of ["Anna", "Luca"])
    ids.push(await addGuest(w, { firstName: name, lastName: "Rossi", groupId: group }));
  return { group, ids };
}

/** Errors the browser would show: page errors, console errors, failed or 5xx requests. */
function watch(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console: ${m.text()}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 500) problems.push(`${r.status()} ${new URL(r.url()).pathname}`);
  });
  page.on("requestfailed", (r) => problems.push(`failed ${new URL(r.url()).pathname}`));
  return problems;
}

test("the guard: the database really is the old one", async () => {
  for (const table of ["invite_settings", "invite_texts", "rsvp_splits"]) {
    const read = await serviceClient()
      .from(table as never)
      .select("*")
      .limit(1);
    expect(
      read.error,
      `${table} must not exist: the CI step resets the database before M1`,
    ).not.toBeNull();
  }
  const page = await serviceClient().rpc("rsvp_page", { p_token_hash: "\\x" + "00".repeat(32) });
  expect(page.error, "the neutral answer must come from the old function").toBeNull();
  expect(page.data).toEqual({ ok: false });
});

test("the guest page is today's page: no animation layer, no `Rivedi l'invito`, answering works", async ({
  page,
  context,
}) => {
  const w = await start();
  const { group } = await family(w);
  const made = await addRsvpLink(w, { groupId: group }, { shared: true });
  const problems = watch(page);
  const requests: string[] = [];
  page.on("request", (r) => requests.push(new URL(r.url()).pathname));
  await context.setExtraHTTPHeaders({ "x-forwarded-for": uniqueIp() });
  await page.goto(made.path);

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Jolanda e Tito si sposano");
  await expect(page.getByTestId(/^rsvp-person-/)).toHaveCount(2);
  await expect(page.getByRole("button", { name: /^Salta$|^Apri$/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Rivedi l'invito/ })).toHaveCount(0);
  await expect(page.locator("[data-invite], canvas")).toHaveCount(0);
  expect(requests.filter((p) => /invit|three|webgl|scene/i.test(p))).toEqual([]);

  await page.getByRole("button", { name: "Vengono tutti" }).click();
  await page.getByRole("button", { name: "Invia le risposte" }).click();
  await expect(
    page.getByRole("heading", { name: "Grazie! Abbiamo ricevuto le risposte" }),
  ).toBeVisible();
  expect(problems).toEqual([]);
});

test("a link to a person and a dead link behave as today", async ({ page, context }) => {
  const w = await start();
  const mario = await addGuest(w, { firstName: "Marta", lastName: "Verdi" });
  const own = await addRsvpLink(w, { guestId: mario });
  await context.setExtraHTTPHeaders({ "x-forwarded-for": uniqueIp() });
  await page.goto(own.path);
  await expect(page.getByTestId(/^rsvp-person-/)).toHaveCount(1);
  const dead = await page.request.get("/rsvp/" + "a".repeat(43), {
    headers: { "x-forwarded-for": uniqueIp() },
    maxRedirects: 0,
  });
  expect(dead.status()).toBe(404);
});

test("the couple's list opens with no error, without the card `Inviti`, `Scegli tu` or the archive; sending is today's", async ({
  page,
}) => {
  const w = await start();
  const { group } = await family(w);
  await loginAs(page, w.wedding.founder, uniqueIp());
  const problems = watch(page);
  await page.goto("/invitati");
  await expect(page.getByRole("heading", { level: 1, name: "Invitati" })).toBeVisible();
  await expect(page.getByTestId("guest-group").getByText("Nessun link")).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(2); // the two of today (people, tables), no third card
  await expect(page.getByRole("tab", { name: "Inviti" })).toHaveCount(0);
  await expect(
    page.getByText(/Inviti mandati|Da rimandare|Scegli tu|Dividi il gruppo/),
  ).toHaveCount(0);

  // the link sheet: create, copy: "Condiviso il" is written with the two-argument call of today
  await page.getByRole("button", { name: "Invia il link di Famiglia Rossi" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Crea link", exact: true }).click();
  const made = await expect
    .poll(async () => currentRsvpLink(w, { groupId: group }))
    .not.toBeNull()
    .then(() => currentRsvpLink(w, { groupId: group }));
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async () => undefined },
    });
  });
  await sheet.getByRole("button", { name: "Copia link" }).click();
  await expect(sheet.getByRole("status").filter({ hasText: /Condiviso il \d/ })).toBeVisible();
  const shared = await serviceClient()
    .from("rsvp_links")
    .select("shared_at")
    .eq("id", made!.linkId)
    .single();
  expect(shared.data?.shared_at).not.toBeNull();
  await page.keyboard.press("Escape");

  // "Come rispondono": only the two choices of today ("Scegli tu" needs the division, which this database has not)
  await page.getByRole("button", { name: "Azioni del gruppo Famiglia Rossi" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Come rispondono" }).click();
  const choice = page.getByRole("alertdialog");
  await expect(choice.getByRole("radio", { name: "Ognuno per sé" })).toBeVisible();
  await expect(choice.getByRole("radio", { name: "Scegli tu" })).toHaveCount(0);
  expect(problems).toEqual([]);
});
