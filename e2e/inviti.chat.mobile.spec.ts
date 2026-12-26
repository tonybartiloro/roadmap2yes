/**
 * QA T23 (FEAT-2026-026, release 3): the invitation sent in chat. AC9-AC12, AC18, AC19, BR1, BR4, BR11, BR12, BR16 of the
 * brief, design 2.3 and 2.4. Invented data only: Jolanda and Tito are the couple, the guests are Anna, Luca, Marta,
 * Paolo, Sofia, Leo and Nina.
 *
 * What a test says left is read from what really left: the file and the text given to the phone's panel, the clipboard,
 * the address of WhatsApp, the downloaded file; what the guest gets is read on a second browser with no cookie of the
 * couple. The encoder and the panel are stand-ins (`support/chat.ts`). No fixed wait.
 */
import { readFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { axeFindings } from "./support/axe";
import {
  answerWith,
  archiveOf,
  clipboard,
  expectVideo,
  guestSees,
  inviteSheet,
  lastShared,
  linkMarks,
  openInviteSheet,
  openQueue,
  phone,
  queueAt,
  release,
  videoReady,
} from "./support/chat";
import { createUser, expect, newSession, serviceClient, test, uniqueIp } from "./support/fixtures";
import { openGroupChoice } from "./support/guests";
import { tapOwned } from "./support/hydration";
import {
  chooseLook,
  noSidewaysScroll,
  queueTitle,
  seedInvited,
  smallTargets,
  watchProblems,
  type InvitedFamily,
} from "./support/inviti";
import { withPlannerReads } from "./support/reader";
import { addGuest, addRsvpLink, currentRsvpLink, moveDate, type SeededLink } from "./support/seed";

test.describe.configure({ timeout: 90_000 });
test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const GROUP = "Famiglia Esempio";
const TODAY = "today's page";
const row = (page: Page, name = GROUP) => page.getByTestId("guest-group").filter({ hasText: name });

/** The couple on Invitati. The animated preview is not what is looked at here: it stays the still card. */
async function enter(page: Page, f: Pick<InvitedFamily, "w">, partner: "A" | "B" = "A") {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loginAs(page, partner === "A" ? f.w.wedding.founder : f.w.partnerB!.user, uniqueIp());
  await page.goto("/invitati");
  await expect(page.getByRole("button", { name: "Altro", exact: true })).toBeVisible();
}

const doneLine = (root: Locator) => root.getByRole("status").filter({ hasText: /Condiviso il \d/ });
const big = (root: Locator) => root.getByRole("button", { name: "Manda l'invito", exact: true });
const alone = (root: Locator) =>
  root.getByRole("button", { name: "Manda solo il messaggio", exact: true });
/** "Inviti mandati" at the bottom of the sheet, opened. */
async function openArchive(root: Locator) {
  await root.getByRole("button", { name: /^Inviti mandati/ }).click();
  return root.getByTestId("sent-invites");
}

/** Three people on their own, each with a link never sent. */
async function threePeople() {
  const f = await seedInvited({ names: ["Leo"], sent: false, groupName: "Gruppo Vuoto" });
  // the group of the seed is not for the queue: its link goes
  await f.w.wedding.founderClient.rpc("rsvp_revoke_link", { p_link_id: f.link.linkId });
  const gone = await f.w.wedding.founderClient
    .from("guests")
    .update({ deleted_at: new Date().toISOString() })
    .in("id", f.ids);
  if (gone.error) throw new Error(gone.error.message);
  const links: Record<string, SeededLink> = {};
  for (const firstName of ["Anna", "Luca", "Marta"]) {
    const id = await addGuest(f.w, { firstName, lastName: "Esempio" });
    links[`${firstName} Esempio`] = await addRsvpLink(f.w, { guestId: id });
  }
  return { f, links };
}

// ------------------------------------------------------------------------------------------ the sheet

test("send with the video: one tap gives the phone one MP4 and the text with the link, already copied; the link opens the invitation while the panel is still open; Annulla takes everything back (AC9, AC10, BR16)", async ({
  page,
  browser,
}, info) => {
  await phone(page);
  const f = await seedInvited({
    names: ["Anna", "Luca", "Sofia"],
    categories: { Sofia: "child" },
    sent: false,
  });
  const problems = watchProblems(page);
  await enter(page, f);
  await expect(row(page)).toContainText("Da condividere");
  expect(await guestSees(browser, info, f.link.path)).toBe(TODAY);

  const sheet = await openInviteSheet(page, GROUP);
  await expect(sheet.getByRole("heading", { level: 3 }).first()).toHaveText(
    "Anteprima per Anna, Luca e Sofia",
  );
  await videoReady(sheet);
  // making the video sends nothing and marks nothing
  expect(await linkMarks(f, f.link.linkId)).toBe("-/-");
  expect(await guestSees(browser, info, f.link.path)).toBe(TODAY);

  await answerWith(page, "hold");
  await big(sheet).click();
  const left = await lastShared(page, 1);
  expectVideo(left);
  expect(left.text).toContain("Ciao Anna, Luca e Sofia");
  expect(left.text).toContain(f.link.path);
  expect(left.text).not.toContain("Famiglia"); // never the name of the group (BR1)
  expect(await clipboard(page)).toBe(left.text); // the same tap copied it, for a chat that drops the caption
  // the guest may open it at once: the mark did not wait for the panel (BR16)
  await expect.poll(() => linkMarks(f, f.link.linkId)).toBe("shared/open");
  expect(await guestSees(browser, info, f.link.path)).toBe("invite for Anna, Luca e Sofia");
  await expect(doneLine(sheet)).toHaveCount(0); // but nobody says "Condiviso" yet

  await release(page, "done");
  await expect(doneLine(sheet)).toBeVisible();
  await expect(sheet).toContainText("Se sotto il video manca il testo, incollalo: è già copiato.");
  expect(await archiveOf(f)).toMatchObject([
    { channel: "video", link_id: f.link.linkId, names: ["Anna", "Luca", "Sofia"] },
  ]);

  await sheet.getByRole("button", { name: "Annulla l'invio" }).click();
  await expect(doneLine(sheet)).toHaveCount(0);
  await expect.poll(() => linkMarks(f, f.link.linkId)).toBe("-/-");
  expect(await archiveOf(f)).toEqual([]);
  expect(await guestSees(browser, info, f.link.path)).toBe(TODAY);
  expect(problems).toEqual([]);
});

test("Annulla also works after a reload: the row says Condiviso, the sheet still offers it, and the guest is back to the page of today (AC10)", async ({
  page,
  browser,
}, info) => {
  await phone(page);
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  await enter(page, f);
  const sheet = await openInviteSheet(page, GROUP);
  await videoReady(sheet);
  await big(sheet).click();
  await expect(doneLine(sheet)).toBeVisible();
  await page.reload();
  await expect(row(page)).toContainText(/Condiviso il \d+ \w+/);
  await expect(row(page)).not.toContainText("senza invito");
  expect(await guestSees(browser, info, f.link.path)).toBe("invite for Anna e Luca");

  const again = await openInviteSheet(page, GROUP);
  await expect(doneLine(again)).toBeVisible();
  await again.getByRole("button", { name: "Annulla l'invio" }).click();
  await expect(doneLine(again)).toHaveCount(0);
  await expect.poll(() => linkMarks(f, f.link.linkId)).toBe("-/-");
  await page.reload();
  await expect(row(page)).toContainText("Da condividere");
  expect(await guestSees(browser, info, f.link.path)).toBe(TODAY);
});

test("a cancelled share puts back exactly what was there: nothing for a link never sent, the send of before for one already sent; a share that cannot leave says so and offers the file (AC10, BR16)", async ({
  page,
  browser,
}, info) => {
  await phone(page);
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  await enter(page, f);
  const sheet = await openInviteSheet(page, GROUP);
  await videoReady(sheet);

  await answerWith(page, "cancel");
  await big(sheet).click();
  await lastShared(page, 1);
  await expect(big(sheet)).toBeEnabled(); // the mark has been taken back: the sheet is free again
  await expect(doneLine(sheet)).toHaveCount(0);
  expect(await linkMarks(f, f.link.linkId)).toBe("-/-");
  expect(await archiveOf(f)).toEqual([]);
  expect(await guestSees(browser, info, f.link.path)).toBe(TODAY);

  await answerWith(page, "fail");
  await big(sheet).click();
  await lastShared(page, 2);
  await expect(sheet.getByRole("alert")).toHaveText("Non è partito. Riprova o scarica il video.");
  await expect(sheet.getByRole("button", { name: "Scarica il video" })).toBeEnabled();
  expect(await linkMarks(f, f.link.linkId)).toBe("-/-");
  expect(await archiveOf(f)).toEqual([]);

  // sent, then a second send is cancelled: the first one stays, with its own copy
  await answerWith(page, "done");
  await big(sheet).click();
  await lastShared(page, 3);
  await expect(doneLine(sheet)).toBeVisible();
  const [first] = await archiveOf(f);
  await answerWith(page, "cancel");
  await big(sheet).click();
  await lastShared(page, 4);
  await expect(big(sheet)).toBeEnabled();
  await expect(doneLine(sheet)).toBeVisible();
  expect(await archiveOf(f)).toEqual([first]);
  expect(await guestSees(browser, info, f.link.path)).toBe("invite for Anna e Luca");
});

test("Manda solo il messaggio: only the text, with the edit made for this send; the link opens the invitation; the archive says it was only the message (AC10, AC18)", async ({
  page,
  browser,
}, info) => {
  await phone(page);
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  await enter(page, f);
  const sheet = await openInviteSheet(page, GROUP);
  await sheet.getByLabel("Messaggio", { exact: true }).fill("Cari Anna e Luca, ci siamo quasi!");
  await alone(sheet).click();
  const left = await lastShared(page, 1);
  expect(left.files).toEqual([]);
  expect(left.text).toMatch(/^Cari Anna e Luca, ci siamo quasi!\n/);
  expect(left.text).toContain(f.link.path);
  await expect(doneLine(sheet)).toBeVisible();
  expect(await guestSees(browser, info, f.link.path)).toBe("invite for Anna e Luca");

  const archive = await openArchive(sheet);
  await archive.getByRole("button", { name: /Chat · per Anna e Luca · da Jolanda/ }).click();
  await expect(archive).toContainText("Hai mandato solo il messaggio");
  await expect(archive).toContainText("Cari Anna e Luca, ci siamo quasi!");
  await expect(archive).not.toContainText("/rsvp/"); // a copy never has the private address (BR12)
  const [copy] = await archiveOf(f);
  expect(copy).toMatchObject({ channel: "message", message: null });
  expect(JSON.stringify(copy)).not.toContain(f.link.token);
});

test("on a computer: Manda solo il messaggio opens WhatsApp with the text and the link, Copia messaggio counts as a send (AC10, AC19)", async ({
  page,
  browser,
  context,
}, info) => {
  await phone(page, { share: "none" });
  await context.route("https://wa.me/**", (route) => route.fulfill({ status: 200, body: "ok" }));
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  await enter(page, f);
  const sheet = await openInviteSheet(page, GROUP);
  const [popup] = await Promise.all([
    context.waitForEvent("page"),
    sheet.getByRole("link", { name: "Manda solo il messaggio" }).click(),
  ]);
  await popup.waitForURL(/wa\.me/);
  const text = new URL(popup.url()).searchParams.get("text")!;
  expect(text).toContain("Ciao Anna e Luca");
  expect(text).toContain(f.link.path);
  await popup.close();
  await expect(doneLine(sheet)).toBeVisible();
  expect(await guestSees(browser, info, f.link.path)).toBe("invite for Anna e Luca");
  await sheet.getByRole("button", { name: "Annulla l'invio" }).click();
  await expect.poll(() => linkMarks(f, f.link.linkId)).toBe("-/-");

  await sheet.getByRole("button", { name: "Copia messaggio" }).click();
  await expect(doneLine(sheet)).toBeVisible();
  expect(await clipboard(page)).toBe(text);
  expect(await archiveOf(f)).toMatchObject([{ channel: "message", names: ["Anna", "Luca"] }]);
  // once more is only a copy: no second send
  await sheet.getByRole("button", { name: "Copia messaggio" }).click();
  await expect(sheet.getByText("Copiato.", { exact: true })).toBeVisible();
  expect(await archiveOf(f)).toHaveLength(1);
});

test("where files cannot be shared: Scarica il video saves the file, copies the text and opens the link, only L'ho mandato says Condiviso, one Annulla closes it (AC10)", async ({
  page,
  browser,
}, info) => {
  await phone(page, { share: "text" });
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  await enter(page, f);
  const sheet = await openInviteSheet(page, GROUP);
  await videoReady(sheet, "Scarica il video");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    sheet.getByRole("button", { name: "Scarica il video" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("invito.mp4");
  const file = await readFile(await download.path());
  expect(file.subarray(4, 8).toString("latin1")).toBe("ftyp");
  expect(file.byteLength).toBeLessThanOrEqual(15_000_000);
  const text = await clipboard(page);
  expect(text).toContain("Ciao Anna e Luca");
  expect(text).toContain(f.link.path);
  await expect(sheet).toContainText("Manda il video in chat con il testo, che è già copiato.");
  // whoever gets the video may open the link at once, but nobody has said it was sent
  await expect.poll(() => linkMarks(f, f.link.linkId)).toBe("-/open");
  expect(await guestSees(browser, info, f.link.path)).toBe("invite for Anna e Luca");
  expect(await archiveOf(f)).toEqual([]);

  await sheet.getByRole("button", { name: "L'ho mandato" }).click();
  await expect(doneLine(sheet)).toBeVisible();
  expect(await linkMarks(f, f.link.linkId)).toBe("shared/open");
  expect(await archiveOf(f)).toMatchObject([{ channel: "video", names: ["Anna", "Luca"] }]);
  await sheet.getByRole("button", { name: "Annulla l'invio" }).click();
  await expect(doneLine(sheet)).toHaveCount(0);
  await expect.poll(() => linkMarks(f, f.link.linkId)).toBe("-/-");
  expect(await guestSees(browser, info, f.link.path)).toBe(TODAY);
});

test("downloaded and never confirmed: it does not count as sent anywhere, and the archive says the link is open and how to close it (AC10, AC18)", async ({
  page,
  browser,
}, info) => {
  await phone(page, { share: "text" });
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  await enter(page, f);
  const sheet = await openInviteSheet(page, GROUP);
  await videoReady(sheet, "Scarica il video");
  await Promise.all([
    page.waitForEvent("download"),
    sheet.getByRole("button", { name: "Scarica il video" }).click(),
  ]);
  await expect.poll(() => linkMarks(f, f.link.linkId)).toBe("-/open");
  await page.reload();
  await expect(row(page)).toContainText("Da condividere");
  await expect(row(page)).not.toContainText("Condiviso il");
  const again = await openInviteSheet(page, GROUP);
  await expect(doneLine(again)).toHaveCount(0);
  await expect(await openArchive(again)).toContainText(
    "Non hai ancora mandato nessun invito a questa persona, ma il link apre già l'invito: per chiuderlo usa Nuovo link.",
  );
  await page.keyboard.press("Escape");
  await expect(inviteSheet(page)).toHaveCount(0);
  await page.getByRole("tab", { name: "Inviti" }).click();
  await expect(page.getByTestId("invite-counts")).toHaveText("Mandati 0 · Da mandare 1");
  expect(await guestSees(browser, info, f.link.path)).toBe("invite for Anna e Luca");
});

test("a browser that cannot make the video says so at once and the message is the way out (AC9)", async ({
  page,
}) => {
  await phone(page, { encoder: "missing" });
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  await enter(page, f);
  const sheet = await openInviteSheet(page, GROUP);
  await expect(sheet.getByRole("alert")).toHaveText(
    "Questo browser non riesce a creare il video. Il messaggio con il link apre comunque l'invito animato.",
  );
  await expect(big(sheet)).toBeDisabled();
  await alone(sheet).click();
  expect((await lastShared(page, 1)).files).toEqual([]);
  await expect(doneLine(sheet)).toBeVisible();
  expect(await linkMarks(f, f.link.linkId)).toBe("shared/open");
});

test("while the video is being made: percentage, Tieni aperta questa pagina, Annulla and Prepara il video; at 320 and 390 px nothing scrolls sideways, 44 px targets, axe (AC9, design 2.4)", async ({
  page,
}) => {
  await phone(page, { encoder: "waits" });
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  await enter(page, f);
  const sheet = await openInviteSheet(page, GROUP);
  const bar = sheet.getByRole("progressbar", { name: "Preparo il video" });
  await expect(bar).toBeVisible();
  await expect(sheet).toContainText("Tieni aperta questa pagina.");
  await expect
    .poll(async () => Number(await bar.getAttribute("aria-valuenow")), { timeout: 30_000 })
    .toBeGreaterThan(5);
  await expect(sheet).toContainText(/Preparo il video… \d+%/);
  await expect(big(sheet)).toBeDisabled();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 740 });
    await noSidewaysScroll(page);
    expect(await smallTargets(page, '[data-testid="send-invite"]')).toEqual([]);
  }
  expect(await axeFindings(page, { include: '[data-testid="send-invite"]' })).toEqual([]);
  await sheet.getByRole("button", { name: "Annulla", exact: true }).click();
  await expect(sheet).toContainText("Video annullato.");
  await expect(bar).toHaveCount(0);
  await sheet.getByRole("button", { name: "Prepara il video" }).click();
  await expect(bar).toBeVisible();
  // and the message alone can leave meanwhile
  await alone(sheet).click();
  await expect(doneLine(sheet)).toBeVisible();
});

