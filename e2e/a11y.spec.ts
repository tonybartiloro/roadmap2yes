/**
 * QA T17d: accessibility (plan row "Accessibilità", design §8, NFR). The manual part (VoiceOver,
 * real devices) is in reviews/qa-a11y-checklist.md.
 *
 * AC map
 *  - NFR  WCAG 2.2 AA through axe on every main screen, with `target-size` and `color-contrast`
 *         forced on; reflow at 320 px and at 200 % zoom (no horizontal scroll); keyboard: skip link,
 *         visible focus, dialogs trap and return focus; `prefers-reduced-motion` respected;
 *         labels on every field, one h1 per page, `lang="it"`
 *  - AC39 the service-down pages are accessible too (see degraded.spec.ts)
 */
import { costCompare } from "./support/compare";
import type { Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { openGroup, openPerson, summaryDetail } from "./support/guests";
import { setNow } from "./support/clock";
import { animationsDone, axeFindings, bestPracticeFindings, describeFindings } from "./support/axe";
import { expect, newFounder, serviceClient, test, uniqueIp } from "./support/fixtures";
import {
  addGiftItem,
  addGuest,
  addGuestGroup,
  addLocation,
  deleteGiftItem,
  setGiftsVisible,
  addOtherCost,
  addPlacedTable,
  addRsvpLink,
  coupleAnswer,
  addTask,
  blockRsvpIp,
  bringLocation,
  budgetCategoryId,
  seedOtherCosts,
  chooseDate,
  chooseLocation,
  chooseLocationOption,
  linkedBudgetItems,
  setEstimateNumber,
  deadlineVersionOf,
  middayOf,
  romeDate,
  seedGiftsRich,
  seedCoupleTools,
  seedGuests,
  seedQueueRecipients,
  seedRsvpTools,
  seedWedding,
  setDeadlineOf,
  submitRsvp,
} from "./support/seed";
import { addMoments, programme, sayYes, seedDay } from "./support/programma";

test.describe.configure({ timeout: 90_000 });

const noScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("the axe harness is not vacuous: a deliberate contrast and target-size violation is found", async ({
  page,
  ip,
}) => {
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await page.goto("/accesso");
  // cold start: let hydration, fonts and layout settle before injecting and measuring
  await expect(page.getByTestId("login-form")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    const bad = document.createElement("div");
    bad.innerHTML =
      '<p id="qa-low" style="color:#bbbbbb;background:#ffffff;font-size:16px">testo poco contrastato</p>' +
      '<div style="display:flex"><button id="qa-tiny" style="width:10px;height:10px;padding:0;margin:0">x</button>' +
      '<button id="qa-tiny2" style="width:10px;height:10px;padding:0;margin:0">y</button></div>';
    (document.querySelector("main") ?? document.body).appendChild(bad);
  });
  await expect(page.locator("#qa-low")).toBeVisible();
  await expect(page.locator("#qa-tiny2")).toBeVisible();
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
  const findings = await axeFindings(page);
  const ids = findings.map((f) => f.id);
  expect(ids).toContain("color-contrast");
  expect(ids).toContain("target-size");
});

test.describe("axe on the main screens (WCAG 2.2 AA)", () => {
  test("public screens: login", async ({ page, ip }) => {
    await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ip });
    await page.goto("/accesso");
    await page.getByText("Hai dimenticato il codice?").click();
    const findings = await axeFindings(page);
    expect(findings, describeFindings(findings)).toEqual([]);
  });

  test("onboarding steps 1 and 2", async ({ page }) => {
    const founder = await newFounder();
    await loginAs(page, founder, uniqueIp());
    await expect(page.getByTestId("onboarding-title")).toBeVisible();
    let findings = await axeFindings(page);
    expect(findings, `step 1\n${describeFindings(findings)}`).toEqual([]);
    await page.locator("#you-first-name").fill("Tito");
    await page.getByTestId("step-continue").click();
    await expect(page.getByTestId("onboarding-progress-text")).toHaveText("Passo 2 di 8");
    await expect(page.getByTestId("onboarding-title")).toContainText("partner");
    findings = await axeFindings(page);
    expect(findings, `step 2\n${describeFindings(findings)}`).toEqual([]);
  });

  test("the app screens of a populated wedding", async ({ page }) => {
    const w = await seedWedding({
      budgetCents: 2_000_000,
      scenarios: [
        { kind: "fixed", date_from: romeDate(400), label: "Primavera" },
        { kind: "fixed", date_from: romeDate(800), label: "Autunno" },
      ],
    });
    await addLocation(w, "Villa Rosa", {
      comune: "Siena",
      pros: ["Giardino"],
      cons: ["Lontana"],
      prices: { adult: 9500, child: 4500 },
      costItems: [{ name: "Affitto sala", kind: "one_off", amountCents: 200_000 }],
    });
    await addLocation(w, "Castello Alto", { comune: "Arezzo" });
    await addTask(w, { title: "Compito in ritardo", due: romeDate(-3) });
    await loginAs(page, w.wedding.founder, uniqueIp());
    const screens = [
      "/",
      "/percorso",
      "/scelte",
      "/scelte/date",
      "/scelte/location",
      "/budget",
      "/budget/fornitori",
      "/budget/pagamenti",
      "/altro",
      "/altro/account",
      "/altro/profili",
      "/altro/impostazioni",
      "/altro/invito",
      "/altro/aspetto",
      "/altro/promemoria",
      "/altro/info",
      "/guida",
      "/guida/budget",
      "/guida/temi-e-aspetto",
    ];
    const failures: string[] = [];
    for (const route of screens) {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      const findings = await axeFindings(page);
      if (findings.length) failures.push(`${route}\n${describeFindings(findings)}`);
      // best practices are not WCAG: reported as notes, never failing
      const notes = await bestPracticeFindings(page);
      if (notes.length) {
        test.info().annotations.push({
          type: "best-practice",
          description: `${route}: ${describeFindings(notes)}`,
        });
      }
      // structure: one h1, language, a label for every control
      expect(await page.locator("h1").count(), `${route}: exactly one h1`).toBe(1);
    }
    await expect(page.locator("html")).toHaveAttribute("lang", "it");
    expect(failures, failures.join("\n\n")).toEqual([]);
  });

  test("dialogs and sheets: task sheet, filters, preview banner", async ({ page }) => {
    const w = await seedWedding({
      scenarios: [
        { kind: "fixed", date_from: romeDate(400), label: "Primavera" },
        { kind: "fixed", date_from: romeDate(800), label: "Autunno" },
      ],
      templateTasks: false,
    });
    await addTask(w, { title: "Compito", due: romeDate(10) });
    await loginAs(page, w.wedding.founder, uniqueIp());
    await page.goto("/percorso");
    await page.getByTestId("filters-button").filter({ visible: true }).click();
    let findings = await axeFindings(page);
    expect(findings, `filters\n${describeFindings(findings)}`).toEqual([]);
    await page.keyboard.press("Escape");
    await page.getByTestId("task-row").first().getByTestId("task-title").click();
    findings = await axeFindings(page);
    expect(findings, `task sheet\n${describeFindings(findings)}`).toEqual([]);
  });
});

/**
 * FEAT-2026-014 (AC2, AC3, AC6): the logo on /accesso, on Info and under the logged header, light and
 * dark, in the default theme and in Velluto. The RSVP page (logo included) is covered by the block below.
 */
test.describe("axe with the brand logo (FEAT-2026-014)", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`[S1] ${scheme}: /accesso and Altro > Info`, async ({ page, ip, baseURL }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ip });
      const failures: string[] = [];
      const check = async (label: string) => {
        await page.waitForLoadState("networkidle");
        const findings = await axeFindings(page);
        if (findings.length) failures.push(`${scheme} / ${label}\n${describeFindings(findings)}`);
      };
      await page.goto("/accesso");
      await expect(page.getByRole("img", { name: "roadmap2yes" })).toHaveCount(1);
      await check("/accesso");
      await page.context().addCookies([{ name: "r2y-theme", value: "velluto", url: baseURL! }]);
      await page.goto("/accesso");
      await expect(page.locator("html")).toHaveAttribute("data-theme", "velluto");
      await check("/accesso velluto");
      await page.context().clearCookies();

      for (const theme of ["giardino", "velluto"]) {
        const w = await seedWedding();
        await serviceClient().from("weddings").update({ theme_id: theme }).eq("id", w.weddingId);
        await loginAs(page, w.wedding.founder, uniqueIp());
        await page.goto("/altro/info");
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expect(page.getByTestId("info-app-name")).toBeVisible();
        await check(`/altro/info ${theme}`);
        await page.context().clearCookies();
      }
      expect(failures, failures.join("\n\n")).toEqual([]);
    });

    test(`[S2] ${scheme}: a logged page under the header`, async ({ page, isMobile }) => {
      await page.emulateMedia({ colorScheme: scheme });
      const w = await seedWedding();
      await serviceClient().from("weddings").update({ theme_id: "velluto" }).eq("id", w.weddingId);
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.goto("/budget");
      await page.waitForLoadState("networkidle");
      // FEAT-2026-029: the logo row is above the title on a phone, at the top of the menu from 768 px
      await expect(page.getByRole("banner").filter({ visible: true })).toHaveCount(
        isMobile ? 1 : 0,
      );
      await expect(page.getByRole("link", { name: "roadmap2yes, home" })).toHaveCount(1);
      const findings = await axeFindings(page);
      expect(findings, describeFindings(findings)).toEqual([]);
    });
  }
});

