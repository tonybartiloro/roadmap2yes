/**
 * QA T8 (FEAT-2026-030): "Manda una prova" and the test page, AC9 and AC11-AC17 of the brief, design 4. Invented data
 * only: Jolanda and Tito are the couple, the guests are Marta, Luca and Sofia.
 *
 * "A test changes nothing" is read from the database: every row of the wedding, in every table, has the same
 * fingerprint before and after. The one row a test may add is in the counter of the test emails.
 * The share of the phone and the video encoder are stand-ins (`support/chat.ts`), the GIF has no pixels
 * (`support/email.ts`). Waits only for the page's own states, never a fixed time.
 */
import type { Locator, Page } from "@playwright/test";
import { sql } from "../tests/acceptance/support/sql";
import { expect, test, uniqueIp } from "./support/fixtures";
import { loginAs } from "./support/auth";
import { animationsDone, axeFindings, describeFindings } from "./support/axe";
import { answerWith, clipboard, expectVideo, lastShared, phone } from "./support/chat";
import { setNow } from "./support/clock";
import { flatGif, mailsAt, seedEmails } from "./support/email";
import { tapOwned } from "./support/hydration";
import { guestSession, hydratedLayer, layerOf, noSidewaysScroll, openAsGuest, type InvitedFamily } from "./support/inviti";
import { waitForMessage } from "./support/mailbox";

test.describe.configure({ timeout: 180_000 });

const NAMES = ["Marta", "Luca", "Sofia"] as const;
const DRAFT = {
  phrase: "Venite alla nostra festa di collaudo",
  chat: "Ciao {nomi}, questa e la bozza della chat",
  subject: "Bozza di oggetto del collaudo",
  email: "Bozza del testo dell'email del collaudo",
} as const;
const BAND = "È una prova: le risposte non vengono salvate.";
const HOUR = 60 * 60 * 1000;

const tab = (page: Page) => page.getByTestId("invites-tab");
const sheet = (page: Page) => page.getByTestId("test-invite");
const result = (page: Page) => page.getByTestId("test-invite-result");
const arrives = (page: Page) => page.getByTestId("test-invite-arrives");
const channel = (page: Page, name: "Email" | "Video in chat" | "Copia" | "WhatsApp" | "Telegram") =>
  sheet(page).getByRole("radio", { name: new RegExp(`^${name}`) });

/** One line per table that has a `wedding_id`: rows and a hash of all of them. The counter of the tests is left out. */
function fingerprint(f: InvitedFamily): string[] {
  const id = f.w.weddingId;
  const union = sql(
    `select string_agg(format('select %L || '' '' || count(*) || '' '' || md5(coalesce(string_agg(t::text, ''|'' order by t::text), '''')) from %I.%I t where wedding_id = %L', c.table_name, c.table_schema, c.table_name, '${id}'), ' union all ')
     from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
     where c.column_name = 'wedding_id' and t.table_type = 'BASE TABLE' and c.table_schema in ('public', 'private')
       and c.table_name <> 'email_service_tests'`,
  );
  const lines = sql(union).split("\n").sort();
  // not an empty comparison: the guests and the link of the seed are in it
  expect(lines.find((l) => l.startsWith("guests "))).not.toMatch(/^guests 0 /);
  expect(lines.find((l) => l.startsWith("rsvp_links "))).not.toMatch(/^rsvp_links 0 /);
  return lines;
}

const countedTests = (f: InvitedFamily) =>
  Number(sql(`select count(*) from private.email_service_tests where wedding_id = '${f.w.weddingId}'`));

/** The couple on the Inviti tab. The preview stays the still card: it is not what these tests look at. */
async function openInviti(page: Page, f: InvitedFamily) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await tapOwned(page.getByRole("tab", { name: "Inviti" }));
  await expect(tab(page).getByRole("heading", { level: 2, name: "Aspetto" })).toBeVisible();
}

