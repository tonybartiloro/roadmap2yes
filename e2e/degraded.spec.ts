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
    await expect(main).not.toContainText(/Tony|Jessica|sviluppator/i);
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
      const w = await seed.seedWedding({ templateTasks: false, names: { a: "Tony", b: "Jessica" } });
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
      await expect(card.getByRole("button", { name: "Sì 1, mostra solo loro" })).toBeVisible();
      // nothing of PR2: no deadline row, no notice, no deadline entry in Altro
      await expect(card.getByText(/scadenza|Risposte aperte|Risposte chiuse|stasera/i)).toHaveCount(0);
      await expect(page.getByTestId("date-notice").filter({ visible: true })).toHaveCount(0);
      await page.getByRole("button", { name: "Altro", exact: true }).click();
      const menu = page.getByRole("dialog");
      await expect(menu.getByRole("button", { name: /^Invia i link/ })).toBeVisible();
      await expect(menu.getByRole("button", { name: "Scadenza delle risposte" })).toHaveCount(0);
      await menu.getByRole("button", { name: "Seleziona" }).click();
      const bar = page.getByTestId("selection-bar");
      await page.getByRole("checkbox", { name: "Seleziona Anna Rossi" }).check();
      await expect(bar.getByRole("button", { name: "Assegna a gruppo" })).toBeVisible(); // the R-03 bar
      await expect(bar.getByRole("button", { name: "Segna presenza" })).toHaveCount(0);
      await bar.getByRole("button", { name: "Fine" }).click();

      // the person sheet shows the answer read-only: no way to change it
      await page.getByTestId("guest-row").filter({ hasText: "Anna Rossi" }).click();
      const sheet = page.getByRole("dialog");
      await expect(sheet.getByRole("heading", { name: "Presenza" })).toBeVisible();
      await expect(sheet.getByText(/^Ultima risposta: .+, dall'invitato$/)).toBeVisible();
      await expect(sheet.getByRole("radio", { name: "In attesa" })).toHaveCount(0); // (the "Lato" radios stay)
      await expect(sheet.getByText("Le preferenze di")).toHaveCount(0);
      await page.keyboard.press("Escape");

      // the guest page: the old shape of the page (no `deadline`), the form as before, no error
      const guest = await page.context().newPage();
      await guest.goto(link.path);
      await expect(guest.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(guest.getByTestId("rsvp-closed-banner").filter({ visible: true })).toHaveCount(0);
      await expect(guest.getByText("Rispondi entro")).toHaveCount(0);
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
      await expect(page.getByRole("heading", { level: 1, name: "Dove ci sposiamo?" })).toBeVisible();
      expect(proxy.refused(), "the proxy answered as the old schema").toBeGreaterThan(0);
      await expect(page.getByText("Non riesco a mostrarti le scelte")).toHaveCount(0);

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
      const saved = await seed.serviceClient().from("decision_options").select("comune,cost_cents,price_adult_cents,cost_items").eq("id", rosa).single();
      expect(saved.data).toEqual({ comune: "Siena", cost_cents: 450_000, price_adult_cents: null, cost_items: [] });
      expect(proxy.newColumnWrites(), "the new code must not send a new column on the old schema").toBe(0);

      // the chosen location: the Budget command is there but disabled, with the reason; nothing opens
      await seed.chooseLocationOption(w, rosa);
      await page.reload();
      const chosen = page.locator("[data-testid^='option-']").filter({ hasText: "Villa Rosa" }).filter({ visible: true }).first();
      const bring = chosen.getByRole("button", { name: "Porta nel Budget" });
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

  test("the Budget opens with no notice and no error, even for an item brought from a location; the export falls back to empty new keys", async ({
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
      await expect(page.getByText("Location: Villa Rosa").filter({ visible: true }).first()).toBeVisible();
      await expect(page.getByTestId("estimate-changed")).toHaveCount(0);
      await expect(page.getByText(/La location collegata/)).toHaveCount(0);
      await expect(page.getByText("Non riesco")).toHaveCount(0);
      expect(proxy.stripped(), "the proxy stripped the link column").toBeGreaterThan(0);

      await page.goto("/altro/esporta");
      const waiting = page.waitForEvent("download");
      await page.getByTestId("export-json").click();
      const file = await waiting;
      const chunks: Buffer[] = [];
      for await (const chunk of await file.createReadStream()) chunks.push(chunk as Buffer);
      const doc = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
      expect(doc["schemaVersion"]).toBe(1);
      const option = doc["decisionOptions"].find((o: Record<string, unknown>) => o["title"] === "Villa Rosa");
      expect(option["costCents"]).toBe(450_000); // the old keys are all there
      expect(option["pricePerPerson"]).toEqual({ adultCents: null, childCents: null, infantCents: null });
      expect(option["costItems"]).toEqual([]);
      expect(doc["locationEstimate"]).toBeNull();
      const item = doc["budget"]["items"].find((i: Record<string, unknown>) => i["description"] === "Location: Villa Rosa");
      expect(item["locationOptionId"]).toBeNull();
      expect(problems.filter((p) => !/Failed to load resource/.test(p))).toEqual([]);
    } finally {
      await proxy.close();
    }
  });

  test("a probe that fails for another reason is a loading error, never 'solo leggere'", async ({ page }) => {
    const { backend, loginAs, uniqueIp, seed } = await stack();
    const proxy = await startOldSchemaProxy(backend, {
      rsvp: false,
      location: { probeError: { status: 403, code: "42501", message: "permission denied for table location_estimates" } },
    });
    try {
      const w = await seed.seedWedding({ templateTasks: false });
      await seed.addLocation(w, "Villa Rosa", { costCents: 450_000 });
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.goto("/scelte/location");
      await expect(page.getByText("Non riesco a mostrarti le scelte")).toBeVisible();
      await expect(page.getByText("Per ora i costi si possono solo leggere.")).toHaveCount(0);
      await expect(page.getByText("Villa Rosa")).toHaveCount(0); // no half page with the wrong mode
    } finally {
      await proxy.close();
    }
  });

  test("a probe that answers 500 (no PostgREST table error) is a loading error too, not the read-only mode", async ({ page }) => {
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
      await expect(page.getByText("Non riesco a mostrarti le scelte")).toBeVisible();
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

  test("AC1, AC12: six items without Regali that still fit at 320 px; /regali says 'non è ancora disponibile', no 500; Invitati and Budget open", async ({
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
        "Scelte",
        "Budget",
        "Invitati",
        "Opzioni",
      ]);
      await expect(nav(page).getByRole("link", { name: "Regali" })).toHaveCount(0);
      const fit = await page.evaluate(async () => {
        await document.fonts.ready;
        const links = [...document.querySelectorAll('nav[aria-label="Principale"] a')];
        return {
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          wide: links.filter((a) => {
            const span = a.querySelector("span:not([aria-hidden])")!;
            const range = document.createRange();
            range.selectNodeContents(span);
            return range.getBoundingClientRect().width > a.getBoundingClientRect().width + 0.5;
          }).length,
        };
      });
      expect(fit).toEqual({ overflow: 0, wide: 0 });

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

  test("AC13: the export on the old schema has giftItems and giftsReceived as empty arrays, schemaVersion 1, no error; the five buttons stay", async ({
    page,
  }) => {
    const { backend, loginAs, uniqueIp, seed } = await stack();
    const proxy = await startOldSchemaProxy(backend, { rsvp: false, gifts: true });
    try {
      const w = await seed.seedWedding({ templateTasks: false });
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.goto("/altro/esporta");
      await expect(page.getByText("Regali (CSV)")).toBeVisible();
      const waiting = page.waitForEvent("download");
      await page.getByTestId("export-json").click();
      const file = await waiting;
      const chunks: Buffer[] = [];
      for await (const chunk of await file.createReadStream()) chunks.push(chunk as Buffer);
      const doc = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
      expect(doc["schemaVersion"]).toBe(1);
      expect(doc["giftItems"]).toEqual([]);
      expect(doc["giftsReceived"]).toEqual([]);
      expect(proxy.giftsRefused()).toBeGreaterThan(0);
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
      gifts: { probeError: { status: 403, code: "42501", message: "permission denied for table gift_items" } },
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

// FEAT-2026-010 QA-3, P7: the new code on the schema before M1 (`r03`, proxy mode `sala`) and before M2
// (`m1`, mode `sposi`, the window in which M2 failed). Invitati, the Elenco of the tables, Presenze, Esporta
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

    test(`AC28, NFR: ${level}: Invitati, Elenco, Presenze, Esporta and Scelte work, the Sala is "non ancora pronta", newColumnWrites stays 0`, async ({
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
        await expect(page.getByTestId("table-card").filter({ hasText: "Tavolo Uno" })).toBeVisible();

        // the Sala: not ready, no error page, nothing sent
        await page.goto("/invitati?vista=sala");
        await expect(page.getByTestId("room-not-ready")).toContainText("Sala non ancora pronta");
        await expect(page.getByTestId("guests-error")).toHaveCount(0);

        // Presenze are part of Invitati; Esporta and Scelte open
        await page.goto("/invitati");
        await expect(page.getByText(/Presenze|Conferme/).first()).toBeVisible();
        const response = await page.goto("/altro/esporta");
        expect(response?.status()).toBeLessThan(500);
        await expect(page.getByTestId("export-json")).toBeVisible();
        const scelte = await page.goto("/scelte");
        expect(scelte?.status()).toBeLessThan(500);

        expect(proxy.stripped() + proxy.refused(), "the proxy answered as the old schema").toBeGreaterThan(0);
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
        await page.getByRole("dialog").getByRole("button", { name: /^Salva/ }).click();
        const { serviceClient } = await import("./support/fixtures");
        await expect
          .poll(
            async () =>
              (await serviceClient().from("guests").select("table_id").eq("wedding_id", w.weddingId).eq("first_name", "Anna").single()).data?.table_id,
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
    await expect(page.getByTestId("guests-error")).toContainText("Non riesco a caricare gli invitati");
    await expect(page.getByTestId("room-not-ready")).toHaveCount(0);
  } finally {
    await proxy.close();
  }
});