/**
 * FEAT-2026-004 T11, public RSVP page (AC2, AC6, AC10): form, summary, thanks, neutral and 429, each
 * in light and dark; the form and the summary also in the default theme and in a second one
 * ("velluto", the darkest of the catalogue). `themes.spec.ts` does not reach this page, so the
 * 12-theme matrix is not repeated here: it would only repeat the app tokens it already checks.
 */
test.describe("axe on the public RSVP page (WCAG 2.2 AA)", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`${scheme}: form, summary, thanks, the gift list (default theme and Velluto), neutral 404 and 429`, async ({
      page,
      baseURL,
    }) => {
      test.setTimeout(180_000); // two themes with the list's states (FEAT-2026-016)
      await page.emulateMedia({ colorScheme: scheme });
      // a dead link counts against the address (shared by all local requests without this header)
      await page.context().setExtraHTTPHeaders({ "x-forwarded-for": uniqueIp() });
      const failures: string[] = [];
      const check = async (label: string) => {
        await page.waitForLoadState("networkidle");
        await animationsDone(page);
        const findings = await axeFindings(page);
        if (findings.length) failures.push(`${scheme} / ${label}\n${describeFindings(findings)}`);
      };
      const hydrated = () => expect(page.getByText("Solo se vieni")).toHaveCount(0);

      for (const theme of ["giardino", "velluto"]) {
        const w = await seedWedding({
          templateTasks: false,
          names: { a: "Tito", b: "Jolanda" },
          scenarios: [{ kind: "fixed", date_from: romeDate(200) }],
        });
        await serviceClient().from("weddings").update({ theme_id: theme }).eq("id", w.weddingId);
        await chooseDate(w);
        await chooseLocation(w, "Villa Aurora", "Tivoli");
        const group = await addGuestGroup(w, "Famiglia Rossi");
        const anna = await addGuest(w, { firstName: "Anna", lastName: "Rossi", groupId: group });
        await addGuest(w, { firstName: "Luca", lastName: "Rossi", groupId: group });
        await addGuest(w, {
          firstName: "Marta",
          lastName: "Rossi",
          category: "child",
          groupId: group,
        });
        const link = await addRsvpLink(w, { groupId: group });
        // FEAT-2026-016 T8b (AC14): the guests' gift list is part of every state of this page: a Regalo
        // with price and shop link, a taken one (folded), a Quota
        await setGiftsVisible(w, true);
        await addGiftItem(w, {
          name: "Frullatore finto",
          amountCents: 12_000,
          url: "https://www.negozio-finto.invalid/frullatore",
        });
        await addGiftItem(w, { name: "Vaso finto", promisedBy: "Zia Finta" });
        const quota = await addGiftItem(w, {
          name: "Viaggio di nozze finto",
          kind: "fund",
          amountCents: 300_000,
        });

        await page.goto(link.path);
        await hydrated();
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await check(`${theme} / form`);
        // the error line and the preferences that appear after "Sì"
        await page.getByRole("button", { name: /^Invia (le risposte|la risposta)$/ }).click();
        await expect(page.getByTestId("rsvp-error")).toBeVisible();
        await page.getByRole("button", { name: "Vengono tutti" }).click();
        await check(`${theme} / form with errors and preferences`);

        await page.getByRole("button", { name: /^Invia (le risposte|la risposta)$/ }).click();
        await expect(
          page.getByRole("heading", { name: "Grazie! Abbiamo ricevuto le risposte" }),
        ).toBeVisible();
        await check(`${theme} / thanks`);
        // the summary of a page that is opened again, with "Modifica" open
        await submitRsvp(link, [{ id: anna, status: "no" }]);
        await page.goto(link.path);
        await hydrated();
        await check(`${theme} / summary`);
        await page.getByText("Modifica", { exact: true }).click();
        await check(`${theme} / summary with Modifica open`);

        // the list: folded "Già presi" opened, the status line after a choice, then the alert line
        const gifts = page.getByTestId("gift-section");
        await expect(gifts).toHaveAttribute("data-hydrated", "true");
        await gifts.locator("details > summary").click();
        await check(`${theme} / lista, "Già presi" open`);
        await gifts.getByRole("button", { name: "Lo regalo io: Frullatore finto" }).click();
        await expect(page.getByTestId("gift-status")).toContainText("Fatto: lo regali tu.");
        await check(`${theme} / lista, status line and a chosen Regalo`);
        await gifts
          .getByRole("button", { name: "Partecipo alla quota: Viaggio di nozze finto" })
          .click();
        await expect(page.getByTestId("gift-status")).toContainText("Fatto: partecipi.");
        await check(`${theme} / lista, a joined Quota`);
        await deleteGiftItem(w, quota);
        await gifts
          .getByRole("button", { name: "Non partecipo più: Viaggio di nozze finto" })
          .click();
        await expect(page.getByTestId("gift-alert")).toContainText("Questa voce non c'è più.");
        await check(`${theme} / lista, alert line`);
      }

      // pages the proxy writes itself (script-free, default theme, no wedding data)
      const dead = await page.goto(`/rsvp/${"a".repeat(43)}`); // well formed, unknown
      expect(dead?.status()).toBe(404);
      await check("neutral 404");
      const ip = uniqueIp();
      await blockRsvpIp(baseURL!, ip);
      await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ip });
      const blocked = await page.goto(`/rsvp/${"b".repeat(43)}`);
      expect(blocked?.status()).toBe(429);
      await check("429");
      expect(failures, failures.join("\n\n")).toEqual([]);
    });
  }
});

/**
 * FEAT-2026-005 T6 (AC1-AC3, AC8, AC13): the new parts of Invitati with RSVP answers in two themes,
 * light and dark: the Presenze card with a toggle on, the dietary summary open (nested names and
 * notes), the "Risposte" filters, and the queue (step 1 and step 2). The 12-theme matrix is in
 * `themes.spec.ts`.
 */
test.describe("axe on the couple's RSVP tools in Invitati (WCAG 2.2 AA)", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`${scheme}: Presenze, Riepilogo alimentare, filters, queue (default theme and Velluto)`, async ({
      page,
    }) => {
      const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
      const d = await seedRsvpTools(w);
      await seedQueueRecipients(w, { missing: true });
      await loginAs(page, w.wedding.founder, uniqueIp());
      // the queue shows the invitation: axe reads its still card, and a machine with no GPU is not kept busy drawing it
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      const failures: string[] = [];
      const check = async (label: string) => {
        await page.waitForLoadState("networkidle");
        await animationsDone(page);
        const findings = await axeFindings(page);
        if (findings.length) failures.push(`${scheme} / ${label}\n${describeFindings(findings)}`);
      };
      for (const theme of ["giardino", "velluto"]) {
        await serviceClient().from("weddings").update({ theme_id: theme }).eq("id", w.weddingId);
        await page.goto("/invitati");
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        // By role: while the page streams in, React still holds a hidden copy of the server HTML
        // (`<div hidden id="S:n">`), which a test id also matches but the accessibility tree does not.
        await expect(page.getByRole("region", { name: "Presenze" })).toBeVisible();
        await check(`${theme} / card`);

        await page.getByRole("button", { name: `${d.counts.yes} sì, mostra solo loro` }).click();
        await summaryDetail(page);
        await page
          .getByRole("button", { name: "Riepilogo alimentare" })
          .filter({ visible: true })
          .click();
        const panel = page.getByTestId("diet-summary").filter({ visible: true });
        await panel.getByRole("button", { name: "Vegano · 1" }).click();
        await check(`${theme} / Sì on, summary open`);
        if (page.viewportSize()!.width < 768) await page.keyboard.press("Escape"); // "Dettagli"
        await page.getByRole("button", { name: "Rimuovi filtro Presenza: Sì" }).click();

        await page.getByTestId("filters-button").filter({ visible: true }).click();
        await expect(
          page.getByRole("dialog").getByRole("heading", { name: "Risposte" }),
        ).toBeVisible();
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
        await check(`${theme} / queue step 2`);
        await page.keyboard.press("Escape");
      }
      expect(failures, failures.join("\n\n")).toEqual([]);
    });
  }
});

