/**
 * QA T14 (FEAT-2026-026, release 2, couple side): the Inviti tab, the group division and the sending sheets.
 * AC1-AC3, AC5, AC6, AC17, AC19 of the brief, design 2.1, 2.2, 2.3, 2.7. Invented data only: Jolanda and Tito are the
 * couple, the guests are Anna, Luca, Marta, Paolo, Sofia, Leo and Nina.
 *
 * What "the guest sees" is always checked on a second browser context with no cookie of the couple. Waits only for the
 * page's own states (`data-hydrated`, `data-phase`, a role or a text), never a fixed time. The share is a stub.
 */
import type { Locator, Page } from "@playwright/test";
import { createUser, expect, serviceClient, test, uniqueIp } from "./support/fixtures";
import { openAllGroups, openGroupChoice } from "./support/guests";
import { loginAs } from "./support/auth";
import { animationsDone, axeFindings, describeFindings } from "./support/axe";
import { phone } from "./support/chat";
import { withPlannerReads } from "./support/reader";
import {
  chooseLook,
  guestSession,
  hydratedLayer,
  layerOf,
  noSidewaysScroll,
  queueTitle,
  recordRequests,
  seedInvited,
  sendInvite,
  smallTargets,
  watchProblems,
  type InvitedFamily,
} from "./support/inviti";
import { IN_CHAT, openSendMenu, sendEntry, TO_ALL } from "./support/email";
import { currentRsvpLink, seedWedding } from "./support/seed";

test.describe.configure({ timeout: 120_000 });

const db = () => serviceClient();
const tab = (page: Page) => page.getByTestId("invites-tab");
/** A style or a colour as the finger takes it: the whole tile, found by the name a screen reader hears. */
const tile = (group: Locator, name: string) =>
  group.locator("label").filter({ has: group.page().getByRole("radio", { name, exact: true }) });

/** A tap 22 px above or below the middle of the control is still a tap on it. */
async function expectTapHeight(control: Locator) {
  const hits = await control.evaluate((el) => {
    el.scrollIntoView({ block: "center", behavior: "instant" });
    const box = el.getBoundingClientRect();
    const middle = box.top + box.height / 2;
    return [-21.5, 21.5].map((dy) =>
      el.contains(document.elementFromPoint(box.left + box.width / 2, middle + dy)),
    );
  });
  expect(hits, `tap height of ${await control.innerText()}`).toEqual([true, true]);
}

const toasts = (page: Page) => page.getByRole("region", { name: /Notifications/ });

/**
 * For the tests that use the tab or a sheet but do not look at the animation: the preview stays the still card. Drawing
 * it without a graphics card (CI) holds the page for several seconds each time. The animated preview is proved by "the
 * preview: ...", "send from the sheet: ..." and "the tab asks for nothing ...".
 */
const stillPreview = (page: Page) => page.emulateMedia({ reducedMotion: "reduce" });

/** The Inviti tab. The tap on the tab is repeated until React has it (a tap before hydration does nothing). */
async function showInviti(page: Page) {
  await page.getByRole("heading", { level: 1, name: "Invitati" }).waitFor();
  await expect(async () => {
    await page.getByRole("tab", { name: "Inviti" }).click();
    await expect(tab(page)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(tab(page).getByRole("heading", { level: 2, name: "Aspetto" })).toBeVisible();
}

async function openInviti(page: Page, f: InvitedFamily) {
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await showInviti(page);
}

/** The mark is taken back in the background after the tap: look at the page only once the database has it. */
const expectNotSent = async (page: Page, f: InvitedFamily, linkId: string) => {
  // the mark leaves with the tap and is taken back right after: with the requests still running "not sent" proves nothing
  await page.waitForLoadState("networkidle");
  await expect
    .poll(
      async () =>
        (
          await f.w.wedding.founderClient
            .from("rsvp_links")
            .select("invite_at")
            .eq("id", linkId)
            .single()
        ).data?.invite_at ?? null,
      { timeout: 20_000 },
    )
    .toBeNull();
};

/** Reads go through the couple's own session: `service_role` has no right on the invitation tables (SEC2). */
const settingsOf = async (f: InvitedFamily) =>
  (
    await f.w.wedding.founderClient
      .from("invite_settings")
      .select("*")
      .eq("wedding_id", f.w.weddingId)
      .maybeSingle()
  ).data;
const inviteAt = async (f: InvitedFamily) =>
  (
    await f.w.wedding.founderClient
      .from("rsvp_links")
      .select("invite_at")
      .eq("id", f.link.linkId)
      .single()
  ).data?.invite_at;
const textOf = async (f: InvitedFamily, event: string, field: string) =>
  (
    await f.w.wedding.founderClient
      .from("invite_texts")
      .select("value")
      .eq("wedding_id", f.w.weddingId)
      .eq("event", event)
      .eq("field", field)
      .maybeSingle()
  ).data?.value ?? null;

/** What a guest gets from the link now: opens it in a clean browser and reads the layer when it is there. */
async function asGuest(
  browser: Parameters<typeof guestSession>[0],
  info: Parameters<typeof guestSession>[1],
  f: InvitedFamily,
  query = "",
) {
  const { context, page } = await guestSession(browser, info);
  await page.goto(f.link.path + query);
  return { context, page };
}

test("the Inviti tab: the blocks in one column, the summary, the two ways to send, no switch; at 320 and 390 px no sideways scroll and 44 px targets (AC1)", async ({
  page,
}) => {
  await stillPreview(page);
  const f = await seedInvited({ names: ["Anna", "Luca", "Sofia"], sent: false });
  const problems = watchProblems(page);
  await openInviti(page, f);
  const t = tab(page);
  await expect(
    t.locator(
      "#inv-summary, #inv-look, #inv-music, #inv-words, #inv-messages, #inv-std-title, #inv-programma-title",
    ),
  ).toHaveText([
    "Riepilogo",
    "Aspetto",
    "Musica",
    "Cosa c'è scritto",
    "Messaggi",
    "Save the date",
    "Programma della giornata",
  ]);
  await expect(page.getByTestId("invite-counts")).toHaveText("Mandati 0 · Da mandare 1");
  await expect(t).toContainText("Gli invitati vedono l'invito quando lo mandate.");
  await expect(t.getByRole("button", { name: "Manda una prova" })).toBeVisible();
  await expect(t.getByRole("switch")).toHaveCount(0); // nothing to turn on: they see it when it is sent
  // the emails are on here: both ways, under one button
  const menu = await openSendMenu(page);
  await expect(sendEntry(menu, TO_ALL)).toBeVisible();
  await expect(sendEntry(menu, IN_CHAT)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(t.getByRole("button", { name: "Manda gli inviti" })).toBeFocused();
  // the choices are saved at once, and nothing is to save until a text changes
  await expect(t.getByRole("button", { name: /^Salva|^Inserisci|^Torna al testo/ })).toHaveCount(0);

  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 740 });
    await noSidewaysScroll(page);
    // the blocks (the wedding page one too) and the card of the preview, not what is inside them
    const lefts = await t
      .locator('section[aria-labelledby^="inv-"], div.shadow-card:has(#inv-for)')
      .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)));
    expect(lefts).toHaveLength(9);
    expect(new Set(lefts).size, `blocks not in one column at ${width}`).toBe(1);
    // the segmented controls are drawn 36 px tall and take the finger over 44: asked of the page itself
    const drawnSmall = await smallTargets(page, '[data-testid="invites-tab"]');
    expect(
      drawnSmall.filter(
        (one) => !/ "(Jolanda e Tito|Tito e Jolanda|Chat|Email)" \d+x36$/.test(one),
      ),
    ).toEqual([]);
    for (const [group, name] of [
      ["radio", "Jolanda e Tito"],
      ["radio", "Tito e Jolanda"],
      ["tab", "Chat"],
      ["tab", "Email"],
    ] as const) {
      await expectTapHeight(t.getByRole(group, { name, exact: true }));
    }
  }
  expect(await axeFindings(page, { include: '[data-testid="invites-tab"]' }), "axe").toEqual([]);
  expect(problems).toEqual([]);
});

