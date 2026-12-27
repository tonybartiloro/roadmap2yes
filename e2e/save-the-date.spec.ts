/**
 * QA T4 (FEAT-2026-028): the save the date, on a phone of 360 px and a computer of 1280 px (projects `mobile` and
 * `desktop`). AC1-AC13 and BR2, BR4, BR6 of the brief. Invented data only: Jolanda and Tito are the couple, Anna, Luca
 * and Marta (party only) the guests, Fiesole the town.
 *
 * What a test says left is read from the file and the text given to the phone's panel, the clipboard and the downloaded
 * file; the encoder and the panel are the stand-ins of the invitation specs (`support/chat.ts`). No fixed wait.
 */
import { openAllGroups, openTask } from "./support/percorso";
import { readFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { axeFindings, describeFindings } from "./support/axe";
import {
  answerWith,
  clipboard,
  guestSees,
  lastShared,
  openInviteSheet,
  phone,
  videoReady,
  type Shared,
} from "./support/chat";
import { createUser, expect, serviceClient, test, uniqueIp } from "./support/fixtures";
import { tapOwned } from "./support/hydration";
import { noSidewaysScroll, smallTargets, watchProblems } from "./support/inviti";
import { withPlannerReads } from "./support/reader";
import { sql } from "../tests/acceptance/support/sql";
import {
  addGuest,
  addGuestGroup,
  addRsvpLink,
  chooseDate,
  chooseLocation,
  moveDate,
  seedWedding,
} from "./support/seed";

test.describe.configure({ timeout: 90_000 });
test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const DATES = ["2028-06-12", "2028-07-08"] as const;
const GROUP = "Famiglia Esempio";
const STEP = "Mandare il save the date";
const CHANGED = "Il save the date che avete mandato diceva 12 giugno 2028";
const PREFIX = "Attenzione, è cambiato qualcosa: ";

async function seed(options: { step?: boolean; date?: boolean; guests?: boolean } = {}) {
  const w = await seedWedding({
    templateTasks: options.step === true,
    names: { a: "Jolanda", b: "Tito" },
    scenarios:
      options.date === false
        ? []
        : DATES.map((date_from) => ({ kind: "fixed", date_from, label: "Prova" })),
  });
  if (options.date !== false) await chooseDate(w, DATES[0]);
  await chooseLocation(w, "Villa Aurora", "Fiesole");
  if (options.guests === false) return { w, path: "" };
  const groupId = await addGuestGroup(w, GROUP);
  for (const firstName of ["Anna", "Luca", "Marta"]) {
    const id = await addGuest(w, { firstName, lastName: "Esempio", groupId });
    if (firstName === "Marta") {
      const marked = await w.wedding.founderClient
        .from("guests")
        .update({ party_only: true })
        .eq("id", id);
      if (marked.error) throw new Error(`seed: party only: ${marked.error.message}`);
    }
  }
  const link = await addRsvpLink(w, { groupId });
  return { w, path: link.path };
}
type Seeded = Awaited<ReturnType<typeof seed>>;

/** Logged in, with the animated previews held still: the pixels are looked at elsewhere, and CI keeps its time. */
async function enter(page: Page, f: Seeded, url = "/invitati") {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto(url);
}

const sheetOf = (page: Page) => page.getByTestId("save-the-date");
const card = (sheet: Locator) => sheet.getByRole("region", { name: "Anteprima del save the date" });
const rows = (sheet: Locator) => sheet.getByTestId("std-sent-row");
const message = (sheet: Locator) => sheet.getByTestId("std-message");
const button = (root: Locator, name: string) => root.getByRole("button", { name, exact: true });
const messageBox = (sheet: Locator) => sheet.getByLabel("Messaggio in chat", { exact: true });
const phraseBox = (sheet: Locator) => sheet.getByLabel("Frase sulla cartolina", { exact: true });
const version = (sheet: Locator, name: "Matrimonio" | "Party") =>
  sheet
    .getByRole("radiogroup", { name: "Save the date per" })
    .getByText(name, { exact: true })
    .click();

/** The Inviti tab, then the entry point. */
async function openFromInvites(page: Page, label = "Prepara il save the date"): Promise<Locator> {
  await tapOwned(page.getByRole("tab", { name: "Inviti" }));
  await page.getByTestId("std-entry").getByRole("button", { name: label }).click();
  const sheet = sheetOf(page);
  await expect(sheet.getByTestId("std-audience")).toBeVisible();
  return sheet;
}

async function close(page: Page) {
  await page.keyboard.press("Escape");
  await expect(sheetOf(page)).toHaveCount(0);
}

async function prepare(sheet: Locator, action = "Manda in chat") {
  await button(sheet, "Prepara il video").click();
  await videoReady(sheet, action);
}

/** One MP4 with a name that says nothing about anybody, and nothing else. */
function expectCardVideo(share: Shared) {
  expect(share.files).toHaveLength(1);
  expect(share.files[0]).toMatchObject({
    name: "save-the-date.mp4",
    type: "video/mp4",
    ftyp: true,
    indexFirst: true,
  });
  expect(share.files[0]!.size).toBeGreaterThan(12 * 30 * 1500);
  expect(share.files[0]!.size).toBeLessThanOrEqual(15_000_000);
}

async function sends(f: Seeded) {
  const read = await f.w.wedding.founderClient
    .from("sent_save_the_dates")
    .select("*")
    .order("sent_at");
  if (read.error) throw new Error(`sends: ${read.error.message}`);
  return read.data;
}

async function stepStatus(f: Seeded) {
  const read = await f.w.wedding.founderClient
    .from("tasks")
    .select("status, deleted_at")
    .eq("template_key", "save-the-date")
    .single();
  if (read.error) throw new Error(`step: ${read.error.message}`);
  return read.data.deleted_at ? "deleted" : read.data.status;
}

/** Every row of the invitations of this wedding, every column (read in the local database, past the API grants). */
function invitationRows(f: Seeded): string {
  const id = f.w.weddingId;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("not a wedding id");
  return ["rsvp_links", "sent_invites", "sent_invite_people", "invite_settings"]
    .map((table) =>
      sql(
        `select '${table}: ' || coalesce(json_agg(t order by t::text), '[]') from public.${table} t where wedding_id = '${id}'`,
      ),
    )
    .join("\n");
}

async function openStep(page: Page): Promise<Locator> {
  await expect(page.getByRole("heading", { level: 1, name: "Percorso" })).toBeVisible();
  await openAllGroups(page);
  return openTask(page, STEP);
}

/** Right after a resize from a computer's width, the page's navigation still has its old layout for a frame. */
const reflowed = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    )
    .toBeLessThanOrEqual(0);