/**
 * FEAT-2026-005 T17 (PR2): the couple's write screens in two themes, light and dark: the card with its
 * deadline row and the date notice, the deadline sheet, "Segna presenza", the guest sheet with the
 * manual answer (also with the "preferenze verranno cancellate" line), and the closed public page.
 */
test.describe("axe on the couple's PR2 screens (WCAG 2.2 AA)", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`${scheme}: card + notice, deadline sheet, Segna presenza, guest sheet, closed guest page (default theme and Velluto)`, async ({
      page,
      baseURL,
    }) => {
      const w = await seedWedding({
        templateTasks: false,
        names: { a: "Tito", b: "Jolanda" },
        scenarios: [{ kind: "fixed", date_from: romeDate(200) }],
      });
      const t = await seedCoupleTools(w);
      // "today" is a day of the e2e clock, pinned at midday: the run cannot cross Rome midnight
      await setNow(page.context(), baseURL!, middayOf(t.today));
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.emulateMedia({ colorScheme: scheme });
      const failures: string[] = [];
      const check = async (label: string) => {
        await page.waitForLoadState("networkidle");
        await animationsDone(page);
        const findings = await axeFindings(page);
        if (findings.length) failures.push(`${scheme} / ${label}\n${describeFindings(findings)}`);
      };
      for (const theme of ["giardino", "velluto"]) {
        await serviceClient().from("weddings").update({ theme_id: theme }).eq("id", w.weddingId);
        await page.goto("/invitati");
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expect(page.getByTestId("presence-card").filter({ visible: true })).toBeVisible();
        await expect(page.getByTestId("date-notice").filter({ visible: true })).toBeVisible();
        await check(`${theme} / card, deadline row, date notice`);

        await page.getByRole("button", { name: "Altro", exact: true }).click();
        await page
          .getByRole("dialog")
          .getByRole("button", { name: "Scadenza delle risposte" })
          .click();
        await expect(page.getByText("Le risposte si chiudono stasera alle 23:59.")).toBeVisible();
        await check(`${theme} / deadline sheet`);
        await page.keyboard.press("Escape");

        await page.getByRole("button", { name: "Altro", exact: true }).click();
        await page.getByRole("dialog").getByRole("button", { name: "Seleziona" }).click();
        // 3 people plus the 2 spouses; the action skips the spouses ("2 sposi saltati")
        await page.getByRole("button", { name: /^Seleziona tutti i 5/ }).click();
        await expect(page.getByTestId("selection-bar")).toContainText("5 selezionati");
        await check(`${theme} / selection bar with 4 buttons`);
        await page
          .getByTestId("selection-bar")
          .getByRole("button", { name: "Segna presenza" })
          .click();
        await page.getByRole("alertdialog").getByRole("radio", { name: "No" }).click();
        await expect(page.getByText("Segno No per 2 persone.")).toBeVisible();
        await check(`${theme} / Segna presenza`);
        await page.keyboard.press("Escape");
        await page.getByTestId("selection-bar").getByRole("button", { name: "Fine" }).click();

        await openPerson(page, "Anna Rossi");
        await expect(
          page.getByRole("dialog").getByRole("group", { name: "Presenza" }),
        ).toBeVisible();
        await check(`${theme} / guest sheet, manual answer`);
        await page
          .getByRole("dialog")
          .getByRole("group", { name: "Presenza" })
          .locator("label")
          .filter({ hasText: /^No$/ })
          .click();
        await expect(
          page.getByText("Le preferenze di Anna Rossi verranno cancellate."),
        ).toBeVisible();
        await check(`${theme} / guest sheet, preferences warning`);
        await page.keyboard.press("Escape");
      }

      // the closed public page: read-only view, light and dark, default theme and Velluto
      await setDeadlineOf(w, romeDate(-1, new Date(middayOf(t.today))), await deadlineVersionOf(w));
      for (const theme of ["giardino", "velluto"]) {
        await serviceClient().from("weddings").update({ theme_id: theme }).eq("id", w.weddingId);
        await page.context().setExtraHTTPHeaders({ "x-forwarded-for": uniqueIp() });
        await page.goto(t.link.path);
        await expect(
          page.getByTestId("rsvp-closed-banner").filter({ visible: true }),
        ).toBeVisible();
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await check(`${theme} / closed guest page`);
      }
      expect(failures, failures.join("\n\n")).toEqual([]);
    });
  }
});

/**
 * FEAT-2026-006 T11 (QA-11): the new surfaces of the location costs, light and dark, in the default
 * theme and in Velluto: the sheet with costs (also with errors and the calculation open), the card
 * with its estimate and the Budget link, "Costi a confronto", "Confronta 2", "Per quante persone?",
 * "Porta in Soldi", "Aggiorna il concordato", the agreed-price notice in the Budget. The 12-theme
 * matrix is in `themes.spec.ts`.
 */
test.describe("axe on the location costs (WCAG 2.2 AA)", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`${scheme}: sheet, card, comparison, dialogs, Budget notice (default theme and Velluto)`, async ({
      page,
    }) => {
      const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
      await setEstimateNumber(w, { source: "manual", adults: 80, children: 10, infants: 2 });
      const rosa = await addLocation(w, "Villa Rosa", {
        comune: "Siena",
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
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.emulateMedia({ colorScheme: scheme });
      const failures: string[] = [];
      const check = async (label: string) => {
        await page.waitForLoadState("networkidle");
        await animationsDone(page);
        const findings = await axeFindings(page);
        if (findings.length) failures.push(`${scheme} / ${label}\n${describeFindings(findings)}`);
      };
      const rosaCard = () =>
        page
          .locator("[data-testid^='option-']")
          .filter({ hasText: "Villa Rosa" })
          .filter({ visible: true })
          .first();

      for (const theme of ["giardino", "velluto"]) {
        await serviceClient().from("weddings").update({ theme_id: theme }).eq("id", w.weddingId);
        await page.goto("/scelte/location");
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await costCompare(page);
        await check(`${theme} / list: Costi a confronto and the cards`);
        await rosaCard().getByText("Mostra il calcolo").click();
        await check(`${theme} / card with the calculation open`);

        await page.getByRole("checkbox", { name: "Confronta «Villa Rosa»" }).click();
        await page.getByRole("checkbox", { name: "Confronta «Castello Alto»" }).click();
        await page.getByRole("button", { name: "Confronta 2" }).click();
        await expect(page.getByTestId("compare")).toBeVisible();
        await check(`${theme} / Confronta 2`);
        await page.getByRole("button", { name: "Chiudi il confronto" }).click();

        await rosaCard().getByRole("button", { name: "Modifica", exact: true }).click();
        const sheet = page.getByRole("dialog");
        await expect(sheet.getByTestId("live-total")).toContainText("Totale stimato");
        await check(`${theme} / the sheet with costs`);
        await sheet.getByRole("button", { name: "Aggiungi un costo" }).click(); // an empty row, then its errors
        await sheet.getByRole("button", { name: "Salva", exact: true }).click();
        await expect(sheet.getByText("Scrivi il nome del costo")).toBeVisible();
        await check(`${theme} / the sheet with row errors`);
        await sheet.getByRole("button", { name: /^Cambia/ }).click();
        await expect(page.getByRole("dialog", { name: "Per quante persone?" })).toBeVisible();
        await check(`${theme} / Per quante persone?`);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog", { name: "Per quante persone?" })).toHaveCount(0);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
      }

      // the Budget side needs the chosen location
      await chooseLocationOption(w, rosa);
      for (const theme of ["giardino", "velluto"]) {
        await serviceClient().from("weddings").update({ theme_id: theme }).eq("id", w.weddingId);
        await page.goto("/scelte/location");
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await rosaCard().getByRole("button", { name: "Porta in Soldi" }).click();
        await expect(page.getByRole("dialog", { name: "Porta in Soldi" })).toBeVisible();
        await check(`${theme} / Porta in Soldi`);
        await page.keyboard.press("Escape");
        // agreed on another estimate: the notice on the card, its dialog, and in the Budget
        const itemId = await bringLocation(w, rosa, "Villa Rosa", 1_000_000);
        const priced = await serviceClient()
          .from("budget_items")
          .update({ status: "agreed", agreed_cents: 1_100_000 })
          .eq("id", itemId);
        expect(priced.error).toBeNull();
        await page.reload();
        await expect(rosaCard().getByTestId("agreed-changed")).toBeVisible();
        await check(`${theme} / card with the agreed-price notice and the Budget link`);
        await rosaCard().getByRole("button", { name: "Aggiorna il concordato" }).click();
        await expect(page.getByRole("dialog", { name: "Aggiorna il concordato" })).toBeVisible();
        await check(`${theme} / Aggiorna il concordato`);
        await page.keyboard.press("Escape");
        await page.goto(`/budget/${(await linkedBudgetItems(w, rosa))[0]!.category_id}`);
        await expect(page.getByTestId("agreed-changed").filter({ visible: true })).toBeVisible();
        await check(`${theme} / Budget category with the notice`);
        // the next round starts without the item
        const removed = await w.wedding.founderClient
          .from("budget_items")
          .update({ deleted_at: new Date().toISOString() })
          .eq("id", itemId);
        expect(removed.error).toBeNull();
      }
      expect(failures, failures.join("\n\n")).toEqual([]);
    });
  }
});