test("missing data: no couple name, no date, no place say so with the way to fix it (design 2.1)", async ({
  page,
}) => {
  await stillPreview(page);
  const w = await seedWedding({ templateTasks: false, names: { a: "Jolanda", b: "Tito" } });
  // a wedding with nobody named, no date, no place: the three lines
  const cleared = await w.wedding.founderClient
    .from("wedding_partners")
    .update({ first_name: null, label: null })
    .eq("wedding_id", w.weddingId);
  if (cleared.error) throw new Error(cleared.error.message);
  const f = { w } as InvitedFamily;
  await openInviti(page, f);
  await expect(page.getByTestId("missing-couple")).toContainText(
    "Scrivi almeno il nome di uno sposo per mandare gli inviti.",
  );
  await expect(page.getByTestId("missing-date")).toContainText(
    "La data non è ancora scelta: l'invito dirà Data da confermare.",
  );
  await expect(page.getByTestId("missing-place")).toContainText("Il luogo non è ancora scelto");
  await expect(page.getByRole("link", { name: "Vai a Opzioni" }).first()).toBeVisible();
  await expect(page.getByTestId("sample-couple")).toHaveCount(0);
  // the preview still shows an invitation, with example names that say they are not real
  await expect(tab(page)).toContainText("Nomi di esempio, non sono veri");
});