test("without a date there is no video and the way to choose it; the message can be sent, and the guest reads Data da confermare (BR4)", async ({
  page,
  browser,
}, info) => {
  await phone(page);
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false, date: false });
  await enter(page, f);
  const sheet = await openInviteSheet(page, GROUP);
  await expect(sheet).toContainText(
    "Senza data non posso fare il video. Scegli la data, oppure manda solo il messaggio.",
  );
  await expect(sheet.getByRole("link", { name: "Vai a Data e location" })).toHaveAttribute(
    "href",
    "/scelte/date",
  );
  await expect(big(sheet)).toHaveCount(0);
  await expect(sheet.getByRole("progressbar")).toHaveCount(0);
  await expect(sheet.getByRole("region", { name: "Anteprima dell'invito" })).toContainText(
    "Data da confermare",
  );
  await alone(sheet).click();
  const left = await lastShared(page, 1);
  expect(left.files).toEqual([]);
  expect(left.text).toContain(f.link.path);
  await expect(doneLine(sheet)).toBeVisible();
  expect(await guestSees(browser, info, f.link.path)).toBe("invite for Anna e Luca");
});

test("without the names of the couple there is no invitation: the sheet says so, the message leaves as before and the link stays on the page of today (BR4)", async ({
  page,
  browser,
}, info) => {
  await phone(page);
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  const cleared = await f.w.wedding.founderClient
    .from("wedding_partners")
    .update({ first_name: null, label: null })
    .eq("wedding_id", f.w.weddingId);
  if (cleared.error) throw new Error(cleared.error.message);
  await enter(page, f);
  const sheet = await openInviteSheet(page, GROUP);
  await expect(sheet).toContainText(
    "Senza il nome di almeno uno sposo l'invito non c'è: il link apre la pagina di oggi.",
  );
  await expect(sheet.getByRole("link", { name: "Vai a Opzioni" })).toBeVisible();
  await expect(big(sheet)).toHaveCount(0);
  await alone(sheet).click();
  const left = await lastShared(page, 1);
  expect(left.files).toEqual([]);
  expect(left.text).toContain(f.link.path);
  await expect(doneLine(sheet)).toBeVisible();
  expect(await linkMarks(f, f.link.linkId)).toBe("shared/-");
  expect(await archiveOf(f)).toEqual([]);
  expect(await guestSees(browser, info, f.link.path)).toBe(TODAY);
});

