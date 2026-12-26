/**
 * QA T17d: the 4 themes (FEAT-2026-029; AC49), light and dark, WCAG 2.2 AA.
 *
 * AC map
 *  - AC49  every one of the 12 approved themes, in light AND dark, passes axe (colour contrast,
 *          target size) on the Home; with E2E_AXE_MATRIX=1 (nightly CI) also on Percorso and
 *          Budget; the theme of the wedding is in the server-rendered HTML (`data-theme`), the
 *          cookie is the fallback when the wedding theme is unknown, a theme that is not approved
 *          falls back to the default; the gallery does not load every font up front
 *
 * The contrast of the palettes themselves is gated by unit tests (themes/contrast.test.ts); this is
 * the rendered-page proof.
 */
import { costCompare } from "./support/compare";
import type { Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { openPerson, summaryDetail } from "./support/guests";
import { setNow } from "./support/clock";
import { animationsDone, axeFindings, describeFindings } from "./support/axe";
import { expect, serviceClient, test, uniqueIp } from "./support/fixtures";
import {
  addGiftItem,
  addGiftReceived,
  addRsvpLink,
  chooseDate,
  chooseLocation,
  deleteGiftItem,
  giftChoose,
  setGiftsVisible,
  seedGiftsRich,
  addGuest,
  addGuestGroup,
  addGuestTable,
  addLocation,
  addTask,
  bringLocation,
  chooseLocationOption,
  setEstimateNumber,
  romeDate,
  middayOf,
  seedCoupleTools,
  seedQueueRecipients,
  seedRsvpTools,
  seedWedding,
} from "./support/seed";

test.describe.configure({ timeout: 360_000 });

// the four themes of FEAT-2026-029; the eight removed names are translated (nuova-grafica.spec.ts)
const THEMES = ["giardino", "velluto", "mediterraneo", "provenza"];
const MATRIX = process.env["E2E_AXE_MATRIX"] === "1";
// Guida pages (FEAT-2026-002 AC2): text and headings, links in the primary colour, a table
const GUIDE_SCREENS = ["/guida/budget", "/guida/home-e-novita", "/guida/temi-e-aspetto"];
const SCREENS = MATRIX
  ? ["/", "/altro", "/percorso", "/budget", ...GUIDE_SCREENS]
  : ["/", "/altro", ...GUIDE_SCREENS];

test("4 themes x light/dark: axe finds no contrast or target-size problem", async ({ page }) => {
  const w = await seedWedding({
    budgetCents: 2_000_000,
    scenarios: [
      { kind: "fixed", date_from: romeDate(400), label: "Primavera" },
      { kind: "fixed", date_from: romeDate(800), label: "Autunno" },
    ],
  });
  await addLocation(w, "Villa Rosa");
  await addTask(w, { title: "Compito in ritardo", due: romeDate(-3) });
  await loginAs(page, w.wedding.founder, uniqueIp());

  const failures: string[] = [];
  for (const theme of THEMES) {
    const saved = await serviceClient()
      .from("weddings")
      .update({ theme_id: theme })
      .eq("id", w.weddingId);
    expect(saved.error).toBeNull();
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const route of SCREENS) {
        await page.goto(route);
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await page.waitForLoadState("networkidle");
        const findings = await axeFindings(page);
        if (findings.length) {
          failures.push(`${theme} / ${scheme} / ${route}\n${describeFindings(findings)}`);
        }
      }
    }
  }
  expect(failures, failures.join("\n\n")).toEqual([]);
});