test("style and colours: Matrimonio and Party have their three styles; the choice is saved at once with Annulla, the colour is remembered per style, the guest gets it (AC1, AC2)", async ({
  page,
  browser,
}, info) => {
  await stillPreview(page);
  const f = await seedInvited({ names: ["Anna", "Luca", "Sofia"], categories: { Sofia: "child" } });
  await openInviti(page, f);
  const t = tab(page);
  const styles = t.getByRole("radiogroup", { name: "Stile" });
  await expect(styles.getByRole("radio")).toHaveCount(3);
  for (const name of ["Ceralacca", "Fioritura", "Fedi"])
    await expect(tile(styles, name)).toBeVisible();
  await expect(
    t.getByRole("radiogroup", { name: "Colori", exact: true }).getByRole("radio"),
  ).toHaveCount(5);
  await expect(t.getByRole("radiogroup", { name: "Colori", exact: true })).not.toContainText(
    "Glicine",
  );

  await tile(styles, "Fioritura").click();
  await expect(toasts(page).getByText("Salvato")).toBeVisible();
  await expect.poll(async () => (await settingsOf(f))?.wedding_style).toBe("fioritura");
  await expect(t.getByRole("radiogroup", { name: "Colori", exact: true })).toContainText("Glicine");
  await tile(t.getByRole("radiogroup", { name: "Colori", exact: true }), "Glicine").click();
  await expect.poll(async () => (await settingsOf(f))?.wedding_palette).toBe(4);
  // the colour is the one of THAT style: back to Ceralacca and again to Fioritura finds Glicine again
  await tile(styles, "Ceralacca").click();
  await expect.poll(async () => (await settingsOf(f))?.wedding_style).toBe("ceralacca");
  await tile(styles, "Fioritura").click();
  await expect.poll(async () => (await settingsOf(f))?.wedding_palette).toBe(4);

  // the guest, who has the link of an invitation sent: the style and the colours of the couple
  const guest = await asGuest(browser, info, f);
  await expect(layerOf(guest.page)).toHaveAttribute("data-style", "fioritura");
  const accent = await layerOf(guest.page).evaluate((el) =>
    getComputedStyle(el).getPropertyValue("--inv-bg"),
  );
  expect(accent.trim()).toBe("#ddd4e4"); // Glicine, design 4
  await guest.context.close();

  // Party: its own three styles and choice, independent from the wedding's
  await t
    .getByRole("radiogroup", { name: "Invito per" })
    .getByText("Party", { exact: true })
    .click();
  await expect(styles.getByRole("radio")).toHaveCount(3);
  for (const name of ["Nero e oro", "Champagne", "Luci in giardino"])
    await expect(tile(styles, name)).toBeVisible();
  await tile(styles, "Luci in giardino").click();
  await expect.poll(async () => (await settingsOf(f))?.party_style).toBe("luci");
  expect((await settingsOf(f))?.wedding_style).toBe("fioritura");

  // Annulla on the toast takes the last choice back
  await tile(t.getByRole("radiogroup", { name: "Colori", exact: true }), "Crepuscolo").click();
  await expect.poll(async () => (await settingsOf(f))?.party_palette).toBe(3);
  await toasts(page).getByRole("button", { name: "Annulla" }).first().click(); // the newest toast is the first
  await expect.poll(async () => (await settingsOf(f))?.party_palette).toBe(1);

  // the fifth colour is saved for both events, and reaches the guest
  const colours = t.getByRole("radiogroup", { name: "Colori", exact: true });
  await tile(colours, "Papavero e cachi").click();
  await expect.poll(async () => (await settingsOf(f))?.party_palette).toBe(5);
  await t
    .getByRole("radiogroup", { name: "Invito per" })
    .getByText("Matrimonio", { exact: true })
    .click();
  await tile(styles, "Ceralacca").click();
  await expect.poll(async () => (await settingsOf(f))?.wedding_style).toBe("ceralacca");
  await tile(colours, "Papavero e cachi").click();
  await expect.poll(async () => (await settingsOf(f))?.wedding_palette).toBe(5);
  const again = await asGuest(browser, info, f);
  await expect(layerOf(again.page)).toHaveAttribute("data-style", "ceralacca");
  const red = await layerOf(again.page).evaluate((el) =>
    getComputedStyle(el).getPropertyValue("--inv-accent"),
  );
  expect(red.trim()).toBe("#8f2603");
  await again.context.close();
});

test("the phrase: buttons put the data in, a wrong one says why and does not save, a missing datum warns and still saves, reset goes back; the guest reads it (AC1)", async ({
  page,
  browser,
}, info) => {
  await stillPreview(page);
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  await openInviti(page, f);
  const t = tab(page);
  const phrase = t.getByLabel("Frase dell'invito");
  const save = t.getByRole("button", { name: "Salva la frase" });

  // nothing to press until the field has the focus and the text changes
  await expect(t.getByRole("button", { name: /^Inserisci |^Salva|^Torna al testo/ })).toHaveCount(
    0,
  );
  await phrase.fill("");
  await t.getByRole("button", { name: "Inserisci Nomi" }).click();
  await expect(phrase).toHaveValue("{nomi}");
  await phrase.pressSequentially(", vi aspettiamo con gioia");
  await expect(phrase).toHaveValue("{nomi}, vi aspettiamo con gioia");

  // an unknown placeholder: the line under the field, no save
  await phrase.fill("Ciao {nome}");
  await expect(
    t.getByRole("alert").filter({ hasText: "«{nome}» non lo conosco: scegli dai pulsanti." }),
  ).toBeVisible();
  await expect(save).toBeDisabled();
  // too long
  await phrase.fill("x".repeat(400));
  await expect(
    t.getByRole("alert").filter({ hasText: /^Troppo lunga: massimo \d+ caratteri\.$/ }),
  ).toBeVisible();
  await expect(save).toBeDisabled();
  // an hour that is not there yet: a note, and it can be saved (BR5)
  await phrase.fill("{nomi}, vi aspettiamo alle {ora}");
  await expect(t.getByText(/La frase usa l'ora, che non c'è ancora/)).toBeVisible();
  await expect(save).toBeEnabled();
  // what is saved: the good one
  await phrase.fill("{nomi}, vi aspettiamo");
  await save.click();
  await expect.poll(() => textOf(f, "wedding", "phrase")).toBe("{nomi}, vi aspettiamo");
  const guest = await asGuest(browser, info, f);
  await hydratedLayer(guest.page);
  // the card is not drawn while the envelope is closed: its text is read from the DOM
  await expect(layerOf(guest.page).locator('[data-part="card"] h2')).toHaveText(
    "Anna e Luca, vi aspettiamo",
  );
  await guest.context.close();

  await t.getByRole("button", { name: "Torna al testo predefinito" }).first().click();
  await expect.poll(() => textOf(f, "wedding", "phrase")).toBeNull();
  await expect(t.getByRole("button", { name: /^Salva|^Torna al testo/ })).toHaveCount(0);
});