/** FEAT-2026-017 T6 (AC12): axe once, default theme, on a sheet with a lit cost (the 12 themes run in F4 only if a colour is new). */
test.describe("axe on a lit alsoParty cost (FEAT-2026-017, AC12)", () => {
  test("the sheet with the switch on, the line with the party part and the card", async ({
    page,
  }) => {
    const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
    const guests = await seedGuests(w, 12);
    const party = await w.wedding.founderClient.rpc("guests_bulk", {
      p_ids: guests.ids.slice(0, 4),
      p_op: "party_on",
    } as never);
    expect(party.error).toBeNull();
    await setEstimateNumber(w, { source: "guest_list" });
    const id = await addLocation(w, "Villa Rosa", {
      prices: { adult: 9000, child: 5000 },
      costItems: [
        { name: "Confettata", kind: "per_person", amountCents: 1000, childAmountCents: 500 },
        { name: "Open bar", kind: "per_person", amountCents: 800 },
      ],
    });
    const priced = await w.wedding.founderClient
      .from("decision_options")
      .update({ party_price_adult_cents: 4000 })
      .eq("id", id);
    expect(priced.error).toBeNull();
    await loginAs(page, w.wedding.founder, uniqueIp());
    await page.goto("/scelte/location");
    const rosa = page
      .locator("[data-testid^='option-']")
      .filter({ hasText: "Villa Rosa" })
      .filter({ visible: true })
      .first();
    await rosa.getByRole("button", { name: "Modifica", exact: true }).click();
    const sheet = page.getByRole("dialog");
    await sheet
      .getByRole("switch", { name: "Conta anche chi viene solo al party: Confettata" })
      .click();
    await expect(
      sheet.getByRole("switch", { name: "Conta anche chi viene solo al party: Confettata" }),
    ).toBeChecked();
    const failures: string[] = [];
    const check = async (label: string) => {
      await page.waitForLoadState("networkidle");
      await animationsDone(page);
      const findings = await axeFindings(page);
      if (findings.length) failures.push(`${label}\n${describeFindings(findings)}`);
    };
    await check("the sheet with one switch on and one off");
    await sheet.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await rosa.getByText("Mostra il calcolo").click();
    await expect(rosa).toContainText("solo al party:");
    await check("the card with the calculation and the party part");
    expect(failures, failures.join("\n\n")).toEqual([]);
  });
});

test.describe("reflow, zoom, keyboard, motion", () => {
  test("320 px and 200 % zoom: nothing scrolls sideways on the main screens", async ({ page }) => {
    const w = await seedWedding({
      budgetCents: 2_000_000,
      scenarios: [{ kind: "fixed", date_from: romeDate(400) }],
    });
    await loginAs(page, w.wedding.founder, uniqueIp());
    const failures: string[] = [];
    // 320 px wide; 200 % zoom of a 1280 px screen is a 640 px layout
    for (const width of [320, 640]) {
      await page.setViewportSize({ width, height: 800 });
      for (const route of [
        "/",
        "/percorso",
        "/scelte",
        "/budget",
        "/altro",
        "/altro/account",
        "/altro/profili",
        "/guida",
        "/guida/budget",
        "/guida/temi-e-aspetto",
      ]) {
        await page.goto(route);
        const overflow = await noScroll(page);
        if (overflow > 0) failures.push(`${route} @${width}px: ${overflow}px of sideways scroll`);
      }
    }
    expect(failures, failures.join("\n")).toEqual([]);
  });

  test("keyboard: the skip link works and every focus is visible; a sheet traps focus and gives it back", async ({
    page,
    isMobile,
  }) => {
    test.skip(Boolean(isMobile), "keyboard order is exercised on the desktop project");
    const w = await seedWedding({ templateTasks: false });
    await addTask(w, { title: "Compito da tastiera", due: romeDate(10) });
    await loginAs(page, w.wedding.founder, uniqueIp());
    await page.goto("/percorso");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Vai al contenuto" });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#contenuto$/);

    // walk the first controls: each focused element shows an outline or ring
    const unfocused: string[] = [];
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press("Tab");
      const visible = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return true;
        const style = getComputedStyle(el);
        return (
          (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) ||
          style.boxShadow !== "none" ||
          el.matches(":focus-visible")
        );
      });
      if (!visible)
        unfocused.push(
          await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80) ?? ""),
        );
    }
    expect(unfocused, unfocused.join("\n")).toEqual([]);

    // a sheet: open with the keyboard, focus goes inside, Escape closes, focus returns to the opener
    const opener = page.getByTestId("task-row").first().getByTestId("task-title");
    // (focus can be lost once while React hydrates: retry until it sticks)
    await expect(async () => {
      await opener.focus();
      await expect(opener).toBeFocused();
    }).toPass({ timeout: 10_000 });
    await page.keyboard.press("Enter");
    // FEAT-2026-032: from 1024 px a row shows the task in the column and keeps the focus; the sheet
    // there is the form, opened from "Modifica"
    let back = opener;
    if (page.viewportSize()!.width >= 1024) {
      await expect(opener).toHaveAttribute("aria-current", "true");
      await expect(opener).toBeFocused();
      back = page.getByTestId("task-panel").getByTestId("task-edit");
      await back.press("Enter");
    }
    const sheet = page.getByTestId("task-sheet");
    await expect(sheet).toBeVisible();
    expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    // [QA-6 DEFECT] after Escape the focus is lost (document.body) instead of returning to the task
    // that opened the sheet (WCAG 2.4.3, dialog pattern). Kept failing until fixed.
    await expect(back).toBeFocused();
  });

  test("prefers-reduced-motion: no transition is left on the progress and the sheets", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const founder = await newFounder();
    await loginAs(page, founder, uniqueIp());
    const bar = page.getByTestId("onboarding-progress").locator("> div").first();
    const transition = await bar.evaluate((el) => {
      const style = getComputedStyle(el);
      return { property: style.transitionProperty, duration: style.transitionDuration };
    });
    // reduced motion: either no property transitions or every duration is 0
    expect(
      transition.property === "none" ||
        transition.duration.split(",").every((d) => parseFloat(d) === 0),
      JSON.stringify(transition),
    ).toBe(true);
    const animations = await page.evaluate(
      () => document.getAnimations().filter((a) => a.playState === "running").length,
    );
    expect(animations).toBe(0);
  });

  test("every form field of the main forms has an accessible name", async ({ page, ip }) => {
    await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ip });
    await page.goto("/accesso");
    for (const field of await page
      .locator("input:visible, select:visible, textarea:visible")
      .all()) {
      const name = await field.evaluate((el) => {
        const input = el as HTMLInputElement;
        return (
          input.getAttribute("aria-label") ||
          (input.labels && input.labels[0]?.textContent) ||
          input.getAttribute("aria-labelledby") ||
          ""
        );
      });
      expect(name?.trim(), "a visible field without a label").not.toBe("");
    }
  });
});

/**
 * FEAT-2026-009 (Lista nozze): the page with data and the forms. AC map: AC2 (page, reflow, tabs),
 * AC3/AC6 (errors per field with aria, focus on the first, labels), AC4/AC5 (state as text, the bar
 * with text and `aria-valuetext`), AC10 (the confirmation starts on the safe button), QA-13.
 */
