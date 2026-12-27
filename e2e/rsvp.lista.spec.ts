/**
 * QA T8b (FEAT-2026-016, project `mobile` 360 px; the width is 320 where a test says so): the guests'
 * gift list on the public RSVP page, "Lo regalo io". Every link is made through `token.ts` + the RPC
 * `rsvp_create_links`, every person and gift is invented. Rules of the plan: ONE new link per test and at
 * most 10 actions on it (QA-9, the 20-actions limiter never fires); a test waits for the section's
 * `data-hydrated="true"` before it touches anything (QA-4: before it, a click takes the no-JS 303 path);
 * one toast at a time, taken from `support/toast` (QA-5).
 *
 * AC map
 *  - AC1  the couple's switch (confirmation with the facts, off with Annulla); off: no section, no link
 *  - AC2  section after the form, the "Regali" link once answered, fixed order with "Già presi (N)" folded
 *  - AC3  "Lo regalo io" -> "Lo regali tu" for this link and "Già preso" for the other; cancel; no JS: 303
 *  - AC4  Quota: "Partecipo alla quota" / "Non partecipo più", no number, goal or bar
 *  - AC6  the old page loses the race: "Qualcun altro l'ha appena scelto", the row keeps its place
 *  - AC7  limit of 5 with its reason; a link revoked meanwhile = the neutral page
 *  - AC8/AC9  the couple sees "Prenotato da {nome}", removes with the confirmation and uses Annulla
 *  - AC12 every request of the browser is to the same site (no prefetch of the shop), `rel` of the links
 *  - AC14 320 px without sideways scroll (long name, emoji), text >= 15 px (names 17), targets >= 44 px, focus on the row
 *  - D4   the list works on a closed page and for who answered No
 */
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { setNow } from "./support/clock";
import { expect, test, uniqueIp } from "./support/fixtures";
import { writeParts } from "./support/pagina";
import {
  addGiftItem,
  addGuest,
  addGuestGroup,
  addRsvpLink,
  giftChoose,
  giftReservationsOf,
  giftRowsOf,
  middayOf,
  revokeRsvpLink,
  romeDate,
  seedWedding,
  setDeadlineOf,
  setGiftsVisible,
  submitRsvp,
  deleteGiftItem,
  type SeededLink,
  type SeededWedding,
} from "./support/seed";
import { toast } from "./support/toast";

test.describe.configure({ timeout: 90_000 });

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "the list is a phone flow: the mobile project only");
});

const contexts: BrowserContext[] = [];
test.afterEach(async () => {
  for (const c of contexts.splice(0)) await c.close();
});

const NEUTRAL = "Questo link non funziona più";
const SHOP = "https://www.negozio-finto.invalid/frullatore?ref=qa";
/** The longest name the list accepts (80 characters, `gift_items_name_check`), emoji included. */
const LONG_NAME = Array.from(
  `Servizio di piatti in porcellana dipinta a mano 🌸🌼 con decorazioni floreali ${"molto ".repeat(4)}finto`,
)
  .slice(0, 80)
  .join("")
  .trim();

type Family = { w: SeededWedding; group: string; person: string; link: SeededLink };

/** Tito e Jolanda; Famiglia Verdi (one person) with its link. The list is ON (the default: no row); `visible: false` switches it OFF explicitly. */
async function family(options: { visible?: boolean; name?: string } = {}): Promise<Family> {
  const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  const group = await addGuestGroup(w, options.name ?? "Famiglia Verdi");
  const person = await addGuest(w, { firstName: "Mario", lastName: "Verdi", groupId: group });
  const link = await addRsvpLink(w, { groupId: group });
  if (options.visible === false) await setGiftsVisible(w, false);
  return { w, group, person, link };
}

/** Another recipient of the same wedding. */
async function neighbour(w: SeededWedding, name = "Famiglia Neri"): Promise<SeededLink> {
  const group = await addGuestGroup(w, name);
  await addGuest(w, { firstName: "Luisa", lastName: "Neri", groupId: group });
  return addRsvpLink(w, { groupId: group });
}

async function guest(
  browser: Browser,
  baseURL: string,
  ip: string,
  options: { javaScript?: boolean; width?: number } = {},
): Promise<Page> {
  const context = await browser.newContext({
    baseURL,
    locale: "it-IT",
    timezoneId: "Europe/Rome",
    viewport: { width: options.width ?? 360, height: 740 },
    javaScriptEnabled: options.javaScript ?? true,
    extraHTTPHeaders: { "x-forwarded-for": ip },
  });
  contexts.push(context);
  return context.newPage();
}

