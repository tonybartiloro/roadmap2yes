/**
 * QA T7 (FEAT-2026-037): the programme of the day on a phone (project `mobile`). AC1, AC3-AC9, BR2, BR4, BR6.
 * From Inviti the couple writes three moments, looks at both previews and turns it on; the guests answer yes and
 * read their own part, with and without JavaScript.
 */
import { loginAs } from "./support/auth";
import { expect, test, uniqueIp } from "./support/fixtures";
import { tapOwned } from "./support/hydration";
import { chooseLook, guestSession, noSidewaysScroll, watchProblems } from "./support/inviti";
import { openAllGroups, openTask } from "./support/percorso";
import {
  addMoments,
  expectAlignedList,
  expectAlignedTimeline,
  programme,
  sayYes,
  seedDay,
  showProgramme,
  titlesOf,
} from "./support/programma";

test.describe.configure({ timeout: 120_000 });

const CEREMONY = "Cerimonia";
const PARTY = "Party";
const GATE = "Ritrovo al cancello";

test("from Inviti: three moments, both previews, turned on; after the yes each guest reads their own part, with and without JavaScript", async ({
  page,
  browser,
}, info) => {
  const f = await seedDay();
  await chooseLook(f.w, { ceremony_time: "16:30", party_time: "21:30" });
  const problems = watchProblems(page);
  // the invitation's preview held still: preparing its animation keeps the page busy for seconds
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/invitati");

  // AC1: the way in from Inviti
  await tapOwned(page.getByRole("tab", { name: "Inviti" }));
  const entry = page.getByTestId("programme-entry");
  await expect(entry).toContainText("Gli orari e i luoghi, per chi ha detto sì.");
  await entry.getByRole("link", { name: "Scrivi il programma" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Programma della giornata" })).toBeVisible();
  const visible = page.getByRole("switch", { name: "Mostra il programma agli invitati" });
  await expect(visible).toBeDisabled(); // nothing written yet
  await expect(visible).not.toBeChecked(); // AC5: it starts off

  const sheet = page.getByRole("dialog");
  const save = async () => {
    await sheet.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(sheet).toHaveCount(0);
  };
  // 1: a suggestion, with the hour of the invitation (BR6), for who comes to everything (AC3)
  await tapOwned(page.getByTestId("first-moments").getByRole("button", { name: CEREMONY }));
  await expect(sheet.getByLabel("Ora", { exact: true })).toHaveValue("16:30");
  await expect(sheet.getByRole("radio", { name: "Solo matrimonio" })).toBeChecked();
  await save();
  // 2 and 3, written by hand
  await page.getByTestId("moment-add").click();
  await expect(sheet.getByRole("radio", { name: "Solo matrimonio" })).toBeChecked(); // AC3
  await sheet.getByRole("button", { name: "Salva", exact: true }).click(); // required fields
  await expect(sheet.getByText("Scrivete l'ora.")).toBeVisible();
  await expect(sheet.getByText("Scrivete il titolo.")).toBeVisible();
  await expect(sheet.getByLabel("Ora", { exact: true })).toBeFocused();
  await sheet.getByLabel("Ora", { exact: true }).fill("21:30");
  await sheet.getByLabel("Titolo", { exact: true }).fill(PARTY);
  await sheet.getByRole("radio", { name: "Tutti" }).click();
  await save();
  await page.getByTestId("moment-add").click();
  await sheet.getByLabel("Ora", { exact: true }).fill("21:00");
  await sheet.getByLabel("Titolo", { exact: true }).fill(GATE);
  await sheet.getByRole("radio", { name: "Solo party" }).click();
  await sheet.getByLabel("Luogo (facoltativo)").fill("Ingresso del giardino");
  await save();
  // AC2: in order of time by themselves
  await expect(page.getByTestId("moment-list").locator("time")).toHaveText(["16.30", "21.00", "21.30"]);
  await expectAlignedList(page, 3);
  await noSidewaysScroll(page);

  // AC4: what the two kinds of guests see, before showing it
  await page.getByRole("button", { name: "Anteprima", exact: true }).click();
  const preview = page.getByTestId("programme-preview");
  await expect(preview).toContainText("Anteprima: gli invitati non lo vedono ancora.");
  await expect.poll(() => titlesOf(preview)).toEqual([CEREMONY, PARTY]);
  await preview.getByRole("button", { name: "Chi viene solo al party" }).click();
  await expect.poll(() => titlesOf(preview)).toEqual([GATE, PARTY]);
  await expectAlignedTimeline(preview.getByTestId("programme"), 2);
  await noSidewaysScroll(page);

  // before the switch a yes shows nothing (AC5, AC8)
  const guest = await guestSession(browser, info);
  const guestProblems = watchProblems(guest.page);
  await guest.page.goto(f.links.full.path);
  await sayYes(guest.page, [f.ids.paolo]);
  await expect(programme(guest.page)).toHaveCount(0);
  expect(await guest.page.content()).not.toContain(CEREMONY);

  // AC5: turning on asks first
  await page.getByRole("button", { name: "Scrivi", exact: true }).click();
  await visible.click();
  const ask = page.getByRole("alertdialog");
  await expect(ask).toContainText("Mostrare il programma agli invitati?");
  await ask.getByRole("button", { name: "Mostra" }).click();
  await expect(page.getByTestId("programme-switch")).toContainText("Acceso: lo vede dal suo link chi ha detto sì.");

  // who comes to everything, opening the link again (AC6)
  await guest.page.reload();
  await expect.poll(() => titlesOf(programme(guest.page))).toEqual([CEREMONY, PARTY]);
  await expect(programme(guest.page)).not.toContainText("Per ");
  await expectAlignedTimeline(programme(guest.page), 2);

  // AC6, AC7: who comes only to the party, right after sending, without reloading
  const evening = await guestSession(browser, info);
  await evening.page.goto(f.links.evening.path);
  expect(await evening.page.content()).not.toMatch(/Ritrovo al cancello|programma/i); // nothing before the yes
  await evening.page.evaluate(() => Object.assign(window, { stayed: true }));
  const answers: Promise<string>[] = [];
  evening.page.on("response", (r) => {
    if (r.request().method() === "POST") answers.push(r.text().catch(() => ""));
  });
  await sayYes(evening.page, [f.ids.sofia]);
  await expect(programme(evening.page)).toBeVisible();
  expect(await evening.page.evaluate(() => "stayed" in window), "the page was reloaded").toBe(true);
  await expect(evening.page.getByRole("link", { name: "Qui sotto trovi il programma." })).toBeVisible();
  await expect.poll(() => titlesOf(programme(evening.page))).toEqual([GATE, PARTY]);
  await expect(programme(evening.page)).not.toContainText(/Per |matrimonio|solo|16\.30/i);
  const sent = (await Promise.all(answers)).join("\n");
  expect(sent).toContain(GATE);
  expect(sent).not.toContain(CEREMONY);
  expect(await evening.page.content()).not.toContain(CEREMONY);

  // AC9: it works without JavaScript too, from the first yes
  const plain = await browser.newContext({
    baseURL: info.project.use.baseURL!,
    viewport: { width: 320, height: 700 },
    javaScriptEnabled: false,
    extraHTTPHeaders: { "x-forwarded-for": uniqueIp() },
  });
  const script = await plain.newPage();
  await script.goto(f.links.mixed.path);
  await expect(script.getByTestId("programme")).toHaveCount(0);
  await script.getByTestId(`rsvp-person-${f.ids.marta}`).getByText("Sì, ci sono").click();
  await script.getByTestId(`rsvp-person-${f.ids.anna}`).getByText("No, non posso").click();
  await script.getByRole("button", { name: /^Invia (le risposte|la risposta)$/ }).click();
  await expect.poll(() => titlesOf(programme(script))).toEqual([GATE, PARTY]); // BR1: the no counts for nothing
  expect(await script.content()).not.toContain(CEREMONY);
  await noSidewaysScroll(script);

  // AC9: 320 px, nothing sideways
  for (const other of [guest.page, evening.page]) {
    await other.setViewportSize({ width: 320, height: 700 });
    await noSidewaysScroll(other);
  }
  await page.setViewportSize({ width: 320, height: 700 });
  await noSidewaysScroll(page);
  await expectAlignedList(page, 3);

  expect(problems).toEqual([]);
  expect(guestProblems).toEqual([]);
  await Promise.all([guest.context.close(), evening.context.close(), plain.close()]);
});

test("a link with both kinds names who a moment is for; a yes changed to no takes it away at once (BR2, BR3, BR4)", async ({
  page,
}) => {
  const f = await seedDay({ date: false });
  await addMoments(f.w, [
    { starts: "16:30", title: CEREMONY },
    { starts: "21:00", title: GATE, audience: "party" },
    { starts: "21:30", title: PARTY, audience: "all" },
  ]);
  await showProgramme(f.w);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": uniqueIp() });
  await page.goto(f.links.mixed.path);
  await sayYes(page, [f.ids.anna, f.ids.marta]);
  const section = programme(page);
  await expect.poll(() => titlesOf(section)).toEqual([CEREMONY, GATE, PARTY]);
  const rows = section.getByRole("listitem");
  await expect(rows.nth(0)).toContainText("Per Anna");
  await expect(rows.nth(1)).toContainText("Per Marta");
  await expect(rows.nth(2)).not.toContainText("Per ");
  await expect(section.locator("h2 + p")).toHaveCount(0); // BR4: no date chosen, no day
  await expectAlignedTimeline(section, 3);
  await noSidewaysScroll(page);

  await page.getByText("Modifica", { exact: true }).click();
  for (const id of [f.ids.anna, f.ids.marta]) {
    await page.getByTestId(`rsvp-person-${id}`).getByText("No, non posso").click();
  }
  await page.getByRole("button", { name: /^Invia (le risposte|la risposta)$/ }).click();
  await expect(page.getByTestId("programme")).toHaveCount(0);
});

test("from the step of the Percorso the same page opens (AC1)", async ({ page }) => {
  const f = await seedDay({ templateTasks: true });
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/percorso");
  await openAllGroups(page);
  const task = await openTask(page, "Scrivere il programma della giornata");
  await task.getByRole("link", { name: "Scrivi il programma" }).click();
  await expect(page).toHaveURL(/\/invitati\/programma$/);
  await expect(page.getByRole("heading", { level: 1, name: "Programma della giornata" })).toBeVisible();
});