test.describe("Lista nozze: accessibility (FEAT-2026-009)", () => {
  const regali = async (page: Page, baseURL: string) => {
    const w = await seedWedding({ templateTasks: false });
    const gifts = await seedGiftsRich(w);
    await setNow(page.context(), baseURL, middayOf(romeDate(0)));
    await loginAs(page, w.wedding.founder, uniqueIp());
    await page.goto("/regali");
    await expect(page.getByRole("heading", { level: 1, name: "Lista nozze" })).toBeVisible();
    return { w, gifts };
  };

  test("AC2: axe on the page with data, one h1, no sideways scroll at 320 px, state never by color alone", async ({
    page,
    baseURL,
  }) => {
    await regali(page, baseURL!);
    const findings = await axeFindings(page);
    expect(findings, describeFindings(findings)).toEqual([]);
    await expect(page.locator("h1")).toHaveCount(1);
    await page.setViewportSize({ width: 320, height: 700 });
    expect(await noScroll(page), "320 px").toBeLessThanOrEqual(0);
    // every Regalo row says its state in words, every Quota says its amount in words
    for (const row of await page.getByTestId("item-row").all()) {
      const text = await row.innerText();
      expect(text, text).toMatch(
        /Da regalare|Promesso|Ricevuto da|raccolt|Nessun contributo|Obiettivo raggiunto/,
      );
    }
    const bars = page.getByRole("progressbar");
    expect(await bars.count()).toBeGreaterThan(0);
    for (const bar of await bars.all()) {
      await expect(bar).toHaveAttribute("aria-valuetext", /\d+ per cento/);
      await expect(bar).toHaveAccessibleName("Raccolto rispetto all'obiettivo");
    }
    await expect(
      page.getByTestId("item-row").filter({ hasText: "Viaggio di nozze finto" }),
    ).toContainText("40%");
  });

  test("AC3, AC6: errors are tied to their field (aria-invalid, described), the focus goes to the first one, every field has a name", async ({
    page,
    baseURL,
  }) => {
    await regali(page, baseURL!);
    await page.getByRole("button", { name: "Aggiungi un regalo" }).click();
    const form = page.getByRole("dialog");
    await form.getByRole("radio", { name: "Regalo" }).click();
    await form.getByRole("button", { name: "Aggiungi", exact: true }).click();
    const name = form.getByLabel("Nome", { exact: true });
    await expect(name).toHaveAttribute("aria-invalid", "true");
    await expect(name).toHaveAccessibleDescription("Scrivi il nome del regalo.");
    await expect(name).toBeFocused();
    // (Radix keeps an aria-hidden twin input behind each radio: not a field for a person)
    const fields = form.locator(
      'input:visible:not([aria-hidden="true"]), select:visible, textarea:visible',
    );
    for (const field of await fields.all()) {
      const label = await field.evaluate((el) => {
        const input = el as HTMLInputElement;
        return input.getAttribute("aria-label") || input.labels?.[0]?.textContent || "";
      });
      expect(label.trim(), "a visible field without a label").not.toBe("");
    }
    // Escape closes the sheet and the focus comes back to the command that opened it
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Aggiungi un regalo" })).toBeFocused();

    // the received form: the error summary is announced, the first invalid field takes the focus
    await page
      .getByTestId("item-row")
      .filter({ hasText: "Lampada finta" })
      .getByRole("button", { name: /^Segna ricevuto/ })
      .click();
    const got = page.getByRole("dialog");
    await got.getByRole("button", { name: "Salva" }).click();
    await expect(got.getByRole("alert")).toContainText("Controlla i campi segnati");
    await expect(got.getByLabel("Da chi *")).toHaveAttribute("aria-invalid", "true");
    await expect(got.getByLabel("Da chi *")).toBeFocused();
  });

  test("AC10: the confirmation of a delete starts on the safe 'Annulla' and Escape keeps the item", async ({
    page,
    baseURL,
  }) => {
    await regali(page, baseURL!);
    const row = page.getByTestId("item-row").filter({ hasText: "Servizio di piatti finto" });
    await row.getByRole("button", { name: /^Altre azioni/ }).click();
    await row.getByRole("button", { name: "Elimina" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm.getByRole("button", { name: "Annulla" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(row).toBeVisible();
  });

  test("AC2: below 1024 px the sections are a tablist moved with the arrow keys", async ({
    page,
    baseURL,
  }) => {
    await regali(page, baseURL!);
    test.skip((page.viewportSize()?.width ?? 0) >= 1024, "two columns, no tabs");
    const lista = page.getByRole("tab", { name: "Lista" });
    await expect(lista).toHaveAttribute("aria-selected", "true");
    await lista.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: "Ricevuti" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("tabpanel")).toBeVisible();
  });
});

/**
 * FEAT-2026-012 T15 (QA-9): axe on the NEW surfaces of "Invitati solo al party" only, one theme (the default),
 * 320 px, mobile project. The 12 themes run once in F4. Surfaces: the list with the sign and the summary, the
 * person sheet and its segments, "Nuovo gruppo" with the switches, the bulk "Viene a" sheet, the filters, Presenze,
 * the Sala table sheet with its candidates, and the public card of a party person.
 */
test.describe("axe on the party-only surfaces (FEAT-2026-012, 320 px)", () => {
  test("list, sheets, filters, Presenze, Sala and the public card have no WCAG 2.2 AA findings", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "one pass at 320 px on the mobile project");
    const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
    const rosa = await addPlacedTable(w, "Rosa", { capacity: 6, x: 4, y: 4 });
    const group = await addGuestGroup(w, "Famiglia Verdi");
    const anna = await addGuest(w, { firstName: "Anna", lastName: "Rossi", tableId: rosa });
    const bruno = await addGuest(w, { firstName: "Bruno", lastName: "Verdi", groupId: group });
    const carla = await addGuest(w, { firstName: "Carla", lastName: "Verdi", groupId: group });
    await serviceClient().from("guests").update({ party_only: true }).in("id", [bruno, carla]);
    await coupleAnswer(w, anna, "yes");
    await coupleAnswer(w, bruno, "yes");
    const link = await addRsvpLink(w, { groupId: group }, { shared: true });
    await page.context().setExtraHTTPHeaders({ "x-forwarded-for": uniqueIp() });
    const settled = async () => {
      await animationsDone(page);
      const found = await axeFindings(page);
      expect(found, describeFindings(found)).toEqual([]);
    };
    const dialog = page.getByRole("dialog");

    await loginAs(page, w.wedding.founder, uniqueIp());
    await page.setViewportSize({ width: 320, height: 760 });
    await page.goto("/invitati");
    await openGroup(page, "Famiglia Verdi"); // a phone starts with the groups closed
    await expect(page.getByTestId("party-badge").first()).toBeVisible();
    await settled(); // list, rows with the sign, summary "di cui 2 solo al party", Presenze with "Posti a tavola"
    const detail = await summaryDetail(page);
    await expect(detail.getByTestId("presence-party").filter({ visible: true })).toBeVisible();
    await settled(); // the detail of the summary ("Dettagli" on a phone)
    if (page.viewportSize()!.width < 768) await page.keyboard.press("Escape");
    expect(await noScroll(page), "320 px").toBeLessThanOrEqual(0);

    await openPerson(page, "Anna Rossi");
    await dialog
      .getByRole("group", { name: "Viene a" })
      .getByText("Solo al party", { exact: true })
      .click();
    await settled(); // person sheet with the segment on "Solo al party" and the hint in place of "Tavolo"
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Aggiungi", exact: true }).click();
    await dialog.getByRole("button", { name: "Un gruppo" }).click();
    await dialog.getByRole("switch", { name: "Solo al party (persona 1)" }).click();
    await settled(); // "Nuovo gruppo": group segment + one switch per row
    await page.keyboard.press("Escape");

    await page.getByTestId("filters-button").click();
    await dialog
      .getByRole("radiogroup", { name: "Viene a" })
      .getByRole("radio", { name: "Solo al party" })
      .click();
    await settled(); // filters with "Viene a"
    await dialog.getByRole("button", { name: /^Mostra/ }).click();
    await settled(); // chip "Viene a: solo al party" and "2 di N"

    await page.getByRole("button", { name: "Altro", exact: true }).click();
    await dialog.getByRole("button", { name: "Seleziona" }).click();
    await page.getByRole("checkbox", { name: "Seleziona Bruno Verdi" }).check();
    await page.getByTestId("selection-bar").getByRole("button", { name: "Assegna…" }).click();
    await dialog.getByRole("button", { name: "Viene a" }).click();
    await dialog.last().getByRole("radio", { name: "Tutto" }).click();
    await settled(); // bulk "Viene a" with the outcome line

    await page.goto("/invitati?vista=sala");
    await expect(page.getByTestId("room-view")).toBeVisible();
    await page.locator("button[data-table-id]").first().click();
    await dialog.getByRole("button", { name: "Aggiungi persone" }).click();
    await expect(dialog.last().getByText(/solo al party non hann?o tavolo\./)).toBeVisible();
    await settled(); // Sala: candidates and the "N persone solo al party non hanno tavolo." line

    const guest = await page.context().newPage();
    await guest.setViewportSize({ width: 320, height: 760 });
    await guest.goto(link.path);
    await guest.getByText("Modifica", { exact: true }).click(); // Bruno has answered: the form is behind "Modifica"
    await expect(guest.getByTestId(`rsvp-invite-${carla}`).filter({ visible: true })).toContainText(
      "Invito al party",
    );
    const publicFindings = await axeFindings(guest);
    expect(publicFindings, describeFindings(publicFindings)).toEqual([]); // public card, mixed link
  });
});

/**
 * FEAT-2026-012 T16 (QA-9): axe on the NEW surfaces of the party estimates only, one theme (the default), 320 px,
 * mobile project; the 12 themes run once in F4. Surfaces: the card and "Costi a confronto" with the party price and
 * the party rows, "Confronta 2" with "Prezzo party", the sheet with "Prezzo party a persona" (missing notice and the
 * double-counting notice), "Per quante persone?" with the two fieldsets, "Porta in Soldi" and the changed estimate.
 */
test.describe("axe on the party estimates (FEAT-2026-012, 320 px)", () => {
  test("card, comparison, sheet, number dialog, Budget dialog and notice have no WCAG 2.2 AA findings", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "one pass at 320 px on the mobile project");
    const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
    const guests = await seedGuests(w, 12);
    const marked = await w.wedding.founderClient.rpc("guests_bulk", {
      p_ids: guests.ids.slice(0, 4),
      p_op: "party_on",
    } as never);
    expect(marked.error).toBeNull();
    await setEstimateNumber(w, { source: "guest_list" });
    const rosa = await addLocation(w, "Villa Rosa", {
      comune: "Siena",
      prices: { adult: 9000, child: 5000 },
      costItems: [
        { name: "Open bar", kind: "per_person", amountCents: 1000, childAmountCents: 500 },
        { name: "Ospiti al party", kind: "per_unit", amountCents: 4000, quantity: 4 },
      ],
    });
    await w.wedding.founderClient
      .from("decision_options")
      .update({ party_price_adult_cents: 4000, party_price_infant_cents: 0 })
      .eq("id", rosa);
    await addLocation(w, "Castello Alto", { prices: { adult: 12000 } }); // the party price is missing: "Incompleta"
    await loginAs(page, w.wedding.founder, uniqueIp());
    await page.setViewportSize({ width: 320, height: 760 });
    const settled = async () => {
      await page.waitForLoadState("networkidle");
      await animationsDone(page);
      const found = await axeFindings(page);
      expect(found, describeFindings(found)).toEqual([]);
    };
    const rosaCard = () =>
      page
        .locator("[data-testid^='option-']")
        .filter({ hasText: "Villa Rosa" })
        .filter({ visible: true })
        .first();

    await page.goto("/scelte/location");
    await expect(await costCompare(page)).toContainText("Prezzo party € 40");
    await settled(); // "Costi a confronto" with the party price and the "Incompleta" group
    await rosaCard().getByText("Mostra il calcolo").click();
    await expect(
      rosaCard().getByText("Party · 4 adulti × € 40 = € 160", { exact: true }),
    ).toBeVisible();
    await settled(); // the card with the party rows and "N persone a tutto"
    expect(await noScroll(page), "320 px").toBeLessThanOrEqual(0);

    await page.getByRole("checkbox", { name: "Confronta «Villa Rosa»" }).click();
    await page.getByRole("checkbox", { name: "Confronta «Castello Alto»" }).click();
    await page.getByRole("button", { name: "Confronta 2" }).click();
    await expect(page.getByTestId("compare")).toBeVisible();
    await settled(); // Confronta 2 with "Prezzo party"
    await page.getByRole("button", { name: "Chiudi il confronto" }).click();

    await rosaCard().getByRole("button", { name: "Modifica", exact: true }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByTestId("party-double-count")).toBeVisible();
    await expect(sheet.getByRole("group", { name: "Prezzo party a persona" })).toBeVisible();
    await settled(); // the sheet: party price, "Conta solo chi viene a tutto." and the double-counting notice
    await sheet.getByLabel("Prezzo party, adulti", { exact: true }).fill("");
    await expect(
      sheet.getByText("Manca il prezzo party: senza, il totale è incompleto."),
    ).toBeVisible();
    await settled(); // the missing-price hint
    // the live total follows after a pause; opening "Per quante persone?" before it lands closes it again
    await expect(sheet.getByTestId("live-total")).toContainText(
      "Incompleta: manca il prezzo party",
      { timeout: 10_000 },
    );
    await expect(
      sheet.getByTestId("total-view").getByText("Incompleta: manca il prezzo party"),
    ).toBeVisible();
    await sheet.getByRole("button", { name: /^Cambia/ }).click();
    const dialog = page.getByRole("dialog", { name: "Per quante persone?" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("radio", { name: /Scrivo io i numeri/ }).click();
    await expect(dialog.getByRole("group", { name: "Solo al party", exact: true })).toBeVisible();
    await settled(); // the two fieldsets
    await dialog.getByRole("textbox", { name: "Adulti, solo al party", exact: true }).fill("10000");
    await dialog.getByRole("button", { name: "Salva" }).click();
    await expect(dialog.getByText("Scrivi un numero da 0 a 9999")).toBeVisible();
    await settled(); // the number error
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Per quante persone?" })).toHaveCount(0);
    await page.keyboard.press("Escape");

    // the Budget side needs the chosen location and a price agreed on another estimate
    await chooseLocationOption(w, rosa);
    await page.reload();
    await rosaCard().getByRole("button", { name: "Porta in Soldi" }).click();
    await expect(page.getByRole("dialog", { name: "Porta in Soldi" })).toContainText(
      "solo al party",
    );
    await settled(); // Porta in Soldi with "per 10 persone + 4 solo al party"
    await page.keyboard.press("Escape");
    const itemId = await bringLocation(w, rosa, "Villa Rosa", 1_000_000);
    const priced = await serviceClient()
      .from("budget_items")
      .update({ status: "agreed", agreed_cents: 1_100_000 })
      .eq("id", itemId);
    expect(priced.error).toBeNull();
    await page.reload();
    await expect(rosaCard().getByTestId("agreed-changed")).toBeVisible();
    await settled(); // the agreed-price notice
  });
});

test.describe("axe on the estimated costs (FEAT-2026-013 step A, 320 px)", () => {
  test("the Budget card (empty, with a total) has no WCAG 2.2 AA findings", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "one pass at 320 px on the mobile project");
    const w = await seedWedding({ templateTasks: false, budgetCents: 1_000_000 });
    await loginAs(page, w.wedding.founder, uniqueIp());
    await page.setViewportSize({ width: 320, height: 760 });
    const settled = async () => {
      await page.waitForLoadState("networkidle");
      const found = await axeFindings(page);
      expect(found, describeFindings(found)).toEqual([]);
    };
    await page.goto("/budget");
    await expect(page.getByTestId("costs-link").filter({ visible: true })).toBeVisible();
    await settled(); // "Da inserire"
    await addOtherCost(w, {
      name: "Fotografo",
      categoryId: await budgetCategoryId(w, "foto-video"),
      kind: "one_off",
      amountCents: 250_000,
    });
    await page.reload();
    await expect(page.getByTestId("costs-link").filter({ visible: true })).toContainText("€ 2.500");
    await settled(); // with a figure
  });

  test("empty and full page, empty and full page, sheet with errors, delete and BR5 confirms, conflict and the 100th cost have no WCAG 2.2 AA findings", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "one pass at 320 px on the mobile project");
    const empty = await seedWedding({ templateTasks: false, budgetCents: 1_000_000 });
    await setEstimateNumber(empty, { source: "manual", adults: 80, children: 10, infants: 2 });
    await loginAs(page, empty.wedding.founder, uniqueIp());
    await page.setViewportSize({ width: 320, height: 760 });
    const settled = async () => {
      await page.waitForLoadState("networkidle");
      await animationsDone(page);
      const found = await axeFindings(page);
      expect(found, describeFindings(found)).toEqual([]);
    };

    await page.goto("/budget/costi");
    await expect(page.getByRole("heading", { level: 1, name: "Costi stimati" })).toBeVisible();
    await settled(); // the empty page with the examples

    // a full page: three kinds, one optional, in two categories, with a candidate location
    const foto = await budgetCategoryId(empty, "foto-video");
    const fiori = await budgetCategoryId(empty, "fiori-allestimento");
    await addLocation(empty, "Villa Rosa", { prices: { adult: 9500, child: 4500 } });
    const fotografo = await addOtherCost(empty, {
      name: "Fotografo",
      categoryId: foto,
      kind: "one_off",
      amountCents: 250_000,
    });
    await addOtherCost(empty, {
      name: "Bomboniere",
      categoryId: fiori,
      kind: "per_person",
      amountCents: 600,
      childAmountCents: 400,
    });
    await addOtherCost(empty, {
      name: "Fiori ai tavoli",
      categoryId: fiori,
      kind: "per_unit",
      amountCents: 4000,
      quantity: 12,
    });
    await addOtherCost(empty, {
      name: "Drone",
      categoryId: foto,
      kind: "one_off",
      amountCents: 80_000,
      included: false,
    });
    await page.reload();
    await expect(page.getByTestId(`cost-${fotografo}`)).toBeVisible();
    await settled(); // the full page with candidates, groups and the optional text

    // the sheet: opened empty, saved empty (errors tied to their fields), then edit
    await page.getByRole("button", { name: "Aggiungi un costo" }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByLabel("Nome", { exact: true })).toBeVisible();
    await settled(); // the new sheet
    await sheet.getByRole("radio", { name: /^A persona/ }).click();
    await sheet.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(sheet.getByRole("alert").first()).toBeVisible();
    await settled(); // the sheet with errors
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // the delete confirmation
    await page.getByTestId(`cost-${fotografo}`).getByRole("button", { name: "Fotografo" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Elimina", exact: true }).click();
    await expect(page.getByRole("alertdialog")).toContainText("Eliminare «Fotografo»?");
    await settled(); // the confirmation
    await page.keyboard.press("Escape");

    // the conflict dialog (the other partner saved first)
    const theirs = await empty
      .partnerB!.client.from("other_costs")
      .update({ amount_cents: 300_000 })
      .eq("id", fotografo);
    expect(theirs.error).toBeNull();
    await page.getByRole("dialog").getByLabel("Importo", { exact: true }).fill("2800");
    await page.getByRole("dialog").getByRole("button", { name: "Salva", exact: true }).click();
    await expect(page.getByRole("alertdialog")).toContainText(
      "Jolanda ha modificato questo elemento",
    );
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Vedi cosa è cambiato" })
      .click();
    await settled(); // the conflict dialog with the table
    await page.getByRole("alertdialog").getByRole("button", { name: "Annulla" }).click();
    await page.keyboard.press("Escape");

    // BR5: deleting a Budget category with costs asks first
    await page.goto(`/budget/${fiori}`);
    await page.getByTestId("category-delete").click();
    await expect(page.getByRole("alertdialog")).toContainText(
      "2 costi stimati andranno in Senza categoria.",
    );
    await settled(); // the BR5 confirmation
    await page.keyboard.press("Escape");

    // the 100th cost: "Aggiungi" disabled with its reason
    const full = await seedWedding({ templateTasks: false, budgetCents: 1_000_000 });
    await seedOtherCosts(full, 100, await budgetCategoryId(full, "musica"));
    await page.context().clearCookies();
    await loginAs(page, full.wedding.founder, uniqueIp());
    await page.goto("/budget/costi");
    await expect(page.getByText("Hai raggiunto i 100 costi.")).toBeVisible();
    await settled(); // 100 rows and the limit text
    expect(await noScroll(page), "320 px").toBeLessThanOrEqual(0);
  });
});

