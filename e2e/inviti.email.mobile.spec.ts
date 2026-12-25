/**
 * QA T30 (FEAT-2026-026, release 4): the invitation by email. AC3, AC13-AC16, AC18, BR4, BR5, BR8, BR11, BR12, BR16 of
 * the brief, design 3.4. Invented data only: Jolanda and Tito are the couple, the guests are Anna, Luca, Marta, Paolo,
 * Sofia, Leo and Nina.
 *
 * What arrived is read from the Mailpit, what the guest gets on a second browser with no cookie of the couple, what the
 * app knows from the ledger. The animations are made by the real code but have no pixels (`support/email.ts`); the real
 * ones are in `inviti.gif.desktop.spec.ts`. Gmail and Resend and their refusals: `email-app.spec.ts`. No fixed wait: "while
 * one is leaving" is a request the test holds.
 */
import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { WCAG_TAGS } from "./support/axe";
import { guestSees, linkMarks, openInviteSheet } from "./support/chat";
import { openAllGroups, openGroupChoice, personInvite } from "./support/guests";
import {
  addressOf,
  allDialog,
  emailedBefore,
  emailLedger,
  emailSheet,
  enterEmails,
  expectSame,
  gifColour,
  grownOld,
  holdSends,
  mailCounts,
  mailsAt,
  openAll,
  openSendMenu,
  sendEntry,
  openEmailSheet,
  reasonsOf,
  runAt,
  saveText,
  seedAlone,
  seedEmails,
  sendButton,
  sentInChat,
  setAddress,
  setHidden,
  shownEmail,
  summaryOf,
  useUpLimit,
} from "./support/email";
import { createUser, expect, newSession, serviceClient, test, uniqueIp } from "./support/fixtures";
import { tapOwned } from "./support/hydration";
import {
  noSidewaysScroll,
  smallTargets,
  watchProblems,
  type InvitedFamily,
} from "./support/inviti";
import { withPlannerReads } from "./support/reader";
import {
  addGuest,
  addGuestGroup,
  addRsvpLink,
  coupleAnswer,
  currentRsvpLink,
  revokeRsvpLink,
} from "./support/seed";
import { sql } from "../tests/acceptance/support/sql";

test.describe.configure({ timeout: 90_000 });

const GROUP = "Famiglia Esempio";
const TODAY = "today's page";
const row = (page: Page, name = GROUP) =>
  page.getByTestId("guest-group").filter({ hasText: name });
/** The line of somebody on their own. */
const person = (page: Page, name: string) =>
  page.getByRole("listitem").filter({ hasText: `${name} Esempio` });
const status = (root: Locator) => root.getByTestId("email-status");
const again = (page: Page) => page.getByRole("alertdialog", { name: "Mandare di nuovo?" });

async function rename(f: InvitedFamily, id: string, first_name: string) {
  const r = await f.w.wedding.founderClient.from("guests").update({ first_name }).eq("id", id);
  if (r.error) throw new Error(r.error.message);
}

/** axe hangs on the closed frame of the preview: the legacy mode does not enter it (it is an email, not our page). */
async function axe(page: Page, include: string) {
  const found = await new AxeBuilder({ page })
    .withTags(WCAG_TAGS)
    .setLegacyMode(true)
    .include(include)
    .analyze();
  return found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}

// ------------------------------------------------------------------------------------------ one person

test("one person: what arrives is what the preview showed, to her alone, from the couple; the link opens the invitation; Manda di nuovo asks first; the archive keeps it as it was (AC13, AC14, AC16, AC18, BR16)", async ({
  page,
  browser,
}, info) => {
  const f = await seedEmails({ names: ["Anna", "Luca", "Sofia"], categories: { Sofia: "child" } });
  const [anna, luca] = [addressOf(f, "Anna"), addressOf(f, "Luca")];
  const problems = watchProblems(page);
  await enterEmails(page, f);
  const sheet = await openEmailSheet(page, GROUP);
  await expect(sheet.getByTestId("email-to")).toHaveText(`Anna · ${anna}`);
  await expect(status(sheet)).toHaveText("Non ancora mandata");
  const shown = await shownEmail(sheet);
  expect(shown.from).toBe("Jolanda e Tito");
  expect(shown.subject).toBe("Jolanda e Tito si sposano: l'invito per Anna, Luca e Sofia");
  // looking sends nothing, reserves nothing and opens nothing (AC19)
  expect(emailLedger(f)).toEqual([]);
  expect(await guestSees(browser, info, f.link.path)).toBe(TODAY);

  await sendButton(sheet).click();
  await expect(sheet.getByRole("status").filter({ hasText: /^Inviata il \d+ \w+$/ })).toBeVisible();
  const [mail, ...more] = await mailsAt(anna);
  expect(more).toEqual([]);
  expectSame(mail!, shown, anna);
  expect(mail!.html).toContain(f.link.path);
  expect(mail!.text).toContain(`Apri l'invito: `);
  expect(mail!.text).toContain(f.link.path);
  expect(mail!.text).toContain("Villa Aurora, Siena");
  expect(mail!.text).not.toMatch(/Famiglia|@example/); // no name of the group, nobody's address
  expect(await mailCounts(f, ["Luca", "Sofia"])).toEqual({ Luca: 0, Sofia: 0 });
  expect(await guestSees(browser, info, f.link.path)).toBe("invite for Anna, Luca e Sofia");

  // again: only after a yes
  await sheet.getByRole("button", { name: "Manda di nuovo" }).click();
  await expect(again(page)).toContainText("Potrebbe riceverla due volte. Mandare di nuovo?");
  await again(page).getByRole("button", { name: "No" }).click();
  await expect(again(page)).toHaveCount(0);
  expect(emailLedger(f)).toEqual(["Anna sent"]);
  await sheet.getByRole("button", { name: "Manda di nuovo" }).click();
  await again(page).getByRole("button", { name: "Manda di nuovo" }).click();
  await expect(sheet.getByRole("status").filter({ hasText: /^Inviata il/ })).toBeVisible();
  expect(await mailCounts(f, ["Anna", "Luca"])).toEqual({ Anna: 2, Luca: 0 });
  expect((await mailsAt(anna))[1]!.subject).toBe(shown.subject); // nothing changed: not "Aggiornato"

  // each address its own email, with the same card
  await sheet.getByLabel("A chi").selectOption({ label: `Luca, ${luca}` });
  await expect(status(sheet)).toHaveText("Non ancora mandata");
  const his = await shownEmail(sheet);
  await sendButton(sheet).click();
  await expect(sheet.getByRole("status").filter({ hasText: /^Inviata il/ })).toBeVisible();
  const [toLuca] = await mailsAt(luca);
  expectSame(toLuca!, his, luca);
  expect(gifColour(toLuca!.gif)).toBe(gifColour(mail!.gif));
  await page.keyboard.press("Escape");
  await expect(emailSheet(page)).toHaveCount(0);
  await expect(row(page)).toContainText(/Condiviso il \d/);

  // the archive, after everything changed
  await rename(f, f.ids[0]!, "Marta");
  await page.reload();
  const invite = await openInviteSheet(page, GROUP);
  await invite.getByRole("button", { name: /^Inviti mandati/ }).click();
  const archive = invite.getByTestId("sent-invites");
  await expect(archive.getByRole("button", { name: /· Email a / })).toHaveCount(3);
  await archive.getByRole("button", { name: new RegExp(`Email a ${luca} · per Anna, Luca e Sofia · da Jolanda`) }).click();
  const was = page.getByTestId("sent-invite");
  await expect(was).toContainText(/Così è partito il \d+ \w+\. Non contiene il link\./);
  await expect(was).toContainText(luca);
  await expect(was).toContainText(shown.subject);
  await expect(was).toContainText("Ciao Anna, Luca e Sofia, questo è il nostro invito.");
  await expect(was).not.toContainText("/rsvp/");
  await expect(was.getByRole("button", { name: /Annulla/ })).toHaveCount(0); // what left cannot be taken back
  expect(problems).toEqual([]);
});