test("4 themes x light/dark: the shared toast (title, action) passes axe contrast (QA-4)", async ({
  page,
}) => {
  const w = await seedWedding();
  for (const title of ["Compito uno", "Compito due", "Compito tre"]) {
    await addTask(w, { title, due: romeDate(10) });
  }
  await loginAs(page, w.wedding.founder, uniqueIp());
  const failures: string[] = [];
  for (const theme of THEMES) {
    const saved = await serviceClient()
      .from("weddings")
      .update({ theme_id: theme })
      .eq("id", w.weddingId);
    expect(saved.error).toBeNull();
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/percorso");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.waitForLoadState("networkidle");
      // three stacked "Annulla" toasts (title + action button), the worst case for overlap
      for (let i = 0; i < 3; i += 1) {
        await page
          .getByRole("checkbox", { name: /Segna come fatto/ })
          .first()
          .click();
        await expect(page.locator("li[data-sonner-toast]")).toHaveCount(i + 1);
      }
      await expect(page.locator("li[data-sonner-toast] button[data-action]").first()).toBeVisible();
      // axe reads the LIVE colours: while sonner's enter/stack transitions run (opacity, 0.4 s)
      // it sees a blended colour, which is not what a person sees. Wait for the final state.
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              document.querySelector("[data-sonner-toaster]")?.getAnimations({ subtree: true })
                .length ?? 0,
          ),
        )
        .toBe(0);
      const findings = await axeFindings(page, { include: "[data-sonner-toaster]" });
      if (findings.length) {
        failures.push(`${theme} / ${scheme}\n${describeFindings(findings)}`);
      }
      // put the tasks back (Annulla on each), so the next round starts from the same state
      for (let i = 0; i < 3; i += 1) {
        await page.locator("li[data-sonner-toast] button[data-action]").first().click();
      }
      await expect(page.locator("li[data-sonner-toast]")).toHaveCount(0);
      await page.waitForLoadState("networkidle");
    }
  }
  expect(failures, failures.join("\n\n")).toEqual([]);
});

test("4 themes x light/dark on /invitati: filter chips, selection, over-capacity table (FEAT-2026-003)", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  const group = await addGuestGroup(w, "Famiglia Esempio");
  const table = await addGuestTable(w, "Tavolo Uno", { capacity: 1 });
  await addGuest(w, {
    firstName: "Anna",
    lastName: "Esempio",
    side: "A",
    groupId: group,
    tableId: table,
  });
  await addGuest(w, {
    firstName: "Bruno",
    lastName: "Esempio",
    side: "A",
    groupId: group,
    tableId: table,
  });
  await addGuest(w, { firstName: "Carla", lastName: "Prova", side: "B", category: "child" });
  await addGuest(w, { firstName: "Neo", lastName: "Prova", side: "both", category: "infant" });
  await loginAs(page, w.wedding.founder, uniqueIp());
  const settled = () =>
    expect
      .poll(
        () =>
          page.evaluate(
            () =>
              document
                .getAnimations()
                .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).length,
          ),
        { timeout: 10_000 },
      )
      .toBe(0);
  const failures: string[] = [];
  const check = async (label: string) => {
    await settled();
    const findings = await axeFindings(page);
    if (findings.length) failures.push(`${label}\n${describeFindings(findings)}`);
  };
  for (const theme of THEMES) {
    const saved = await serviceClient()
      .from("weddings")
      .update({ theme_id: theme })
      .eq("id", w.weddingId);
    expect(saved.error).toBeNull();
    for (const scheme of ["light", "dark"] as const) {
      const at = `${theme} / ${scheme}`;
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/invitati");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.waitForLoadState("networkidle");
      // 1. the list with an active filter (chip) and the summary notice of the table over capacity
      await page.getByTestId("filters-button").filter({ visible: true }).click();
      await page.getByRole("dialog").getByRole("radio", { name: "Tito" }).click();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("filter-chips").filter({ visible: true })).toBeVisible();
      await check(`${at} / filter chips`);
      // 2. selection mode with one person selected
      await page.getByRole("button", { name: "Altro", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Seleziona" }).click();
      await page.getByRole("checkbox", { name: "Seleziona Anna Esempio" }).check();
      await check(`${at} / selection`);
      await page.getByTestId("selection-bar").getByRole("button", { name: "Fine" }).click();
      // 3. the Tavoli tab: a table over its capacity
      await page.getByRole("tab", { name: "Tavoli" }).click();
      await expect(page.getByText("Oltre la capienza di 1").first()).toBeVisible();
      await check(`${at} / table over capacity`);
      await page.getByRole("tab", { name: "Persone" }).click();
    }
  }
  expect(failures, failures.join("\n\n")).toEqual([]);
});