test("times and who comes first: the hour is saved when the field is left, 'Togli l'ora' removes it, the order of the couple is the guest's (AC1)", async ({
  page,
  browser,
}, info) => {
  await stillPreview(page);
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  await openInviti(page, f);
  const t = tab(page);
  const hour = t.getByLabel("Ora della cerimonia (facoltativa)");
  await hour.fill("16:30");
  await hour.blur();
  await expect.poll(async () => String((await settingsOf(f))?.ceremony_time)).toBe("16:30:00");
  await expect(t.getByLabel("Ora del party (facoltativa)")).toHaveCount(0);
  const event = t.getByRole("radiogroup", { name: "Invito per" });
  await event.getByText("Party", { exact: true }).click();
  await expect(hour).toHaveCount(0);
  await t.getByLabel("Ora del party (facoltativa)").fill("21:30");
  await t.getByLabel("Ora del party (facoltativa)").blur();
  await expect.poll(async () => String((await settingsOf(f))?.party_time)).toBe("21:30:00");
  await event.getByText("Matrimonio", { exact: true }).click();
  await expect(hour).toHaveValue("16:30");

  const first = t.getByRole("radiogroup", { name: "Chi viene per primo" });
  await expect(first.getByRole("radio")).toHaveCount(2);
  await first.getByText("Tito e Jolanda", { exact: true }).click();
  await expect.poll(async () => (await settingsOf(f))?.first_partner).toBe(2);
  // the couple's own names follow it: the menu of the large screens without a reload, and Home
  const small = page.viewportSize()!;
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.getByText("Tito & Jolanda", { exact: true }).first()).toBeVisible();
  await page.setViewportSize(small);
  const home = await page.context().newPage();
  await home.goto("/");
  await expect(home.getByRole("main").getByText("Tito & Jolanda")).toBeVisible();
  await home.close();

  const guest = await asGuest(browser, info, f);
  const layer = await hydratedLayer(guest.page);
  const couple = (await layer
    .locator('[data-part="card"] p')
    .filter({ hasText: /Tito/ })
    .first()
    .textContent())!;
  expect(couple.indexOf("Tito"), `the couple reads "${couple}"`).toBeLessThan(
    couple.indexOf("Jolanda"),
  );
  expect(couple.indexOf("Tito")).toBeGreaterThanOrEqual(0);
  await guest.page.goto(f.link.path); // the page, after Salta, names them in the same order
  await layer.getByRole("link", { name: "Salta" }).click();
  await expect(guest.page.getByRole("heading", { level: 1 })).toHaveText("Tito & Jolanda");
  await guest.context.close();

  await t.getByRole("button", { name: "Togli l'ora" }).first().click();
  await expect.poll(async () => (await settingsOf(f))?.ceremony_time).toBeNull();
});