test("addresses: missing, the sheet leads to the person and the email leaves once it is written; wrong, it says to correct it; changed after the send, Da rimandare and it goes to the new one (AC13, AC16, BR11)", async ({
  page,
}) => {
  const f = await seedEmails({ names: ["Anna"] });
  await setAddress(f, f.ids[0]!, null);
  await enterEmails(page, f);
  await expect(page.getByRole("button", { name: /^Manda per email/ })).toHaveCount(0);
  const invite = await openInviteSheet(page, GROUP);
  await expect(invite).toContainText(
    "Per mandarlo per email serve un indirizzo: scrivilo nella scheda, sotto Altri dati.",
  );
  await invite.getByRole("button", { name: "Apri la scheda di Anna" }).click();
  const guest = page.getByRole("dialog", { name: "Modifica l'invitato" });
  const more = guest.getByRole("button", { name: "Altri dati" });
  if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
  await guest.getByLabel("Email", { exact: true }).fill(addressOf(f, "Anna"));
  await guest.getByRole("button", { name: "Salva", exact: true }).click();
  await expect(guest).toHaveCount(0);

  const sheet = await openEmailSheet(page, GROUP);
  await shownEmail(sheet);
  await sendButton(sheet).click();
  await expect(sheet.getByRole("status").filter({ hasText: /^Inviata il/ })).toBeVisible();
  await page.keyboard.press("Escape");

  // a comma: the list takes it, an email would read two addresses
  await setAddress(f, f.ids[0]!, `anna,${addressOf(f, "Anna")}`);
  await page.reload();
  const wrong = await openEmailSheet(page, GROUP);
  await expect(status(wrong)).toHaveText("L'indirizzo non è scritto bene: correggilo nella scheda");
  await expect(sendButton(wrong)).toHaveCount(0);
  await expect(wrong.getByRole("button", { name: "Apri la scheda di Anna" })).toBeVisible();
  await page.keyboard.press("Escape");

  const now = addressOf(f, "Casella Nuova");
  await setAddress(f, f.ids[0]!, now);
  await page.reload();
  await expect(row(page)).toContainText("Da rimandare");
  await expect(row(page)).toContainText("L'indirizzo è cambiato");
  const next = await openEmailSheet(page, GROUP);
  await expect(status(next)).toHaveText("Da rimandare: L'indirizzo è cambiato");
  const shown = await shownEmail(next);
  await sendButton(next).click();
  await expect(next.getByRole("status").filter({ hasText: /^Inviata il/ })).toBeVisible();
  expectSame((await mailsAt(now))[0]!, shown, now);
  expect(await mailCounts(f, ["Anna"])).toEqual({ Anna: 1 }); // the old address has only the first
  await page.keyboard.press("Escape");
  await expect(row(page)).toContainText(/Condiviso il \d/);
  await expect(row(page)).not.toContainText("Da rimandare");
});

test("one address for more people: one email; somebody added later with the same address gets it again as Aggiornato, once (AC14, BR11)", async ({
  page,
}) => {
  const f = await seedEmails({ names: ["Anna", "Luca"] });
  const shared = addressOf(f, "Anna");
  await setAddress(f, f.ids[1]!, shared.toUpperCase().replace("EXAMPLE.TEST", "example.test"));
  await enterEmails(page, f);
  const sheet = await openEmailSheet(page, GROUP);
  await expect(sheet.getByTestId("email-to")).toHaveText(`Anna e Luca · ${shared}`);
  await expect(sheet.getByLabel("A chi")).toHaveCount(0);
  await shownEmail(sheet);
  await sendButton(sheet).click();
  await expect(sheet.getByRole("status").filter({ hasText: /^Inviata il/ })).toBeVisible();
  expect(await mailsAt(shared)).toHaveLength(1);

  await addGuest(f.w, { firstName: "Sofia", lastName: "Esempio", groupId: f.groupId, email: shared });
  await page.reload();
  await expect(row(page)).toContainText("Non c'era Sofia");
  const next = await openEmailSheet(page, GROUP);
  await expect(next.getByTestId("email-to")).toHaveText(`Anna, Luca e Sofia · ${shared}`);
  const shown = await shownEmail(next);
  expect(shown.subject).toBe("Aggiornato: Jolanda e Tito si sposano: l'invito per Anna, Luca e Sofia");
  await sendButton(next).click();
  await expect(next.getByRole("status").filter({ hasText: /^Inviata il/ })).toBeVisible();
  const mails = await mailsAt(shared);
  expect(mails).toHaveLength(2);
  expectSame(mails[1]!, shown, shared);
  expect(gifColour(mails[1]!.gif)).not.toBe(gifColour(mails[0]!.gif)); // drawn again, with the three names
  expect(emailLedger(f)).toEqual(["Anna+Luca sent", "Anna+Luca+Sofia sent"]);
});