test("4 themes at night on /invitati with RSVP answers: Presenze (active toggle), Riepilogo alimentare, 'Risposte' filters, the queue (FEAT-2026-005)", async ({
  page,
}) => {
  test.setTimeout(600_000);
  const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  const d = await seedRsvpTools(w);
  await seedQueueRecipients(w);
  await loginAs(page, w.wedding.founder, uniqueIp());
  // the colours, not the animation: in the queue the invitation preview stays the still card, because drawing it without
  // a graphics card holds the page for seconds and `animationsDone` gives up
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  const failures: string[] = [];
  const check = async (label: string) => {
    await page.waitForLoadState("networkidle");
    await animationsDone(page);
    const findings = await axeFindings(page);
    if (findings.length) failures.push(`${label}\n${describeFindings(findings)}`);
  };
  for (const theme of THEMES) {
    const saved = await serviceClient()
      .from("weddings")
      .update({ theme_id: theme })
      .eq("id", w.weddingId);
    expect(saved.error).toBeNull();
    await page.goto("/invitati");
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
    // By role, not by test id: see the note in a11y.spec.ts (hidden streamed copy of the HTML).
    await expect(page.getByRole("region", { name: "Presenze" })).toBeVisible();
    // the active toggle is the filled one: its contrast is the risky one
    await page.getByRole("button", { name: `${d.counts.yes} sì, mostra solo loro` }).click();
    await summaryDetail(page);
    await page
      .getByRole("button", { name: "Riepilogo alimentare" })
      .filter({ visible: true })
      .click();
    await page
      .getByTestId("diet-summary")
      .filter({ visible: true })
      .filter({ visible: true })
      .getByRole("button", { name: "Vegano · 1" })
      .click();
    await check(`${theme} / card with Sì on, summary open`);
    if (page.viewportSize()!.width < 768) await page.keyboard.press("Escape"); // "Dettagli"
    await page.getByRole("button", { name: "Rimuovi filtro Presenza: Sì" }).click();

    await page.getByTestId("filters-button").filter({ visible: true }).click();
    await expect(page.getByRole("dialog").getByRole("heading", { name: "Risposte" })).toBeVisible();
    await check(`${theme} / filters`);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Altro", exact: true }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /^Invia i link/ })
      .click();
    const queue = page.getByRole("dialog", { name: "Invia i link" });
    await expect(queue.getByText(/non hanno un link che funziona/)).toBeVisible();
    await check(`${theme} / queue step 1`);
    await queue.getByRole("button", { name: /^Continua con quelli pronti/ }).click();
    await expect(queue.getByRole("button", { name: "Copia messaggio" })).toBeVisible();
    await queue.getByRole("button", { name: "Modifica il messaggio" }).click();
    await check(`${theme} / queue step 2`);
    await page.keyboard.press("Escape");
  }
  expect(failures, failures.join("\n\n")).toEqual([]);
});

test("4 themes at night on /invitati, R-07 PR2: deadline row and date notice, deadline sheet, Segna presenza, manual answer (FEAT-2026-005)", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(600_000);
  const w = await seedWedding({
    templateTasks: false,
    names: { a: "Tito", b: "Jolanda" },
    scenarios: [{ kind: "fixed", date_from: romeDate(200) }],
  });
  const t = await seedCoupleTools(w);
  // "today" is a day of the e2e clock, pinned at midday: the 10-minute run cannot cross Rome midnight
  await setNow(page.context(), baseURL!, middayOf(t.today));
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.emulateMedia({ colorScheme: "dark" });
  const failures: string[] = [];
  const check = async (label: string) => {
    await page.waitForLoadState("networkidle");
    await animationsDone(page);
    const findings = await axeFindings(page);
    if (findings.length) failures.push(`${label}\n${describeFindings(findings)}`);
  };
  for (const theme of THEMES) {
    const saved = await serviceClient()
      .from("weddings")
      .update({ theme_id: theme })
      .eq("id", w.weddingId);
    expect(saved.error).toBeNull();
    await page.goto("/invitati");
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(page.getByTestId("date-notice").filter({ visible: true })).toBeVisible();
    await check(`${theme} / card, deadline row, date notice`);

    await page.getByRole("button", { name: "Altro", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Scadenza delle risposte" }).click();
    await check(`${theme} / deadline sheet`);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Altro", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Seleziona" }).click();
    // 3 people plus the 2 spouses; the action skips the spouses ("2 sposi saltati")
    await page.getByRole("button", { name: /^Seleziona tutti i 5/ }).click();
    await page.getByTestId("selection-bar").getByRole("button", { name: "Segna presenza" }).click();
    await page.getByRole("alertdialog").getByRole("radio", { name: "No" }).click();
    await expect(page.getByText("Segno No per 2 persone.")).toBeVisible();
    await check(`${theme} / Segna presenza`);
    await page.keyboard.press("Escape");
    await page.getByTestId("selection-bar").getByRole("button", { name: "Fine" }).click();

    await openPerson(page, "Anna Rossi");
    await page
      .getByRole("dialog")
      .getByRole("group", { name: "Presenza" })
      .locator("label")
      .filter({ hasText: /^No$/ })
      .click();
    await expect(page.getByText("Le preferenze di Anna Rossi verranno cancellate.")).toBeVisible();
    await check(`${theme} / guest sheet, manual answer, warning`);
    await page.keyboard.press("Escape");
  }
  expect(failures, failures.join("\n\n")).toEqual([]);
});