test("the preview: the card with the real names, 'Rivedi' and 'A tutto schermo' (Escape and Chiudi, focus back), the animation comes from the engine, a change replays (AC2)", async ({
  page,
}) => {
  const f = await seedInvited({ names: ["Anna", "Luca", "Sofia"], categories: { Sofia: "child" } });
  const problems = watchProblems(page);
  await openInviti(page, f);
  const t = tab(page);
  const preview = t.getByRole("region", { name: "Anteprima dell'invito" });
  await expect(preview.getByRole("heading", { level: 3 })).toHaveText(
    "Anteprima per Anna, Luca e Sofia",
  );
  await expect(preview).toContainText("Jolanda");
  await expect(preview).toContainText("Villa Aurora");
  // the engine draws one canvas or, when the machine is too slow (this one draws in software, with two workers), the
  // preview says so and keeps the still card: the designed fallback. That it does draw, when asked, is proved by the next test.
  const settled = async () => {
    const canvases = await preview.locator("canvas").count();
    const said = await preview.getByRole("status").innerText();
    return canvases === 1
      ? "canvas"
      : canvases === 0 && /non parte su questo dispositivo/.test(said)
        ? "fallback"
        : "pending";
  };
  await expect.poll(settled, { timeout: 40_000 }).not.toBe("pending");
  await expect(preview.getByRole("status")).toHaveText(/^$|non parte su questo dispositivo/, {
    timeout: 40_000,
  });

  await tile(t.getByRole("radiogroup", { name: "Stile" }), "Fedi").click();
  await expect(preview).toContainText("Anna, Luca e Sofia");
  // a new style loads its own scene: the canvas comes back, never more than one
  await expect.poll(settled, { timeout: 40_000 }).not.toBe("pending");
  await preview.getByRole("button", { name: "Rivedi" }).click();
  await expect.poll(settled, { timeout: 40_000 }).not.toBe("pending");
  test.info().annotations.push({ type: "preview after the change", description: await settled() });

  const full = preview.getByRole("button", { name: "A tutto schermo" });
  await full.click();
  const dialog = page.getByRole("dialog", { name: "Anteprima a tutto schermo" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Chiudi" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(full).toBeFocused();
  await full.click();
  await dialog.getByRole("button", { name: "Chiudi" }).click();
  await expect(dialog).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("the preview with reduced motion is the still card; 'Rivedi' animates on request (AC2, AC7)", async ({
  page,
}) => {
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openInviti(page, f);
  const preview = tab(page).getByRole("region", { name: "Anteprima dell'invito" });
  await expect(preview).toContainText("Anna e Luca");
  await expect(preview.locator("canvas")).toHaveCount(0); // not started by itself
  await preview.getByRole("button", { name: "Rivedi" }).click();
  await expect(preview.locator("canvas")).toHaveCount(1, { timeout: 40_000 });
});

test("the preview without WebGL is the still card with the sentence that says so (AC2, AC7)", async ({
  page,
}) => {
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      kind: string,
      ...rest: unknown[]
    ) {
      if (/webgl/i.test(kind)) return null;
      return (real as (...a: unknown[]) => unknown).call(this, kind, ...rest) as never;
    } as typeof real;
  });
  await openInviti(page, f);
  const preview = tab(page).getByRole("region", { name: "Anteprima dell'invito" });
  await expect(preview).toContainText("Anna e Luca");
  await expect(preview.getByRole("status")).toHaveText(
    "L'animazione non parte su questo dispositivo. Questa è la versione ferma, la stessa che vedranno gli invitati.",
    { timeout: 40_000 },
  );
  await expect(preview.getByRole("button", { name: "Rivedi" })).toBeVisible();
});

test("with no guest the preview says its names are examples; the picker 'Per chi' lists the invitations (AC1)", async ({
  page,
}) => {
  await stillPreview(page);
  const f = await seedInvited({ names: ["Anna", "Luca"], groupName: "Famiglia Esempio" });
  await openInviti(page, f);
  const who = tab(page).getByLabel("Per chi");
  await expect(who.locator("option")).toContainText([
    "Anna e Luca",
    "Nomi di esempio, non sono veri",
  ]);
  await who.selectOption({ label: "Nomi di esempio, non sono veri" });
  await expect(tab(page).getByRole("heading", { level: 3 })).toContainText(
    "Anteprima per Marta, Luca, Sofia, Leo e Nina",
  );
  await expect(tab(page)).toContainText("Nomi di esempio, non sono veri");
});

test("Messaggi shows the finished message, the field comes on 'Modifica il messaggio' and keeps the chat text apart from the phrase; the chat message saves (AC1)", async ({
  page,
}) => {
  await stillPreview(page);
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  await openInviti(page, f);
  const t = tab(page);
  await expect(t.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
  await expect(t.getByTestId("finished-chat")).toContainText("/rsvp/il-loro-link");
  await expect(t.getByLabel("Messaggio in chat")).toHaveCount(0);
  await t.getByRole("button", { name: "Modifica il messaggio" }).click();
  const chat = t.getByLabel("Messaggio in chat");
  await expect(chat).toBeVisible();
  await chat.fill("Ciao {nomi}! Vi aspettiamo.");
  await t.getByRole("button", { name: "Salva il messaggio" }).click();
  await expect.poll(() => textOf(f, "wedding", "chat")).toBe("Ciao {nomi}! Vi aspettiamo.");
  await expect(t.getByTestId("finished-chat")).toContainText("Ciao Anna e Luca! Vi aspettiamo.");
  expect(await textOf(f, "wedding", "phrase")).toBeNull();
});

test("a read-only member sees the invitations and nothing to change or send (AC1, design 2.1)", async ({
  page,
}) => {
  await stillPreview(page);
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  await withPlannerReads(async () => {
    const reader = await createUser();
    const joined = await db()
      .from("memberships")
      .insert({ wedding_id: f.w.weddingId, user_id: reader.id, role: "planner" });
    if (joined.error) throw new Error(joined.error.message);
    await loginAs(page, reader, uniqueIp());
    await page.goto("/invitati");
    await showInviti(page);
    const t = tab(page);
    await expect(t).toBeVisible();
    await expect(t).toContainText("Potete vedere gli inviti, non cambiarli.");
    await t.getByLabel("Frase dell'invito").focus();
    await expect(t.getByRole("button", { name: /^Salva|^Inserisci |^Torna al testo/ })).toHaveCount(
      0,
    );
    await expect(
      t.getByRole("button", { name: /^Manda|^Riprendi|^Modifica il messaggio/ }),
    ).toHaveCount(0);
    // Matrimonio | Party only chooses which one to look at; style, colours and who comes first cannot change
    for (const group of [
      t.getByRole("radiogroup", { name: "Stile" }),
      t.getByRole("radiogroup", { name: "Colori", exact: true }),
      t.getByRole("radiogroup", { name: "Chi viene per primo" }),
    ]) {
      expect(await group.getByRole("radio").count()).toBeGreaterThanOrEqual(2);
      for (const radio of await group.getByRole("radio").all()) await expect(radio).toBeDisabled();
    }
    await expect(t.getByLabel("Frase dell'invito")).toHaveJSProperty("readOnly", true);
    await expect(t.getByLabel("Ora della cerimonia (facoltativa)")).toBeDisabled();
    // the list: no way to send
    await page.getByRole("tab", { name: "Persone" }).click();
    await expect(page.getByTestId("guest-group").first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: /^(Invia il link di|Nuovo link per|Manda l'invito a)/ }),
    ).toHaveCount(0);
  });
});

test("two partners: a choice made from a screen that is out of date asks first, 'Annulla' shows the other's, 'Salva comunque' puts it on top (AC1, BR13)", async ({
  page,
  browser,
}, info) => {
  await stillPreview(page);
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  await openInviti(page, f);
  // the other partner, on their own device
  const other = await guestSession(browser, info);
  await stillPreview(other.page);
  await loginAs(other.page, f.w.partnerB!.user, uniqueIp());
  await other.page.goto("/invitati");
  await showInviti(other.page);

  await tile(tab(page).getByRole("radiogroup", { name: "Stile" }), "Fioritura").click();
  await expect.poll(async () => (await settingsOf(f))?.wedding_style).toBe("fioritura");

  // B still sees the old version: their change is a conflict
  await tile(tab(other.page).getByRole("radiogroup", { name: "Stile" }), "Fedi").click();
  const conflict = other.page.getByRole("alertdialog");
  await expect(conflict).toBeVisible({ timeout: 20_000 }); // the save, then the reload of the other's version, on a busy machine
  await conflict.getByRole("button", { name: "Annulla" }).click();
  await expect(conflict).toHaveCount(0);
  expect((await settingsOf(f))?.wedding_style).toBe("fioritura");
  await expect(tab(other.page).getByRole("radio", { name: "Fioritura" })).toBeChecked();

  await tile(tab(other.page).getByRole("radiogroup", { name: "Stile" }), "Fedi").click();
  // a screen that has already adopted the news does not conflict a second time; if it does, "Salva comunque" wins
  if (
    await other.page
      .getByRole("alertdialog")
      .isVisible()
      .catch(() => false)
  ) {
    await other.page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Salva comunque" })
      .click();
  }
  await expect.poll(async () => (await settingsOf(f))?.wedding_style).toBe("fedi");
  await other.context.close();
});

test("the order of the names: 'Sposta su' and 'Sposta giù' in the sheet, the same order in the preview and for the guest (AC1, BR1)", async ({
  page,
  browser,
}, info) => {
  await stillPreview(page);
  const f = await seedInvited({ names: ["Anna", "Luca", "Marta"] });
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await openGroupChoice(page, "Famiglia Esempio", "Invia il link di Famiglia Esempio");
  const sheet = page.getByRole("dialog", { name: "Link di Famiglia Esempio" });
  await sheet.getByRole("button", { name: "Sposta i nomi" }).click();
  const order = page.getByRole("dialog", { name: "Sposta i nomi" });
  await order.getByRole("button", { name: /^Sposta giù: Anna/ }).click();
  await expect(order.getByRole("status")).toContainText(/Anna è ora al posto 2 di 3/);
  await page.keyboard.press("Escape");
  const guest = await asGuest(browser, info, f);
  const layer = await hydratedLayer(guest.page);
  await expect(layer.locator('[data-part="names"]').first()).toHaveText("Luca, Anna e Marta");
  await guest.context.close();
});

test("dividing a group: 'Scegli tu', move a name, confirm with the numbers, one row per invitation, each with its own link and its own names for the guest (AC17, AC5, BR1)", async ({
  page,
  browser,
  context,
}, info) => {
  await stillPreview(page);
  const f = await seedInvited({ names: ["Anna", "Luca", "Marta", "Paolo"] });
  const problems = watchProblems(page);
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await openAllGroups(page);
  await page.getByRole("button", { name: "Azioni del gruppo Famiglia Esempio" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Come rispondono" }).click();
  const choice = page.getByRole("alertdialog");
  await expect(choice.getByRole("radio")).toHaveCount(3);
  await expect(choice.getByRole("radio", { name: "Insieme" })).toBeChecked();
  await choice.getByRole("radio", { name: "Scegli tu" }).click();
  await choice.getByRole("button", { name: "Dividi il gruppo" }).click();

  const sheet = page.getByRole("dialog", { name: "Dividi il gruppo" });
  await expect(sheet.getByRole("heading", { level: 3 })).toHaveText(["Invito 1 (4)"]);
  await sheet.getByRole("button", { name: "Aggiungi un invito" }).click();
  await expect(sheet.getByRole("heading", { level: 3 })).toHaveText([
    "Invito 1 (4)",
    "Invito 2 (0)",
  ]);
  // every person in one invitation only: moving Marta and Paolo to the new one
  await sheet.getByLabel("Sposta in: Marta Esempio").selectOption({ index: 1 });
  await sheet.getByLabel("Sposta in: Paolo Esempio").selectOption({ index: 1 });
  await expect(sheet.getByRole("status")).toContainText("è ora in Invito 2");
  await expect(sheet.getByRole("heading", { level: 3 })).toHaveText([
    "Invito 1 (2)",
    "Invito 2 (2)",
  ]);
  await sheet.getByRole("button", { name: "Salva la divisione" }).click();
  // the link of the group was sent: the confirmation says, with the numbers, that it stops working (AC17)
  const confirm = page.getByRole("alertdialog", { name: "Salvare la divisione?" });
  await expect(confirm).toContainText(
    /1 link già mandato smette di funzionare|1 link già mandati smettono di funzionare|link già mandat/,
  );
  await confirm.getByRole("button", { name: "Cambia" }).click();
  await expect(toasts(page).getByText("Divisione salvata.")).toBeVisible();
  // and it really did: the old link of the whole group is the neutral page
  const old = await page.request.get(f.link.path, {
    maxRedirects: 0,
    headers: { "x-forwarded-for": uniqueIp() },
  });
  expect(old.status(), "the link of the group, after the division").toBe(404);

  // one row per invitation, names of all its people, never the group's name in the row text of an invitation
  const rows = page.getByTestId("invitation-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText(/Anna e Luca/);
  await expect(rows.nth(0)).toContainText("Il link non funziona più"); // the one of the whole group stopped
  await expect(rows.nth(1)).toContainText(/Marta e Paolo/);
  await expect(rows.nth(1)).toContainText("Il link non funziona più");
  await expect(page.getByTestId("invitation-rows")).not.toContainText("Famiglia Esempio");

  // each invitation gets its own link from its own row, and the guest sees ITS names only, never the group's
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  for (const [who, mine, theirs] of [
    ["Anna", ["Anna", "Luca"], ["Marta", "Paolo"]],
    ["Marta", ["Marta", "Paolo"], ["Anna", "Luca"]],
  ] as const) {
    await page.getByRole("button", { name: new RegExp(`^Nuovo link per .*${who}`) }).click();
    const link = page.getByRole("dialog", { name: /^Link di / });
    await link.getByRole("button", { name: "Crea link", exact: true }).click();
    await expect(link.getByRole("region", { name: "Anteprima dell'invito" })).toBeVisible();
    await expect(link.getByRole("heading", { level: 3 })).toHaveText(
      `Anteprima per ${mine[0]} e ${mine[1]}`,
    );
    await link.getByRole("button", { name: "Copia link" }).click();
    await expect(link.getByRole("status").filter({ hasText: /Condiviso il \d/ })).toBeVisible();
    const url = await page.evaluate(() => navigator.clipboard.readText());
    await page.keyboard.press("Escape");
    const guest = await guestSession(browser, info);
    await guest.page.goto(url);
    const layer = await hydratedLayer(guest.page);
    const names = (await layer.locator('[data-part="names"]').first().textContent())!;
    expect(names.replace(/,/g, "").split(/ e | /).filter(Boolean).sort()).toEqual([...mine].sort());
    expect(await layer.textContent()).not.toMatch(new RegExp(`${theirs[0]}|${theirs[1]}|Famiglia`));
    await guest.context.close();
  }
  expect(problems).toEqual([]);
});

test("send from the sheet: nothing opens the invitation before, Copia link makes the link open it, Annulla closes it again; the preview is the same card the guest sees (AC5, AC6, AC19)", async ({
  page,
  browser,
  context,
}, info) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const f = await seedInvited({
    names: ["Anna", "Luca", "Sofia"],
    categories: { Sofia: "child" },
    sent: false,
  });
  const problems = watchProblems(page);
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await expect(
    page.getByTestId("guest-group").filter({ hasText: "Famiglia Esempio" }),
  ).toBeVisible();

  const guest = await guestSession(browser, info);
  const openGuest = async () => {
    await guest.page.goto(f.link.path);
    await expect(
      guest.page.getByRole("heading", { level: 1, name: "Jolanda & Tito" }),
    ).toBeAttached();
  };
  // before: the page of today, no layer
  await openGuest();
  await expect(layerOf(guest.page)).toHaveCount(0);

  await openGroupChoice(page, "Famiglia Esempio", "Invia il link di Famiglia Esempio");
  const sheet = page.getByRole("dialog", { name: "Link di Famiglia Esempio" });
  // the animated preview keeps a browser that renders in software busy: the preview and the field arrive after
  // 0.3 s or after 5 to 6.5 s, on the live code too
  await expect(sheet.getByRole("region", { name: "Anteprima dell'invito" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(sheet.getByRole("heading", { level: 3 })).toHaveText(
    "Anteprima per Anna, Luca e Sofia",
  );
  await expect(sheet.getByLabel("Messaggio")).toHaveValue(/Anna, Luca e Sofia|Anna e Luca/, {
    timeout: 20_000,
  });
  await expect(sheet.getByTestId("invite-link-line")).toContainText("/rsvp/");
  // looking at the sheet marks nothing
  await openGuest();
  await expect(layerOf(guest.page)).toHaveCount(0);

  await sheet.getByRole("button", { name: "Copia link" }).click();
  const done = sheet.getByRole("status").filter({ hasText: /Condiviso il \d/ });
  // measured with the preview drawn in software: up to 10 s for each of the two, on the live code too
  await expect(done).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => inviteAt(f)).not.toBeNull();

  // Annulla at once (it lives 10 s): the link is back to the page of today
  await done.getByRole("button", { name: "Annulla" }).click();
  await expect(done).toHaveCount(0, { timeout: 30_000 });
  await expect.poll(() => inviteAt(f)).toBeNull();
  await openGuest();
  await expect(layerOf(guest.page)).toHaveCount(0);

  // sent again: the guest of that link gets the animated invitation, with the names of the preview
  await sheet.getByRole("button", { name: "Copia link" }).click();
  await expect(done).toBeVisible();
  await expect.poll(() => inviteAt(f)).not.toBeNull();
  await openGuest();
  const layer = layerOf(guest.page);
  await expect(layer).toHaveCount(1);
  await expect(layer.locator('[data-part="names"]').first()).toHaveText("Anna, Luca e Sofia");
  await guest.context.close();
  expect(problems).toEqual([]);
});

test("send with Condividi (the share stubbed): a cancelled share leaves the link as it was, a completed one opens the invitation (AC5, AC6)", async ({
  page,
  browser,
}, info) => {
  await stillPreview(page);
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await page.evaluate(() => {
    const w = window as unknown as { __shared: string[] };
    w.__shared = [];
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: (data: { text: string }) => {
        w.__shared.push(data.text);
        return Promise.reject(new DOMException("cancelled", "AbortError"));
      },
    });
  });
  await openGroupChoice(page, "Famiglia Esempio", "Invia il link di Famiglia Esempio");
  const sheet = page.getByRole("dialog", { name: "Link di Famiglia Esempio" });
  await sheet.getByRole("button", { name: "Condividi" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __shared: string[] }).__shared.length))
    .toBe(1);
  const text = await page.evaluate(
    () => (window as unknown as { __shared: string[] }).__shared[0]!,
  );
  expect(text).toContain(f.link.path); // the link is the app's, after the couple's text
  expect(text).not.toMatch(/Famiglia/);
  await expect(sheet.getByRole("status").filter({ hasText: "Condiviso il" })).toHaveCount(0);
  await expectNotSent(page, f, f.link.linkId);
  const guest = await guestSession(browser, info);
  await guest.page.goto(f.link.path);
  await expect(guest.page.getByRole("heading", { level: 1 })).toBeAttached();
  await expect(layerOf(guest.page)).toHaveCount(0); // a cancelled share is not an invitation sent

  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: () => Promise.resolve(),
    });
  });
  await sheet.getByRole("button", { name: "Condividi" }).click();
  await expect(
    sheet.getByRole("status").filter({ hasText: /Link condiviso · Condiviso il \d/ }),
  ).toBeVisible();
  await guest.page.goto(f.link.path);
  await hydratedLayer(guest.page);
  await guest.context.close();
});