test("the answer gets lost: it says what the ledger knows, sent or not, and sends nothing by itself (AC16)", async ({
  page,
}) => {
  const f = await seedEmails({ names: ["Anna", "Luca"] });
  await enterEmails(page, f);
  const sheet = await openEmailSheet(page, GROUP);
  await shownEmail(sheet);
  const before = await holdSends(page, "before");
  await sendButton(sheet).click();
  await before.arrived();
  // closing while it leaves is refused, in words
  await page.keyboard.press("Escape");
  await expect(sheet.getByRole("alert")).toHaveText(
    "Sto mandando l'email: aspetta che finisca, poi puoi chiudere.",
  );
  await before.next("drop"); // it never got to the server
  await expect(sheet.getByRole("alert")).toHaveText(
    "La connessione è caduta e l'email non risulta partita. Riprova.",
  );
  expect(emailLedger(f)).toEqual([]);
  before.free();

  const after = await holdSends(page, "after");
  await sendButton(sheet).click();
  await after.next("drop"); // the server has sent it: the answer is lost
  await expect(sheet.getByRole("status").filter({ hasText: /^Inviata il/ })).toBeVisible();
  await expect(sendButton(sheet)).toHaveText("Manda di nuovo");
  expect(await mailCounts(f, ["Anna", "Luca"])).toEqual({ Anna: 1, Luca: 0 });
  expect(emailLedger(f)).toEqual(["Anna sent"]);
});

test("one that nobody closed: Sta partendo with Controlla, after two minutes Non sappiamo se è partita, in the list too; it goes again only after the yes (AC16)", async ({
  page,
  browser,
}, info) => {
  const f = await seedEmails({ names: ["Anna"] });
  const id = await emailedBefore(f, f.link.linkId, f.ids[0]!, "leaving");
  await enterEmails(page, f);
  const sheet = await openEmailSheet(page, GROUP);
  await expect(status(sheet)).toHaveText("Sta partendo adesso: aspetta che finisca");
  await shownEmail(sheet);
  await expect(sendButton(sheet)).toBeDisabled();
  grownOld(id);
  await sheet.getByRole("button", { name: "Controlla" }).click();
  await expect(status(sheet)).toHaveText("Non sappiamo se è partita");
  // it may have arrived: the link opens the invitation (BR16)
  expect(await guestSees(browser, info, f.link.path)).toBe("invite for Anna");
  await page.keyboard.press("Escape");
  await expect(row(page)).toContainText("Non sappiamo se è partita");
  expect(await mailCounts(f, ["Anna"])).toEqual({ Anna: 0 });

  // nobody left to send to: there is no button (AC4)
  await tapOwned(page.getByRole("tab", { name: "Inviti" }));
  await expect(page.getByTestId("invite-counts")).toHaveText("Mandati 1 · Da mandare 0");
  await expect(page.getByTestId("invites-tab").getByRole("button", { name: /^Manda (gli inviti|in chat)$/ })).toHaveCount(0);
  // with somebody else to send to it is back, and "Manda a tutti" leaves her out, with the reason
  const luca = await addGuest(f.w, { firstName: "Luca", lastName: "Esempio" });
  await setAddress(f, luca, addressOf(f, "Luca"));
  await page.reload();
  const dialog = await openAll(page);
  expect(await reasonsOf(dialog)).toEqual([
    `Non sappiamo se è partita (1): Anna · ${addressOf(f, "Anna")}`,
  ]);
  await dialog.getByRole("button", { name: "Non ora" }).click();
  await page.getByRole("tab", { name: "Persone" }).click();

  const next = await openEmailSheet(page, GROUP);
  await shownEmail(next);
  await next.getByRole("button", { name: "Manda di nuovo" }).click();
  await again(page).getByRole("button", { name: "Manda di nuovo" }).click();
  await expect(next.getByRole("status").filter({ hasText: /^Inviata il/ })).toBeVisible();
  expect(await mailCounts(f, ["Anna"])).toEqual({ Anna: 1 });
  await page.keyboard.press("Escape");
  await expect(row(page)).toContainText(/Condiviso il \d/);
});

/**
 * No email to everybody is offered, proved on what IS there instead, so a broken button cannot pass for it: the menu
 * with only the chat left out of it, or the one button "Manda in chat".
 */
async function expectNoEmailToAll(page: Page) {
  const tab = page.getByTestId("invites-tab");
  await expect(tab.getByRole("button", { name: "Manda in chat", exact: true })).toBeVisible();
  await expect(tab.getByRole("button", { name: "Manda gli inviti" })).toHaveCount(0);
}

// ------------------------------------------------------------------------------------------ "Manda a tutti"

/** Seven people on their own, each in another situation. */
async function sevenCases() {
  const names = ["Anna", "Luca", "Marta", "Paolo", "Sofia", "Leo", "Nina"];
  const f = await seedAlone(names);
  const id = (name: string) => f.byName[name]!;
  await setAddress(f, id("Marta"), null);
  const link = async (name: string) => (await addRsvpLink(f.w, { guestId: id(name) })).linkId;
  await sentInChat(f, await link("Paolo"));
  await sentInChat(f, await link("Sofia"));
  await rename(f, id("Sofia"), "Sofia Nina");
  await coupleAnswer(f.w, id("Leo"), "no");
  await revokeRsvpLink(f.w, await link("Nina"));
  return f;
}