test("4 themes x light/dark on /scelte/location, FEAT-2026-006: Costi a confronto, the cards with the estimate and the notice, the cost sheet, Per quante persone?", async ({
  page,
}) => {
  test.setTimeout(600_000);
  const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  await setEstimateNumber(w, { source: "manual", adults: 80, children: 10, infants: 2 });
  const rosa = await addLocation(w, "Villa Rosa", {
    prices: { adult: 9500, child: 4500 },
    costItems: [
      { name: "Open bar", kind: "per_person", amountCents: 1000, childAmountCents: 500 },
      { name: "Affitto sala", kind: "one_off", amountCents: 200_000 },
      { name: "Fuochi", kind: "one_off", amountCents: 150_000, included: false },
      { name: "Torta", kind: "per_unit", amountCents: 4000, quantity: 30 }, // FEAT-2026-007
    ],
  });
  await addLocation(w, "Castello Alto", {
    prices: { adult: 12000 },
    costItems: [{ name: "Affitto castello", kind: "one_off", amountCents: 100_000 }],
  });
  await addLocation(w, "Casale Verde", {
    costItems: [{ name: "Open bar", kind: "per_person", amountCents: 1000 }],
  });
  await addLocation(w, "Fienile");
  await chooseLocationOption(w, rosa);
  const agreedItem = await bringLocation(w, rosa, "Villa Rosa", 1_000_000);
  // agreed on another estimate: the card shows the notice
  const priced = await serviceClient()
    .from("budget_items")
    .update({ status: "agreed", agreed_cents: 1_100_000 })
    .eq("id", agreedItem);
  expect(priced.error).toBeNull();
  await loginAs(page, w.wedding.founder, uniqueIp());
  const failures: string[] = [];
  const check = async (label: string) => {
    await page.waitForLoadState("networkidle");
    await animationsDone(page);
    const findings = await axeFindings(page);
    if (findings.length) failures.push(`${label}\n${describeFindings(findings)}`);
  };
  for (const theme of THEMES) {
    const saved = await serviceClient()
      .from("weddings")
      .update({ theme_id: theme })
      .eq("id", w.weddingId);
    expect(saved.error).toBeNull();
    for (const scheme of ["light", "dark"] as const) {
      const at = `${theme} / ${scheme}`;
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/scelte/location");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await costCompare(page);
      const rosaCard = page
        .locator("[data-testid^='option-']")
        .filter({ hasText: "Villa Rosa" })
        .filter({ visible: true })
        .first();
      await expect(rosaCard.getByTestId("agreed-changed")).toBeVisible();
      await rosaCard.getByText("Mostra il calcolo").click();
      await check(`${at} / Costi a confronto and the cards`);
      await rosaCard.getByRole("button", { name: "Modifica", exact: true }).click();
      await expect(page.getByRole("dialog").getByTestId("live-total")).toContainText(
        "Totale stimato",
      );
      await check(`${at} / the cost sheet`);
      await page
        .getByRole("dialog")
        .getByRole("button", { name: /^Cambia/ })
        .click();
      await expect(page.getByRole("dialog", { name: "Per quante persone?" })).toBeVisible();
      await check(`${at} / Per quante persone?`);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog", { name: "Per quante persone?" })).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
  }
  expect(failures, failures.join("\n\n")).toEqual([]);
});

test("4 themes x light/dark: a toast with an action is readable and clears the bottom bar (DES-02)", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false });
  await addGuest(w, { firstName: "Prova", lastName: "Esempio" }); // not empty: "Altro" menu path
  await loginAs(page, w.wedding.founder, uniqueIp());
  const failures: string[] = [];
  for (const theme of THEMES) {
    const saved = await serviceClient()
      .from("weddings")
      .update({ theme_id: theme })
      .eq("id", w.weddingId);
    expect(saved.error).toBeNull();
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/invitati");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.waitForLoadState("networkidle");
      // delete the person: the sheet closes and the toast with its "Annulla" button appears
      // (R-18: the import toast, the only one with a description, is gone)
      await openPerson(page, "Prova Esempio");
      await page.getByRole("dialog").getByRole("button", { name: "Elimina", exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      const toast = page.locator("li[data-sonner-toast]").first();
      await expect(toast.locator("button[data-action]")).toBeVisible();
      await animationsDone(page);
      const findings = await axeFindings(page, { include: "[data-sonner-toaster]" });
      if (findings.length) {
        failures.push(`${theme} / ${scheme}\n${describeFindings(findings)}`);
      }
      // under 768 px the toast sits above the bottom bar, not over it
      const viewport = page.viewportSize();
      if (viewport && viewport.width < 768) {
        const toastBox = await toast.boundingBox();
        const navBox = await page.getByRole("navigation", { name: "Principale" }).boundingBox();
        if (!toastBox || !navBox || toastBox.y + toastBox.height > navBox.y) {
          failures.push(`${theme} / ${scheme}: the toast covers the bottom bar`);
        }
      }
      await toast.locator("button[data-action]").click();
      await expect(page.locator("li[data-sonner-toast]")).toHaveCount(0);
    }
  }
  expect(failures, failures.join("\n\n")).toEqual([]);
});