async function openSheet(page: Page): Promise<Locator> {
  await tab(page).getByRole("button", { name: "Manda una prova" }).click();
  const dialog = page.getByRole("dialog", { name: "Manda una prova" });
  await expect(dialog).toBeVisible();
  // prepared: the words that leave are there
  await expect(arrives(page)).not.toContainText("Un attimo…");
  return dialog;
}

/** The four texts, written on the page and not saved. */
async function writeDrafts(page: Page) {
  const field = (name: string) => tab(page).getByRole("textbox", { name, exact: true });
  await field("Frase dell'invito").fill(DRAFT.phrase);
  await tab(page).getByRole("button", { name: "Modifica il messaggio" }).click();
  await field("Messaggio in chat").fill(DRAFT.chat);
  await tab(page).getByRole("tab", { name: "Email" }).click();
  await tab(page).getByRole("button", { name: "Modifica il messaggio" }).click();
  await field("Oggetto dell'email").fill(DRAFT.subject);
  await field("Testo dell'email").fill(DRAFT.email);
}

async function expectDraftsKept(page: Page) {
  const field = (name: string) => tab(page).getByRole("textbox", { name, exact: true });
  await expect(field("Frase dell'invito")).toHaveValue(DRAFT.phrase);
  await expect(field("Oggetto dell'email")).toHaveValue(DRAFT.subject);
  await expect(field("Testo dell'email")).toHaveValue(DRAFT.email);
  await expect(tab(page).getByText("Non salvato", { exact: true }).first()).toBeVisible();
}

