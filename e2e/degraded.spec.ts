/**
 * QA T17d (project `degraded`: a second `next start` whose Supabase URL points at a closed port),
 * AC39 / D43 / DES-16 / D45.
 *
 * AC map
 *  - AC39  two distinct pages: "L'app è in pausa." (a 540 from the backend: manual restore from the
 *          service panel, "Riprova", collapsible technical details, nobody named, "chi gestisce
 *          l'app") and "Non riesco a raggiungere il servizio." (network / server errors)
 *  - DES-16 a signed-in person is NEVER sent to the login because the backend is down: the proxy
 *          rewrites to the service page and keeps the URL
 *  - the pages themselves are accessible (axe) and need no database
 *
 * A signed-in browser is simulated with an EXPIRED session cookie: the proxy must try to refresh it,
 * that call fails, and the guard must read the failure as an outage, not as "logged out".
 */
import { createServer, type Server } from "node:http";
import type { Page } from "@playwright/test";
import { axeFindings, describeFindings } from "./support/axe";
import { expect, test } from "./support/fixtures";
import { startOldSchemaProxy, startStubSupabase, type StubSupabase } from "./support/stub-supabase";

test.describe.configure({ mode: "default", timeout: 150_000 });

const COOKIE_NAME = "sb-127-auth-token"; // `sb-<first label of the Supabase host>-auth-token`

function expiredSessionCookie(): string {
  const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    sub: "00000000-0000-0000-0000-000000000000",
    exp: 1_000_000_000,
    role: "authenticated",
  })}.signature`;
  const session = {
    access_token: jwt,
    refresh_token: "qa-refresh-token",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: 1_000_000_000,
    user: { id: "00000000-0000-0000-0000-000000000000" },
  };
  return `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
}

async function signedInLooking(
  context: import("@playwright/test").BrowserContext,
  baseURL: string,
) {
  await context.addCookies([{ name: COOKIE_NAME, value: expiredSessionCookie(), url: baseURL }]);
}

test.describe("backend unreachable (closed port)", () => {
  test("every private page shows 'Non riesco a raggiungere il servizio', keeps its URL, never the login", async ({
    page,
    context,
    baseURL,
  }) => {
    await signedInLooking(context, baseURL!);
    // ONE route is enough for the behaviour; each costs the full outage delay (see QA-7 below)
    const route = "/percorso";
    const started = Date.now();
    await page.goto(route, { timeout: 120_000 });
    const elapsed = Date.now() - started;
    await expect(page.locator("h1[role=alert]")).toContainText(
      "Non riesco a raggiungere il servizio.",
    );
    expect(new URL(page.url()).pathname, `${route} must not redirect to the login`).toBe(route);
    await expect(page.getByRole("button", { name: "Riprova" })).toBeVisible();
    // no "pause" wording, no names, no technical details for a plain network failure
    await expect(page.locator("main")).not.toContainText("in pausa");
    test.info().annotations.push({ type: "outage-page-latency-ms", description: String(elapsed) });
  });

  test("/servizio itself: noindex, no database needed, accessible", async ({ page }) => {
    await page.goto("/servizio");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.locator("h1[role=alert]")).toContainText(
      "Non riesco a raggiungere il servizio.",
    );
    const findings = await axeFindings(page);
    expect(findings, describeFindings(findings)).toEqual([]);
  });

  test("the login page still opens, and a sign-in attempt gets a neutral 'try again' (not 'wrong code')", async ({
    page,
  }) => {
    await page.goto("/accesso");
    await page.locator("#login-email").fill("someone@example.test");
    await page.getByLabel("Il tuo codice d'accesso").fill("SomeCode12345");
    await page.getByRole("button", { name: "Entra" }).click();
    const feedback = page.getByTestId("login-feedback");
    await expect(feedback).toBeVisible();
    await expect(feedback).not.toContainText("Email o codice non corretti");
    await expect(feedback).toContainText(/riprova|collegarmi|raggiungere/i);
  });
});