test("the dark mode really changes the page for every theme (not a no-op)", async ({ page }) => {
  const w = await seedWedding();
  await loginAs(page, w.wedding.founder, uniqueIp());
  for (const theme of THEMES) {
    await serviceClient().from("weddings").update({ theme_id: theme }).eq("id", w.weddingId);
    const background: Record<string, string> = {};
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("data-mode", scheme);
      background[scheme] = await page.evaluate(
        () => getComputedStyle(document.documentElement).backgroundColor,
      );
    }
    expect(background["light"], theme).not.toBe(background["dark"]);
  }
});

test("the theme is in the server-rendered HTML, the cookie is the fallback, an unknown theme falls back to the default (AC49)", async ({
  page,
  request,
  baseURL,
  ip,
}) => {
  // a visitor with only the cookie (login page): the cookie wins when there is no wedding theme
  const response = await request.get("/accesso", {
    headers: { cookie: "r2y-theme=velluto", "x-forwarded-for": ip },
  });
  expect(await response.text()).toMatch(/<html[^>]*data-theme="velluto"/);
  // a removed name still in the cookie is shown as its closest theme (FEAT-2026-029 AC1)
  const retired = await request.get("/accesso", {
    headers: { cookie: "r2y-theme=sera", "x-forwarded-for": ip },
  });
  expect(await retired.text()).toMatch(/<html[^>]*data-theme="velluto"/);
  const unknown = await request.get("/accesso", {
    headers: { cookie: "r2y-theme=not-a-theme", "x-forwarded-for": ip },
  });
  expect(await unknown.text()).toMatch(/<html[^>]*data-theme="giardino"/);

  // a signed-in person: the wedding's theme, in the HTML the server sends (no flash of the default)
  const w = await seedWedding();
  await serviceClient().from("weddings").update({ theme_id: "velluto" }).eq("id", w.weddingId);
  await loginAs(page, w.wedding.founder, uniqueIp());
  const html = await page.request.get(new URL("/", baseURL!).toString());
  expect(await html.text()).toMatch(/<html[^>]*data-theme="velluto"/);
});