test("send from the queue 'Invia i link': WhatsApp opens the invitation of that recipient only; Annulla closes it again (AC5, AC6)", async ({
  page,
  browser,
  context,
}, info) => {
  await stillPreview(page);
  // no share panel: the message leaves through WhatsApp. The queue makes the videos too, which are not looked at here
  await phone(page, { share: "none" });
  await context.route("https://wa.me/**", (route) => route.fulfill({ status: 200, body: "ok" }));
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  // a second recipient, a person on their own, with a link not sent
  const marta = await db()
    .from("guests")
    .insert({
      wedding_id: f.w.weddingId,
      first_name: "Marta",
      last_name: "Esempio",
      category: "adult",
    })
    .select("id")
    .single();
  const { addRsvpLink } = await import("./support/seed");
  const own = await addRsvpLink(f.w, { guestId: marta.data!.id });
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Invia i link/ })
    .click();
  const queue = page.getByRole("dialog", { name: "Invia i link" });
  await expect(queueTitle(queue)).toBeVisible();
  const first = (await queueTitle(queue).textContent())!;
  const sentPath = first.includes("Marta") ? own.path : f.link.path;
  const otherPath = first.includes("Marta") ? f.link.path : own.path;
  const wa = queue.getByRole("link", { name: "Manda solo il messaggio" });
  const [popup] = await Promise.all([context.waitForEvent("page"), wa.click()]);
  await popup.waitForURL(/wa\.me/);
  expect(new URL(popup.url()).searchParams.get("text")).toContain(sentPath);
  await popup.close();
  const strip = queue.getByText(/^Appena segnato: /);
  await expect(strip).toBeVisible({ timeout: 20_000 });
  const guest = await guestSession(browser, info);
  await stillPreview(guest.page); // which page opens, not how it moves
  await guest.page.goto(sentPath);
  await hydratedLayer(guest.page);
  await guest.page.goto(otherPath);
  await expect(guest.page.getByRole("heading", { level: 1 })).toBeAttached();
  await expect(layerOf(guest.page)).toHaveCount(0);
  await queue.getByRole("button", { name: `Annulla l'invio di ${first}` }).click();
  await expectNotSent(page, f, first.includes("Marta") ? own.linkId : f.link.linkId);
  await guest.page.goto(sentPath);
  await expect(guest.page.getByRole("heading", { level: 1 })).toBeAttached();
  await expect(layerOf(guest.page)).toHaveCount(0);
  await guest.context.close();
});