test.describe("axe on the cost-to-Budget link (FEAT-2026-013 step B, 320 px)", () => {
  test("the 'Porta in Soldi' dialog, the linked row, the changed-estimate notice and its confirmation have no WCAG 2.2 AA findings", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "one pass at 320 px on the mobile project");
    const w = await seedWedding({ templateTasks: false, budgetCents: 2_000_000 });
    await setEstimateNumber(w, { source: "manual", adults: 80, children: 10, infants: 2 });
    const fiori = await budgetCategoryId(w, "fiori-allestimento");
    const cost = await addOtherCost(w, {
      name: "Bomboniere",
      categoryId: fiori,
      kind: "per_person",
      amountCents: 600,
      childAmountCents: 400,
    });
    await w.wedding.founderClient.from("budget_items").insert({
      wedding_id: w.weddingId,
      category_id: fiori,
      description: "Centrotavola",
      planned_cents: 30_000,
    });
    await loginAs(page, w.wedding.founder, uniqueIp());
    await page.setViewportSize({ width: 320, height: 760 });
    const settled = async () => {
      await page.waitForLoadState("networkidle");
      await animationsDone(page);
      const found = await axeFindings(page);
      expect(found, describeFindings(found)).toEqual([]);
    };
    await page.goto("/budget/costi");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Porta in Soldi" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Porta in Soldi" });
    await expect(dialog.getByTestId("bring-existing")).toBeVisible();
    await settled(); // the dialog with the category's items
    await dialog.getByRole("button", { name: "Porta in Soldi" }).click();
    await expect(page.getByTestId(`cost-${cost}`).getByTestId("budget-link")).toContainText(
      "È in Soldi",
    );
    await settled(); // the linked row

    await setEstimateNumber(w, { source: "manual", adults: 100, children: 10, infants: 2 });
    await page.reload();
    await settled(); // the linked row, with the amount of now

    await page.goto(`/budget/${fiori}`);
    await expect(page.getByText(/segue la stima/).filter({ visible: true }).first()).toBeVisible();
    await settled(); // the Budget side
    expect(await noScroll(page), "320 px").toBeLessThanOrEqual(0);
  });
});