test("the theme gallery does not download every font up front (AC49, font budget)", async ({
  page,
}) => {
  const w = await seedWedding();
  const fonts = new Set<string>();
  page.on("request", (request) => {
    if (/\.woff2?(\?|$)/.test(request.url())) fonts.add(request.url());
  });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro/aspetto");
  await page.waitForLoadState("networkidle");
  const upFront = fonts.size;
  // choosing a theme loads that theme's fonts, and only then
  await page.getByRole("radio", { name: /Velluto/ }).click();
  await page.waitForLoadState("networkidle");
  test.info().annotations.push({
    type: "fonts",
    description: `font files before selecting a theme: ${upFront}; after: ${fonts.size}`,
  });
  // two families for the four themes (FEAT-2026-029): the gallery must stay well under this
  expect(upFront).toBeLessThan(20);
  expect(fonts.size).toBeGreaterThanOrEqual(upFront);
});

/**
 * FEAT-2026-009 / QA-13 (proportion): axe in the 4 themes x light/dark ONLY on the page with data
 * (a Regalo promised and received, the four states of a Quota, received gifts to thank and thanked);
 * the dialogs in two themes (one light, one dark); the empty states in one. Amounts never truncated.
 */
/** Mobile: open the "Ricevuti" tab. Desktop (lg): both columns are visible and there are no tabs. */
async function showReceived(page: Page): Promise<void> {
  const tab = page.getByRole("tab", { name: "Ricevuti" });
  if (await tab.isVisible()) await tab.click();
}