test("a link of before (shared when there were no invitations) keeps today's page; sending it as an invitation changes it (AC6)", async ({
  page,
  browser,
}, info) => {
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  // shared as it was before: `shared_at` with no mark
  await f.w.wedding.founderClient.rpc("rsvp_mark_shared", { p_link_id: f.link.linkId });
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  // the row of the list says it plainly; the sheet adds what sending does (design 2.3 wrote the sentence on the row: see qa-3)
  await expect(
    page.getByTestId("guest-group").filter({ hasText: "Famiglia Esempio" }),
  ).toContainText(/Condiviso il \d+ \w+, senza invito/);
  await openGroupChoice(page, "Famiglia Esempio", "Invia il link di Famiglia Esempio");
  await expect(page.getByRole("dialog", { name: "Link di Famiglia Esempio" })).toContainText(
    "Ha il link di prima: mandandogli l'invito vedrà l'invito animato.",
  );
  await page.keyboard.press("Escape");
  const guest = await guestSession(browser, info);
  await guest.page.goto(f.link.path);
  await expect(guest.page.getByRole("heading", { level: 1 })).toBeAttached();
  await expect(layerOf(guest.page)).toHaveCount(0);
  await sendInvite(f.w, f.link);
  await guest.page.goto(f.link.path);
  await hydratedLayer(guest.page);
  await guest.context.close();
  expect(await currentRsvpLink(f.w, { groupId: f.groupId })).not.toBeNull();
});