const testLink = (text: string) => /https?:\/\/[^\s"<>]+\/rsvp\/prova\/[A-Za-z0-9_-]+/.exec(text)?.[0] ?? "";

test("every channel sends what is on screen, drafts included, and changes nothing (AC11-13, AC15, AC17)", async ({
  page,
  context,
}) => {
  const f = await seedEmails({ names: NAMES });
  const to = `prova.${f.w.weddingId.slice(0, 8)}@example.test`;
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  // WhatsApp and Telegram are never reached
  await context.route(/^https:\/\/(wa\.me|t\.me)\//, (r) => r.fulfill({ contentType: "text/html", body: "stub" }));
  await phone(page);
  await flatGif(page);
  await openInviti(page, f);
  await writeDrafts(page);
  const before = fingerprint(f);
  let url = "";
  let text = "";

  await test.step("the sheet: what is on screen, the own address proposed, the drafts said", async () => {
    await openSheet(page);
    await expect(channel(page, "Email")).toBeChecked();
    await expect(sheet(page).getByLabel("A quale indirizzo")).toHaveValue(f.w.wedding.founder.email);
    await expect(arrives(page)).toContainText(`[Prova] ${DRAFT.subject}`);
    await expect(page.getByTestId("test-invite-card")).toContainText(DRAFT.phrase);
    await expect(result(page)).toContainText("Testi non ancora salvati");
    await animationsDone(page);
    const findings = await axeFindings(page, { include: "[data-testid=test-invite]" });
    expect(findings, describeFindings(findings)).toEqual([]);
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: 320, height: size.height });
    await noSidewaysScroll(page);
    // the sheet scrolls up and down only: nothing inside it is wider than it
    const wide = await sheet(page).evaluate((root) =>
      [root, ...root.querySelectorAll<HTMLElement>("div")]
        .filter((el) => getComputedStyle(el).overflowY === "auto" && el.scrollWidth > el.clientWidth)
        .map((el) => `${el.scrollWidth} in ${el.clientWidth}`),
    );
    expect(wide).toEqual([]);
    await page.setViewportSize(size);
  });

  await test.step("email: one address, [Prova] in the subject, the drafts, the animation, the link", async () => {
    await sheet(page).getByLabel("A quale indirizzo").fill(to);
    await sheet(page).getByRole("button", { name: "Manda la prova" }).click();
    await expect(result(page)).toContainText(`Prova mandata a ${to}`, { timeout: 90_000 });
    await expect(sheet(page).getByRole("button", { name: "Manda un'altra prova" })).toBeVisible();
    await waitForMessage(to);
    const mails = await mailsAt(to); // one inline GIF and no attachment, or it fails
    expect(mails).toHaveLength(1);
    expect(mails[0]!.subject).toBe(`[Prova] ${DRAFT.subject}`);
    expect(mails[0]!.everybody).toEqual([to]);
    expect(mails[0]!.text).toContain(DRAFT.email);
    url = testLink(mails[0]!.text);
    expect(url, "the email has no test link").not.toBe("");
    for (const name of [...NAMES, "Jolanda", "Tito"]) {
      expect(url).not.toContain(name);
      expect(Buffer.from(url.split("/").pop()!, "base64url").toString("latin1")).not.toContain(name);
    }
    expect(fingerprint(f)).toEqual(before);
    expect(countedTests(f)).toBe(1);
  });

  await test.step("copy: the message and the same link", async () => {
    await channel(page, "Copia").click();
    await sheet(page).getByRole("button", { name: "Copia messaggio e link" }).click();
    await expect(result(page)).toContainText("Copiato.");
    text = await clipboard(page);
    expect(text).toContain("questa e la bozza della chat");
    expect(text).not.toContain("{nomi}");
    expect(testLink(text)).toBe(url);
    expect(fingerprint(f)).toEqual(before);
  });

  await test.step("WhatsApp and Telegram: text and link, without video", async () => {
    for (const app of ["WhatsApp", "Telegram"] as const) {
      await channel(page, app).click();
      await expect(arrives(page)).toContainText("questo pulsante non può allegare il video");
      const link = sheet(page).getByRole("link", { name: `Apri ${app}` });
      const href = new URL((await link.getAttribute("href"))!);
      if (app === "WhatsApp") {
        expect(href.origin).toBe("https://wa.me");
        expect(href.searchParams.get("text")).toBe(text);
      } else {
        expect(href.origin + href.pathname).toBe("https://t.me/share/url");
        expect(href.searchParams.get("url")).toBe(url);
        expect(href.searchParams.get("text")).toContain("questa e la bozza della chat");
        expect(href.searchParams.get("text")).not.toContain("/rsvp/");
      }
      const popup = context.waitForEvent("page");
      await link.click();
      await (await popup).close();
      await expect(result(page)).toContainText(`Ho aperto ${app}: la chat la scegliete voi.`);
      expect(fingerprint(f)).toEqual(before);
    }
  });

  await test.step("video in chat: the MP4 and the same words go to the share of the phone", async () => {
    await channel(page, "Video in chat").click();
    const share = sheet(page).getByRole("button", { name: "Condividi la prova" });
    await expect(share).toBeEnabled({ timeout: 90_000 });
    await answerWith(page, "done");
    await share.click();
    const shared = await lastShared(page, 1);
    expectVideo(shared);
    expect(shared.text).toBe(text);
    await expect(result(page)).toContainText("Ho aperto la condivisione");
    expect(fingerprint(f)).toEqual(before);
  });

  await test.step("the other event is chosen in the sheet, not on the page; Esc, focus back, drafts kept", async () => {
    await sheet(page).getByRole("radiogroup", { name: "Invito per" }).getByRole("radio", { name: "Party" }).click();
    await expect(sheet(page).getByLabel("Con i nomi di")).toHaveValue("sample");
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await expect(tab(page).getByRole("button", { name: "Manda una prova" })).toBeFocused();
    await expectDraftsKept(page);
    await expect(tab(page).getByRole("textbox", { name: "Messaggio in chat" })).toHaveCount(0); // Email tab
    await tab(page).getByRole("tab", { name: "Chat" }).click();
    await expect(tab(page).getByRole("textbox", { name: "Messaggio in chat" })).toHaveValue(DRAFT.chat);
    expect(fingerprint(f)).toEqual(before);
  });

  await test.step("over the limit: the sheet says so and no email leaves", async () => {
    sql(
      `insert into private.email_service_tests (wedding_id, at) select '${f.w.weddingId}', now() from generate_series(1, 4)`,
    );
    await openSheet(page);
    await sheet(page).getByLabel("A quale indirizzo").fill(to);
    // same invitation, just sent: the sheet still says so, and offers another one (REV-7)
    await sheet(page).getByRole("button", { name: "Manda un'altra prova" }).click();
    await expect(result(page)).toContainText("Per ora le prove per email sono finite", { timeout: 90_000 });
    await expect(sheet(page).getByRole("button", { name: "Manda la prova" })).toBeDisabled();
    expect(await mailsAt(to)).toHaveLength(1);
    expect(countedTests(f)).toBe(5);
    expect(fingerprint(f)).toEqual(before);
  });
});