async function fits(page: Page, root: Locator, selector: string) {
  await reflowed(page);
  await noSidewaysScroll(page);
  expect(
    await root.evaluate((el) => el.scrollWidth - el.clientWidth),
    "the sheet scrolls sideways",
  ).toBeLessThanOrEqual(0);
  expect(await smallTargets(page, selector)).toEqual([]);
}

// ------------------------------------------------------------------------------------------ the whole path

test("from the step to the chat: the card, the video, one message, the row, Com'era, Annulla, and the step marked done by hand (AC1, AC2, AC6, AC7, AC9, AC11)", async ({
  page,
}, info) => {
  await phone(page);
  const f = await seed({ step: true });
  const problems = watchProblems(page);
  await enter(page, f, "/percorso");
  const task = await openStep(page);
  await task.getByRole("link", { name: "Prepara il save the date" }).click();
  const sheet = sheetOf(page);
  await expect(sheet.getByRole("heading", { name: "Save the date", exact: true })).toBeVisible();

  // AC2: the card
  for (const words of [
    "Save the date",
    "Una data da segnare: ci sposiamo!",
    "Jolanda",
    "Tito",
    "lunedì 12 giugno 2028",
    "Fiesole",
  ]) {
    await expect(card(sheet)).toContainText(words);
  }
  await expect(card(sheet)).not.toContainText(
    /Anna|Luca|Marta|Villa Aurora|Luogo da confermare|\d\d[.:]\d\d|rsvp/,
  );
  // AC7: who each version is for
  const audience = sheet.getByTestId("std-audience");
  await expect(audience).toContainText("Matrimonio: 2 persone");
  await expect(audience).toContainText("L'app non sa a chi è arrivata");
  await button(audience, "Vedi i nomi").click();
  // by name inside the group, and nobody else (QA-1)
  await expect(audience.getByRole("listitem")).toHaveText([
    `Anna Esempio · ${GROUP}`,
    `Luca Esempio · ${GROUP}`,
  ]);
  await version(sheet, "Party");
  await expect(audience).toContainText("Party: 1 persona");
  await expect(audience.getByRole("listitem")).toHaveText([`Marta Esempio · ${GROUP}`]);
  await expect(card(sheet)).toContainText("Una sera da segnare: si festeggia insieme!");
  await expect(message(sheet)).toContainText("La data da segnare per il party:");
  await version(sheet, "Matrimonio");

  const text = (await message(sheet).textContent())!;
  expect(text).toMatch(
    /^Ci sposiamo! La data da segnare: .*12 giugno 2028, Fiesole\. .* Jolanda e Tito$/,
  );
  expect(text).not.toMatch(/https?:|rsvp|\{|Anna|Luca/);

  await prepare(sheet);
  expect(await sends(f)).toEqual([]); // making the video records nothing
  await button(sheet, "Manda in chat").click();
  const left = await lastShared(page, 1);
  expectCardVideo(left);
  expect(left.text).toBe(text);
  expect(await clipboard(page)).toBe(text);
  await expect(rows(sheet)).toHaveCount(1);
  await expect(rows(sheet)).toContainText(/Matrimonio · \d+ \S+ · da Jolanda/);
  await expect(sheet).toContainText("Segnato come mandato");

  // AC6: the same video again, without making it again; still one row
  await expect(button(sheet, "Manda in chat")).toBeEnabled();
  await button(sheet, "Manda in chat").click();
  expectCardVideo(await lastShared(page, 2));
  await expect.poll(async () => (await sends(f)).length).toBe(2);
  await expect(rows(sheet)).toHaveCount(1);

  // AC9: as it was
  await rows(sheet)
    .getByRole("button", { name: /^Com'era: Matrimonio, / })
    .click();
  const copy = sheet.getByTestId("std-sent-copy");
  await expect(copy).toContainText("lunedì 12 giugno 2028");
  await expect(copy).toContainText("Save the date");
  await expect(copy).toContainText(text);
  await expect(copy).toContainText("Mandato con il video.");
  // the whole card is there, date and town too: nothing to scroll inside its box (QA-2)
  expect(
    await copy.locator("> div").evaluate((box) => box.scrollHeight - box.clientHeight),
  ).toBeLessThanOrEqual(1);
  await info.attach("com-era", { body: await copy.screenshot(), contentType: "image/png" });

  // AC11: sending did not complete the step; it is done only by the tap, with its Annulla
  expect(await stepStatus(f)).toBe("todo");
  const step = sheet.getByTestId("std-step");
  await button(step, "Segna la tappa come fatta").click();
  await expect(step).toContainText("Tappa segnata come fatta.");
  expect(await stepStatus(f)).toBe("done");
  await button(step, "Annulla").click();
  await expect(step).toContainText("La tappa è di nuovo da fare.");
  expect(await stepStatus(f)).toBe("todo");

  // BR6: Annulla takes the rows back, the last send first
  const annulla = rows(sheet).getByRole("button", { name: /^Annulla l'invio: Matrimonio, / });
  await annulla.click();
  await expect.poll(async () => (await sends(f)).length).toBe(1);
  await expect(rows(sheet)).toHaveCount(1);
  await annulla.click();
  await expect(rows(sheet)).toHaveCount(0);
  expect(await sends(f)).toEqual([]);
  await expect(step.getByRole("button", { name: "Segna la tappa come fatta" })).toHaveCount(0);

  // the address that opened the sheet goes with it: a reload does not open it again
  await close(page);
  await expect(page).toHaveURL(/\/invitati$/);
  await expect(page.getByTestId("std-entry")).toContainText("Facoltativo");
  expect(problems).toEqual([]);
});

test("Manda una prova: the same card and message to oneself, and nothing is recorded (FEAT-2026-033 AC1-AC5)", async ({
  page,
}, info) => {
  await phone(page);
  const f = await seed({ step: true });
  const problems = watchProblems(page);
  await enter(page, f);
  const sheet = await openFromInvites(page);
  await messageBox(sheet).fill("Prova: {data}. {sposi}");
  const text = (await message(sheet).textContent())!;
  const open = button(sheet, "Manda una prova");
  await open.click();
  const trial = page.getByTestId("std-test");
  await expect(trial.getByRole("heading", { name: "Manda una prova" })).toBeFocused();
  await expect(trial.getByTestId("std-test-arrives")).toContainText(text);
  await videoReady(trial, "Condividi la prova");
  await button(trial, "Condividi la prova").click();
  const tried = await lastShared(page, 1);
  expectCardVideo(tried);
  expect(tried.text).toBe(text);
  await expect(trial.getByRole("status")).toContainText("Non l'ho segnata tra i save the date mandati.");
  await info.attach("prova", { body: await page.screenshot(), contentType: "image/png" });

  // the other two channels
  await trial.getByRole("radio", { name: /WhatsApp/ }).click();
  const link = await trial.getByRole("link", { name: "Apri WhatsApp" }).getAttribute("href");
  expect(new URL(link!).searchParams.get("text")).toBe(text);
  await trial.getByRole("radio", { name: /Copia/ }).click();
  await button(trial, "Copia messaggio").click();
  expect(await clipboard(page)).toBe(text);

  const own = page.viewportSize()!;
  for (const width of [320, own.width]) {
    await page.setViewportSize({ width, height: own.height });
    await fits(page, trial, '[data-testid="std-test"]');
    const found = await axeFindings(page, { include: '[data-testid="std-test"]' });
    expect(found, describeFindings(found)).toEqual([]);
  }
  await page.keyboard.press("Escape");
  await expect(trial).toHaveCount(0);
  await expect(open).toBeFocused();

  // nothing left a trace: no row, the step to do, the text still being written
  expect(await sends(f)).toEqual([]);
  await expect(rows(sheet)).toHaveCount(0);
  expect(await stepStatus(f)).toBe("todo");
  await expect(messageBox(sheet)).toHaveValue("Prova: {data}. {sposi}");

  // the video of the trial is the one that leaves, ready at once
  await expect(button(sheet, "Manda in chat")).toBeEnabled();
  await button(sheet, "Manda in chat").click();
  expect((await lastShared(page, 2)).files[0]!.size).toBe(tried.files[0]!.size);
  await expect(rows(sheet)).toHaveCount(1);
  expect(problems).toEqual([]);
});

test("where files cannot be shared: Scarica il video, then only L'ho mandato records it (AC6, AC9)", async ({
  page,
}) => {
  await phone(page, { share: "text" });
  const f = await seed();
  await enter(page, f);
  const sheet = await openFromInvites(page);
  await prepare(sheet, "Scarica il video");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button(sheet, "Scarica il video").click(),
  ]);
  expect(download.suggestedFilename()).toBe("save-the-date.mp4");
  expect((await readFile(await download.path())).subarray(4, 8).toString("latin1")).toBe("ftyp");
  expect(await clipboard(page)).toBe(await message(sheet).textContent());
  await expect(sheet).toContainText("Poi tocca L'ho mandato.");
  expect(await sends(f)).toEqual([]);
  await button(sheet, "L'ho mandato").click();
  await expect(rows(sheet)).toHaveCount(1);
  expect(await sends(f)).toMatchObject([
    { channel: "video", event: "wedding", town: "Fiesole", date: DATES[0] },
  ]);
});

test("a cancelled or failed share and a copy record nothing; the message alone records one (AC6, AC9)", async ({
  page,
}) => {
  await phone(page);
  const f = await seed();
  await enter(page, f);
  const sheet = await openFromInvites(page);
  await prepare(sheet);
  await answerWith(page, "cancel");
  await button(sheet, "Manda in chat").click();
  await lastShared(page, 1);
  await expect(button(sheet, "Manda in chat")).toBeEnabled();
  await answerWith(page, "fail");
  await button(sheet, "Manda in chat").click();
  await lastShared(page, 2);
  await expect(sheet.getByRole("alert")).toHaveText("Non è partito. Riprova o scarica il video.");
  await button(sheet, "Copia messaggio").click();
  await expect(sheet).toContainText("Copiare il testo non segna l'invio.");
  expect(await sends(f)).toEqual([]);
  await expect(rows(sheet)).toHaveCount(0);

  await answerWith(page, "done");
  await button(sheet, "Manda solo il messaggio").click();
  expect((await lastShared(page, 3)).files).toEqual([]);
  await expect(rows(sheet)).toHaveCount(1);
  expect(await sends(f)).toMatchObject([{ channel: "message" }]);
});

test("a browser that cannot make the video says so, and the message can leave (AC6)", async ({
  page,
}) => {
  await phone(page, { encoder: "missing" });
  const f = await seed();
  await enter(page, f);
  const sheet = await openFromInvites(page);
  await button(sheet, "Prepara il video").click();
  await expect(sheet.getByRole("alert")).toHaveText(
    "Questo browser non riesce a creare il video. Puoi mandare solo il messaggio.",
  );
  await expect(button(sheet, "Manda in chat")).toBeDisabled();
  await button(sheet, "Manda solo il messaggio").click();
  await expect(rows(sheet)).toHaveCount(1);
});

// ------------------------------------------------------------------------------------------ the invitations

test("the save the date touches nothing of the invitations: same rows, same numbers, same guest page (AC3, AC8)", async ({
  page,
  browser,
}, info) => {
  await phone(page);
  const f = await seed();
  await enter(page, f);
  const nothingSent = invitationRows(f);
  // one invitation really sent first, so that there is something that could change
  const invite = await openInviteSheet(page, GROUP);
  await videoReady(invite);
  await button(invite, "Manda l'invito").click();
  await expect(invite.getByRole("status").filter({ hasText: /Condiviso il \d/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await tapOwned(page.getByRole("tab", { name: "Inviti" }));
  const counts = page.getByTestId("invite-counts");
  await expect(counts).toHaveText(/Mandati 1/);
  const numbers = await counts.textContent();
  const before = invitationRows(f);
  expect(before, "the fingerprint sees a send").not.toBe(nothingSent);
  const guest = await guestSees(browser, info, f.path);

  await page.reload();
  const sheet = await openFromInvites(page);
  // another style and other colours than the invitations (AC3)
  await sheet.getByRole("radiogroup", { name: "Stile" }).getByText("Fedi", { exact: true }).click();
  await expect(card(sheet).locator("[data-style]").first()).toHaveAttribute("data-style", "fedi");
  await prepare(sheet);
  await button(sheet, "Manda in chat").click();
  await expect(rows(sheet)).toHaveCount(1);
  await version(sheet, "Party");
  await button(sheet, "Manda solo il messaggio").click();
  await expect(rows(sheet)).toHaveCount(2);
  expect(invitationRows(f)).toBe(before);
  await rows(sheet)
    .first()
    .getByRole("button", { name: /^Annulla l'invio/ })
    .click();
  await expect(rows(sheet)).toHaveCount(1);
  expect(invitationRows(f)).toBe(before);

  await close(page);
  await page.reload();
  await tapOwned(page.getByRole("tab", { name: "Inviti" }));
  await expect(counts).toHaveText(numbers!);
  expect(invitationRows(f)).toBe(before);
  expect(await guestSees(browser, info, f.path)).toBe(guest);
});

test("with no save the date sent, the invitation leaves with the same steps and nothing asks for one (AC12)", async ({
  page,
}) => {
  await phone(page);
  const f = await seed({ step: true });
  await enter(page, f);
  await expect(page.getByTestId("guest-group").first()).toBeVisible();
  await expect(page.getByText(/save the date/i)).toHaveCount(0);

  const invite = await openInviteSheet(page, GROUP);
  await expect(page.getByText(/save the date/i)).toHaveCount(0);
  await videoReady(invite);
  await button(invite, "Manda l'invito").click(); // one tap: no question in between
  await lastShared(page, 1);
  await expect(invite.getByRole("status").filter({ hasText: /Condiviso il \d/ })).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await page.keyboard.press("Escape");

  await tapOwned(page.getByRole("tab", { name: "Inviti" }));
  await expect(page.getByTestId("invite-counts")).toHaveText("Mandati 1 · Da mandare 0");
  const entry = page.getByTestId("std-entry");
  await expect(entry).toContainText("Facoltativo");
  // the only mention of the save the date is its own quiet entry point
  const mentions = page.getByText(/save the date/i).filter({ visible: true });
  await expect(mentions).toHaveCount(
    await entry
      .getByText(/save the date/i)
      .filter({ visible: true })
      .count(),
  );
  await expect(entry.getByRole("heading", { level: 2, name: "Save the date" })).toBeVisible();
  await expect(page.getByTestId("inv-std-changed")).toHaveCount(0);
  await expect(entry.getByRole("button", { name: "Prepara il save the date" })).toBeVisible();
  await expect(entry.getByRole("note")).toHaveCount(0);
  await expect(entry.getByRole("alert")).toHaveCount(0);
  expect(await sends(f)).toEqual([]);
});

// ------------------------------------------------------------------------------------------ the step

test("Non lo mandiamo takes the step away with Annulla; the sheet stays in the Inviti tab and proposes no step (AC13)", async ({
  page,
}) => {
  await phone(page);
  const f = await seed({ step: true });
  await enter(page, f, "/percorso");
  const stepRow = page.getByTestId("task-row").filter({ hasText: STEP });
  let task = await openStep(page);
  // FEAT-2026-032: the sheet on a phone, the column on a computer
  const wide = page.viewportSize()!.width >= 1024;
  const shown = `[data-testid="task-${wide ? "panel" : "sheet"}"]`;
  await fits(page, task, shown);
  const found = await axeFindings(page, { include: shown });
  expect(found, describeFindings(found)).toEqual([]);

  await button(task, "Non lo mandiamo").click();
  // the column goes on with another task, the sheet closes
  if (wide) await expect(task).not.toContainText(STEP);
  else await expect(task).toHaveCount(0);
  await expect(stepRow).toHaveCount(0);
  await expect.poll(() => stepStatus(f)).toBe("deleted");
  const toast = page.locator("[data-sonner-toast]").filter({ hasText: `«${STEP}» eliminato.` });
  await toast.getByRole("button", { name: "Annulla" }).click();
  await expect.poll(() => stepStatus(f)).toBe("todo");
  await expect(stepRow).toHaveCount(1);

  await page.reload();
  task = await openStep(page);
  await button(task, "Non lo mandiamo").click();
  await expect.poll(() => stepStatus(f)).toBe("deleted");
  await page.reload();
  await expect(page.getByTestId("task-row").first()).toBeAttached();
  await expect(stepRow).toHaveCount(0);

  // changed their mind: the sheet is still there
  await page.goto("/invitati");
  const sheet = await openFromInvites(page);
  await button(sheet, "Manda solo il messaggio").click();
  await expect(rows(sheet)).toHaveCount(1);
  await expect(sheet.getByRole("button", { name: "Segna la tappa come fatta" })).toHaveCount(0);
});

// ------------------------------------------------------------------------------------------ what changes

test("the date changes after a send: said in Riepilogo and in the sheet, the message warns, Com'era does not change, a new send clears it (AC9, AC10)", async ({
  page,
}) => {
  await phone(page);
  const f = await seed();
  await enter(page, f);
  let sheet = await openFromInvites(page);
  await button(sheet, "Manda solo il messaggio").click();
  await expect(rows(sheet)).toHaveCount(1);
  await expect(sheet.getByTestId("std-changed")).toHaveCount(0);

  await moveDate(f.w, DATES[1]);
  await page.reload();
  await tapOwned(page.getByRole("tab", { name: "Inviti" }));
  await expect(page.getByTestId("std-entry-changed")).toHaveText(
    `${CHANGED}. Mandatene uno nuovo.`,
  );
  // said in the Riepilogo too, with the way to the box
  const notice = page.getByTestId("inv-std-changed");
  await expect(notice).toContainText(`${CHANGED}. Mandatene uno nuovo.`);
  await notice.getByRole("button", { name: "Vai al save the date" }).click();
  await expect(page.locator("#inv-std")).toBeFocused();
  expect(await sends(f)).toHaveLength(1); // nothing left by itself
  sheet = await openFromInvites(page);
  await expect(sheet.getByTestId("std-changed")).toHaveText(`${CHANGED}. Mandatene uno nuovo.`);
  await expect(message(sheet)).toContainText(PREFIX);
  expect(await message(sheet).textContent()).toContain("8 luglio 2028");
  await expect(card(sheet)).toContainText("8 luglio 2028");
  await rows(sheet)
    .getByRole("button", { name: /^Com'era/ })
    .click();
  await expect(sheet.getByTestId("std-sent-copy")).toContainText("12 giugno 2028");
  await expect(sheet.getByTestId("std-sent-copy")).not.toContainText("8 luglio");

  await button(sheet, "Manda solo il messaggio").click();
  expect((await lastShared(page, 1)).text!.startsWith(PREFIX)).toBe(true);
  await expect(rows(sheet)).toHaveCount(2);
  await expect(sheet.getByTestId("std-changed")).toHaveCount(0);
  await close(page);
  await expect(page.getByTestId("std-entry-changed")).toHaveCount(0);
  await expect(page.getByTestId("inv-std-changed")).toHaveCount(0);
});

test("the date changes with the sheet open: back in view, the card and the message are the new ones and the old video is gone (BR4)", async ({
  page,
}) => {
  await phone(page);
  const f = await seed();
  await enter(page, f);
  const sheet = await openFromInvites(page);
  await prepare(sheet);
  await moveDate(f.w, DATES[1]);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(card(sheet)).toContainText("8 luglio 2028");
  await videoReady(sheet, "Manda in chat");
  await button(sheet, "Manda in chat").click();
  expect((await lastShared(page, 1)).text).toContain("8 luglio 2028");
  await expect.poll(() => sends(f)).toMatchObject([{ date: DATES[1] }]);
});

// ------------------------------------------------------------------------------------------ texts

test("the texts stay after closing and reloading, per version; a send and Torna al testo predefinito clear them (AC4, plan P3)", async ({
  page,
}) => {
  await phone(page);
  const f = await seed();
  await enter(page, f);
  let sheet = await openFromInvites(page);
  const original = await messageBox(sheet).inputValue();
  await phraseBox(sheet).fill("Segnatevi questo giorno");
  await messageBox(sheet).fill("Il {data} teniamoci liberi. {sposi}");
  await version(sheet, "Party");
  await expect(messageBox(sheet)).not.toHaveValue(/teniamoci/);
  await messageBox(sheet).fill("Si balla il {data}");

  await close(page);
  sheet = await openFromInvites(page);
  await expect(phraseBox(sheet)).toHaveValue("Segnatevi questo giorno");
  await expect(messageBox(sheet)).toHaveValue("Il {data} teniamoci liberi. {sposi}");
  await page.reload();
  sheet = await openFromInvites(page);
  await expect(messageBox(sheet)).toHaveValue("Il {data} teniamoci liberi. {sposi}");
  await expect(card(sheet)).toContainText("Segnatevi questo giorno");
  await version(sheet, "Party");
  await expect(messageBox(sheet)).toHaveValue("Si balla il {data}");

  await version(sheet, "Matrimonio");
  await button(sheet, "Manda solo il messaggio").click();
  expect((await lastShared(page, 1)).text).toContain("teniamoci liberi. Jolanda e Tito");
  await expect(rows(sheet)).toHaveCount(1);
  // the next time it starts from what left (AC4)
  await page.reload();
  sheet = await openFromInvites(page);
  await expect(messageBox(sheet)).toHaveValue("Il {data} teniamoci liberi. {sposi}");
  await sheet.getByRole("button", { name: "Torna al testo predefinito" }).last().click();
  await expect(messageBox(sheet)).toHaveValue(original);
  await close(page);
  sheet = await openFromInvites(page);
  await expect(messageBox(sheet)).toHaveValue("Il {data} teniamoci liberi. {sposi}"); // the last sent again
});

test("a placeholder that does not exist here or a text too long stops the send and says which (AC4)", async ({
  page,
}) => {
  await phone(page);
  const f = await seed();
  await enter(page, f);
  const sheet = await openFromInvites(page);
  const stopped = async () => {
    for (const name of ["Manda solo il messaggio", "Copia messaggio"])
      await expect(button(sheet, name)).toBeDisabled();
    await expect(message(sheet)).toHaveCount(0);
    await expect(sheet).toContainText("Per mandare, correggi il testo segnato qui sopra.");
  };
  await messageBox(sheet).fill("Ci vediamo alle {ora}");
  await expect(sheet).toContainText("Il save the date non dice l'ora: togli «{ora}».");
  await stopped();
  await messageBox(sheet).fill("Ciao {nomi}");
  await expect(sheet).toContainText("La cartolina è uguale per tutti: togli «{nomi}».");
  await stopped();
  await messageBox(sheet).fill("a".repeat(501));
  await expect(sheet).toContainText("Troppo lungo: massimo 500 caratteri.");
  await stopped();
});

test("without a date there is nothing to send, with the reason and the way to Data e location (BR2)", async ({
  page,
}) => {
  await phone(page);
  const f = await seed({ date: false, guests: false });
  await enter(page, f);
  const sheet = await openFromInvites(page);
  await expect(sheet).toContainText("Senza la data non posso preparare la cartolina da mandare.");
  await expect(sheet.getByRole("link", { name: "Vai a Data e location" }).first()).toHaveAttribute(
    "href",
    "/scelte/date",
  );
  await expect(button(sheet, "Prepara il video")).toBeDisabled();
  await expect(button(sheet, "Manda solo il messaggio")).toBeDisabled();
  // no guests: the wedding's version alone (AC1)
  await expect(sheet).toContainText("Save the date per: Matrimonio");
  await expect(sheet.getByRole("radiogroup", { name: "Save the date per" })).toHaveCount(0);
});

// ------------------------------------------------------------------------------------------ who, and how it looks

test("a member who can only read sees the preview and what was sent, and finds nothing to make, send or undo (brief, Users)", async ({
  page,
}) => {
  await phone(page);
  const f = await seed({ step: true });
  await enter(page, f);
  const sheet = await openFromInvites(page);
  await button(sheet, "Manda solo il messaggio").click();
  await expect(rows(sheet)).toHaveCount(1);
  await page.context().clearCookies();
  await withPlannerReads(
    async () => {
      const reader = await createUser();
      const joined = await serviceClient()
        .from("memberships")
        .insert({ wedding_id: f.w.weddingId, user_id: reader.id, role: "planner" });
      if (joined.error) throw new Error(joined.error.message);
      await loginAs(page, reader, uniqueIp());
      await page.goto("/invitati");
      const his = await openFromInvites(page, "Vedi il save the date");
      await expect(card(his)).toContainText("lunedì 12 giugno 2028");
      await expect(message(his)).toContainText("Ci sposiamo!");
      await expect(rows(his)).toHaveCount(1);
      await rows(his)
        .getByRole("button", { name: /^Com'era/ })
        .click();
      await expect(his.getByTestId("std-sent-copy")).toContainText("Fiesole");
      await expect(
        his.getByRole("button", {
          name: /Manda|Prepara il video|Scarica|Annulla|Copia|L'ho mandato|tappa/,
        }),
      ).toHaveCount(0);
      await expect(his.getByRole("textbox")).toHaveCount(0);
      await expect(his.getByRole("radiogroup", { name: "Stile" })).toHaveCount(0);
    },
    { decisions: true },
  );
});

test("reduced motion: the still card with the same words; 320 px without sideways scroll, targets of 44 px, axe (AC5, brief quality)", async ({
  page,
}) => {
  await phone(page);
  const f = await seed({ step: true });
  await enter(page, f);
  const sheet = await openFromInvites(page);
  const preview = sheet.getByTestId("invite-preview");
  for (const words of ["Save the date", "Jolanda", "Tito", "lunedì 12 giugno 2028", "Fiesole"]) {
    await expect(preview).toContainText(words);
  }
  await expect(preview.locator("canvas")).toHaveCount(0); // no animation by itself
  await expect(button(sheet, "Rivedi")).toBeEnabled();

  await prepare(sheet);
  await button(sheet, "Manda in chat").click();
  await expect(rows(sheet)).toHaveCount(1);
  await rows(sheet)
    .getByRole("button", { name: /^Com'era/ })
    .click();
  await button(sheet.getByTestId("std-audience"), "Vedi i nomi").click();

  const own = page.viewportSize()!;
  for (const width of [320, own.width]) {
    await page.setViewportSize({ width, height: own.height });
    await fits(page, sheet, '[data-testid="save-the-date"]');
    const found = await axeFindings(page, { include: '[data-testid="save-the-date"]' });
    expect(found, describeFindings(found)).toEqual([]);
  }
  await close(page);
  await page.setViewportSize({ width: 320, height: own.height });
  await reflowed(page);
  await noSidewaysScroll(page);
  expect(await smallTargets(page, '[data-testid="std-entry"]')).toEqual([]);
});