/**
 * FEAT-2026-015 T9 (QA-18): axe on the NEW operators surfaces only, one theme (the default), 320 px: the Operatori
 * section of the supplier sheet (list, editor open, optional note), the location sheet with "Prezzo operatori" and
 * the Scelte summary. The 12 themes run once in F4.
 */
test.describe("axe on the operators surfaces (FEAT-2026-015, 320 px)", () => {
  test("the supplier section, the location sheet and the Scelte summary have no WCAG 2.2 AA findings", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "one pass at 320 px on the mobile project");
    const w = await seedWedding({ templateTasks: false, budgetCents: 1_000_000 });
    await setEstimateNumber(w, { source: "manual", adults: 80, children: 10, infants: 2 });
    const rosa = await addLocation(w, "Villa Rosa", { prices: { adult: 9500, child: 4500 } });
    const banda = await addOtherCost(w, {
      name: "Banda",
      categoryId: await budgetCategoryId(w, "musica"),
      kind: "one_off",
      amountCents: 100_000,
    });
    const ops = await serviceClient()
      .from("other_cost_operators")
      .insert(
        ["Cantante", "Chitarrista"].map((role) => ({
          wedding_id: w.weddingId,
          other_cost_id: banda,
          role,
        })),
      );
    expect(ops.error).toBeNull();
    const priced = await serviceClient()
      .from("decision_options")
      .update({ operator_price_cents: 2500 })
      .eq("id", rosa);
    expect(priced.error).toBeNull();
    await loginAs(page, w.wedding.founder, uniqueIp());
    await page.setViewportSize({ width: 320, height: 760 });
    const settled = async () => {
      await page.waitForLoadState("networkidle");
      await animationsDone(page);
      const found = await axeFindings(page);
      expect(found, describeFindings(found)).toEqual([]);
    };

    await page.goto("/budget/costi");
    await expect(page.getByRole("heading", { level: 1, name: "Costi stimati" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.getByTestId(`cost-${banda}`).getByRole("button", { name: "Banda" }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByRole("heading", { name: "Operatori" })).toBeVisible();
    await settled(); // the section with two operators
    await sheet.getByRole("button", { name: "Aggiungi un operatore" }).click();
    await expect(sheet.getByLabel("Ruolo", { exact: true })).toBeVisible();
    await settled(); // the open editor with its hint
    await sheet.getByRole("button", { name: "Aggiungi", exact: true }).click();
    await expect(sheet.getByRole("alert").first()).toBeVisible();
    await settled(); // the role error
    await sheet.getByRole("button", { name: "Annulla", exact: true }).first().click();
    await sheet.getByRole("switch").click();
    await expect(sheet.getByText("Questi operatori non vengono contati")).toBeVisible();
    await settled(); // the optional note
    await page.keyboard.press("Escape");

    await page.goto("/scelte/location");
    await page.waitForLoadState("networkidle");
    await settled(); // the card with the operators line (the supplier is still included in the DB)
    const compare = page.getByTestId("cost-compare").filter({ visible: true });
    await compare.getByText("Costi a confronto", { exact: true }).click();
    await expect(compare.getByTestId("operators-summary")).toBeVisible();
    await settled(); // "Costi a confronto" open: the people line and the operators summary
    await page
      .locator("[data-testid^='option-']")
      .filter({ hasText: "Villa Rosa" })
      .filter({ visible: true })
      .first()
      .getByRole("button", { name: "Modifica", exact: true })
      .click();
    await expect(page.getByRole("dialog").getByTestId("operator-price")).toBeVisible();
    await settled(); // the location sheet with "Prezzo operatori"
    expect(await noScroll(page), "320 px").toBeLessThanOrEqual(0);
  });
});

/**
 * FEAT-2026-020 T12 (AC15, design V16): axe on "Testi delle email" only, the default theme, light and dark, 320 px,
 * mobile project. The 12 themes are `themes.spec.ts`'s (no new colour here). Surfaces: the list (one email modified),
 * the form with its restore command, the form with errors (summary, errors tied to fields), the preview (the email in
 * its frame), the stacked conflict dialog expanded and the readable draft after "Annulla", a security email. The screen
 * reader itself is a manual check (design V16): axe cannot prove it.
 */
test.describe("axe on Testi delle email (FEAT-2026-020, 320 px)", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`${scheme}: list, form, errors, preview, conflict dialog, draft, security email`, async ({
      page,
      isMobile,
    }) => {
      test.skip(!isMobile, "one pass at 320 px on the mobile project");
      test.setTimeout(150_000);
      const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
      const saved = await w.wedding.founderClient.from("email_texts").insert({
        wedding_id: w.weddingId,
        kind: "invite",
        subject: "Un oggetto mio",
        greeting: null,
        body: null,
      });
      expect(saved.error).toBeNull();
      await page.emulateMedia({ colorScheme: scheme });
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.setViewportSize({ width: 320, height: 760 });
      const failures: string[] = [];
      // `idle: false` for the preview: its email loads the logo from the configured site address (B11), which
      // is not served on the test port and never settles; the frame's own content is waited for explicitly.
      const check = async (label: string, idle = true, exclude: string[] = []) => {
        if (idle) await page.waitForLoadState("networkidle");
        await animationsDone(page);
        const findings = await axeFindings(page, { exclude });
        if (findings.length) failures.push(`${scheme} / ${label}\n${describeFindings(findings)}`);
        expect(await noScroll(page), `${label}: 320 px`).toBeLessThanOrEqual(0);
      };
      const field = (name: string) => page.getByRole("textbox", { name, exact: true });
      const emailDocument = async (label: string) => {
        const srcdoc = await page.locator('iframe[title^="Anteprima"]').getAttribute("srcdoc");
        expect(srcdoc).toContain("<html");
        const sample = await page.context().newPage();
        await sample.setViewportSize({ width: 320, height: 760 });
        await sample.emulateMedia({ colorScheme: scheme });
        await sample.setContent(srcdoc!);
        const found = await axeFindings(sample);
        if (found.length)
          failures.push(`${scheme} / the email of the ${label}\n${describeFindings(found)}`);
        await sample.close();
      };

      await page.goto("/altro/testi-email");
      await expect(page.getByRole("region", { name: "Le puoi riscrivere" })).toBeVisible();
      await check("list");

      await page.goto("/altro/testi-email/invito");
      await expect(field("Oggetto")).toHaveValue("Un oggetto mio");
      await expect(page.getByRole("button", { name: "Torna al testo predefinito" })).toBeVisible();
      await check("form with the restore command");

      await field("Testo").fill("Scrivi su www.sito.test");
      await page.getByRole("button", { name: "Salva", exact: true }).click();
      await expect(page.getByRole("alert").filter({ hasText: "Controlla 1 campo" })).toBeVisible();
      await check("form with an error");
      await field("Testo").fill("Un testo corretto");

      await page.getByRole("tab", { name: "Anteprima" }).click();
      await expect(page.getByText("Anteprima aggiornata.")).toBeVisible();
      await expect(page.frameLocator('iframe[title^="Anteprima"]').locator("h1")).toBeVisible();
      // axe cannot enter the sandboxed frame (no script allowed: the run hangs), which is the point of the sandbox. So the
      // page is checked with the frame left out, and the email itself is checked as a document of its own (its srcdoc).
      await emailDocument("preview");
      await check("preview page", false, ['iframe[title^="Anteprima"]']);
      await page.getByRole("tab", { name: "Testo" }).click();

      // the conflict: the other partner saves first, then I press Salva
      const theirs = await w
        .partnerB!.client.from("email_texts")
        .update({ subject: "Oggetto di Jolanda" })
        .eq("wedding_id", w.weddingId)
        .eq("kind", "invite");
      expect(theirs.error).toBeNull();
      await field("Oggetto").fill("Oggetto di Tito");
      await page.getByRole("button", { name: "Salva", exact: true }).click();
      const dialog = page.getByRole("alertdialog");
      await expect(dialog).toBeVisible();
      await check("conflict dialog");
      await dialog.getByRole("button", { name: /cosa è cambiato/i }).click();
      await check("conflict dialog, changes shown stacked");
      await dialog.getByRole("button", { name: "Annulla" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator("summary", { hasText: "La tua bozza" })).toBeVisible(); // not the toast, which says it too
      await check("form with the readable draft");

      await page.goto("/altro/testi-email/codice-temporaneo");
      // (while the page streams in, React keeps a hidden twin of the server HTML: take the visible one)
      await expect(page.getByTestId("security-reason").filter({ visible: true })).toBeVisible();
      await expect(page.frameLocator('iframe[title^="Anteprima"]').locator("h1")).toBeVisible();
      await emailDocument("security email");
      await check("security email, preview only", false, ['iframe[title^="Anteprima"]']);

      expect(failures, failures.join("\n\n")).toEqual([]);
    });
  }
});