/** The band stays on top, at the top, and nothing of `below` is under it. */
async function expectBandClear(page: Page, below: Locator[] = []) {
  const band = page.getByTestId("test-band");
  await expect(band).toBeVisible();
  await expect(band).toHaveText(BAND);
  const box = (await band.boundingBox())!;
  expect(box.y).toBeCloseTo(0, 0);
  const onTop = await band.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const fits = el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth;
    return fits && [0.05, 0.5, 0.95].every((x) => el.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height / 2)));
  });
  expect(onTop, "the band is covered, or its words do not fit in it").toBe(true);
  for (const one of below) {
    await expect(one).toBeVisible();
    expect((await one.boundingBox())!.y, `under the band: ${one}`).toBeGreaterThanOrEqual(box.y + box.height - 0.5);
  }
}

/** Every control of the form, brought to the top of the screen: below the band and tappable. */
async function expectControlsUncovered(page: Page) {
  const covered = await page.evaluate(() => {
    const bottom = document.querySelector("[data-testid=test-band]")!.getBoundingClientRect().bottom;
    const found: string[] = [];
    const controls = [...document.querySelectorAll<HTMLElement>("form button, form label, form summary")].filter((el) =>
      el.checkVisibility(),
    );
    if (controls.length === 0) found.push("no control found");
    for (const el of controls) {
      el.scrollIntoView({ block: "start", behavior: "instant" });
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (r.top < bottom - 0.5 || !hit || !el.contains(hit)) {
        found.push(`${el.textContent?.trim().slice(0, 30)} top ${Math.round(r.top)}, band ${Math.round(bottom)}`);
      }
    }
    return found;
  });
  expect(covered).toEqual([]);
}

const PORTRAIT = { width: 320, height: 640 };
const LANDSCAPE = { width: 640, height: 320 };