const section = (page: Page) => page.getByTestId("gift-section");
const status = (page: Page) => page.getByTestId("gift-status");
const alertLine = (page: Page) => page.getByTestId("gift-alert");
/** QA-4: the section is interactive once it says so; before it a click would take the no-JS path. */
const hydrated = (page: Page) => expect(section(page)).toHaveAttribute("data-hydrated", "true");
const row = (page: Page, name: string) =>
  section(page)
    .locator("li[id^='voce-']")
    .filter({ has: page.getByRole("heading", { level: 3, name }) });
const cmd = (page: Page, label: string, name: string) =>
  section(page).getByRole("button", { name: `${label}: ${name}` });
const taken = (page: Page) => section(page).locator("details");
const noScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("AC1-AC3, AC8, AC9: the couple turns the list on, a guest reserves, another link sees 'Già preso', the couple removes it with Annulla and turns the list off", async ({
  page,
  browser,
  baseURL,
  context,
  ip,
}) => {
  const f = await family({ visible: false });
  const other = await neighbour(f.w);
  await addGiftItem(f.w, { name: "Frullatore finto", amountCents: 12_000, url: SHOP });
  await addGiftItem(f.w, { name: "Vaso finto" });
  await addGiftItem(f.w, { name: "Viaggio di nozze finto", kind: "fund", amountCents: 300_000 });

  // the couple: switched off, the confirmation says the facts, then on
  await setNow(context, baseURL!, middayOf(romeDate(0)));
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/regali");
  const sw = page.getByRole("switch", { name: "Mostra la lista agli invitati" });
  await expect(sw).not.toBeChecked();
  await sw.click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(
    "3 voci diventano visibili agli invitati. Note, ricevuti e quote raccolte restano privati.",
  );
  await dialog.getByRole("button", { name: "Accendi" }).click();
  await expect(sw).toBeChecked();

  // link A (Famiglia Verdi): the section after the form, the fixed order, one reserve
  const a = await guest(browser, baseURL!, ip);
  await a.goto(f.link.path);
  await hydrated(a);
  await expect(a.getByRole("navigation", { name: "In questa pagina" })).toHaveCount(0); // nobody has answered: the form first
  await expect(section(a).getByRole("heading", { level: 2, name: "Lista nozze" })).toBeVisible();
  await expect(section(a)).toContainText("Le tue scelte le vedono solo Tito e Jolanda, non gli altri invitati.");
  const formBeforeSection = await a.evaluate(() => {
    const form = document.querySelector("form");
    const list = document.getElementById("lista-nozze");
    return Boolean(form && list && !list.contains(form) && form.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(formBeforeSection, "the section comes after the answers form, outside it").toBe(true);
  await expect(row(a, "Frullatore finto")).toContainText("Regalo · circa € 120");
  await expect(row(a, "Frullatore finto")).toContainText("Disponibile");
  await cmd(a, "Lo regalo io", "Frullatore finto").click();
  await expect(status(a)).toContainText("Fatto: lo regali tu.");
  await expect(status(a)).toContainText("Hai scelto 1 regalo su 5");
  await expect(row(a, "Frullatore finto")).toContainText("Lo regali tu");
  await expect(cmd(a, "Non lo regalo più", "Frullatore finto")).toBeVisible();
  await expect(row(a, "Frullatore finto")).toBeFocused();
  expect(await noScroll(a)).toBeLessThanOrEqual(0);

  // link B: the same item is "Già preso", folded, with no command and no name
  const b = await guest(browser, baseURL!, ip);
  await b.goto(other.path);
  await hydrated(b);
  await expect(taken(b)).toContainText("Già presi (1)");
  await expect(taken(b)).not.toHaveAttribute("open", "");
  await expect(section(b).getByRole("button", { name: /Frullatore finto/ })).toHaveCount(0);
  await taken(b).locator("summary").click();
  await expect(row(b, "Frullatore finto")).toContainText("Già preso");
  await expect(section(b)).not.toContainText("Verdi");
  // the order of the open items: the available Regalo, then the Quota
  const names = await section(b).locator("ul > li h3").allInnerTexts();
  expect(names.slice(0, 2)).toEqual(["Vaso finto", "Viaggio di nozze finto"]);

  // the couple: "Prenotato da Famiglia Verdi", Togli (confirmation says nobody is told), then Annulla
  await page.goto("/regali");
  const item = page.getByTestId("item-row").filter({ hasText: "Frullatore finto" });
  await expect(item).toContainText("Prenotato da Famiglia Verdi");
  await item.getByRole("button", { name: /^Altre azioni/ }).click();
  await expect(item.getByRole("button", { name: /Segna promesso/ })).toHaveCount(0);
  await item.getByRole("button", { name: "Togli prenotazione: Frullatore finto" }).click();
  await expect(dialog).toContainText(
    "Togliere la prenotazione di Famiglia Verdi? Non riceverà nessun avviso: diglielo tu.",
  );
  await dialog.getByRole("button", { name: "Togli prenotazione" }).click();
  await expect(item).toContainText("Da regalare");
  await expect(toast(page, "Prenotazione tolta.")).toBeVisible();
  await toast(page, "Prenotazione tolta.").getByRole("button", { name: "Annulla" }).click();
  await expect(item).toContainText("Prenotato da Famiglia Verdi");
  await expect(toast(page, "Prenotazione tolta.")).toHaveCount(0);

  // off: one toast at a time; the guest page loses the section at the next opening
  await expect(sw).toBeChecked();
  await sw.click();
  await expect(toast(page, "Lista nascosta agli invitati.")).toBeVisible();
  await a.reload();
  await expect(section(a)).toHaveCount(0);
  await expect(a.locator('a[href="#lista-nozze"]')).toHaveCount(0);
  // the choice is saved while it is off (AC1)
  expect(await giftReservationsOf(f.w)).toHaveLength(1);
});

test("AC6, AC5: a guest on an old page loses the race: the alert says so, the row keeps its place and becomes 'Già preso'", async ({
  browser,
  baseURL,
  ip,
}) => {
  const f = await family();
  const other = await neighbour(f.w);
  await addGiftItem(f.w, { name: "Frullatore finto" });
  await addGiftItem(f.w, { name: "Vaso finto" });
  const a = await guest(browser, baseURL!, ip);
  const b = await guest(browser, baseURL!, ip);
  await a.goto(f.link.path);
  await b.goto(other.path);
  await hydrated(a);
  await hydrated(b);
  const before = await section(b).locator("ul > li").evaluateAll((li) => li.map((e) => e.id));
  await cmd(a, "Lo regalo io", "Frullatore finto").click();
  await expect(status(a)).toContainText("Fatto: lo regali tu.");

  await cmd(b, "Lo regalo io", "Frullatore finto").click();
  await expect(alertLine(b)).toContainText("Qualcun altro l'ha appena scelto: guarda gli altri regali.");
  await expect(status(b)).toBeEmpty();
  const after = await section(b).locator("ul > li").evaluateAll((li) => li.map((e) => e.id));
  expect(after, "the order does not jump after an action (BR5)").toEqual(before);
  await expect(row(b, "Frullatore finto")).toContainText("Già preso");
  await expect(cmd(b, "Lo regalo io", "Frullatore finto")).toHaveCount(0);
  await expect(row(b, "Frullatore finto")).toBeFocused();
  expect(await giftReservationsOf(f.w)).toHaveLength(1);
});

test("AC4: a Quota: 'Partecipo alla quota' and 'Non partecipo più', no number, goal or bar; the couple counts it, a Quota is not limited", async ({
  browser,
  baseURL,
  ip,
}) => {
  const f = await family();
  await addGiftItem(f.w, { name: "Viaggio di nozze finto", kind: "fund", amountCents: 300_000 });
  const a = await guest(browser, baseURL!, ip);
  await a.goto(f.link.path);
  await hydrated(a);
  const quota = row(a, "Viaggio di nozze finto");
  await expect(quota).toContainText("Quota");
  await expect(quota).toContainText("Dillo a Tito e Jolanda con il pulsante. L'importo lo concordi con loro.");
  await cmd(a, "Partecipo alla quota", "Viaggio di nozze finto").click();
  await expect(status(a)).toContainText("Fatto: partecipi. Lo segnalo agli sposi.");
  await expect(quota).toContainText("Partecipi");
  await expect(quota).toContainText(
    "Segnalo agli sposi che partecipi. Per l'importo mettiti d'accordo con Tito e Jolanda.",
  );
  for (const forbidden of [/€\s*3\.000/, /raccolt/i, /obiettivo/i, /Partecipano/i]) {
    await expect(section(a)).not.toContainText(forbidden);
  }
  await expect(section(a).getByRole("progressbar")).toHaveCount(0);
  expect(await giftReservationsOf(f.w)).toMatchObject([{ kind: "fund", group_id: f.group }]);
  await cmd(a, "Non partecipo più", "Viaggio di nozze finto").click();
  await expect(status(a)).toContainText("Fatto: non partecipi più.");
  await expect(cmd(a, "Partecipo alla quota", "Viaggio di nozze finto")).toBeVisible();
  expect(await giftReservationsOf(f.w)).toHaveLength(0);
});

test("AC7: 5 Regali chosen: 'Lo regalo io' on the others is disabled with its reason, a click does nothing; 'Non lo regalo più' frees one", async ({
  browser,
  baseURL,
  ip,
}) => {
  const f = await family();
  const names = ["Uno", "Due", "Tre", "Quattro", "Cinque", "Sei"].map((n) => `Regalo ${n} finto`);
  const ids: string[] = [];
  for (const name of names) ids.push(await addGiftItem(f.w, { name }));
  for (const id of ids.slice(0, 5)) await giftChoose(f.link, id);

  const a = await guest(browser, baseURL!, ip);
  const posts: string[] = [];
  a.on("request", (r) => {
    if (r.method() === "POST") posts.push(r.url());
  });
  await a.goto(f.link.path);
  await hydrated(a);
  await expect(section(a)).toContainText("Hai scelto 5 regali su 5");
  const sixth = cmd(a, "Lo regalo io", "Regalo Sei finto");
  await expect(sixth).toHaveAttribute("aria-disabled", "true");
  await expect(section(a).getByText("Puoi prenotare al massimo 5 regali")).toBeVisible();
  const described = await sixth.getAttribute("aria-describedby");
  await expect(a.locator(`#${described}`)).toContainText("Puoi prenotare al massimo 5 regali");
  // `aria-disabled` is not `disabled`: it is a real click on a command that must refuse it
  await sixth.click({ force: true });
  expect(await giftReservationsOf(f.w)).toHaveLength(5);

  // Deterministic proof: the next REAL action is the only POST of the test. Had the disabled click sent
  // one, it would have been issued (and counted) before this one.
  await cmd(a, "Non lo regalo più", "Regalo Uno finto").click();
  await expect(status(a)).toContainText("Fatto: è di nuovo disponibile.");
  expect(posts, "the disabled command sent nothing: only the cancel was posted").toHaveLength(1);
  await expect(status(a)).toContainText("Hai scelto 4 regali su 5");
  await expect(sixth).not.toHaveAttribute("aria-disabled", "true");
  await sixth.click();
  await expect(status(a)).toContainText("Hai scelto 5 regali su 5");
});

test("D4, AC2: a closed page keeps the list: the banner, the section, and a reservation works", async ({
  browser,
  baseURL,
  ip,
}) => {
  const f = await family();
  await addGiftItem(f.w, { name: "Frullatore finto" });
  await setDeadlineOf(f.w, romeDate(-1));
  const a = await guest(browser, baseURL!, ip);
  await a.goto(f.link.path);
  await expect(a.getByTestId("rsvp-closed-banner").filter({ visible: true })).toBeVisible();
  await hydrated(a);
  await expect(section(a).getByRole("heading", { level: 2, name: "Lista nozze" })).toBeVisible();
  await expect(section(a)).toContainText("Le risposte si sono chiuse, ma puoi ancora scegliere un regalo.");
  await cmd(a, "Lo regalo io", "Frullatore finto").click();
  await expect(status(a)).toContainText("Fatto: lo regali tu.");
  expect(await giftReservationsOf(f.w)).toHaveLength(1);
});

test("D4, AC2: a recipient who answered No still sees the list and can choose", async ({
  browser,
  baseURL,
  ip,
}) => {
  const f = await family();
  await addGiftItem(f.w, { name: "Frullatore finto" });
  await submitRsvp(f.link, [{ id: f.person, status: "no" }]);
  const a = await guest(browser, baseURL!, ip);
  await a.goto(f.link.path);
  await hydrated(a);
  await expect(a.getByTestId("rsvp-summary").filter({ visible: true })).toContainText("Mario Verdi: Non ci sono");
  await expect(section(a).getByRole("heading", { level: 2, name: "Lista nozze" })).toBeVisible();
  await cmd(a, "Lo regalo io", "Frullatore finto").click();
  await expect(status(a)).toContainText("Fatto: lo regali tu.");
});

test("AC2, AC12: switch off, a list with only deleted items, or everything taken: no section, no link; 'Tutto già preso. Grazie!'", async ({
  browser,
  baseURL,
  ip,
}) => {
  const f = await family({ visible: false });
  const gone = await addGiftItem(f.w, { name: "Eliminato finto" });
  await deleteGiftItem(f.w, gone);
  const a = await guest(browser, baseURL!, ip);
  // off, with items: nothing at all, not even a placeholder
  await setGiftsVisible(f.w, false);
  await addGiftItem(f.w, { name: "Vaso finto", promisedBy: "Zia Finta" });
  await a.goto(f.link.path);
  await expect(a.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(section(a)).toHaveCount(0);
  await expect(a.locator('a[href="#lista-nozze"]')).toHaveCount(0);
  await expect(a.locator("body")).not.toContainText("Vaso finto");
  // on, but the only live item is taken (promised: indistinguishable from reserved): the section, folded
  await setGiftsVisible(f.w, true);
  await a.reload();
  await hydrated(a);
  await expect(section(a)).toContainText("Tutto già preso. Grazie!");
  await expect(taken(a)).toContainText("Già presi (1)");
  await expect(section(a).getByRole("button")).toHaveCount(0);
  await expect(a.locator("body")).not.toContainText("Zia Finta");
  // on, but nothing alive: absent again
  await deleteGiftItem(f.w, (await giftIds(f.w))[0]!);
  await a.reload();
  await expect(section(a)).toHaveCount(0);
});

async function giftIds(w: SeededWedding): Promise<string[]> {
  return (await giftRowsOf(w)).items.filter((i) => i.deleted_at === null).map((i) => i.id);
}

test("AC7: a link revoked between the opening and the click: the neutral page for the whole page, never an error", async ({
  browser,
  baseURL,
  ip,
}) => {
  const f = await family();
  await addGiftItem(f.w, { name: "Frullatore finto" });
  const a = await guest(browser, baseURL!, ip);
  await a.goto(f.link.path);
  await hydrated(a);
  await revokeRsvpLink(f.w, f.link.linkId);
  await cmd(a, "Lo regalo io", "Frullatore finto").click();
  await expect(a.getByText(NEUTRAL)).toBeVisible();
  await expect(section(a)).toHaveCount(0);
  await expect(a.locator("body")).not.toContainText("Frullatore");
  await expect(a.locator("body")).not.toContainText("Tito");
  expect(await giftReservationsOf(f.w)).toHaveLength(0);
});

test("AC12, AC14 at 320 px: an 80-character name with emoji, no sideways scroll, text >= 15 px (names 17), targets >= 44 px, every request is to this site, links open with noopener noreferrer", async ({
  browser,
  baseURL,
  ip,
}) => {
  const f = await family();
  expect(Array.from(LONG_NAME).length).toBeGreaterThanOrEqual(75);
  await addGiftItem(f.w, { name: LONG_NAME, amountCents: 12_000, url: SHOP });
  await addGiftItem(f.w, { name: "Viaggio di nozze finto", kind: "fund" });
  await writeParts(f.w);
  await submitRsvp(f.link, [{ id: f.person, status: "yes" }]);
  const a = await guest(browser, baseURL!, ip, { width: 320 });
  const foreign: string[] = [];
  const origin = new URL(baseURL!).origin;
  a.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http") && url.origin !== origin) foreign.push(request.url());
  });
  await a.goto(f.link.path);
  await hydrated(a);
  expect(await noScroll(a), "320 px, on load").toBeLessThanOrEqual(0);

  const long = row(a, LONG_NAME);
  await expect(long).toBeVisible();
  const sizes = await long.locator("p").evaluateAll((ps) =>
    ps.map((p) => parseFloat(getComputedStyle(p).fontSize)),
  );
  // the approved wedding page (FEAT-2026-039): names at 17 px, the lines under them at 15
  const title = await long.locator("h3").evaluate((h) => parseFloat(getComputedStyle(h).fontSize));
  expect(title, "the name of a row is at least 17 px").toBeGreaterThanOrEqual(17);
  expect(Math.min(...sizes), "the text of a row is at least 15 px").toBeGreaterThanOrEqual(15);
  const shop = long.locator("a[target=_blank]");
  await expect(shop).toHaveText(/Vedi su negozio-finto\.invalid/);
  expect(await shop.getAttribute("rel")).toMatch(/noopener/);
  expect(await shop.getAttribute("rel")).toMatch(/noreferrer/);
  for (const target of [
    a.getByRole("link", { name: "Regali", exact: true }),
    shop,
    section(a).getByRole("button", { name: /^Lo regalo io/ }),
    section(a).getByRole("button", { name: /^Partecipo alla quota/ }),
  ]) {
    const box = (await target.boundingBox())!;
    expect(box.height, await target.innerText()).toBeGreaterThanOrEqual(43.5);
  }

  await section(a).getByRole("button", { name: /^Lo regalo io/ }).click();
  await expect(status(a)).toContainText("Fatto: lo regali tu.");
  expect(await noScroll(a), "320 px, after the action").toBeLessThanOrEqual(0);
  await a.getByRole("link", { name: "Regali", exact: true }).click();
  await expect(section(a).getByRole("heading", { level: 2 })).toBeInViewport();
  expect(foreign, `requests outside ${origin}`).toEqual([]);
  // the guests never reach the shop: nothing was fetched from its host (the list above is the proof)
});

test.describe("without JavaScript", () => {
  test("AC3, AC14: the item's own form posts, the server answers 303 back to the row with the outcome, cancel comes back the same way; the top link is an anchor", async ({
    browser,
    baseURL,
    ip,
  }) => {
    const f = await family();
    const id = await addGiftItem(f.w, { name: "Frullatore finto", url: SHOP });
    await writeParts(f.w);
    await submitRsvp(f.link, [{ id: f.person, status: "yes" }]);
    const a = await guest(browser, baseURL!, ip, { javaScript: false });
    await a.goto(f.link.path);
    // the warning for the answers not yet saved is in the noscript line
    // (Playwright's text matchers skip the <noscript> element itself, so the line is read from its <p>)
    await expect(section(a).locator("noscript p")).toHaveText(
      "Hai risposte non salvate? Salvale prima: scegliere un regalo ricarica la pagina.",
    );
    await expect(section(a).locator("noscript p")).toBeVisible();
    await a.getByRole("link", { name: "Regali", exact: true }).click();
    await expect(a).toHaveURL(/#lista-nozze$/);
    await cmd(a, "Lo regalo io", "Frullatore finto").click();
    await a.waitForURL(/esito=preso/);
    expect(new URL(a.url()).hash).toBe(`#voce-${id}`);
    await expect(status(a)).toContainText("Fatto: lo regali tu.");
    expect(await a.evaluate(() => document.querySelector(":target")?.id)).toBe(`voce-${id}`);
    expect(await giftReservationsOf(f.w)).toHaveLength(1);
    // reloading the permalink does not send the POST again: still one row, the same message
    await a.reload();
    await expect(status(a)).toContainText("Fatto: lo regali tu.");
    expect(await giftReservationsOf(f.w)).toHaveLength(1);

    await cmd(a, "Non lo regalo più", "Frullatore finto").click();
    await a.waitForURL(/esito=libero/);
    await expect(status(a)).toContainText("Fatto: è di nuovo disponibile.");
    expect(await giftReservationsOf(f.w)).toHaveLength(0);
    expect(await noScroll(a)).toBeLessThanOrEqual(0);
  });

  test("AC6: a stale page without JavaScript: `esito=preso-da-altri`, the alert, and 'Già presi' open on the row", async ({
    browser,
    baseURL,
    ip,
  }) => {
    const f = await family();
    const other = await neighbour(f.w);
    const id = await addGiftItem(f.w, { name: "Frullatore finto" });
    await addGiftItem(f.w, { name: "Vaso finto" });
    const b = await guest(browser, baseURL!, ip, { javaScript: false });
    await b.goto(other.path);
    expect(await giftChoose(f.link, id)).toBe("reserved");
    await cmd(b, "Lo regalo io", "Frullatore finto").click();
    await b.waitForURL(/esito=preso-da-altri/);
    await expect(alertLine(b)).toContainText("Qualcun altro l'ha appena scelto: guarda gli altri regali.");
    await expect(taken(b)).toHaveAttribute("open", "");
    await expect(row(b, "Frullatore finto")).toContainText("Già preso");
    expect(new URL(b.url()).hash).toBe(`#voce-${id}`);
  });
});

/**
 * REV-41: the outcome box floats (sticky, zero height) right after the section title. At 320 px, after an
 * outcome on the first card and on a deep row, the target row starts below the box and nothing above it moves.
 * The longest outcome of design.md §1 (the limit alert) is used on the deep row.
 */
async function geometry(page: Page, ids: string[], boxId: "gift-status" | "gift-alert") {
  return page.evaluate(
    async ({ ids, boxId }) => {
      // At the load event the page can still show the fallback font, and on Linux a text above then takes one more
      // line (24 px). Reading the layout first makes sure the fonts in use are the ones waited for.
      document.body.getBoundingClientRect();
      await document.fonts.ready;
      const abs = (el: Element | null) => (el ? el.getBoundingClientRect().top + window.scrollY : NaN);
      const box = document.querySelector(`[data-testid="${boxId}"]`);
      return {
        rows: Object.fromEntries(ids.map((id) => [id, abs(document.getElementById(`voce-${id}`))])),
        rowTops: Object.fromEntries(
          ids.map((id) => [id, document.getElementById(`voce-${id}`)?.getBoundingClientRect().top ?? NaN]),
        ),
        boxBottom: box ? box.getBoundingClientRect().bottom : NaN,
        boxHeight: box ? box.getBoundingClientRect().height : NaN,
      };
    },
    { ids, boxId },
  );
}

for (const js of [true, false]) {
  for (const deep of [false, true]) {
    test(`REV-41 at 320 px ${js ? "with" : "without"} JavaScript, ${deep ? "a deep row with the longest alert (limit)" : "the first card with a status"}: the row starts below the outcome box and the cards above do not move`, async ({
      browser,
      baseURL,
      ip,
    }) => {
      const f = await family();
      const ids: string[] = [];
      for (let n = 1; n <= 14; n += 1) {
        ids.push(await addGiftItem(f.w, { name: `Regalo ${String(n).padStart(2, "0")} finto`, amountCents: 5_000 + n }));
      }
      // deep case: 4 chosen when the page opens, the 5th from "another tab" after it: the click on the 12th
      // is then refused by the server with the longest text (the page still shows the button enabled)
      // (items 1-4 are the ones chosen, so the order of the page never changes, with or without JS)
      if (deep) for (const id of ids.slice(0, 4)) expect(await giftChoose(f.link, id)).toBe("reserved");
      const target = deep ? 11 : 0;
      const name = `Regalo ${String(target + 1).padStart(2, "0")} finto`;
      const a = await guest(browser, baseURL!, ip, { javaScript: js, width: 320 });
      await a.goto(f.link.path);
      if (js) await hydrated(a);
      const boxId = deep ? "gift-alert" : "gift-status";
      // the cards that must not move: the first one; on the deep row the five above the card that the
      // "other tab" choice makes taller (the 5th) and that card's own top
      const above = deep ? ids.slice(0, 5) : ids.slice(0, 1);
      const watched = [...above, ids[target]!];
      const before = await geometry(a, watched, boxId);
      if (deep) expect(await giftChoose(f.link, ids[4]!)).toBe("reserved");
      await cmd(a, "Lo regalo io", name).click();
      if (deep && !js) await a.waitForURL(/esito=limite/);
      if (!deep && !js) await a.waitForURL(/esito=preso/);
      const box = deep ? alertLine(a) : status(a);
      await expect(box).toContainText(
        deep ? "Puoi prenotare al massimo 5 regali. Togline uno per sceglierne un altro." : "Fatto: lo regali tu.",
      );
      const id = ids[target]!;
      // the browser may still be scrolling to the row (focus, or the #voce- target): wait for it to rest
      let last = -1;
      await expect
        .poll(async () => {
          const g = await geometry(a, watched, boxId);
          const stable = g.rowTops[id] === last;
          last = g.rowTops[id]!;
          return stable;
        })
        .toBe(true);
      const after = await geometry(a, watched, boxId);
      const detail = JSON.stringify({ before, after });
      expect(after.rowTops[id]!, `row top >= box bottom: ${detail}`).toBeGreaterThanOrEqual(after.boxBottom);
      expect(after.boxHeight, `the outer box floats: ${detail}`).toBeGreaterThan(0);
      for (const other of above) {
        expect(after.rows[other], `card ${other} did not move: ${detail}`).toBe(before.rows[other]);
      }
      expect(await noScroll(a)).toBeLessThanOrEqual(0);
    });
  }
}