test("Manda a tutti before it starts: numbers, who is out and why, the boxes to include, people to take off, the exact email; then exactly those leave, each with their own invitation (AC13, AC14, AC5)", async ({
  page,
}) => {
  const f = await sevenCases();
  await enterEmails(page, f);
  const dialog = await openAll(page);
  await expect(dialog).toContainText("2 gruppi, 2 email. Partono tutte oggi.");
  await expect(dialog).toContainText(
    "Prima del primo invio a tutti, usate Manda una prova.",
  );
  const out = [
    "Senza indirizzo (1): Marta",
    `Già mandato in chat (1): Paolo · ${addressOf(f, "Paolo")}`,
    `Da rimandare (1): Sofia Nina · ${addressOf(f, "Sofia")}`,
    "Hanno detto No (1): Leo",
    "Il link non funziona più (1): Nina",
  ];
  expect(await reasonsOf(dialog)).toEqual(out);

  await dialog.getByLabel("Anche a chi è da rimandare (1)").click();
  await dialog.getByLabel("Anche a chi ha già l'invito in chat (1)").click();
  await expect(dialog.getByRole("button", { name: "Manda 4 email" })).toBeVisible();
  expect(await reasonsOf(dialog)).toEqual([out[0], out[3], out[4]]);

  await dialog.getByRole("button", { name: "Vedi chi riceve" }).click();
  await dialog.getByRole("checkbox", { name: /^Luca ·/ }).click();
  await expect(dialog.getByRole("button", { name: "Manda 3 email" })).toBeVisible();
  // looking at one that has no link yet makes the link, and takes nobody off (REV4-1)
  await dialog.getByRole("button", { name: "Anteprima email per Anna" }).click();
  const anna = await shownEmail(dialog);
  await expect(dialog.getByRole("button", { name: "Manda 3 email" })).toBeVisible();
  await dialog.getByRole("button", { name: "Anteprima email per Sofia" }).click();
  await expect(dialog.locator("iframe")).toHaveAttribute("title", /Sofia Nina/);
  const sofia = await shownEmail(dialog);
  expect(sofia.subject).toMatch(/^Aggiornato: /);
  expect(emailLedger(f)).toEqual([]);

  await dialog.getByRole("button", { name: "Manda 3 email" }).click();
  await expect(summaryOf(page)).toHaveText("Partite 3, non partite 0", { timeout: 60_000 });
  await expect(dialog.getByRole("heading", { name: "Fatto" })).toBeVisible();
  expect(await mailCounts(f, ["Anna", "Luca", "Marta", "Paolo", "Sofia", "Leo", "Nina"])).toEqual({
    Anna: 1, Luca: 0, Marta: 0, Paolo: 1, Sofia: 1, Leo: 0, Nina: 0,
  }); // prettier-ignore
  const [toAnna] = await mailsAt(addressOf(f, "Anna"));
  const [toPaolo] = await mailsAt(addressOf(f, "Paolo"));
  const [toSofia] = await mailsAt(addressOf(f, "Sofia"));
  expectSame(toAnna!, anna, addressOf(f, "Anna"));
  expectSame(toSofia!, sofia, addressOf(f, "Sofia"));
  // the animation made ahead for the next one never goes to the wrong person
  expect(new Set([toAnna!, toPaolo!, toSofia!].map((m) => gifColour(m.gif))).size).toBe(3);
  for (const [name, mail] of [["Anna", toAnna!], ["Paolo", toPaolo!], ["Sofia", toSofia!]] as const) {
    const own = await currentRsvpLink(f.w, { guestId: f.byName[name]! });
    expect(mail.text, `the link of ${name}`).toContain(own!.path);
  } // prettier-ignore

  // who was taken off is still to be sent, and only Luca
  await dialog.getByRole("button", { name: "Chiudi" }).click();
  await expect(sendEntry(await openSendMenu(page), "Riprendi (1 rimasto)")).toBeVisible();
});

test("a mixed group and a divided one: each person gets the card of their event and the link of their invitation, with only their names (AC14, AC5, AC17)", async ({
  page,
}) => {
  const f = await seedEmails({ names: ["Anna", "Nina"], partyOnly: ["Nina"] });
  const divided = await addGuestGroup(f.w, "Gruppo Diviso");
  const ids: Record<string, string> = {};
  for (const firstName of ["Luca", "Marta", "Paolo"]) {
    ids[firstName] = await addGuest(f.w, {
      firstName,
      lastName: "Esempio",
      groupId: divided,
      email: addressOf(f, firstName),
    });
  }
  const split = await f.w.wedding.founderClient.rpc("rsvp_set_split", {
    p_group_id: divided,
    p_expected_version: 1,
    p_mode: "custom",
    p_splits: [{ id: null, origin_guest_id: null, guest_ids: [ids["Luca"], ids["Marta"]] }] as never,
  });
  if (split.error) throw new Error(split.error.message);
  await enterEmails(page, f);
  const dialog = await openAll(page);
  await expect(dialog).toContainText("3 gruppi, 5 email. Partono tutte oggi.");
  await dialog.getByRole("button", { name: "Manda 5 email" }).click();
  await expect(summaryOf(page)).toHaveText("Partite 5, non partite 0", { timeout: 60_000 });

  const mail = Object.fromEntries(
    await Promise.all(
      ["Anna", "Nina", "Luca", "Marta", "Paolo"].map(async (name) => {
        const all = await mailsAt(addressOf(f, name));
        expect(all, name).toHaveLength(1);
        return [name, all[0]!] as const;
      }),
    ),
  );
  const subjects = Object.fromEntries(Object.entries(mail).map(([n, m]) => [n, m.subject]));
  expect(subjects).toEqual({
    Anna: "Jolanda e Tito si sposano: l'invito per Anna",
    Nina: "Party di Jolanda e Tito: l'invito per Nina",
    Luca: "Jolanda e Tito si sposano: l'invito per Luca e Marta",
    Marta: "Jolanda e Tito si sposano: l'invito per Luca e Marta",
    Paolo: "Jolanda e Tito si sposano: l'invito per Paolo",
  });
  const token = (name: string) => /\/rsvp\/([\w-]+)/.exec(mail[name]!.text)![1];
  expect(token("Anna")).toBe(f.link.token);
  expect(token("Nina")).toBe(f.link.token);
  expect(mail["Nina"]!.text).toContain("?invito=party");
  expect(mail["Anna"]!.text).not.toContain("invito=party");
  expect(token("Luca")).toBe(token("Marta"));
  expect(new Set([token("Anna"), token("Luca"), token("Paolo")]).size).toBe(3);
  const colour = (name: string) => gifColour(mail[name]!.gif);
  expect(colour("Luca")).toBe(colour("Marta"));
  expect(new Set(["Anna", "Nina", "Luca", "Paolo"].map(colour)).size).toBe(4);
});