/**
 * FEAT-2026-037 (AC9): the programme of the day, at 320 px, light and dark: the couple's page empty and written, the
 * sheet with its errors, the confirmation, the preview, and the guest's page with the names of a mixed link.
 */
test.describe("axe on the programme of the day (FEAT-2026-037, 320 px)", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`${scheme}: empty, sheet, list, confirmation, preview and the guest's page`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 700 });
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      const failures: string[] = [];
      const check = async (label: string) => {
        await animationsDone(page);
        const findings = await axeFindings(page);
        if (findings.length) failures.push(`${scheme} / ${label}\n${describeFindings(findings)}`);
        expect(await noScroll(page), `${label}: sideways scroll`).toBeLessThanOrEqual(0);
      };
      const f = await seedDay();
      await loginAs(page, f.w.wedding.founder, uniqueIp());
      await page.goto("/invitati/programma");
      await expect(page.getByTestId("first-moments").filter({ visible: true })).toBeVisible();
      await page.waitForLoadState("networkidle");
      await check("first visit");
      await page.getByRole("button", { name: "Aggiungi un momento" }).click();
      const sheet = page.getByRole("dialog");
      await sheet.getByRole("button", { name: "Salva", exact: true }).click();
      await expect(sheet.getByText("Scrivete l'ora.")).toBeVisible();
      await check("sheet with errors");

      await addMoments(f.w, [
        { starts: "16:30", title: "Cerimonia", place: "Cappella", note: "Siate puntuali." },
        { starts: "00:30", title: "Spaghettata" },
      ]);
      await page.goto("/invitati/programma");
      await expect(page.getByTestId("party-notice").filter({ visible: true })).toBeVisible();
      await page.waitForLoadState("networkidle");
      await check("list with the notice");
      await page.getByRole("switch").click();
      await expect(page.getByRole("alertdialog")).toBeVisible();
      await check("confirmation");
      await page.getByRole("button", { name: "Mostra" }).click();
      await expect(page.getByRole("switch")).toBeChecked();
      await page.getByRole("button", { name: "Anteprima", exact: true }).click();
      await check("preview");

      await page.goto(f.links.mixed.path);
      await sayYes(page, [f.ids.anna, f.ids.marta]);
      await expect(programme(page)).toContainText("Per Anna");
      await check("guest, after sending");
      await page.reload();
      await expect(programme(page)).toBeVisible();
      await check("guest, opened again");
      expect(failures, failures.join("\n\n")).toEqual([]);
    });
  }
});