test.describe("backend paused (HTTP 540)", () => {
  let stub: StubSupabase;
  test.beforeAll(async () => {
    stub = await startStubSupabase({ status: 540 });
  });
  test.afterAll(async () => {
    await stub.close();
  });

  test("'L'app è in pausa.': details for whoever runs the app, a Riprova that says 'ancora', nobody named", async ({
    page,
    context,
    baseURL,
  }) => {
    await signedInLooking(context, baseURL!);
    await page.goto("/percorso");
    await expect(page.locator("h1[role=alert]")).toContainText("L'app è in pausa.");
    expect(new URL(page.url()).pathname).toBe("/percorso"); // never the login
    expect(stub.requests()).toBeGreaterThan(0);

    const main = page.locator("main");
    await expect(main).toContainText("chi gestisce l'app");
    await expect(main).not.toContainText(/Tito|Jolanda|sviluppator/i);
    const details = page.locator("details");
    await expect(details).toBeVisible();
    await expect(details.locator("summary")).toContainText("Per chi gestisce l'app");
    await expect(details).not.toHaveAttribute("open", "");
    await details.locator("summary").click();
    await expect(details).toContainText("Ripristina progetto");

    const findings = await axeFindings(page);
    expect(findings, describeFindings(findings)).toEqual([]);
  });

  // [QA-8 DEFECT] "Riprova" is manual and a retry that fails again must say "È ancora in pausa."
  // Actual: the first request's failed token refresh (HTTP 540, not retryable for the Auth client)
  // makes the proxy DROP the session cookies, so the retry lands on the login page: the person is
  // logged out by a transient outage. Kept failing until fixed.
  test("[QA-8] after 'Riprova' during a pause the person is still signed in and sees 'È ancora in pausa.'", async ({
    page,
    context,
    baseURL,
  }) => {
    await signedInLooking(context, baseURL!);
    await page.goto("/percorso");
    await expect(page.locator("h1[role=alert]")).toContainText("L'app è in pausa.");
    await page.getByRole("button", { name: "Riprova" }).click();
    await expect(page.locator("h1[role=alert]")).toContainText("È ancora in pausa.");
    expect(new URL(page.url()).pathname).toBe("/percorso");
  });

  test("the paused page answers fast (a 540 is not retried)", async ({
    page,
    context,
    baseURL,
  }) => {
    await signedInLooking(context, baseURL!);
    const started = Date.now();
    await page.goto("/budget");
    await expect(page.locator("h1[role=alert]")).toContainText("L'app è in pausa.");
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});

// [QA-7 DEFECT] Kept LAST and failing on purpose. With the backend refusing connections the outage
// page takes ~52 s to arrive (the expired-session refresh retries inside the proxy; every request
// pays it). On Vercel Hobby a function is cut at 10 s, so the person would see the platform error
// instead of "Non riesco a raggiungere il servizio". Budget: the page within 10 s.
test.describe("outage page latency (QA-7)", () => {
  test("[QA-7] 'Non riesco a raggiungere il servizio' arrives within 10 s", async ({
    page,
    context,
    baseURL,
  }) => {
    test.setTimeout(150_000);
    await signedInLooking(context, baseURL!);
    const started = Date.now();
    await page.goto("/", { timeout: 120_000 });
    await expect(page.locator("h1[role=alert]")).toContainText(
      "Non riesco a raggiungere il servizio.",
    );
    const elapsed = Date.now() - started;
    expect(elapsed, `outage page after ${elapsed} ms`).toBeLessThan(10_000);
  });
});

/**
 * FEAT-2026-005 T17 (P12): the NEW code against the OLD schema, the minutes between the deploy and the
 * migration. A proxy to the real local database drops the keys the migration added to `rsvp_status`
 * and `rsvp_page`: the couple's writes must be hidden (no "Segna presenza", no deadline, no manual
 * answer, no date notice) and nothing may fail, while PR1 (card, filters, queue) keeps working.
 */
test.describe("new code on the old schema (P12)", () => {
  test("Invitati keeps working without the new keys: the writes are hidden, nothing errors; the guest page is the open one", async ({
    page,
    baseURL,
  }) => {
    const { stackEnv } = await import("../tests/support/supabase");
    const { loginAs } = await import("./support/auth");
    const { uniqueIp } = await import("./support/fixtures");
    const seed = await import("./support/seed");
    const proxy = await startOldSchemaProxy(stackEnv().url);
    try {
      const w = await seed.seedWedding({
        templateTasks: false,
        names: { a: "Tito", b: "Jolanda" },
      });
      seed.existingWedding(w.weddingId); // the old schema has no spouses: a wedding of before R-06 (counts of 1)
      const group = await seed.addGuestGroup(w, "Famiglia Rossi");
      const anna = await seed.addGuest(w, { firstName: "Anna", lastName: "Rossi", groupId: group });
      await seed.addGuest(w, { firstName: "Luca", lastName: "Rossi", groupId: group });
      const link = await seed.addRsvpLink(w, { groupId: group }, { shared: true });
      await seed.submitRsvp(link, [{ id: anna, status: "yes", diet: ["vegan"] }]);

      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
      page.on("console", (message) => {
        if (message.type() === "error") problems.push(`console: ${message.text()}`);
      });
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.goto("/invitati");
      await expect(page.getByRole("heading", { level: 1, name: "Invitati" })).toBeVisible();
      expect(proxy.stripped()).toBeGreaterThan(0); // the proxy really answered as the old schema
      await expect(page.getByText("Non riesco a raggiungere il servizio")).toHaveCount(0);

      // PR1 is intact: the card, its counts, the filters
      const card = page.getByTestId("presence-card").filter({ visible: true });
      await expect(card.getByRole("button", { name: "1 sì, mostra solo loro" })).toBeVisible();
      // nothing of PR2: no deadline row, no notice, no deadline entry in Altro
      await expect(card.getByText(/scadenza|Risposte aperte|Risposte chiuse|stasera/i)).toHaveCount(
        0,
      );
      await expect(page.getByTestId("date-notice").filter({ visible: true })).toHaveCount(0);
      await page.getByRole("button", { name: "Altro", exact: true }).click();
      const menu = page.getByRole("dialog");
      await expect(menu.getByRole("button", { name: /^Invia i link/ })).toBeVisible();
      await expect(menu.getByRole("button", { name: "Scadenza delle risposte" })).toHaveCount(0);
      await menu.getByRole("button", { name: "Seleziona" }).click();
      const bar = page.getByTestId("selection-bar");
      await (await import("./support/guests")).openAllGroups(page); // closed on a phone
      await page.getByRole("checkbox", { name: "Seleziona Anna Rossi" }).check();
      await expect(bar.getByRole("button", { name: "Assegna a gruppo" })).toBeVisible(); // the R-03 bar
      await expect(bar.getByRole("button", { name: "Segna presenza" })).toHaveCount(0);
      await bar.getByRole("button", { name: "Fine" }).click();

      // the person sheet shows the answer read-only: no way to change it
      const sheet = await (await import("./support/guests")).openPerson(page, "Anna Rossi");
      await expect(sheet.getByRole("heading", { name: "Presenza" })).toBeVisible();
      await expect(sheet.getByText(/^Ultima risposta: .+, dall'invitato$/)).toBeVisible();
      await expect(sheet.getByRole("radio", { name: "In attesa" })).toHaveCount(0); // (the "Lato" radios stay)
      await expect(sheet.getByText("Le preferenze di")).toHaveCount(0);
      await page.keyboard.press("Escape");

      // the guest page: the old shape of the page (no `deadline`), the form as before, no error
      const guest = await page.context().newPage();
      await guest.goto(link.path);
      await expect(guest.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(guest.getByTestId("rsvp-closed-banner").filter({ visible: true })).toHaveCount(
        0,
      );
      await expect(guest.getByTestId("rsvp-deadline")).toHaveCount(0);
      await expect(guest.getByText(/entro (il |l')/)).toHaveCount(0);
      expect(new URL(baseURL!).port).toBe(String(process.env["E2E_DEGRADED_PORT"] ?? 3201)); // the degraded server
      expect(problems.filter((p) => !/Failed to load resource/.test(p))).toEqual([]);
    } finally {
      await proxy.close();
    }
  });
});

/**
 * FEAT-2026-006 T11 (QA-1, NFR compatibility): the NEW code against the schema from BEFORE the location
 * costs, the minutes between the deploy and `migrate`. The proxy has no `location_estimates` table and
 * no `location_estimate_counts` RPC, strips the new columns from `select *` and refuses (42703 / PGRST204)
 * what names them. Scelte keeps working read-only, the old single cost is shown as "Costo indicativo",
 * the Budget has no notices, the export falls back, and nothing the new code writes names a new column.
 * A probe failing for any OTHER reason is a loading error, never "old schema".
 */
test.describe("new code on the schema before the location costs (QA-1)", () => {
  async function stack() {
    const { stackEnv } = await import("../tests/support/supabase");
    const { loginAs } = await import("./support/auth");
    const { uniqueIp } = await import("./support/fixtures");
    const seed = await import("./support/seed");
    const { serviceClient } = await import("./support/fixtures");
    return { backend: stackEnv().url, loginAs, uniqueIp, seed: { ...seed, serviceClient } };
  }
  const problemsOf = (page: import("@playwright/test").Page) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
    page.on("console", (message) => {
      if (message.type() === "error") problems.push(`console: ${message.text()}`);
    });
    return problems;
  };

  test("Scelte opens read-only: 'Costo indicativo' survives, no new fields, no comparison, no Budget command, a save never names a new column", async ({
    page,
  }) => {
    const { backend, loginAs, uniqueIp, seed } = await stack();
    const proxy = await startOldSchemaProxy(backend, { rsvp: false, location: true });
    try {
      const w = await seed.seedWedding({ templateTasks: false });
      const rosa = await seed.addLocation(w, "Villa Rosa", { costCents: 450_000 });
      await seed.addLocation(w, "Castello Alto", { costCents: 600_000 });
      const problems = problemsOf(page);
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.goto("/scelte/location");
      await expect(page.getByRole("heading", { level: 1, name: "La location" })).toBeVisible();
      expect(proxy.refused(), "the proxy answered as the old schema").toBeGreaterThan(0);
      await expect(page.getByText("Non riesco a mostrarti Data e location")).toHaveCount(0);

      const card = page
        .locator("[data-testid^='option-']")
        .filter({ hasText: "Villa Rosa" })
        .filter({ visible: true })
        .first();
      await expect(card).toContainText("€ 4.500"); // the old cost, as the total of a one-off
      await expect(card.getByRole("button", { name: /^Cambia/ })).toHaveCount(0); // no number to change
      // by design (`computeFor`, writesReady = false) the old schema has no head count at all: only the
      // old one-off cost is counted, so there is neither "per N persone" nor "Numero non disponibile",
      // and never "Nessuna persona" (REV-48; the unreadable-count state is covered in views.test.tsx)
      for (const text of ["Numero non disponibile", "Nessuna persona", /per \d+ person/]) {
        await expect(page.locator("main")).not.toContainText(text);
      }
      await card.getByText("Mostra il calcolo").click();
      await expect(card.getByText("Costo indicativo · una volta sola · € 4.500")).toBeVisible();
      await expect(page.getByTestId("cost-compare")).toHaveCount(0); // "Costi a confronto" needs the new schema

      // the sheet: costs are only read, nothing to type, and a plain edit still saves
      await card.getByRole("button", { name: "Modifica", exact: true }).click();
      const sheet = page.getByRole("dialog");
      await expect(sheet.getByText("Per ora i costi si possono solo leggere.")).toBeVisible();
      await expect(sheet.getByRole("button", { name: "Aggiungi un costo" })).toHaveCount(0);
      await expect(sheet.getByLabel("Adulti", { exact: true })).toHaveCount(0);
      await sheet.getByLabel("Comune").fill("Siena");
      await sheet.getByRole("button", { name: "Salva", exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      const saved = await seed
        .serviceClient()
        .from("decision_options")
        .select("comune,cost_cents,price_adult_cents,cost_items")
        .eq("id", rosa)
        .single();
      expect(saved.data).toEqual({
        comune: "Siena",
        cost_cents: 450_000,
        price_adult_cents: null,
        cost_items: [],
      });
      expect(
        proxy.newColumnWrites(),
        "the new code must not send a new column on the old schema",
      ).toBe(0);

      // the chosen location: the Budget command is there but disabled, with the reason; nothing opens
      await seed.chooseLocationOption(w, rosa);
      await page.reload();
      const chosen = page
        .locator("[data-testid^='option-']")
        .filter({ hasText: "Villa Rosa" })
        .filter({ visible: true })
        .first();
      const bring = chosen.getByRole("button", { name: "Porta in Soldi" });
      await expect(bring).toHaveAttribute("aria-disabled", "true");
      await expect(chosen.getByText("Per ora i costi si possono solo leggere.")).toBeVisible();
      await bring.click({ force: true });
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect(proxy.newColumnWrites()).toBe(0);
      expect(problems.filter((p) => !/Failed to load resource/.test(p))).toEqual([]);
    } finally {
      await proxy.close();
    }
  });

  test("the Budget opens with no notice and no error, even for an item brought from a location", async ({
    page,
  }) => {
    const { backend, loginAs, uniqueIp, seed } = await stack();
    const proxy = await startOldSchemaProxy(backend, { rsvp: false, location: true });
    try {
      const w = await seed.seedWedding({ templateTasks: false, budgetCents: 2_000_000 });
      const rosa = await seed.addLocation(w, "Villa Rosa", { costCents: 450_000 });
      await seed.chooseLocationOption(w, rosa);
      await seed.bringLocation(w, rosa, "Villa Rosa", 450_000);
      const categoryId = await seed.budgetCategoryId(w, "location");
      const problems = problemsOf(page);
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.goto("/budget");
      await expect(page.getByTestId("budget-total")).toBeVisible();
      await page.goto(`/budget/${categoryId}`);
      await expect(
        page.getByText("Location: Villa Rosa").filter({ visible: true }).first(),
      ).toBeVisible();
      await expect(page.getByText(/segue la stima/)).toHaveCount(0);
      await expect(page.getByText(/La location collegata/)).toHaveCount(0);
      await expect(page.getByText("Non riesco")).toHaveCount(0);
      expect(proxy.stripped(), "the proxy stripped the link column").toBeGreaterThan(0);
      expect(problems.filter((p) => !/Failed to load resource/.test(p))).toEqual([]);
    } finally {
      await proxy.close();
    }
  });

  test("a probe that fails for another reason is a loading error, never 'solo leggere'", async ({
    page,
  }) => {
    const { backend, loginAs, uniqueIp, seed } = await stack();
    const proxy = await startOldSchemaProxy(backend, {
      rsvp: false,
      location: {
        probeError: {
          status: 403,
          code: "42501",
          message: "permission denied for table location_estimates",
        },
      },
    });
    try {
      const w = await seed.seedWedding({ templateTasks: false });
      await seed.addLocation(w, "Villa Rosa", { costCents: 450_000 });
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.goto("/scelte/location");
      await expect(page.getByText("Non riesco a mostrarti Data e location")).toBeVisible();
      await expect(page.getByText("Per ora i costi si possono solo leggere.")).toHaveCount(0);
      await expect(page.getByText("Villa Rosa")).toHaveCount(0); // no half page with the wrong mode
    } finally {
      await proxy.close();
    }
  });

  test("a probe that answers 500 (no PostgREST table error) is a loading error too, not the read-only mode", async ({
    page,
  }) => {
    const { backend, loginAs, uniqueIp, seed } = await stack();
    const proxy = await startOldSchemaProxy(backend, {
      rsvp: false,
      location: { probeError: { status: 500, code: "XX000", message: "internal error" } },
    });
    try {
      const w = await seed.seedWedding({ templateTasks: false });
      await seed.addLocation(w, "Villa Rosa", { costCents: 450_000 });
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.goto("/scelte/location");
      await expect(page.getByText("Non riesco a mostrarti Data e location")).toBeVisible();
      await expect(page.getByText("Per ora i costi si possono solo leggere.")).toHaveCount(0);
    } finally {
      await proxy.close();
    }
  });
});

/**
 * FEAT-2026-009 / QA-12: the new code on the schema BEFORE the gifts migration (the minutes between
 * the deploy and `migrate`). Regali is hidden, /regali answers with the "not available yet" message
 * and no 500, Invitati and Budget are unchanged, the export carries empty arrays.
 * AC map: AC1 (no Regali without gifts/read), AC12 (compatibility), AC13 (export without the tables).
 */
test.describe("new code on the schema before the gifts (QA-12)", () => {
  async function stack() {
    const { stackEnv } = await import("../tests/support/supabase");
    const { loginAs } = await import("./support/auth");
    const { uniqueIp } = await import("./support/fixtures");
    const seed = await import("./support/seed");
    return { backend: stackEnv().url, loginAs, uniqueIp, seed };
  }
  const nav = (page: import("@playwright/test").Page) =>
    page.getByRole("navigation", { name: "Principale" });

  test("AC1, AC12: no Regali anywhere (bar of 5 at 320 px, menu of 6 at 1280); /regali says 'non è ancora disponibile', no 500; Invitati and Budget open", async ({
    page,
  }) => {
    const { backend, loginAs, uniqueIp, seed } = await stack();
    const proxy = await startOldSchemaProxy(backend, { rsvp: false, gifts: true });
    try {
      const w = await seed.seedWedding({ templateTasks: false, budgetCents: 1_000_000 });
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.setViewportSize({ width: 320, height: 700 });
      await page.goto("/");
      await expect(nav(page).getByRole("link")).toHaveText([
        "Home",
        "Percorso",
        "Invitati",
        "Soldi",
        "Altro",
      ]);
      await expect(nav(page).getByRole("link", { name: "Regali" })).toHaveCount(0);
      const fit = await page.evaluate(async () => {
        await document.fonts.ready;
        const links = [...document.querySelectorAll('nav[aria-label="Principale"] li a')].filter(
          (a) => a.getClientRects().length > 0,
        );
        return {
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          wide: links.filter((a) => {
            const span = a.querySelector(":scope > span:last-child")!;
            const range = document.createRange();
            range.selectNodeContents(span);
            return range.getBoundingClientRect().width > a.getBoundingClientRect().width + 0.5;
          }).length,
        };
      });
      expect(fit).toEqual({ overflow: 0, wide: 0 });
      // below 1024 px Regali is a card of "Altro": it goes too
      await page.goto("/altro");
      const cards = page.getByTestId("altro-cards");
      await expect(cards.getByRole("link", { name: /Data e location/ })).toBeVisible();
      await expect(cards.getByRole("link", { name: /Regali/ })).toHaveCount(0);
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/");
      await expect(nav(page).locator("li").getByRole("link")).toHaveText([
        "Home",
        "Percorso",
        "Invitati",
        "Soldi",
        "Data e location",
        "Opzioni",
      ]);
      await page.setViewportSize({ width: 320, height: 700 });

      const response = await page.goto("/regali");
      expect(response?.status(), "no 500 on /regali").toBeLessThan(500);
      await expect(page.getByTestId("gifts-error")).toContainText(
        "La lista nozze non è ancora disponibile. Riprova tra qualche minuto.",
      );
      await expect(page.getByRole("button", { name: "Aggiungi un regalo" })).toHaveCount(0);
      expect(proxy.giftsRefused(), "the proxy answered as the old schema").toBeGreaterThan(0);

      await page.goto("/invitati");
      await expect(page.getByRole("heading", { level: 1, name: "Invitati" })).toBeVisible();
      await page.goto("/budget");
      await expect(page.getByTestId("budget-total")).toBeVisible();
    } finally {
      await proxy.close();
    }
  });

  test("AC12: a gifts read that fails for another reason is a loading error, never 'non è ancora disponibile'", async ({
    page,
  }) => {
    const { backend, loginAs, uniqueIp, seed } = await stack();
    const proxy = await startOldSchemaProxy(backend, {
      rsvp: false,
      gifts: {
        probeError: {
          status: 403,
          code: "42501",
          message: "permission denied for table gift_items",
        },
      },
    });
    try {
      const w = await seed.seedWedding({ templateTasks: false });
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.goto("/regali");
      await expect(page.getByText("Non riesco a caricare la lista nozze")).toBeVisible();
      await expect(page.getByText("La lista nozze non è ancora disponibile")).toHaveCount(0);
    } finally {
      await proxy.close();
    }
  });
});

// FEAT-2026-013 (QA T7, step A): the new code on the schema before the estimated costs (`otherCosts`: no table,
// no `budget_items.other_cost_id`) and with only migration A (`costLink`). A missing table is "not yet": no card,
// no link from Scelte, `/budget/costi` says so, Budget and the export keep working. Another failure is a loading
// error, never "non ancora disponibili" (P6).
test.describe("new code on the schema before the estimated costs (FEAT-2026-013)", () => {
  async function stack() {
    const { stackEnv } = await import("../tests/support/supabase");
    const { loginAs } = await import("./support/auth");
    const { uniqueIp } = await import("./support/fixtures");
    const seed = await import("./support/seed");
    return { backend: stackEnv().url, loginAs, uniqueIp, seed };
  }

  test("AC1, AC15: no card, no link from Scelte, /budget/costi says 'non ancora disponibili', Budget and Scelte open, no write names the new column", async ({
    page,
  }) => {
    const { backend, loginAs, uniqueIp, seed } = await stack();
    const proxy = await startOldSchemaProxy(backend, { rsvp: false, otherCosts: true });
    try {
      const w = await seed.seedWedding({ templateTasks: false, budgetCents: 1_000_000 });
      const rosa = await seed.addLocation(w, "Villa Rosa", {
        prices: { adult: 9500, child: 4500 },
      });
      await seed.chooseLocationOption(w, rosa);
      await loginAs(page, w.wedding.founder, uniqueIp());

      await page.goto("/budget");
      await expect(page.getByTestId("budget-total")).toBeVisible();
      await expect(page.getByTestId("costs-link")).toHaveCount(0);

      await page.goto("/scelte/location");
      await expect(page.getByText("Villa Rosa").first()).toBeVisible();
      await expect(page.getByRole("link", { name: "Altri costi della coppia" })).toHaveCount(0);

      const response = await page.goto("/budget/costi");
      expect(response?.status(), "no 500 on /budget/costi").toBeLessThan(500);
      await expect(page.getByTestId("other-costs-unavailable")).toContainText(
        "I costi stimati non sono ancora disponibili",
      );
      await expect(page.getByRole("button", { name: "Aggiungi un costo" })).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Indietro: Soldi" })).toBeVisible();
      expect(proxy.refused(), "the proxy answered as the old schema").toBeGreaterThan(0);
      expect(proxy.newColumnWrites()).toBe(0);
    } finally {
      await proxy.close();
    }
  });

  test("a read of the costs that fails for another reason is a loading error, never 'non ancora disponibili'", async ({
    page,
  }) => {
    const { backend, loginAs, uniqueIp, seed } = await stack();
    const proxy = await startOldSchemaProxy(backend, {
      rsvp: false,
      otherCosts: {
        probeError: {
          status: 403,
          code: "42501",
          message: "permission denied for table other_costs",
        },
      },
    });
    try {
      const w = await seed.seedWedding({ templateTasks: false, budgetCents: 1_000_000 });
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.goto("/budget/costi");
      await expect(page.getByText("Non riesco a mostrarti i costi stimati")).toBeVisible();
      await expect(page.getByText("non sono ancora disponibili")).toHaveCount(0);
      await page.goto("/budget"); // the Budget stays open (the card loader is isolated)
      await expect(page.getByTestId("budget-total")).toBeVisible();
    } finally {
      await proxy.close();
    }
  });

  test("only migration A (no other_cost_id): the costs page and the card work, a cost is added, no write names the missing column", async ({
    page,
  }) => {
    const { backend, loginAs, uniqueIp, seed } = await stack();
    const proxy = await startOldSchemaProxy(backend, { rsvp: false, costLink: true });
    try {
      const w = await seed.seedWedding({ templateTasks: false, budgetCents: 1_000_000 });
      const foto = await seed.budgetCategoryId(w, "foto-video");
      await seed.addOtherCost(w, {
        name: "Fotografo",
        categoryId: foto,
        kind: "one_off",
        amountCents: 250_000,
      });
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.goto("/budget");
      await expect(page.getByTestId("costs-link")).toContainText("€ 2.500");
      await page.goto("/budget/costi");
      await expect(page.getByTestId("other-costs-page")).toContainText("Fotografo");
      await page.waitForLoadState("networkidle");
      await page.getByRole("button", { name: "Aggiungi un costo" }).click();
      const sheet = page.getByRole("dialog");
      await sheet.getByLabel("Nome", { exact: true }).fill("Musica");
      await sheet.getByLabel("Categoria").selectOption({ label: "Musica" });
      await sheet.getByRole("radio", { name: /^Una volta sola/ }).click();
      await sheet.getByLabel("Importo", { exact: true }).fill("1000");
      await sheet.getByRole("button", { name: "Salva", exact: true }).click();
      await expect(sheet).toHaveCount(0);
      await expect(page.getByTestId("other-costs-page")).toContainText("Musica");
      expect(proxy.newColumnWrites()).toBe(0);
    } finally {
      await proxy.close();
    }
  });
});

// FEAT-2026-013 step B (QA T14): migration A only (no `budget_items.other_cost_id`, proxy mode `costLink`): the cost rows
// have no working "Porta in Soldi" (disabled, with the reason), nothing is written with the new column, and the
// export has both: the costs (from A) and `otherCostId: null` on every item.
test.describe("new code with migration A only (FEAT-2026-013 step B)", () => {
  async function stack() {
    const { stackEnv } = await import("../tests/support/supabase");
    const { loginAs } = await import("./support/auth");
    const { uniqueIp } = await import("./support/fixtures");
    const seed = await import("./support/seed");
    return { backend: stackEnv().url, loginAs, uniqueIp, seed };
  }

  test("AC11: 'Porta in Soldi' is disabled with the reason, a click opens nothing and no write names other_cost_id", async ({
    page,
  }) => {
    const { backend, loginAs, uniqueIp, seed } = await stack();
    const proxy = await startOldSchemaProxy(backend, { rsvp: false, costLink: true });
    try {
      const w = await seed.seedWedding({ templateTasks: false, budgetCents: 1_000_000 });
      await seed.setEstimateNumber(w, { source: "manual", adults: 80, children: 10, infants: 2 });
      const foto = await seed.budgetCategoryId(w, "foto-video");
      const id = await seed.addOtherCost(w, {
        name: "Fotografo",
        categoryId: foto,
        kind: "one_off",
        amountCents: 250_000,
      });
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.goto("/budget/costi");
      await page.waitForLoadState("networkidle");
      const rowOf = page.getByTestId(`cost-${id}`);
      const bring = rowOf.getByRole("button", { name: "Porta in Soldi" });
      await expect(bring).toHaveAttribute("aria-disabled", "true");
      await expect(rowOf).toContainText("Per ora non si può portare in Soldi.");
      await bring.click({ force: true });
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect(proxy.newColumnWrites()).toBe(0);
      expect(
        (
          await (
            await import("./support/fixtures")
          )
            .serviceClient()
            .from("budget_items")
            .select("id")
            .eq("other_cost_id", id)
        ).data,
      ).toEqual([]);
    } finally {
      await proxy.close();
    }
  });
});

// FEAT-2026-010 QA-3, P7: the new code on the schema before M1 (`r03`, proxy mode `sala`) and before M2
// (`m1`, mode `sposi`, the window in which M2 failed). Invitati, the Elenco of the tables, Presenze
// and Scelte keep working, the Sala says it is not ready, no new column or RPC is ever sent.
for (const [mode, level] of [
  ["sala", "r03"],
  ["sposi", "m1"],
] as const) {
  test.describe(`new code on the schema at level ${level} (Sala, QA-3)`, () => {
    async function stack() {
      const { stackEnv } = await import("../tests/support/supabase");
      const { loginAs } = await import("./support/auth");
      const { uniqueIp } = await import("./support/fixtures");
      const seed = await import("./support/seed");
      return { backend: stackEnv().url, loginAs, uniqueIp, seed };
    }

    test(`AC28, NFR: ${level}: Invitati, Elenco, Presenze and Scelte work, the Sala is "non ancora pronta", newColumnWrites stays 0`, async ({
      page,
    }) => {
      const { backend, loginAs, uniqueIp, seed } = await stack();
      const proxy = await startOldSchemaProxy(backend, { rsvp: false, [mode]: true });
      try {
        const w = await seed.seedWedding({ templateTasks: false });
        seed.existingWedding(w.weddingId); // before M2 nobody was a spouse
        const table = await seed.addGuestTable(w, "Tavolo 1", { capacity: 4 });
        await seed.addGuest(w, { firstName: "Anna", lastName: "Prova", tableId: table });
        await loginAs(page, w.wedding.founder, uniqueIp());

        await page.goto("/invitati");
        await expect(page.getByRole("heading", { level: 1, name: "Invitati" })).toBeVisible();
        await expect(page.getByTestId("guests-error")).toHaveCount(0);
        await expect(page.getByRole("button", { name: /^Anna Prova/ })).toBeVisible();

        // the Elenco of the tables, and a plain write on it (a rename): no new column in the body
        await page.getByRole("tab", { name: "Tavoli" }).click();
        const card = page.getByTestId("table-card").filter({ hasText: "Tavolo 1" });
        await expect(card).toContainText("/ 4 posti");
        await card.click();
        await page.getByRole("dialog").getByLabel("Nome del tavolo").fill("Tavolo Uno");
        await page.getByRole("dialog").getByRole("button", { name: "Salva", exact: true }).click();
        await expect(page.getByText("Tavolo salvato.")).toBeVisible();
        await expect(
          page.getByTestId("table-card").filter({ hasText: "Tavolo Uno" }),
        ).toBeVisible();

        // the Sala: not ready, no error page, nothing sent
        await page.goto("/invitati?vista=sala");
        await expect(page.getByTestId("room-not-ready")).toContainText("Sala non ancora pronta");
        await expect(page.getByTestId("guests-error")).toHaveCount(0);

        // Presenze are part of Invitati; Scelte opens
        await page.goto("/invitati");
        await expect(page.getByText(/Presenze|Conferme/).first()).toBeVisible();
        const scelte = await page.goto("/scelte");
        expect(scelte?.status()).toBeLessThan(500);

        expect(
          proxy.stripped() + proxy.refused(),
          "the proxy answered as the old schema",
        ).toBeGreaterThan(0);
        expect(proxy.newColumnWrites(), "no write sent a column of M1/M2").toBe(0);
        expect(proxy.newRpcCalls(), "no RPC of M1/M2 was called").toBe(0);
      } finally {
        await proxy.close();
      }
    });

    test(`NFR: ${level}: a person is added and moved to a table with no new column in any write`, async ({
      page,
    }) => {
      const { backend, loginAs, uniqueIp, seed } = await stack();
      const proxy = await startOldSchemaProxy(backend, { rsvp: false, [mode]: true });
      try {
        const w = await seed.seedWedding({ templateTasks: false });
        seed.existingWedding(w.weddingId);
        const table = await seed.addGuestTable(w, "Tavolo 1", { capacity: 4 });
        await seed.addGuest(w, { firstName: "Anna", lastName: "Prova" });
        await loginAs(page, w.wedding.founder, uniqueIp());
        await page.goto("/invitati");
        await page.getByRole("button", { name: /^Anna Prova/ }).click();
        await page.getByRole("dialog").getByLabel("Tavolo").selectOption({ label: "Tavolo 1" });
        await page
          .getByRole("dialog")
          .getByRole("button", { name: /^Salva/ })
          .click();
        const { serviceClient } = await import("./support/fixtures");
        await expect
          .poll(
            async () =>
              (
                await serviceClient()
                  .from("guests")
                  .select("table_id")
                  .eq("wedding_id", w.weddingId)
                  .eq("first_name", "Anna")
                  .single()
              ).data?.table_id,
          )
          .toBe(table);
        expect(proxy.newColumnWrites()).toBe(0);
        expect(proxy.newRpcCalls()).toBe(0);
      } finally {
        await proxy.close();
      }
    });
  });
}

test("NFR: a failing probe of the new columns (not 42703) is a loading error, never 'Sala non ancora pronta' or the old list", async ({
  page,
}) => {
  const { stackEnv } = await import("../tests/support/supabase");
  const { loginAs } = await import("./support/auth");
  const { uniqueIp } = await import("./support/fixtures");
  const seed = await import("./support/seed");
  const proxy = await startOldSchemaProxy(stackEnv().url, {
    rsvp: false,
    sala: { probeError: { status: 500, code: "XX000", message: "boom (stub)" } },
  });
  try {
    const w = await seed.seedWedding({ templateTasks: false });
    await loginAs(page, w.wedding.founder, uniqueIp());
    await page.goto("/invitati?vista=sala");
    await expect(page.getByTestId("guests-error")).toContainText(
      "Non riesco a caricare gli invitati",
    );
    await expect(page.getByTestId("room-not-ready")).toHaveCount(0);
  } finally {
    await proxy.close();
  }
});

/**
 * FEAT-2026-012 T15 (QA-2, AC10): the NEW code on a schema WITHOUT `guests.party_only`, in the two states a deploy can
 * leave. (a) the Sala migration ran, the party one did not (level `m2`): a small proxy of this file refuses every
 * read and write that names `party_only` and strips it from answers. (b) neither ran (level `r03`): the proxy of
 * `stub-supabase` in mode `sala`. In both the field, the filter, the bulk action, the sign and the switch are
 * hidden, the rest works and nothing the code writes names the column.
 */
type PartyLessProxy = {
  close: () => Promise<void>;
  refused: () => number;
  partyWrites: () => number;
};

function stripPartyKey(value: unknown): number {
  let removed = 0;
  if (Array.isArray(value)) for (const v of value) removed += stripPartyKey(v);
  else if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    if ("party_only" in o) {
      delete o["party_only"];
      removed += 1;
    }
    for (const v of Object.values(o)) removed += stripPartyKey(v);
  }
  return removed;
}

async function startPartyLessProxy(backend: string): Promise<PartyLessProxy> {
  const port = Number(
    new URL(process.env["E2E_DEGRADED_SUPABASE_URL"] ?? "http://127.0.0.1:54499").port,
  );
  let refused = 0;
  let partyWrites = 0;
  const reply = (
    response: import("node:http").ServerResponse,
    status: number,
    code: string,
    message: string,
  ) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify({ code, details: null, hint: null, message }));
  };
  const server: Server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (c: Buffer) => chunks.push(c));
    request.on("end", () => {
      void (async () => {
        try {
          const headers = new Headers();
          for (const [k, v] of Object.entries(request.headers)) {
            if (
              v === undefined ||
              ["host", "connection", "content-length", "accept-encoding"].includes(k)
            )
              continue;
            headers.set(k, Array.isArray(v) ? v.join(", ") : v);
          }
          const method = request.method ?? "GET";
          const body =
            chunks.length > 0 && method !== "GET" && method !== "HEAD"
              ? Buffer.concat(chunks)
              : undefined;
          const parsed = new URL(request.url ?? "/", "http://proxy.invalid");
          const path = parsed.pathname;
          if (path === "/rest/v1/guests" && (method === "GET" || method === "HEAD")) {
            const text = `${parsed.searchParams.get("select") ?? ""} ${[...parsed.searchParams.keys()].join(" ")}`;
            if (/\bparty_only\b/.test(text)) {
              refused += 1;
              return reply(response, 400, "42703", "column guests.party_only does not exist");
            }
          } else if (body) {
            const text = body.toString("utf8");
            if (/"party_only"\s*:/.test(text) || /"p_op"\s*:\s*"party_(on|off)"/.test(text)) {
              partyWrites += 1;
              return reply(
                response,
                400,
                "PGRST204",
                "Could not find the 'party_only' column of 'guests' in the schema cache",
              );
            }
          }
          const upstream = await fetch(`${backend}${request.url}`, {
            method,
            headers,
            ...(body ? { body } : {}),
            redirect: "manual",
          });
          let payload = Buffer.from(await upstream.arrayBuffer());
          if (upstream.ok && path.startsWith("/rest/v1/") && payload.length > 0) {
            try {
              const json = JSON.parse(payload.toString("utf8")) as unknown;
              if (stripPartyKey(json) > 0) payload = Buffer.from(JSON.stringify(json));
            } catch {
              /* not JSON: forward as is */
            }
          }
          const out: Record<string, string> = {};
          upstream.headers.forEach((v, k) => {
            if (
              !["content-encoding", "transfer-encoding", "content-length", "connection"].includes(k)
            )
              out[k] = v;
          });
          response.writeHead(upstream.status, out);
          response.end(payload);
        } catch {
          response.writeHead(502);
          response.end();
        }
      })();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return {
    refused: () => refused,
    partyWrites: () => partyWrites,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/** What stays hidden without `party_only`, and what still works. Every locator is a count of 0. */
async function expectPartyHidden(page: Page) {
  const dialog = page.getByRole("dialog");
  await expect(page.getByTestId("party-badge")).toHaveCount(0);
  await expect(page.getByTestId("guests-count")).not.toContainText("solo al party");
  await page.getByTestId("filters-button").click();
  await expect(dialog.getByRole("radiogroup", { name: "Viene a" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Aggiungi", exact: true }).click();
  await dialog.getByRole("button", { name: "Un gruppo" }).click();
  await expect(dialog.getByRole("heading", { name: "Nuovo gruppo" })).toBeVisible();
  await expect(dialog.getByText("Solo al party")).toHaveCount(0);
  await expect(dialog.getByRole("group", { name: /Viene a/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByTestId("guest-row").filter({ hasText: "Anna Rossi" }).click();
  await expect(dialog.getByLabel("Nome", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("group", { name: "Viene a" })).toHaveCount(0);
  await expect(dialog.getByText("Chi viene solo al party non ha posto a tavola.")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await dialog.getByRole("button", { name: "Seleziona" }).click();
  await page.getByRole("checkbox", { name: "Seleziona Anna Rossi" }).check();
  await page
    .getByTestId("selection-bar")
    .getByRole("button", { name: /^Assegna/ })
    .click();
  await expect(dialog.getByRole("button", { name: "Viene a" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByTestId("selection-bar").getByRole("button", { name: "Fine" }).click();
}

test.describe("new code without `party_only` (FEAT-2026-012, QA-2)", () => {
  async function setup() {
    const { stackEnv } = await import("../tests/support/supabase");
    const { loginAs } = await import("./support/auth");
    const { uniqueIp, serviceClient } = await import("./support/fixtures");
    const seed = await import("./support/seed");
    const w = await seed.seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
    const anna = await seed.addGuest(w, { firstName: "Anna", lastName: "Rossi" });
    const bruno = await seed.addGuest(w, { firstName: "Bruno", lastName: "Rossi" });
    await serviceClient().from("guests").update({ party_only: true }).eq("id", bruno);
    const login = async (page: Page) => {
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.goto("/invitati");
      await expect(page.getByRole("heading", { level: 1, name: "Invitati" })).toBeVisible();
      await expect(page.getByText("Non riesco a raggiungere il servizio")).toHaveCount(0);
    };
    const partyOf = async (first: string) =>
      (
        await serviceClient()
          .from("guests")
          .select("party_only")
          .eq("wedding_id", w.weddingId)
          .eq("first_name", first)
          .single()
      ).data?.party_only;
    return { backend: stackEnv().url, w, anna, bruno, login, partyOf, seed };
  }

  test("only the Sala migration ran (level m2): no field, filter, bulk action or sign; a plain save writes no new column", async ({
    page,
  }) => {
    const { backend, w, login, partyOf, seed, bruno } = await setup();
    const proxy = await startPartyLessProxy(backend);
    try {
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
      await login(page);
      expect(
        proxy.refused(),
        "the proxy answered as the schema without party_only",
      ).toBeGreaterThan(0);
      await expectPartyHidden(page);

      // the rest works: a plain edit saves and names no new column
      await page.getByTestId("guest-row").filter({ hasText: "Anna Rossi" }).click();
      await page.getByRole("dialog").getByLabel("Cognome").fill("Rossi-Neri");
      await page.getByRole("dialog").getByRole("button", { name: "Salva", exact: true }).click();
      await expect(
        page.getByTestId("guest-row").filter({ hasText: "Anna Rossi-Neri" }),
      ).toBeVisible();

      expect(proxy.partyWrites(), "nothing the new code sends names party_only").toBe(0);
      expect(await partyOf("Bruno"), "an old-schema save never touches the sign").toBe(true);

      // the public page of a link: no "Invito" line without the column
      const link = await seed.addRsvpLink(w, { guestId: bruno }, { shared: true });
      const guest = await page.context().newPage();
      await guest.goto(link.path);
      await expect(guest.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(guest.getByText(/Invito:/)).toHaveCount(0);
      expect(problems).toEqual([]);
    } finally {
      await proxy.close();
    }
  });

  test("neither migration ran (level r03): the same hidden controls", async ({ page }) => {
    const { backend, login } = await setup();
    const proxy = await startOldSchemaProxy(backend, { rsvp: false, sala: true });
    try {
      await login(page);
      expect(
        proxy.refused() + proxy.stripped(),
        "the proxy answered as the old schema",
      ).toBeGreaterThan(0);
      await expectPartyHidden(page);
      expect(proxy.newColumnWrites()).toBe(0);
    } finally {
      await proxy.close();
    }
  });
});

/**
 * FEAT-2026-012 T16 (QA-2, AC18): the NEW code with the party migration applied (`guests.party_only` is there) but NOT the
 * party-prices one (`decision_options.party_price_*`, `location_estimates.manual_party_*`, the party keys of
 * `location_estimate_counts`). A small proxy refuses every read and write that names those columns (42703 / PGRST204)
 * and strips them from answers. Expected: the party price controls, the party fieldset, the notice and the party rows
 * are hidden and the totals are today's (the people at the party are counted as everybody, as before the feature); a
 * plain save writes no new column; the prices already in the database are untouched.
 */
const PRICE_COLUMN =
  /\b(party_price_(adult|child|infant)_cents|manual_party_(adults|children|infants))\b/;
const PRICE_KEYS =
  /^(party_price_(adult|child|infant)_cents|manual_party_(adults|children|infants)|guestListParty|yesParty)$/;

function stripPriceKeys(value: unknown): number {
  let removed = 0;
  if (Array.isArray(value)) for (const v of value) removed += stripPriceKeys(v);
  else if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    for (const key of Object.keys(o)) {
      if (PRICE_KEYS.test(key)) {
        delete o[key];
        removed += 1;
      }
    }
    for (const v of Object.values(o)) removed += stripPriceKeys(v);
  }
  return removed;
}

async function startPriceLessProxy(backend: string) {
  const port = Number(
    new URL(process.env["E2E_DEGRADED_SUPABASE_URL"] ?? "http://127.0.0.1:54499").port,
  );
  let refused = 0;
  let priceWrites = 0;
  const reply = (
    response: import("node:http").ServerResponse,
    status: number,
    code: string,
    message: string,
  ) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify({ code, details: null, hint: null, message }));
  };
  const server: Server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (c: Buffer) => chunks.push(c));
    request.on("end", () => {
      void (async () => {
        try {
          const headers = new Headers();
          for (const [k, v] of Object.entries(request.headers)) {
            if (
              v === undefined ||
              ["host", "connection", "content-length", "accept-encoding"].includes(k)
            )
              continue;
            headers.set(k, Array.isArray(v) ? v.join(", ") : v);
          }
          const method = request.method ?? "GET";
          const body =
            chunks.length > 0 && method !== "GET" && method !== "HEAD"
              ? Buffer.concat(chunks)
              : undefined;
          const parsed = new URL(request.url ?? "/", "http://proxy.invalid");
          const path = parsed.pathname;
          if (method === "GET" || method === "HEAD") {
            const text = `${parsed.searchParams.get("select") ?? ""} ${[...parsed.searchParams.keys()].join(" ")}`;
            if (PRICE_COLUMN.test(text)) {
              refused += 1;
              return reply(response, 400, "42703", "column does not exist");
            }
          } else if (body && PRICE_COLUMN.test(body.toString("utf8"))) {
            priceWrites += 1;
            return reply(
              response,
              400,
              "PGRST204",
              "Could not find the column in the schema cache",
            );
          }
          const upstream = await fetch(`${backend}${request.url}`, {
            method,
            headers,
            ...(body ? { body } : {}),
            redirect: "manual",
          });
          let payload = Buffer.from(await upstream.arrayBuffer());
          if (upstream.ok && path.startsWith("/rest/v1/") && payload.length > 0) {
            try {
              const json = JSON.parse(payload.toString("utf8")) as unknown;
              if (stripPriceKeys(json) > 0) {
                refused += 1;
                payload = Buffer.from(JSON.stringify(json));
              }
            } catch {
              /* not JSON: forward as is */
            }
          }
          const out: Record<string, string> = {};
          upstream.headers.forEach((v, k) => {
            if (
              !["content-encoding", "transfer-encoding", "content-length", "connection"].includes(k)
            )
              out[k] = v;
          });
          response.writeHead(upstream.status, out);
          response.end(payload);
        } catch {
          response.writeHead(502);
          response.end();
        }
      })();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return {
    refused: () => refused,
    priceWrites: () => priceWrites,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test.describe("new code without the party prices (FEAT-2026-012, QA-2, AC18)", () => {
  test("only the first party migration ran: no party price, no party numbers, no notice; totals as today; a plain save writes no new column and keeps the stored party price", async ({
    page,
  }) => {
    const { stackEnv } = await import("../tests/support/supabase");
    const { loginAs } = await import("./support/auth");
    const { uniqueIp, serviceClient } = await import("./support/fixtures");
    const seed = await import("./support/seed");
    const proxy = await startPriceLessProxy(stackEnv().url);
    try {
      const w = await seed.seedWedding({ templateTasks: false });
      const guests = await seed.seedGuests(w, 12);
      // 4 people at the party (the first migration is there) and a party price stored by the new code before
      expect(
        (
          await w.wedding.founderClient.rpc("guests_bulk", {
            p_ids: guests.ids.slice(0, 4),
            p_op: "party_on",
          } as never)
        ).error,
      ).toBeNull();
      await seed.setEstimateNumber(w, { source: "guest_list" });
      const rosa = await seed.addLocation(w, "Villa Rosa", {
        prices: { adult: 9000, child: 5000 },
        costItems: [
          { name: "Open bar", kind: "per_person", amountCents: 1000, childAmountCents: 500 },
          { name: "Ospiti al party", kind: "per_unit", amountCents: 4000, quantity: 4 },
        ],
      });
      await w.wedding.founderClient
        .from("decision_options")
        .update({ party_price_adult_cents: 4000 })
        .eq("id", rosa);
      await seed.addLocation(w, "Castello Alto", { prices: { adult: 12000 } });

      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.goto("/scelte/location");
      await expect(page.getByRole("heading", { level: 1, name: "La location" })).toBeVisible();
      expect(
        proxy.refused(),
        "the proxy answered as the schema without party prices",
      ).toBeGreaterThan(0);
      const card = page
        .locator("[data-testid^='option-']")
        .filter({ hasText: "Villa Rosa" })
        .filter({ visible: true })
        .first();

      // today's total: everybody counted "a tutto" (13 × 90 + 50 + Open bar 135 + Ospiti 160), no party word anywhere
      await expect(card).toContainText("€ 1.515");
      await expect(card).toContainText("per 14 persone");
      await expect(page.locator("main")).not.toContainText("solo al party");
      await expect(page.locator("main")).not.toContainText("Incompleta: manca il prezzo party");
      await card.getByText("Mostra il calcolo").click();
      await expect(
        card.getByText("Open bar · 13 adulti × € 10 + 1 bambino × € 5 = € 135", { exact: true }),
      ).toBeVisible();
      await expect(card).not.toContainText("Party ·");
      await expect(card).not.toContainText("a tutto");
      const compare = page.getByTestId("cost-compare").filter({ visible: true });
      await expect(compare).toContainText("Prezzo adulti € 90");
      await expect(compare).not.toContainText("Prezzo party");

      // the sheet: no party price, no notice (there is an "A quantità" cost and 4 people at the party)
      await card.getByRole("button", { name: "Modifica", exact: true }).click();
      const sheet = page.getByRole("dialog");
      await expect(sheet.getByLabel("Adulti", { exact: true })).toBeVisible();
      await expect(sheet.getByRole("group", { name: "Prezzo party a persona" })).toHaveCount(0);
      await expect(sheet.getByLabel(/Prezzo party/)).toHaveCount(0);
      await expect(sheet.getByTestId("party-double-count")).toHaveCount(0);
      await expect(sheet.getByText("Conta solo chi viene a tutto.")).toHaveCount(0);
      await sheet.getByLabel("Comune").fill("Siena");
      await sheet.getByRole("button", { name: "Salva", exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      const saved = await serviceClient()
        .from("decision_options")
        .select("comune,party_price_adult_cents,price_adult_cents")
        .eq("id", rosa)
        .single();
      expect(saved.data).toEqual({
        comune: "Siena",
        party_price_adult_cents: 4000,
        price_adult_cents: 9000,
      });

      // "Per quante persone?": only the three plain fields, saving writes no party number
      await card.getByRole("button", { name: /^Cambia/ }).click();
      const dialog = page.getByRole("dialog", { name: "Per quante persone?" });
      await expect(dialog.getByTestId("source-guest_list")).toContainText(
        "La lista invitati (13 adulti, 1 bambino, 0 neonati)",
      );
      await dialog.getByRole("radio", { name: /Scrivo io i numeri/ }).click();
      await expect(dialog.getByRole("group", { name: "Solo al party" })).toHaveCount(0);
      await expect(dialog.getByRole("group", { name: "Tutto", exact: true })).toHaveCount(0);
      await dialog.getByRole("textbox", { name: "Adulti", exact: true }).fill("20");
      await dialog.getByRole("textbox", { name: "Bambini", exact: true }).fill("0");
      await dialog.getByRole("textbox", { name: "Neonati", exact: true }).fill("0");
      await dialog.getByRole("button", { name: "Salva" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(card).toContainText("per 20 persone", { timeout: 10_000 });
      expect(proxy.priceWrites(), "nothing the new code sends names a party-price column").toBe(0);
      expect(problems).toEqual([]);
    } finally {
      await proxy.close();
    }
  });
});

/**
 * FEAT-2026-031 (criteria 9 and 13): Soldi for who may read it and not write it shows the figures and
 * no command. The proxy refuses `budget/write`; the data are the real ones.
 */
test.describe("Soldi read-only (FEAT-2026-031)", () => {
  test("figures and categories are there, on a computer and on a phone, with no write command", async ({
    page,
  }) => {
    const { stackEnv } = await import("../tests/support/supabase");
    const { loginAs } = await import("./support/auth");
    const { uniqueIp } = await import("./support/fixtures");
    const seed = await import("./support/seed");
    const proxy = await startOldSchemaProxy(stackEnv().url, { rsvp: false, readOnlyBudget: true });
    try {
      const w = await seed.seedWedding({ templateTasks: false, budgetCents: 1_000_000 });
      const catering = await seed.budgetCategoryId(w, "catering");
      const item = await w.wedding.founderClient
        .from("budget_items")
        .insert({
          wedding_id: w.weddingId,
          category_id: catering,
          description: "Menu",
          status: "agreed",
          planned_cents: 1_200_000,
          agreed_cents: 1_200_000,
        })
        .select("id")
        .single();
      expect(item.error).toBeNull();
      const paid = await w.wedding.founderClient.from("payments").insert({
        wedding_id: w.weddingId,
        item_id: item.data!.id,
        kind: "deposit",
        amount_cents: 100_000,
        due_date: seed.romeDate(20),
        paid: false,
      });
      expect(paid.error).toBeNull();
      await loginAs(page, w.wedding.founder, uniqueIp());

      const commands = page
        .getByRole("main")
        .getByRole("button", {
          name: /Aggiungi|Modifica|Elimina|Segna pagato|Registra|Cambia il budget|Aggiorna/,
        });
      for (const [width, height] of [
        [1280, 800],
        [390, 844],
      ] as const) {
        await page.setViewportSize({ width, height });
        await page.goto("/budget");
        await expect(page.getByTestId("money-notice")).toContainText("supera il budget di € 2.000");
        await expect(page.getByTestId("upcoming-payments")).toContainText("Menu");
        await expect(page.getByRole("button", { name: "Storico" })).toBeVisible();
        await expect(commands).toHaveCount(0);
        await page.goto(`/budget/${catering}`);
        await expect(page.getByTestId(`item-${item.data!.id}`)).toContainText("Menu");
        await expect(commands).toHaveCount(0);
      }
      expect(proxy.refused(), "the proxy did refuse the write permission").toBeGreaterThan(0);
    } finally {
      await proxy.close();
    }
  });
});

/**
 * FEAT-2026-034 BR8: the new code on the database without the suppliers (deploy before `migrate`, or a failed
 * migration). The proxy answers as the old schema does; the real rows have a supplier, so a name on a page would
 * mean the code got past it.
 */
test.describe("without the suppliers' table (BR8)", () => {
  test("Soldi and Home as before, no Fornitori row, Pagamenti without names", async ({ page }) => {
    const { stackEnv } = await import("../tests/support/supabase");
    const { loginAs } = await import("./support/auth");
    const { uniqueIp } = await import("./support/fixtures");
    const seed = await import("./support/seed");
    const w = await seed.seedWedding({ templateTasks: false, budgetCents: 1_000_000 });
    await seed.saveSupplier(
      w,
      { name: "Fiori Prova" },
      await seed.agreedItem(w, "fiori-allestimento", "Fiori e allestimento", 190_000),
      [{ kind: "deposit", amount_cents: 60_000, due_date: seed.romeDate(5) }],
    );
    const proxy = await startOldSchemaProxy(stackEnv().url, { rsvp: false, suppliers: true });
    try {
      await loginAs(page, w.wedding.founder, uniqueIp());
      const main = page.getByRole("main");
      await page.goto("/budget");
      await expect(page.getByTestId("sum-remaining")).toHaveText(/1\.900/);
      await expect(page.getByTestId("upcoming-payments")).toContainText("Fiori e allestimento");
      await expect(page.getByTestId("suppliers-link")).toHaveCount(0);
      await expect(main).not.toContainText("Fiori Prova");
      await page.goto("/");
      await expect(main).toContainText("Fiori e allestimento");
      await expect(main).not.toContainText("Fiori Prova");
      await page.goto("/budget/pagamenti");
      await expect(page.getByTestId("to-pay")).toHaveText(/1\.900/);
      await expect(main).toContainText("Fiori e allestimento");
      await expect(main).not.toContainText("Fiori Prova");
      await expect(main.getByRole("link", { name: /Fornitori/ })).toHaveCount(0);
      await page.goto("/budget/fornitori");
      await expect(main).toContainText("I fornitori non sono ancora disponibili.");
      expect(proxy.refused(), "the proxy did answer as the old schema").toBeGreaterThan(0);
    } finally {
      await proxy.close();
    }
  });
});

/**
 * FEAT-2026-037 (AC8): the new code on the database without the programme (deploy before `migrate`). The real rows
 * are there and switched on, so a title on a page would mean the code got past the proxy.
 */
test.describe("without the programme's tables (FEAT-2026-037)", () => {
  test("a guest answers and sees the page of today; no box in Inviti; the couple's page says 'non ancora disponibile'", async ({
    page,
  }) => {
    const { stackEnv } = await import("../tests/support/supabase");
    const { loginAs } = await import("./support/auth");
    const { uniqueIp } = await import("./support/fixtures");
    const { addMoments, programme, sayYes, seedDay, showProgramme } = await import("./support/programma");
    const f = await seedDay();
    await addMoments(f.w, [{ starts: "16:30", title: "Momento che non si deve leggere", audience: "all" }]);
    await showProgramme(f.w);
    const proxy = await startOldSchemaProxy(stackEnv().url, { rsvp: false, programme: true });
    try {
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
      page.on("console", (message) => {
        if (message.type() === "error") problems.push(`console: ${message.text()}`);
      });
      await page.context().setExtraHTTPHeaders({ "x-forwarded-for": uniqueIp() });
      await page.goto(f.links.full.path);
      await sayYes(page, [f.ids.paolo]);
      expect(proxy.refused(), "the proxy answered as the old schema").toBeGreaterThan(0);
      await expect(programme(page)).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Qui sotto trovi il programma." })).toHaveCount(0);
      await page.reload();
      await expect(page.getByTestId("rsvp-summary").filter({ visible: true })).toContainText("Paolo Esempio");
      await expect(programme(page)).toHaveCount(0);
      expect(await page.content()).not.toContain("Momento che non si deve leggere");

      await page.emulateMedia({ reducedMotion: "reduce" });
      await loginAs(page, f.w.wedding.founder, uniqueIp());
      await page.goto("/invitati?vista=inviti");
      await expect(page.getByTestId("std-entry").filter({ visible: true })).toBeVisible();
      await expect(page.getByTestId("programme-entry")).toHaveCount(0);
      await page.goto("/invitati/programma");
      await expect(page.getByText("Il programma non è ancora disponibile. Riprovate fra poco.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Aggiungi un momento" })).toHaveCount(0);
      expect(problems.filter((p) => !/Failed to load resource/.test(p))).toEqual([]);
    } finally {
      await proxy.close();
    }
  });
});

/**
 * FEAT-2026-038 (AC7): the new code on the database without the two functions of the proposal (deploy before
 * `migrate`). The preview opens as usual; accepting says it is not ready and writes nothing.
 */
test.describe("without the seat proposal functions (FEAT-2026-038)", () => {
  test("the preview opens, 'Fai sedere' says 'non è ancora pronta', the ticks stay and nobody is seated", async ({
    page,
  }) => {
    const { stackEnv } = await import("../tests/support/supabase");
    const { loginAs } = await import("./support/auth");
    const { uniqueIp, serviceClient } = await import("./support/fixtures");
    const seed = await import("./support/seed");
    const w = await seed.seedWedding({ templateTasks: false });
    await seed.addGuestTable(w, "Tavolo 1", { capacity: 8 });
    await seed.addGuest(w, { firstName: "Anna", lastName: "Prova" });
    await seed.addGuest(w, { firstName: "Bruno", lastName: "Prova" });
    const proxy = await startOldSchemaProxy(stackEnv().url, { rsvp: false, proposal: true });
    try {
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.goto("/invitati");
      await page.getByRole("tab", { name: "Tavoli" }).click();
      await page.getByRole("button", { name: "Proponi i posti" }).click();
      const sheet = page.getByRole("dialog", { name: "Proposta per i tavoli" });
      await sheet.getByRole("checkbox", { name: /^Bruno Prova al / }).click();
      await sheet.getByRole("button", { name: "Fai sedere 1 persona" }).click();
      await expect(sheet.getByRole("alert")).toHaveText(
        "Questa funzione non è ancora pronta. Riprova tra qualche minuto.",
      );
      await expect(sheet.getByRole("checkbox", { name: /^Bruno Prova al / })).not.toBeChecked();
      await expect(sheet.getByRole("button", { name: "Fai sedere 1 persona" })).toBeEnabled();
      expect(proxy.newRpcCalls(), "the proxy answered as the old schema").toBeGreaterThan(0);
      const seated = await serviceClient()
        .from("guests")
        .select("id")
        .eq("wedding_id", w.weddingId)
        .is("spouse", null)
        .not("table_id", "is", null);
      expect(seated.data).toEqual([]);
      expect(problems).toEqual([]);
    } finally {
      await proxy.close();
    }
  });
});

test.describe("without the photo tables (FEAT-2026-035)", () => {
  test("no Foto tab, no card in Home, the options page says it is coming, a QR address is the neutral 404", async ({
    page,
  }) => {
    const { stackEnv } = await import("../tests/support/supabase");
    const { loginAs } = await import("./support/auth");
    const { uniqueIp } = await import("./support/fixtures");
    const seed = await import("./support/seed");
    const w = await seed.seedWedding({
      templateTasks: false,
      scenarios: [{ kind: "fixed", date_from: seed.romeDate(0) }],
    });
    await seed.chooseDate(w);
    const proxy = await startOldSchemaProxy(stackEnv().url, { rsvp: false, photos: true });
    try {
      await loginAs(page, w.wedding.founder, uniqueIp());
      const main = page.getByRole("main");
      await page.goto("/");
      await expect(main).toBeVisible();
      await expect(main).not.toContainText("Foto degli ospiti");
      await page.goto("/invitati");
      await expect(page.getByRole("tab", { name: "Persone" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Foto", exact: true })).toHaveCount(0);
      await page.goto("/invitati/foto");
      await expect(page).toHaveURL(/\/invitati$/);
      await page.goto("/altro/foto-ospiti");
      await expect(main).toContainText("Questa pagina è in arrivo: riprovate tra qualche minuto.");
      const dead = await page.goto(`/foto/${"a".repeat(43)}`);
      expect(dead!.status()).toBe(404);
      await expect(page.locator("#nome-ospite")).toHaveCount(0);
      expect(proxy.refused(), "the proxy did answer as the old schema").toBeGreaterThan(0);
    } finally {
      await proxy.close();
    }
  });
});