test("Interrompi, reload, Riprendi from the partner's phone: closing is refused in words, the one leaving is finished, nobody gets two and nobody is forgotten (AC15)", async ({
  page,
  browser,
}, info) => {
  const names = ["Anna", "Luca", "Marta", "Paolo"];
  const f = await seedAlone(names);
  await enterEmails(page, f);
  const dialog = await openAll(page);
  const sends = await holdSends(page, "before");
  await dialog.getByRole("button", { name: "Manda 4 email" }).click();
  await sends.next();
  await expect(runAt(page)).toContainText("2 di 4 · ");
  await sends.arrived();
  await expect(dialog).toContainText("Tieni questa pagina aperta e in primo piano.");
  await expect(dialog.getByRole("progressbar", { name: "Email mandate" })).toHaveAttribute(
    "aria-valuenow",
    "25",
  );
  await page.keyboard.press("Escape");
  await expect(dialog.getByRole("alert")).toHaveText(
    "Sto ancora mandando: tocca Interrompi prima di uscire.",
  );
  await dialog.getByRole("button", { name: "Interrompi" }).click();
  await expect(dialog.getByRole("button", { name: "Finisco questa e mi fermo…" })).toBeDisabled();
  await sends.next();
  await expect(dialog.getByRole("heading", { name: "Mi sono fermato" })).toBeVisible();
  await expect(dialog).toContainText("Fermo a 2 di 4.");
  await expect(summaryOf(page)).toHaveText("Partite 2, non partite 0");
  await expect(dialog.getByRole("button", { name: "Riprendi (2 rimasti)" })).toBeEnabled();
  const first = await mailCounts(f, names);
  expect(Object.values(first).reduce((a, b) => a + b)).toBe(2);
  await page.reload();
  await tapOwned(page.getByRole("tab", { name: "Inviti" }));
  const offered = sendEntry(await openSendMenu(page), "Riprendi (2 rimasti)");
  await expect(offered).toBeVisible();

  const other = await newSession(browser, info);
  await enterEmails(other.page, f, { partner: "B" });
  const his = await openAll(other.page, "Riprendi (2 rimasti)");
  expect((await reasonsOf(his)).map((r) => r.split(":")[0])).toEqual(["Già inviata (2)"]);
  await his.getByRole("button", { name: "Manda 2 email" }).click();
  await expect(summaryOf(other.page)).toHaveText("Partite 2, non partite 0", { timeout: 60_000 });
  await other.context.close();
  expect(await mailCounts(f, names)).toEqual({ Anna: 1, Luca: 1, Marta: 1, Paolo: 1 });

  // the first phone still offers it: it reads the ledger again, and there is nobody
  await offered.click();
  await expect(allDialog(page)).toContainText(
    "Adesso non c'è nessuno a cui mandare l'invito per email.",
  );
});

test("two partners press Manda a tutti together: one email each, and every name is somewhere in what the two screens say (AC15)", async ({
  page,
  browser,
}, info) => {
  const names = ["Anna", "Luca", "Marta"];
  const f = await seedAlone(names);
  const other = await newSession(browser, info);
  await enterEmails(page, f);
  await enterEmails(other.page, f, { partner: "B" });
  const mine = await openAll(page);
  const his = await openAll(other.page);
  // both have read the same list, and both are about to send to the first one
  const [a, b] = [await holdSends(page, "before"), await holdSends(other.page, "before")];
  await mine.getByRole("button", { name: "Manda 3 email" }).click();
  await his.getByRole("button", { name: "Manda 3 email" }).click();
  await Promise.all([a.arrived(), b.arrived()]);
  a.free();
  b.free();
  for (const one of [page, other.page]) {
    await expect(allDialog(one).getByRole("heading", { name: "Fatto" })).toBeVisible({
      timeout: 60_000,
    });
  }
  expect(await mailCounts(f, names)).toEqual({ Anna: 1, Luca: 1, Marta: 1 });
  const said = [await reasonsOf(mine), await reasonsOf(his)];
  let sent = 0;
  for (const groups of said) {
    for (const name of names) expect(groups.join(" "), "a name is missing").toContain(name);
    for (const group of groups) {
      expect(group).toMatch(/^(Partite|Già mandate|Stavano partendo: guarda fra poco) \(/);
      if (group.startsWith("Partite")) sent += Number(/\((\d)\)/.exec(group)![1]);
    }
  }
  expect(sent).toBe(3);
  await other.context.close();
});

test("the partner changes the words half way: it stops, says what, shows the new email at once; who is taken off there stays out, the others get the new words (AC15, REV4-12)", async ({
  page,
}) => {
  const names = ["Anna", "Luca", "Marta"];
  const f = await seedAlone(names);
  await enterEmails(page, f);
  const dialog = await openAll(page);
  const sends = await holdSends(page, "before");
  await dialog.getByRole("button", { name: "Manda 3 email" }).click();
  await sends.next();
  await expect(runAt(page)).toContainText("2 di 3");
  await sends.arrived();
  await saveText(f, "wedding", "subject", "Ci sposiamo! Un invito per {nomi}");
  sends.free();
  await expect(dialog.getByRole("heading", { name: "Mi sono fermato" })).toBeVisible();
  await expect(dialog.getByRole("alert")).toContainText("è cambiato l'oggetto dell'email");
  await expect(summaryOf(page)).toHaveText("Partite 1, non partite 0");
  // the new one is on screen before anything leaves: of one of the two who are left
  const shown = await shownEmail(dialog);
  const before = await mailCounts(f, names);
  const waiting = names.filter((name) => before[name] === 0);
  expect(waiting).toHaveLength(2);
  const left = waiting.find((name) => shown.subject === `Ci sposiamo! Un invito per ${name}`);
  expect(left, shown.subject).toBeDefined();
  const off = waiting.find((name) => name !== left);
  await dialog.getByRole("checkbox", { name: new RegExp(`^${off} ·`) }).click();
  await dialog.getByRole("button", { name: "Riprendi (1 rimasto)" }).click();
  await expect(summaryOf(page)).toHaveText("Partite 2, non partite 0", { timeout: 30_000 });
  expectSame((await mailsAt(addressOf(f, left!)))[0]!, shown, addressOf(f, left!));
  expect((await mailCounts(f, names))[off!]).toBe(0);
});

test("somebody did not leave, and meanwhile the words changed: Riprova shows the new email first and waits for it, then sends that one (AC15, REV4-14)", async ({
  page,
}) => {
  const f = await seedAlone(["Anna", "Luca"]);
  await enterEmails(page, f);
  const dialog = await openAll(page);
  const sends = await holdSends(page, "before");
  await dialog.getByRole("button", { name: "Manda 2 email" }).click();
  const at = await runAt(page).textContent();
  const [failed, other] = at!.includes("Anna") ? ["Anna", "Luca"] : ["Luca", "Anna"];
  // the service was busy: nothing left and nothing is in the ledger
  await sends.next({ kind: "failed", sendId: crypto.randomUUID(), reason: "later" });
  await sends.arrived();
  sends.free();
  await expect(summaryOf(page)).toHaveText("Partite 1, non partite 1", { timeout: 30_000 });
  await saveText(f, "wedding", "email", "Parole nuove per {nomi}");
  const retry = dialog.getByRole("button", { name: "Riprova chi non è partito (1)" });
  await retry.click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "Nel frattempo è cambiato il testo dell'email, quindi non ho ancora riprovato. Qui sotto vedi l'email com'è adesso: se va bene, tocca Riprova chi non è partito.",
  );
  const shown = await shownEmail(dialog);
  expect(shown.html).toContain(`Parole nuove per ${failed}`);
  expect(await mailCounts(f, [failed!, other!])).toEqual({ [failed!]: 0, [other!]: 1 });
  await expect(retry).toBeEnabled();
  await retry.click();
  await expect(summaryOf(page)).toHaveText("Partite 2, non partite 0", { timeout: 30_000 });
  expectSame((await mailsAt(addressOf(f, failed!)))[0]!, shown, addressOf(f, failed!));
  expect(await mailCounts(f, [other!])).toEqual({ [other!]: 1 });
});