test("a style changed after the invitation was sent reaches the same link (the page is never frozen) (AC1, AC6)", async ({
  browser,
}, info) => {
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  const guest = await guestSession(browser, info);
  await guest.page.goto(f.link.path);
  await expect(layerOf(guest.page)).toHaveAttribute("data-style", "ceralacca");
  await chooseLook(f.w, { wedding_style: "fedi", wedding_palette: 2 });
  await guest.page.goto(f.link.path);
  await expect(layerOf(guest.page)).toHaveAttribute("data-style", "fedi");
  await guest.context.close();
});

test("the tab asks for nothing outside the origin and the fonts and the engine come only with the tab (AC19)", async ({
  page,
  baseURL,
}) => {
  test.slow();
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await expect(
    page.getByTestId("guest-group").filter({ hasText: "Famiglia Esempio" }),
  ).toBeVisible();
  const invitationFonts = () =>
    // declared faces do not count (they cost nothing): the ones that were downloaded do
    page.evaluate(
      () =>
        [...document.fonts].filter(
          (f) => /Cormorant Garamond|Italiana/.test(f.family) && f.status === "loaded",
        ).length,
    );
  const engineScripts = () =>
    page.evaluate(async () => {
      const urls = performance
        .getEntriesByType("resource")
        .map((e) => e.name)
        .filter((u) => /\/_next\/static\/chunks\/.*\.js/.test(u));
      let found = 0;
      for (const u of urls)
        if ((await (await fetch(u)).text()).includes("WebGLRenderer")) found += 1;
      return found;
    });
  // the list alone downloads neither the invitation's fonts nor the engine
  expect(await invitationFonts()).toBe(0);
  expect(await engineScripts()).toBe(0);
  const list = recordRequests(page);
  await showInviti(page);
  // the preview's loading animation runs until the engine is ready: slow with software WebGL (CI)
  await animationsDone(page, 45_000);
  expect(await invitationFonts()).toBeGreaterThan(0);
  expect(list.outside(baseURL!)).toEqual([]);
  expect(
    describeFindings(await axeFindings(page, { include: '[data-testid="invites-tab"]' })),
  ).toBe("no axe violations");
});