test("the test link for who opens it: band, a pretend answer, expired, altered (AC13, AC14, AC17)", async ({
  page,
  context,
  browser,
  baseURL,
}, testInfo) => {
  const f = await seedEmails({ names: NAMES });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openInviti(page, f);
  await openSheet(page);
  await channel(page, "Copia").click();
  await sheet(page).getByRole("button", { name: "Copia messaggio e link" }).click();
  await expect(result(page)).toContainText("Copiato.");
  const path = new URL(testLink(await clipboard(page))).pathname;
  const before = fingerprint(f);

  const guest = await guestSession(browser, testInfo);
  const g = guest.page;
  // the animation runs without moving pixels: cheap also without a graphics card
  await phone(g, { share: "none" });

  await test.step("over the animated invitation, 320 px portrait and landscape", async () => {
    await g.setViewportSize(PORTRAIT);
    await openAsGuest(g, path);
    const layer = await hydratedLayer(g);
    await expect(layer).toHaveAttribute("data-phase", "closed", { timeout: 60_000 });
    for (const size of [PORTRAIT, LANDSCAPE]) {
      await g.setViewportSize(size);
      await expectBandClear(g, [layer, layer.getByRole("link", { name: "Salta" })]);
      const open = layer.getByRole("button", { name: "Apri" });
      await open.scrollIntoViewIfNeeded();
      await expectBandClear(g, [open]);
      await noSidewaysScroll(g);
    }
    await g.setViewportSize(PORTRAIT);
    await animationsDone(g, 30_000);
    const findings = await axeFindings(g);
    expect(findings, describeFindings(findings)).toEqual([]);
  });

  await test.step("the form: no button under the band", async () => {
    await layerOf(g).getByRole("link", { name: "Salta" }).click();
    await expect(layerOf(g)).toBeHidden();
    for (const size of [LANDSCAPE, PORTRAIT]) {
      await g.setViewportSize(size);
      await expectControlsUncovered(g);
      await expectBandClear(g);
      await noSidewaysScroll(g);
    }
    await animationsDone(g, 30_000);
    const findings = await axeFindings(g);
    expect(findings, describeFindings(findings)).toEqual([]);
  });

  await test.step("a pretend answer: nothing saved, and a reload is an empty form", async () => {
    await g.getByRole("button", { name: "Vengono tutti" }).click();
    await g.getByRole("button", { name: /^Invia (le risposte|la risposta)$/ }).click();
    const summary = g.getByTestId("rsvp-summary");
    await expect(summary).toContainText("Prova: non ho salvato nulla");
    await expect(summary).toContainText("Marta");
    await expectBandClear(g);
    expect(fingerprint(f)).toEqual(before);
    await g.reload();
    await expect(g.getByRole("button", { name: /^Invia (le risposte|la risposta)$/ })).toBeAttached();
    await expect(g.getByTestId("rsvp-summary")).toHaveCount(0);
    await expect(g.getByRole("radio", { checked: true })).toHaveCount(0);
  });

  await test.step("still valid after 71 hours, expired after 73", async () => {
    await setNow(guest.context, baseURL!, new Date(Date.now() + 71 * HOUR).toISOString());
    await g.goto(path);
    await expect(g.getByRole("button", { name: /^Invia (le risposte|la risposta)$/ })).toBeAttached();
    await setNow(guest.context, baseURL!, new Date(Date.now() + 73 * HOUR).toISOString());
    await g.goto(path);
    await expect(g.getByRole("heading", { level: 1, name: "Questa prova è scaduta" })).toBeVisible();
    await expect(g.locator("form")).toHaveCount(0);
    await expect(g.locator("body")).not.toContainText("Marta");
  });

  await test.step("one character changed: the neutral page of a link that does not work", async () => {
    const at = path.length - 30;
    const altered = path.slice(0, at) + (path[at] === "A" ? "B" : "A") + path.slice(at + 1);
    const response = await g.goto(altered);
    expect(response!.status()).toBe(404);
    const words = await g.locator("body").innerText();
    expect(words).not.toContain("Marta");
    const dead = await g.goto(`/rsvp/${"x".repeat(43)}`);
    expect(dead!.status()).toBe(404);
    expect(await g.locator("body").innerText()).toBe(words);
  });
  await guest.context.close();

  await test.step("without JavaScript: the band is read and covers nothing, the answer is still pretend", async () => {
    const bare = await browser.newContext({
      baseURL: baseURL!,
      viewport: PORTRAIT,
      javaScriptEnabled: false,
      isMobile: true,
      hasTouch: true,
      locale: "it-IT",
      extraHTTPHeaders: { "x-forwarded-for": uniqueIp() },
    });
    const n = await bare.newPage();
    await n.goto(path);
    // as on the real page: the still card above the answers, nothing to skip
    const card = layerOf(n).locator('[data-part="card"]');
    await expectBandClear(n, [card]);
    await expect(card).toContainText("Jolanda");
    await expect(n.getByRole("link", { name: "Salta" })).toBeHidden();
    await noSidewaysScroll(n);
    await n.locator("label").filter({ hasText: "Sì, ci sono" }).first().click();
    await n.getByRole("button", { name: /^Invia (le risposte|la risposta)$/ }).click();
    await expect(n.getByTestId("rsvp-summary")).toContainText("Prova: non ho salvato nulla");
    await expectBandClear(n);
    await bare.close();
    expect(fingerprint(f)).toEqual(before);
  });
});