test("after Interrompi the words of both events change: each new email is shown in turn before Riprendi sends (AC15, REV4-14)", async ({
  page,
}) => {
  const f = await seedEmails({ names: ["Anna", "Luca", "Nina"], partyOnly: ["Nina"] });
  await enterEmails(page, f);
  const dialog = await openAll(page);
  const sends = await holdSends(page, "before");
  await dialog.getByRole("button", { name: "Manda 3 email" }).click();
  await sends.arrived();
  await dialog.getByRole("button", { name: "Interrompi" }).click();
  await sends.next();
  await expect(dialog).toContainText("Fermo a 1 di 3.");
  sends.free();
  await saveText(f, "party", "subject", "Festa per {nomi}");
  await saveText(f, "wedding", "subject", "Nozze per {nomi}");
  const resume = dialog.getByRole("button", { name: "Riprendi (2 rimasti)" });
  await resume.click();
  expect((await shownEmail(dialog)).subject).toBe("Nozze per Anna e Luca");
  expect(emailLedger(f)).toEqual(["Anna sent"]);
  await resume.click();
  await expect(dialog.locator("iframe")).toHaveAttribute("title", /per Nina$/);
  expect((await shownEmail(dialog)).subject).toBe("Festa per Nina");
  expect(emailLedger(f)).toEqual(["Anna sent"]);
  await resume.click();
  await expect(summaryOf(page)).toHaveText("Partite 3, non partite 0", { timeout: 30_000 });
  expect((await mailsAt(addressOf(f, "Luca")))[0]!.subject).toBe("Nozze per Anna e Luca");
  expect((await mailsAt(addressOf(f, "Nina")))[0]!.subject).toBe("Festa per Nina");
});

// QA5-3 (qa-5.md)
test("after Interrompi the party's text needs the hour nobody has written: the wedding's people can still go (QA5-3, AC15, BR5)", async ({
  page,
}) => {
  const f = await seedEmails({ names: ["Anna", "Luca", "Nina"], partyOnly: ["Nina"] });
  await enterEmails(page, f);
  const dialog = await openAll(page);
  const sends = await holdSends(page, "before");
  await dialog.getByRole("button", { name: "Manda 3 email" }).click();
  await sends.arrived();
  await dialog.getByRole("button", { name: "Interrompi" }).click();
  await sends.next();
  await expect(dialog).toContainText("Fermo a 1 di 3.");
  sends.free();
  await saveText(f, "party", "email", "Vi aspettiamo alle {ora}");
  const resume = dialog.getByRole("button", { name: /^Riprendi/ });
  await resume.click();
  await expect(dialog).toContainText("Il testo dell'email usa l'ora, che non c'è ancora.");
  await resume.click({ timeout: 5_000 });
  await expect.poll(async () => (await mailCounts(f, ["Luca"]))["Luca"]).toBe(1);
});

test("the limit is reached half way: it says so before and after, how many are left and from when; it does not start again by itself, and later the same button goes on (AC13, AC15, BR8)", async ({
  page,
}) => {
  const names = ["Anna", "Luca", "Marta", "Paolo"];
  const f = await seedAlone(names);
  useUpLimit(f, 2);
  await enterEmails(page, f);
  const dialog = await openAll(page);
  await expect(dialog).toContainText(
    /4 gruppi, 4 email\. Oggi ne partono 2; le altre 2 dopo le \d\d\.\d\d di domani\./,
  );
  await dialog.getByRole("button", { name: "Manda 4 email" }).click();
  await expect(dialog.getByRole("heading", { name: "Mi sono fermato" })).toBeVisible({
    timeout: 60_000,
  });
  await expect(dialog).toContainText("Fermo a 2 di 4.");
  await expect(dialog.getByRole("alert")).toContainText(
    /Oggi ne sono partite 300 su 300\. Le altre 2 le puoi mandare dopo le \d\d\.\d\d di (oggi|domani)\./,
  );
  const total = async () => Object.values(await mailCounts(f, names)).reduce((a, b) => a + b);
  expect(await total()).toBe(2);
  await dialog.getByRole("button", { name: "Chiudi" }).click();
  const closed = await openAll(page, "Riprendi (2 rimasti)");
  await expect(closed.getByRole("note")).toContainText("Oggi ne sono partite 300 su 300.");
  await expect(closed.getByRole("button", { name: /^Manda \d/ })).toHaveCount(0);
  await closed.getByRole("button", { name: "Non ora" }).click();

  // a day goes by
  sql(
    `update private.invite_email_slots set at = at - interval '24 hours' where wedding_id = '${f.w.weddingId}'`,
  );
  const later = await openAll(page, "Riprendi (2 rimasti)");
  await later.getByRole("button", { name: "Manda 2 email" }).click();
  await expect(summaryOf(page)).toHaveText("Partite 2, non partite 0", { timeout: 60_000 });
  expect(await mailCounts(f, names)).toEqual({ Anna: 1, Luca: 1, Marta: 1, Paolo: 1 });
});