test("a private address in the couple's phrase stops every send, in the sheet, in the sheet of the link and in the queue, and says where to take it away (BR12, REV3-15)", async ({
  page,
}) => {
  await phone(page);
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  const saved = await f.w.wedding.founderClient.rpc("invite_text_save", {
    p_event: "wedding",
    p_field: "phrase",
    p_expected_version: 0,
    p_value: `Vi aspettiamo ${f.link.path}`,
  });
  if (saved.error) throw new Error(saved.error.message);
  await enter(page, f);
  const words =
    "Nella frase dell'invito c'è un link: toglilo nella scheda Inviti, sotto Cosa c'è scritto, poi manda l'invito.";
  const sheet = await openInviteSheet(page, GROUP);
  await expect(sheet.getByRole("alert").filter({ hasText: words })).toBeVisible();
  await expect(alone(sheet)).toBeDisabled();
  await expect(big(sheet)).toBeDisabled();
  await expect(sheet.getByRole("button", { name: "Copia messaggio" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(inviteSheet(page)).toHaveCount(0);

  await openGroupChoice(page, GROUP, `Invia il link di ${GROUP}`);
  const link = page.getByRole("dialog", { name: `Link di ${GROUP}` });
  await expect(link.getByRole("alert").filter({ hasText: words })).toBeVisible();
  await expect(link.getByRole("button", { name: /^Copia link$|^Condividi$/ })).toHaveCount(0);
  await expect(link.getByRole("link", { name: "WhatsApp" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(link).toHaveCount(0);

  const queue = await openQueue(page);
  await expect(queue.getByRole("alert").filter({ hasText: words })).toBeVisible();
  await expect(alone(queue)).toBeDisabled();
  expect(await linkMarks(f, f.link.linkId)).toBe("-/-");
});

/** The read that follows an "Annulla" (what is left of the sends of this link) waits: a slow phone. */
async function slowAfterUndo(page: Page): Promise<() => void> {
  let undone = false;
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/invitati", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      if (undone) {
        undone = false;
        await held;
      } else if (request.postData()?.includes('"sentId"')) undone = true;
    }
    return route.fallback();
  });
  return release;
}

// QA5-1 (qa-5.md)
test("the sheet of the link right after Annulla: a tap on Copia link copies, or the button says it is not the moment (QA5-1)", async ({
  page,
}) => {
  await phone(page);
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  await enter(page, f);
  await openGroupChoice(page, GROUP, `Invia il link di ${GROUP}`);
  const link = page.getByRole("dialog", { name: `Link di ${GROUP}` });
  const copy = link.getByRole("button", { name: "Copia link" });
  await copy.click();
  await expect(doneLine(link)).toBeVisible();
  const release = await slowAfterUndo(page);
  await doneLine(link).getByRole("button", { name: "Annulla" }).click();
  await expect(doneLine(link)).toHaveCount(0);
  await page.evaluate(() => navigator.clipboard.writeText("prima"));
  if (await copy.isEnabled()) {
    await copy.click();
    await expect.poll(() => clipboard(page)).toContain(f.link.path);
  }
  release();
});

// QA5-2 (qa-5.md)
test("Copia messaggio right after Annulla: if the message with the link is copied, it counts as sent and the link opens the invitation (QA5-2, AC19)", async ({
  page,
  browser,
}, info) => {
  await phone(page, { share: "none" });
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  await enter(page, f);
  const sheet = await openInviteSheet(page, GROUP);
  const copy = sheet.getByRole("button", { name: "Copia messaggio" });
  await copy.click();
  await expect(doneLine(sheet)).toBeVisible();
  const release = await slowAfterUndo(page);
  await sheet.getByRole("button", { name: "Annulla l'invio" }).click();
  await expect(doneLine(sheet)).toHaveCount(0);
  if (await copy.isEnabled()) {
    await copy.click();
    await expect(sheet.getByText("Copiato.", { exact: true })).toBeVisible();
    release();
    await expect(doneLine(sheet)).toBeVisible();
    expect(await guestSees(browser, info, f.link.path)).toBe("invite for Anna e Luca");
  }
  release();
});

// ------------------------------------------------------------------------------------------ over 12 names

/** Thirteen people in one group: the seven names, some twice with a second one. */
const THIRTEEN = [
  "Anna", "Luca", "Marta", "Paolo", "Sofia", "Leo", "Nina",
  "Anna Marta", "Luca Paolo", "Sofia Nina", "Leo Luca", "Marta Sofia", "Nina Anna",
]; // prettier-ignore

test("over 12 names: the sheet proposes to divide the group before sending, and Mandalo lo stesso sends all of them (BR1, design 2.5)", async ({
  page,
  browser,
}, info) => {
  await phone(page);
  const f = await seedInvited({ names: THIRTEEN, sent: false });
  await enter(page, f);
  const sheet = await openInviteSheet(page, GROUP);
  const notice = sheet
    .getByRole("note")
    .filter({ hasText: "Qui ci sono 13 nomi: nell'invito saranno piccoli." });
  await expect(notice).toBeVisible();
  await expect(alone(sheet)).toBeDisabled();
  await expect(sheet.getByText("Video pronto", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(big(sheet)).toBeDisabled(); // ready, and still waiting for the answer
  await notice.getByRole("button", { name: "Dividi il gruppo" }).click();
  const split = page.getByRole("dialog", { name: "Dividi il gruppo" });
  await expect(split.getByRole("heading", { level: 3 }).first()).toHaveText("Invito 1 (13)");
  await expect(inviteSheet(page)).toHaveCount(0); // it took the place of the sheet
  await page.keyboard.press("Escape");
  await expect(split).toHaveCount(0);

  const again = await openInviteSheet(page, GROUP);
  await again.getByRole("button", { name: "Mandalo lo stesso" }).click();
  await videoReady(again);
  await big(again).click();
  const left = await lastShared(page, 1);
  expectVideo(left);
  for (const name of THIRTEEN) expect(left.text).toContain(name);
  await expect(doneLine(again)).toBeVisible();
  const [copy] = await archiveOf(f);
  expect(copy!.names).toHaveLength(13);
  expect(await guestSees(browser, info, f.link.path)).toContain("Nina Anna");
});

test("over 12 names in the queue: the same notice, and Dividi il gruppo opens the division (BR1, AC11)", async ({
  page,
}) => {
  await phone(page);
  const f = await seedInvited({ names: THIRTEEN, sent: false });
  await enter(page, f);
  const queue = await openQueue(page);
  await expect(queue).toContainText("Qui ci sono 13 nomi: nell'invito saranno piccoli.");
  await expect(alone(queue)).toBeDisabled();
  await queue.getByRole("button", { name: "Dividi il gruppo" }).click();
  await expect(
    page
      .getByRole("dialog", { name: "Dividi il gruppo" })
      .getByRole("heading", { level: 3 })
      .first(),
  ).toHaveText("Invito 1 (13)");
  await expect(queue).toHaveCount(0);
  expect(await linkMarks(f, f.link.linkId)).toBe("-/-");
});

// ------------------------------------------------------------------------------------------ the queue

test("the queue with the video: each person gets their own file, text and link; one skipped, one undone; closed and opened again it starts from who is missing (AC11)", async ({
  page,
  browser,
}, info) => {
  await phone(page);
  const { f, links } = await threePeople();
  const problems = watchProblems(page);
  await enter(page, f);
  const queue = await openQueue(page);
  await expect(queue.getByRole("switch", { name: "Con il video" })).toBeChecked();
  await expect(queue).toContainText("Ne restano 3 su 3");
  const mine = (text: string | null, name: string) => {
    expect(text).toContain(`Ciao ${name.split(" ")[0]}`);
    for (const [who, link] of Object.entries(links)) {
      if (who === name) expect(text).toContain(link.path);
      else expect(text, `the message of ${name} has the link of ${who}`).not.toContain(link.path);
    }
  };

  await queueAt(page, queue, "Anna Esempio");
  await videoReady(queue);
  await big(queue).click();
  const first = await lastShared(page, 1);
  expectVideo(first);
  mine(first.text, "Anna Esempio");
  expect(await clipboard(page)).toBe(first.text);

  await queueAt(page, queue, "Luca Esempio");
  await expect(queue).toContainText("Appena segnato: Anna Esempio");
  await queue.getByRole("button", { name: "Salta" }).click();

  await queueAt(page, queue, "Marta Esempio");
  await videoReady(queue);
  await big(queue).click();
  const second = await lastShared(page, 2);
  expectVideo(second);
  mine(second.text, "Marta Esempio");
  await expect(queueTitle(queue)).toHaveText("Ne resta 1 che hai saltato");
  await queue.getByRole("button", { name: "Annulla l'invio di Marta Esempio" }).click();
  await expect(queueTitle(queue)).toHaveText("Marta Esempio");
  await expect.poll(() => linkMarks(f, links["Marta Esempio"]!.linkId)).toBe("-/-");
  expect((await archiveOf(f)).map((c) => c.names)).toEqual([["Anna"]]);
  expect(await guestSees(browser, info, links["Anna Esempio"]!.path)).toBe("invite for Anna");
  expect(await guestSees(browser, info, links["Marta Esempio"]!.path)).toBe(TODAY);

  await page.keyboard.press("Escape");
  await expect(queue).toHaveCount(0);
  await page.reload();
  const resumed = await openQueue(page);
  await expect(resumed).toContainText("Riparti da chi manca (2)");
  await queueAt(page, resumed, "Luca Esempio");
  await videoReady(resumed);
  await big(resumed).click();
  mine((await lastShared(page, 1)).text, "Luca Esempio");
  await queueAt(page, resumed, "Marta Esempio");
  await videoReady(resumed);
  await big(resumed).click();
  mine((await lastShared(page, 2)).text, "Marta Esempio");
  await expect(queueTitle(resumed)).toHaveText("Hai mandato tutti i link");
  expect((await archiveOf(f)).map((c) => `${c.channel} ${c.names[0]}`)).toEqual([
    "video Anna",
    "video Luca",
    "video Marta",
  ]);
  expect(problems).toEqual([]);
});

test("the queue with Con il video off sends the message alone, and it counts; a cancelled share stays on the same person (AC11)", async ({
  page,
  browser,
}, info) => {
  await phone(page);
  const { f, links } = await threePeople();
  await enter(page, f);
  const queue = await openQueue(page);
  await queue.getByRole("switch", { name: "Con il video" }).click();
  await expect(big(queue)).toHaveCount(0);
  await expect(queue.getByRole("progressbar")).toHaveCount(0);
  await queueAt(page, queue, "Anna Esempio");
  await answerWith(page, "cancel");
  await alone(queue).click();
  await lastShared(page, 1);
  await expect(alone(queue)).toBeEnabled();
  await expect(queueTitle(queue)).toHaveText("Anna Esempio");
  expect(await linkMarks(f, links["Anna Esempio"]!.linkId)).toBe("-/-");
  await answerWith(page, "done");
  await alone(queue).click();
  const left = await lastShared(page, 2);
  expect(left.files).toEqual([]);
  expect(left.text).toContain(links["Anna Esempio"]!.path);
  await queueAt(page, queue, "Luca Esempio");
  expect(await archiveOf(f)).toMatchObject([{ channel: "message", names: ["Anna"] }]);
  expect(await guestSees(browser, info, links["Anna Esempio"]!.path)).toBe("invite for Anna");
  expect(await guestSees(browser, info, links["Luca Esempio"]!.path)).toBe(TODAY);
});

test("the queue on a computer: downloaded, sent as a message, that undone, then L'ho mandato still writes the video that was downloaded (REV3-12)", async ({
  page,
  browser,
}, info) => {
  await phone(page, { share: "text" });
  const { f, links } = await threePeople();
  const anna = links["Anna Esempio"]!;
  await enter(page, f);
  const queue = await openQueue(page);
  await queueAt(page, queue, "Anna Esempio");
  await videoReady(queue, "Scarica il video");
  await Promise.all([
    page.waitForEvent("download"),
    queue.getByRole("button", { name: "Scarica il video" }).click(),
  ]);
  await expect.poll(() => linkMarks(f, anna.linkId)).toBe("-/open");
  await alone(queue).click();
  await queueAt(page, queue, "Luca Esempio");
  expect(await archiveOf(f)).toMatchObject([{ channel: "message", names: ["Anna"] }]);
  await queue.getByRole("button", { name: "Annulla l'invio di Anna Esempio" }).click();
  await queueAt(page, queue, "Anna Esempio");
  await expect.poll(async () => (await archiveOf(f)).length).toBe(0);

  await queue.getByRole("button", { name: "L'ho mandato" }).click();
  await queueAt(page, queue, "Luca Esempio");
  await expect(queue).toContainText("Appena segnato: Anna Esempio");
  expect(await archiveOf(f)).toMatchObject([{ channel: "video", names: ["Anna"] }]);
  expect(await linkMarks(f, anna.linkId)).toBe("shared/open");
  expect(await guestSees(browser, info, anna.path)).toBe("invite for Anna");
});

test("the queue at 320 and 390 px: nothing scrolls sideways, 44 px targets, axe, the buttons at the bottom in the same place for everybody (AC11, design 6)", async ({
  page,
}) => {
  await phone(page);
  const { f } = await threePeople();
  await enter(page, f);
  const queue = await openQueue(page);
  await queueAt(page, queue, "Anna Esempio");
  await videoReady(queue);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 740 });
    await noSidewaysScroll(page);
    expect(await smallTargets(page, '[data-testid="queue-invite"]')).toEqual([]);
  }
  expect(await axeFindings(page, { include: '[role="dialog"]' })).toEqual([]);
  const top = async () => Math.round((await big(queue).boundingBox())!.y);
  const before = await top();
  await queue.getByRole("button", { name: "Salta" }).click();
  await queueAt(page, queue, "Luca Esempio");
  await videoReady(queue);
  expect(await top()).toBe(before);
});

// ------------------------------------------------------------------------------------------ archive

test("Inviti mandati shows every send as it was, whatever changed after: date, names, style, phrase and place (AC18)", async ({
  page,
}) => {
  await phone(page);
  const f = await seedInvited({
    names: ["Anna", "Luca"],
    sent: false,
    dates: ["2028-06-12", "2028-07-08"],
  });
  await enter(page, f);
  const sheet = await openInviteSheet(page, GROUP);
  await videoReady(sheet);
  await big(sheet).click();
  await expect(doneLine(sheet)).toBeVisible();

  await moveDate(f.w, "2028-07-08");
  await chooseLook(f.w, { wedding_style: "fedi", wedding_palette: 2, ceremony_time: "16:30" });
  const renamed = await f.w.wedding.founderClient
    .from("guests")
    .update({ first_name: "Marta" })
    .eq("id", f.ids[0]!);
  if (renamed.error) throw new Error(renamed.error.message);

  await page.reload();
  const now = await openInviteSheet(page, GROUP);
  const preview = now.getByRole("region", { name: "Anteprima dell'invito" }).first();
  await expect(preview).toContainText("8 luglio 2028");
  await expect(preview.locator("[data-style]").first()).toHaveAttribute("data-style", "fedi");
  await videoReady(now);
  const archive = await openArchive(now);
  await expect(now.getByRole("button", { name: "Inviti mandati (1)" })).toBeVisible();
  const line = archive.getByRole("button", { name: /Chat · per Anna e Luca · da Jolanda/ });
  await expect(line).toContainText(/^\d+ \w+, \d\d\.\d\d · /);
  await line.click();
  const was = page.getByTestId("sent-invite");
  await expect(was).toContainText(/Così è partito il \d+ \w+\. Non contiene il link\./);
  const card = was.getByRole("region", { name: "Anteprima dell'invito" });
  await expect(card).toContainText("Anna e Luca");
  await expect(card).toContainText("12 giugno 2028");
  await expect(card).toContainText("Villa Aurora");
  await expect(card).not.toContainText("16.30");
  await expect(card.locator("[data-style]").first()).toHaveAttribute("data-style", "ceralacca");
  await expect(was).toContainText("Ciao Anna e Luca, questo è il nostro invito!");
  await expect(was).not.toContainText("/rsvp/");
  expect(await axeFindings(page, { include: '[data-testid="sent-invite"]' })).toEqual([]);
  // back to the list, on the row it came from
  await was.getByRole("button", { name: "Torna all'elenco" }).click();
  await expect(line).toBeFocused();
});

test("the date changes after the video: Da rimandare with the reason in the list and in Riepilogo, the link is the same and good, sending it again takes the mark away (AC12)", async ({
  page,
  browser,
}, info) => {
  await phone(page);
  const f = await seedInvited({
    names: ["Anna", "Luca"],
    sent: false,
    dates: ["2028-06-12", "2028-07-08"],
  });
  await enter(page, f);
  const sheet = await openInviteSheet(page, GROUP);
  await videoReady(sheet);
  await big(sheet).click();
  await expect(doneLine(sheet)).toBeVisible();
  await moveDate(f.w, "2028-07-08");
  await page.reload();
  await expect(row(page)).toContainText("Da rimandare");
  await expect(row(page)).toContainText("Aveva la data 12 giugno 2028");
  await expect(row(page)).not.toContainText("Il link non funziona più");
  await page.getByRole("tab", { name: "Inviti" }).click();
  await expect(page.getByTestId("invite-counts")).toHaveText(
    "Mandati 0 · Da mandare 0 · Da rimandare 1",
  );
  await page.getByRole("button", { name: "1 da rimandare, vedi chi sono" }).click();
  await expect(row(page)).toContainText("Aveva la data 12 giugno 2028");
  // nothing left by itself, and the guest reads the new date already
  expect(await archiveOf(f)).toHaveLength(1);
  expect(await guestSees(browser, info, f.link.path)).toBe("invite for Anna e Luca");

  const again = await openInviteSheet(page, GROUP);
  await videoReady(again);
  await big(again).click();
  const left = await lastShared(page, 1); // the page was loaded again: its first share
  expectVideo(left);
  expect(left.text).toContain(f.link.path); // the same link, not a new one
  await expect(doneLine(again)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(row(page)).toContainText(/Condiviso il \d/);
  await expect(row(page)).not.toContainText("Da rimandare");
  expect((await archiveOf(f)).map((c) => c.date)).toEqual(["2028-06-12", "2028-07-08"]);
  expect((await currentRsvpLink(f.w, { groupId: f.groupId }))?.linkId).toBe(f.link.linkId);
});

test("Da rimandare for the names: a person added says who, the name put back takes the mark away, their order alone is not a change, and after a message there is nothing to send again (AC12, BR1, BR11)", async ({
  page,
}) => {
  await phone(page);
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  await enter(page, f);
  const sheet = await openInviteSheet(page, GROUP);
  await videoReady(sheet);
  await big(sheet).click();
  await expect(doneLine(sheet)).toBeVisible();
  const db = f.w.wedding.founderClient;
  const rename = async (first_name: string) => {
    const r = await db.from("guests").update({ first_name }).eq("id", f.ids[0]!);
    if (r.error) throw new Error(r.error.message);
    await page.reload();
  };
  await rename("Marta");
  await expect(row(page)).toContainText("I nomi sono cambiati");
  await rename("Anna");
  await expect(row(page)).toContainText(/Condiviso il \d/);
  await expect(row(page)).not.toContainText("Da rimandare");
  const moved = await db.rpc("rsvp_set_name_order", {
    p_expected: f.ids,
    p_order: f.ids.toReversed(),
  });
  if (moved.error) throw new Error(moved.error.message);
  await page.reload();
  await expect(row(page)).toContainText(/Condiviso il \d/);
  await expect(row(page)).not.toContainText("Da rimandare");
  await addGuest(f.w, { firstName: "Sofia", lastName: "Esempio", groupId: f.groupId });
  await page.reload();
  await expect(row(page)).toContainText("Da rimandare");
  await expect(row(page)).toContainText("Non c'era Sofia");
  // the message alone: its link always shows the data of now
  const again = await openInviteSheet(page, GROUP);
  await alone(again).click();
  await expect(doneLine(again)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(row(page)).not.toContainText("Da rimandare");
});

test("the fake guest: Elimina definitivamente takes the name out of the archive, the copy says 1 persona eliminata and the text by hand is gone (BR12, BR18)", async ({
  page,
}) => {
  await phone(page);
  const f = await seedInvited({ names: ["Anna", "Paolo"], sent: false });
  await enter(page, f);
  const sheet = await openInviteSheet(page, GROUP);
  await sheet.getByLabel("Messaggio", { exact: true }).fill("Cari Anna e Paolo, vi aspettiamo");
  await videoReady(sheet);
  await big(sheet).click();
  await expect(doneLine(sheet)).toBeVisible();
  const trashed = await f.w.wedding.founderClient
    .from("guests")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", f.ids[1]!);
  if (trashed.error) throw new Error(trashed.error.message);
  await page.reload();
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Eliminati di recente (1)" }).click();
  await page.getByRole("button", { name: "Elimina definitivamente Paolo Esempio" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Elimina definitivamente" })
    .click();
  await expect(page.getByRole("dialog").getByText("Niente di eliminato di recente.")).toBeVisible();
  await page.keyboard.press("Escape");

  const again = await openInviteSheet(page, GROUP);
  const archive = await openArchive(again);
  await archive.getByRole("button", { name: /per Anna e 1 persona eliminata/ }).click();
  const was = page.getByTestId("sent-invite");
  await expect(was).toContainText(
    "Il testo non c'è più: conteneva il nome di una persona eliminata.",
  );
  await expect(was).toContainText("Anna e 1 persona eliminata");
  await expect(again).not.toContainText("Paolo");
  expect(JSON.stringify(await archiveOf(f))).not.toContain("Paolo");
});

// ------------------------------------------------------------------------------------------ who

test("two partners: each sees who sent it, one cancels what the other sent, and the queue skips who was sent meanwhile (AC18, BR13)", async ({
  page,
  browser,
}, info) => {
  await phone(page);
  const { f, links } = await threePeople();
  await enter(page, f);
  const other = await newSession(browser, info);
  await phone(other.page);
  await enter(other.page, f, "B");
  // Tito starts the queue: Anna is on his screen, Luca is next
  const queue = await openQueue(other.page);
  await queue.getByRole("switch", { name: "Con il video" }).click();
  await queueAt(other.page, queue, "Anna Esempio");

  // meanwhile Jolanda sends to Luca
  const sheet = await openInviteSheet(page, "Luca Esempio");
  await alone(sheet).click();
  await expect(doneLine(sheet)).toBeVisible();

  await alone(queue).click();
  await queueAt(other.page, queue, "Marta Esempio");
  await expect(queue).toContainText(
    "Luca Esempio ha già il link segnato come condiviso: l'ho saltato.",
  );
  expect((await archiveOf(f)).map((c) => c.names[0])).toEqual(["Luca", "Anna"]); // Luca only once
  await other.page.keyboard.press("Escape");

  // Tito opens Luca's: it was Jolanda, and he takes it back
  const his = await openInviteSheet(other.page, "Luca Esempio");
  await expect(doneLine(his)).toBeVisible();
  await expect((await openArchive(his)).getByRole("button", { name: /da Jolanda/ })).toBeVisible();
  await his.getByRole("button", { name: "Annulla l'invio" }).click();
  await expect(doneLine(his)).toHaveCount(0);
  await expect.poll(() => linkMarks(f, links["Luca Esempio"]!.linkId)).toBe("-/-");
  expect(await guestSees(browser, info, links["Luca Esempio"]!.path)).toBe(TODAY);

  // Jolanda's sheet still offers its Annulla: nothing breaks and nothing else goes
  await sheet.getByRole("button", { name: "Annulla l'invio" }).click();
  await expect(doneLine(sheet)).toHaveCount(0);
  await expect(sheet.getByRole("alert")).toHaveCount(0);
  expect((await archiveOf(f)).map((c) => c.names[0])).toEqual(["Anna"]);
  await page.keyboard.press("Escape");
  await page.reload();
  const hers = await openInviteSheet(page, "Anna Esempio");
  await expect((await openArchive(hers)).getByRole("button", { name: /da Tito/ })).toBeVisible();
  await other.context.close();
});

test("a read-only member opens Inviti mandati and Com'era, and finds nothing to send, undo or change (AC18, design 2.4)", async ({
  page,
}) => {
  await phone(page);
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  await enter(page, f);
  const sheet = await openInviteSheet(page, GROUP);
  await alone(sheet).click();
  await expect(doneLine(sheet)).toBeVisible();
  await page.context().clearCookies();
  await withPlannerReads(async () => {
    const reader = await createUser();
    const joined = await serviceClient()
      .from("memberships")
      .insert({ wedding_id: f.w.weddingId, user_id: reader.id, role: "planner" });
    if (joined.error) throw new Error(joined.error.message);
    await loginAs(page, reader, uniqueIp());
    await page.goto("/invitati");
    await expect(row(page)).toContainText(/Condiviso il \d/);
    await expect(page.getByRole("button", { name: /^Manda l'invito|^Invia il link/ })).toHaveCount(
      0,
    );
    await openGroupChoice(page, GROUP, `Inviti mandati a ${GROUP}`);
    const archive = page.getByRole("dialog", { name: "Inviti mandati" });
    await archive.getByRole("button", { name: /Chat · per Anna e Luca · da Jolanda/ }).click();
    await expect(archive).toContainText("Hai mandato solo il messaggio");
    await expect(archive.getByRole("button", { name: /Annulla|Manda|Copia/ })).toHaveCount(0);
  });
});