test.describe("Lista nozze (FEAT-2026-009, QA-13)", () => {
  const todayPinned = async (page: import("@playwright/test").Page, baseURL: string) => {
    await setNow(page.context(), baseURL, middayOf(romeDate(0)));
  };
  const setTheme = async (
    page: import("@playwright/test").Page,
    id: string,
    themeId: string,
    path = "/regali",
  ) => {
    const saved = await serviceClient().from("weddings").update({ theme_id: themeId }).eq("id", id);
    expect(saved.error).toBeNull();
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("data-theme", themeId);
    await page.waitForLoadState("networkidle");
    await animationsDone(page);
  };

  test("AC2: 4 themes x light/dark, the page with data (both tabs): axe finds nothing, no amount is cut", async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(600_000);
    const w = await seedWedding({ templateTasks: false });
    await seedGiftsRich(w);
    await todayPinned(page, baseURL!);
    await loginAs(page, w.wedding.founder, uniqueIp());
    const failures: string[] = [];
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const theme of THEMES) {
        await setTheme(page, w.weddingId, theme);
        const lista = await axeFindings(page);
        if (lista.length) failures.push(`${theme} / ${scheme} / Lista\n${describeFindings(lista)}`);
        await showReceived(page);
        const ricevuti = await axeFindings(page);
        if (ricevuti.length)
          failures.push(`${theme} / ${scheme} / Ricevuti\n${describeFindings(ricevuti)}`);
        // amounts are never cut: nothing of the main area scrolls sideways or clips its text
        const cut = await page.evaluate(() => {
          const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
          const cutEls = [...document.querySelectorAll("main *")].filter(
            (el) =>
              el.children.length === 0 &&
              el.getBoundingClientRect().width > 1 && // screen-reader-only text (sr-only) is 1 px wide on purpose
              el.scrollWidth > el.clientWidth + 1 &&
              getComputedStyle(el).overflow !== "visible",
          );
          const which = cutEls.map(
            (el) => `${el.tagName.toLowerCase()} "${(el.textContent ?? "").slice(0, 40)}"`,
          );
          return { over, clipped: cutEls.length, which };
        });
        if (cut.over > 0 || cut.clipped > 0)
          failures.push(`${theme} / ${scheme}: cut text ${JSON.stringify(cut)}`);
      }
    }
    expect(failures, failures.join("\n\n")).toEqual([]);
  });

  for (const [theme, scheme] of [
    ["giardino", "light"],
    ["velluto", "dark"],
  ] as const) {
    test(`AC3, AC6, AC8, AC10: the dialogs (item, received, promise, confirm, thank date) in ${theme} ${scheme}: axe finds nothing`, async ({
      page,
      baseURL,
    }) => {
      const w = await seedWedding({ templateTasks: false });
      await seedGiftsRich(w);
      await todayPinned(page, baseURL!);
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.emulateMedia({ colorScheme: scheme });
      await setTheme(page, w.weddingId, theme);
      const failures: string[] = [];
      const check = async (label: string) => {
        await animationsDone(page);
        const findings = await axeFindings(page);
        if (findings.length)
          failures.push(`${theme} / ${scheme} / ${label}\n${describeFindings(findings)}`);
      };
      const row = (name: string) => page.getByTestId("item-row").filter({ hasText: name });
      // item sheet, with an error shown
      await page.getByRole("button", { name: "Aggiungi un regalo" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Aggiungi", exact: true }).click();
      await check("item sheet with errors");
      await page.keyboard.press("Escape");
      // promise dialog
      await row("Lampada finta")
        .getByRole("button", { name: /^Altre azioni/ })
        .click();
      await row("Lampada finta").getByRole("button", { name: "Segna promesso" }).click();
      await check("promise dialog");
      await page.keyboard.press("Escape");
      // received sheet, with errors
      await row("Lampada finta")
        .getByRole("button", { name: /^Segna ricevuto/ })
        .click();
      await page.getByRole("dialog").getByRole("button", { name: "Salva" }).click();
      await check("received sheet with errors");
      await page.keyboard.press("Escape");
      // confirm delete of an item with a received gift
      await row("Servizio di piatti finto")
        .getByRole("button", { name: /^Altre azioni/ })
        .click();
      await row("Servizio di piatti finto").getByRole("button", { name: "Elimina" }).click();
      await check("confirm delete");
      await page.getByRole("alertdialog").getByRole("button", { name: "Annulla" }).click();
      // thank date dialog (a thanked gift: Cambia data)
      await showReceived(page);
      const thanked = page.locator("li[data-received-id]").filter({ hasText: "Cugini Finti" });
      await thanked.getByRole("button", { name: /^Altre azioni/ }).click();
      await thanked.getByRole("button", { name: "Cambia data" }).click();
      await check("thank date dialog");
      expect(failures, failures.join("\n\n")).toEqual([]);
    });
  }

  test("AC2: the empty states (nothing at all, no received gifts, filter with no result) in one theme: axe finds nothing", async ({
    page,
    baseURL,
  }) => {
    const empty = await seedWedding({ templateTasks: false });
    await todayPinned(page, baseURL!);
    await loginAs(page, empty.wedding.founder, uniqueIp());
    // reduced motion: axe must read the final colours, not a button halfway through its colour transition
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await setTheme(page, empty.weddingId, "giardino");
    const failures: string[] = [];
    const check = async (label: string) => {
      await page.mouse.move(0, 0); // and not a hover state left by the last click
      const findings = await axeFindings(page);
      if (findings.length) failures.push(`${label}\n${describeFindings(findings)}`);
    };
    await check("nothing at all, Lista");
    await showReceived(page);
    await check("nothing at all, Ricevuti");

    // items without received gifts, and received gifts all thanked (the filter finds nobody)
    const full = await seedWedding({ templateTasks: false });
    const item = await addGiftItem(full, { name: "Vaso finto" });
    await addGiftReceived(full, {
      itemId: item,
      giver: "Anna Esempio",
      receivedOn: romeDate(-2),
      thankedOn: romeDate(-1),
    });
    await page.context().clearCookies();
    await todayPinned(page, baseURL!);
    await loginAs(page, full.wedding.founder, uniqueIp());
    await setTheme(page, full.weddingId, "giardino");
    await showReceived(page);
    await page.getByRole("button", { name: /^Da ringraziare \(0\)/ }).click();
    await expect(
      page.getByRole("region", { name: "Ricevuti" }).getByText("Hai ringraziato tutti."),
    ).toBeVisible();
    await check("filter without results");
    expect(failures, failures.join("\n\n")).toEqual([]);
  });

  test("FEAT-2026-016 AC14: 4 themes x light/dark, /regali with the guests' choices (a Regalo reserved by a family, a Quota joined): axe finds nothing, no amount is cut", async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(600_000);
    const w = await seedWedding({ templateTasks: false });
    const gifts = await seedGiftsRich(w);
    await setGiftsVisible(w, true);
    const group = await addGuestGroup(w, "Famiglia Finta");
    await addGuest(w, { firstName: "Anna", lastName: "Finta", groupId: group });
    const link = await addRsvpLink(w, { groupId: group });
    expect(await giftChoose(link, gifts.lamp)).toBe("reserved");
    expect(await giftChoose(link, gifts.tripFund, "reserve", "fund")).toBe("joined");
    await todayPinned(page, baseURL!);
    await loginAs(page, w.wedding.founder, uniqueIp());
    const failures: string[] = [];
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const theme of THEMES) {
        await setTheme(page, w.weddingId, theme);
        const lista = await axeFindings(page);
        if (lista.length) failures.push(`${theme} / ${scheme} / Lista\n${describeFindings(lista)}`);
        await showReceived(page);
        const ricevuti = await axeFindings(page);
        if (ricevuti.length)
          failures.push(`${theme} / ${scheme} / Ricevuti\n${describeFindings(ricevuti)}`);
        const over = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        if (over > 0) failures.push(`${theme} / ${scheme}: the page scrolls sideways by ${over}px`);
      }
    }
    expect(failures, failures.join("\n\n")).toEqual([]);
  });

  test("FEAT-2026-016 AC14: 4 themes x light/dark, the guests' gift list (open, 'Già presi' open, status line, alert line): axe finds nothing", async ({
    page,
  }) => {
    test.setTimeout(900_000);
    const failures: string[] = [];
    const check = async (label: string) => {
      await page.waitForLoadState("networkidle");
      await animationsDone(page);
      const findings = await axeFindings(page);
      if (findings.length) failures.push(`${label}\n${describeFindings(findings)}`);
    };
    for (const theme of THEMES) {
      // one wedding and one link per theme: 3 actions on a link (the limiter allows 20 in 15 minutes)
      const w = await seedWedding({
        templateTasks: false,
        names: { a: "Tito", b: "Jolanda" },
        scenarios: [{ kind: "fixed", date_from: romeDate(200) }],
      });
      await serviceClient().from("weddings").update({ theme_id: theme }).eq("id", w.weddingId);
      await chooseDate(w);
      await chooseLocation(w, "Villa Aurora", "Tivoli");
      const group = await addGuestGroup(w, "Famiglia Rossi");
      await addGuest(w, { firstName: "Anna", lastName: "Rossi", groupId: group });
      const link = await addRsvpLink(w, { groupId: group });
      await setGiftsVisible(w, true);
      await addGiftItem(w, {
        name: "Frullatore finto",
        amountCents: 12_000,
        url: "https://www.negozio-finto.invalid/frullatore",
      });
      await addGiftItem(w, { name: "Vaso finto", promisedBy: "Zia Finta" });
      const tazze = await addGiftItem(w, { name: "Tazze finte" });
      await addGiftItem(w, { name: "Viaggio di nozze finto", kind: "fund", amountCents: 300_000 });

      await page.context().setExtraHTTPHeaders({ "x-forwarded-for": uniqueIp() });
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto(link.path);
      const section = page.getByTestId("gift-section");
      await expect(section).toHaveAttribute("data-hydrated", "true");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await check(`${theme} / light / list`);
      await section.locator("details > summary").click();
      await check(`${theme} / light / "Già presi" open`);
      await section.getByRole("button", { name: "Lo regalo io: Frullatore finto" }).click();
      await expect(page.getByTestId("gift-status")).toContainText("Fatto: lo regali tu.");
      await check(`${theme} / light / status line`);
      await page.emulateMedia({ colorScheme: "dark" });
      await check(`${theme} / dark / status line`);
      await deleteGiftItem(w, tazze);
      await section.getByRole("button", { name: "Lo regalo io: Tazze finte" }).click();
      await expect(page.getByTestId("gift-alert")).toContainText("Questa voce non c'è più.");
      await check(`${theme} / dark / alert line`);
      await page.goto(link.path);
      await expect(page.getByTestId("gift-section")).toHaveAttribute("data-hydrated", "true");
      await check(`${theme} / dark / list with my choice`);
    }
    expect(failures, failures.join("\n\n")).toEqual([]);
  });
});