test("the page goes to the background: nothing new leaves until it is back, then it goes on by itself to the end (AC15)", async ({
  page,
}) => {
  const names = ["Anna", "Luca", "Marta"];
  const f = await seedAlone(names);
  await enterEmails(page, f);
  const dialog = await openAll(page);
  let asked = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/api/inviti/email")) asked += 1;
  });
  const sends = await holdSends(page, "before");
  await dialog.getByRole("button", { name: "Manda 3 email" }).click();
  await sends.arrived();
  // the animation of the next one is ready: the page is all that is missing
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __gifs: number }).__gifs), {
      timeout: 30_000,
    })
    .toBe(2);
  await setHidden(page, true);
  sends.free();
  await expect(dialog).toContainText("In pausa: torna su questa pagina e continuo.");
  expect(asked).toBe(1);
  expect(emailLedger(f)).toHaveLength(1);
  await setHidden(page, false);
  await expect(summaryOf(page)).toHaveText("Partite 3, non partite 0", { timeout: 60_000 });
  expect(asked).toBe(3);
  expect(await mailCounts(f, names)).toEqual({ Anna: 1, Luca: 1, Marta: 1 });
});

test("answers lost during a run: the one that left counts, the one that did not is among those left, and Riprendi sends only that (AC15)", async ({
  page,
}) => {
  const names = ["Anna", "Luca", "Marta"];
  const f = await seedAlone(names);
  await enterEmails(page, f);
  const dialog = await openAll(page);
  const sent = await holdSends(page, "after");
  await dialog.getByRole("button", { name: "Manda 3 email" }).click();
  await sent.next("drop"); // done by the server, never answered
  await expect(runAt(page)).toContainText("2 di 3");
  await sent.arrived();
  await dialog.getByRole("button", { name: "Interrompi" }).click();
  await sent.next();
  await expect(dialog.getByRole("heading", { name: "Mi sono fermato" })).toBeVisible();
  await expect(summaryOf(page)).toHaveText("Partite 2, non partite 0");
  sent.free();
  const never = await holdSends(page, "before");
  await dialog.getByRole("button", { name: "Riprendi (1 rimasto)" }).click();
  await never.next("drop"); // it never got there
  await expect(dialog.getByRole("heading", { name: "Mi sono fermato" })).toBeVisible();
  await expect(dialog).toContainText("Fermo a 2 di 3.");
  never.free();
  await dialog.getByRole("button", { name: "Riprendi (1 rimasto)" }).click();
  await expect(summaryOf(page)).toHaveText("Partite 3, non partite 0", { timeout: 30_000 });
  expect(await mailCounts(f, names)).toEqual({ Anna: 1, Luca: 1, Marta: 1 });
});

// ------------------------------------------------------------------------------------------ what is missing, and who

test("a text that needs the hour nobody has written: its event waits and says what to fix, the other event goes (BR5, AC13)", async ({
  page,
}) => {
  const f = await seedEmails({ names: ["Anna", "Nina"], partyOnly: ["Nina"] });
  await saveText(f, "party", "email", "Vi aspettiamo alle {ora}");
  await enterEmails(page, f);
  const dialog = await openAll(page);
  await expect(dialog.getByRole("note").first()).toContainText(
    "Il testo dell'email usa l'ora, che non c'è ancora.",
  );
  expect(await reasonsOf(dialog)).toEqual([
    `Testo da completare (1): Nina · ${addressOf(f, "Nina")}`,
  ]);
  await dialog.getByRole("button", { name: "Manda 1 email" }).click();
  await expect(summaryOf(page)).toHaveText("Partite 1, non partite 0", { timeout: 30_000 });
  expect(await mailCounts(f, ["Anna", "Nina"])).toEqual({ Anna: 1, Nina: 0 });
  await dialog.getByRole("button", { name: "Chiudi" }).click();
  // and one at a time it says the same, with no button that does nothing
  await page.getByRole("tab", { name: "Persone" }).click();
  // the page has read Anna's send: the sheet starts from who is still waiting, as it is when it opens
  await expect(row(page)).toContainText(/Condiviso il \d/);
  const sheet = await openEmailSheet(page, GROUP);
  await expect(sheet.getByTestId("email-to")).toContainText("Nina");
  await expect(sheet.getByRole("alert")).toContainText("usa l'ora, che non c'è ancora");
  await expect(sendButton(sheet)).toHaveText("Riprova");
  expect(await mailCounts(f, ["Nina"])).toEqual({ Nina: 0 });
});

test("without a date, or without the couple's names, no email is offered and the sheet says why (BR4)", async ({
  page,
}) => {
  const f = await seedEmails({ names: ["Anna"], date: false });
  await enterEmails(page, f);
  await expect(page.getByRole("button", { name: /^Manda per email/ })).toHaveCount(0);
  const sheet = await openInviteSheet(page, GROUP);
  await expect(sheet).toContainText("Senza data non parte nemmeno per email.");
  await expect(sheet.getByRole("button", { name: "Manda per email" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await tapOwned(page.getByRole("tab", { name: "Inviti" }));
  await expect(page.getByTestId("invites-tab")).toContainText("Video ed email non partono");
  await expectNoEmailToAll(page);

  const nameless = await seedEmails({ names: ["Anna"] });
  const cleared = await nameless.w.wedding.founderClient
    .from("wedding_partners")
    .update({ first_name: null, label: null })
    .eq("wedding_id", nameless.w.weddingId);
  if (cleared.error) throw new Error(cleared.error.message);
  await page.context().clearCookies();
  await loginAs(page, nameless.w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await expect(row(page)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Manda per email/ })).toHaveCount(0);
  await expect(await openInviteSheet(page, GROUP)).toContainText(
    "Senza il nome di almeno uno sposo l'invito non c'è",
  );
  await page.keyboard.press("Escape");
  await tapOwned(page.getByRole("tab", { name: "Inviti" }));
  await expect(page.getByTestId("invites-tab").getByTestId("missing-couple")).toBeVisible();
  await expectNoEmailToAll(page);
});

test("a read-only member reads what became of the email, its copy and the couple's words, and has nothing to send (AC3, AC18)", async ({
  page,
}) => {
  const f = await seedEmails({ names: ["Anna"] });
  await emailedBefore(f, f.link.linkId, f.ids[0]!, "sent");
  await saveText(f, "wedding", "subject", "Il nostro giorno, {nomi}");
  await page.emulateMedia({ reducedMotion: "reduce" }); // the copy stays a still card: nobody looks at it move
  await withPlannerReads(async () => {
    const reader = await createUser();
    const joined = await serviceClient()
      .from("memberships")
      .insert({ wedding_id: f.w.weddingId, user_id: reader.id, role: "planner" });
    if (joined.error) throw new Error(joined.error.message);
    await loginAs(page, reader, uniqueIp());
    await page.goto("/invitati");
    await expect(row(page)).toContainText(/Condiviso il \d/);
    await expect(page.getByRole("button", { name: /^Manda / })).toHaveCount(0);
    await openGroupChoice(page, GROUP, `Inviti mandati a ${GROUP}`);
    const archive = page.getByRole("dialog", { name: "Inviti mandati" });
    await archive.getByRole("button", { name: /Email a .* · per Anna · da Jolanda/ }).click();
    await expect(archive).toContainText("L'invito di Jolanda e Tito");
    await expect(archive.getByRole("button", { name: /Annulla|Manda/ })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await tapOwned(page.getByRole("tab", { name: "Inviti" }));
    const tab = page.getByTestId("invites-tab");
    // a reader has no way to send and nothing to edit: the finished email, with the couple's words
    await expect(tab).toContainText("Potete vedere gli inviti, non cambiarli.");
    await expect(tab.getByRole("button", { name: /^Manda|Riprendi/ })).toHaveCount(0);
    await tab.getByRole("tab", { name: "Email" }).click();
    await expect(tab.getByTestId("finished-email")).toContainText("Il nostro giorno, Anna");
    await expect(tab.getByRole("button", { name: "Modifica il messaggio" })).toHaveCount(0);
    await expect(tab.getByRole("textbox", { name: "Oggetto dell'email" })).toHaveCount(0);
  }, { decisions: true });
});

test("one mark for each, chat and email mixed: Da rimandare, then Non partita with its reason, then Non sappiamo, then Condiviso; the last send decides (AC16)", async ({
  page,
}) => {
  const f = await seedAlone(["Anna", "Luca", "Marta", "Paolo", "Sofia"]);
  const links: Record<string, string> = {};
  for (const name of f.names) {
    links[name] = (await addRsvpLink(f.w, { guestId: f.byName[name]! })).linkId;
  }
  const mail = (name: string, how: Parameters<typeof emailedBefore>[3]) =>
    emailedBefore(f, links[name]!, f.byName[name]!, how);
  await mail("Anna", "failed:address");
  await mail("Luca", "uncertain:network");
  await mail("Marta", "sent");
  await mail("Paolo", "failed:later");
  await sentInChat(f, links["Paolo"]!); // then it left in chat: that is what counts
  await sentInChat(f, links["Sofia"]!);
  await mail("Sofia", "failed:refused");
  await rename(f, f.byName["Sofia"]!, "Nina"); // both: Da rimandare comes first
  // a family where one did not leave and one nobody knows
  const together = await addGuestGroup(f.w, "Gruppo Insieme");
  const [leo, nina] = [
    await addGuest(f.w, { firstName: "Leo", lastName: "Prova", groupId: together, email: addressOf(f, "Leo") }),
    await addGuest(f.w, { firstName: "Nina", lastName: "Prova", groupId: together, email: addressOf(f, "Nina") }),
  ]; // prettier-ignore
  const link = await addRsvpLink(f.w, { groupId: together });
  await emailedBefore(f, link.linkId, leo, "uncertain:network");
  await emailedBefore(f, link.linkId, nina, "failed:connection");

  await enterEmails(page, f);
  const marks: [Locator, string | RegExp, string | null][] = [
    [person(page, "Anna"), "Non partita", "L'indirizzo non esiste o non riceve email"],
    [person(page, "Luca"), "Non sappiamo se è partita", null],
    [person(page, "Nina"), "Da rimandare", "I nomi sono cambiati"],
    [row(page, "Gruppo Insieme"), "Non partita", "Non sono riuscito a collegarmi al servizio di posta"],
  ];
  await openAllGroups(page);
  const all = /Da rimandare|Non partita|Non sappiamo se è partita|Condiviso il \d/g;
  for (const [where, mark, reason] of marks) {
    await expect(where).toContainText(mark);
    if (reason) await expect(where).toContainText(reason);
    expect((await where.innerText()).match(all), "one mark only").toHaveLength(1);
  }
  // a row writes only what needs doing (D 3): for who is all set the mark is in the person's sheet
  for (const name of ["Marta", "Paolo"]) {
    await expect(person(page, name)).not.toContainText(/Da rimandare|Non partita|Non sappiamo/);
    const invite = await personInvite(page, `${name} Esempio`);
    await expect(invite).toContainText(/condiviso il \d/i);
    expect((await invite.innerText()).match(/Da rimandare|Non partita|Non sappiamo/g), "one mark only").toBeNull();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  // an email that did not leave closes nothing and opens nothing (BR16)
  expect(await linkMarks(f, links["Anna"]!)).toBe("-/-");
  expect(await linkMarks(f, links["Marta"]!)).toBe("shared/open");

  // the archive says which was which
  const invite = await openInviteSheet(page, "Paolo Esempio");
  await invite.getByRole("button", { name: /^Inviti mandati/ }).click();
  const lines = invite.getByTestId("sent-invites").getByRole("listitem");
  await expect(lines).toHaveCount(2);
  await expect(lines.nth(0)).toContainText("· Chat ·");
  await expect(lines.nth(1)).toContainText("Non partita: Il servizio di posta era occupato");
});

test("at 320 and 390 px the sheet, the confirmation and the run: nothing scrolls sideways, 44 px targets, axe (design 3.4, 6)", async ({
  page,
}) => {
  const f = await seedAlone(["Anna", "Maria Maddalena"]);
  await enterEmails(page, f);
  const fits = async (root: string) => {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 740 });
      await noSidewaysScroll(page);
      expect(await smallTargets(page, root), `${width} px`).toEqual([]);
    }
    expect(await axe(page, root)).toEqual([]);
  };
  const sheet = await openEmailSheet(page, "Anna Esempio");
  await shownEmail(sheet);
  await fits('[data-testid="send-email"]');
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);

  const dialog = await openAll(page);
  await dialog.getByRole("button", { name: "Vedi chi riceve" }).click();
  await dialog.getByRole("button", { name: "Anteprima email per Anna" }).click();
  await shownEmail(dialog);
  await fits('[data-testid="email-all"]');
  const sends = await holdSends(page, "before");
  await dialog.getByRole("button", { name: "Manda 2 email" }).click();
  await sends.arrived();
  await fits('[data-testid="email-all"]');
  sends.free();
  await expect(summaryOf(page)).toHaveText("Partite 2, non partite 0", { timeout: 30_000 });
  await fits('[data-testid="email-all"]');
});
