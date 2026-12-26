/**
 * QA T6 (FEAT-2026-029): the new look, measured in the browser.
 *
 * AC map
 *  - AC1/AC2  a removed theme still saved is shown translated, never rewritten; "Tieni Velluto" saves
 *  - AC3      Regali and Data e location two taps away below 1024 px, the right item lit
 *  - AC5/AC6  Home: "Fatto" and "Annulla", double tap, conflict, error, "Apri" (`?compito=`)
 *  - AC8/AC9  every page at 7 widths: nothing sideways, one h1, last element and focus above the
 *             floating bar, Cormorant never under 20 px; reduced motion; the roses blocked
 *  - AC11     fonts plus roses of a cold Home on a phone: at most 120 KB, one picture
 *
 * The page matrix sets its own viewports, so it runs once (project `mobile`, the one of every PR).
 */
import type { Browser, Locator, Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import {
  expect,
  newFounder,
  serviceClient,
  strayAccount,
  test,
  uniqueIp,
} from "./support/fixtures";
import { openGroup } from "./support/guests";
import { tapOwned } from "./support/hydration";
import { noSidewaysScroll, seedInvited } from "./support/inviti";
import {
  addGiftItem,
  addGuest,
  addGuestGroup,
  addLocation,
  addPlacedTable,
  addRsvpLink,
  addTask,
  bringLocation,
  chooseDate,
  chooseLocation,
  chooseLocationOption,
  romeDate,
  seatGuests,
  seedWedding,
  setGiftsVisible,
  type SeededWedding,
} from "./support/seed";

test.describe.configure({ timeout: 120_000 });

const WIDTHS = [
  [320, 700],
  [390, 844],
  [768, 1024],
  [844, 390],
  [1024, 768],
  [1280, 800],
  [1920, 1080],
] as const;

type Seeded = { w: SeededWedding; category: string; rsvpPath: string };

/** Long names and titles on purpose: they are what cuts a layout. All invented. */
async function seedEverything(): Promise<Seeded> {
  const w = await seedWedding({
    budgetCents: 2_000_000,
    names: { a: "Massimiliano", b: "Mariavittoria" },
    scenarios: [{ kind: "fixed", date_from: romeDate(254), label: "Primavera" }],
  });
  await addTask(w, {
    title: "Contattare il responsabile dell'ufficio matrimoni per le pubblicazioni",
    due: romeDate(-12),
  });
  const rosa = await addLocation(w, "Antico Casale delle Ginestre Fiorite", {
    comune: "Castelnuovo di Porto",
    prices: { adult: 9500, child: 4500 },
  });
  await chooseLocationOption(w, rosa);
  await bringLocation(w, rosa, "Antico Casale delle Ginestre Fiorite", 1_500_000);
  const category = (
    await serviceClient()
      .from("budget_categories")
      .select("id")
      .eq("wedding_id", w.weddingId)
      .eq("default_key", "location")
      .single()
  ).data!.id;
  const group = await addGuestGroup(w, "Famiglia Esempio Lunghissima di Prova");
  const anna = await addGuest(w, {
    firstName: "Annamaria",
    lastName: "Esempio Provvisorio",
    groupId: group,
  });
  const table = await addPlacedTable(w, "Tavolo 1", { capacity: 8, x: 10, y: 12 });
  await seatGuests(w, [anna], table);
  await addGiftItem(w, { name: "Servizio di piatti finto da dodici", amountCents: 25_000 });
  await setGiftsVisible(w, true);
  const link = await addRsvpLink(w, { groupId: group });
  return { w, category, rsvpPath: link.path };
}

const appRoutes = (s: Seeded) => [
  "/",
  "/percorso",
  "/invitati",
  "/invitati?vista=sala",
  "/invitati?vista=inviti",
  "/budget",
  `/budget/${s.category}`,
  "/budget/costi",
  "/budget/fornitori",
  "/budget/pagamenti",
  "/scelte",
  "/scelte/date",
  "/scelte/location",
  "/regali",
  "/regali/anteprima",
  "/altro",
  "/altro/account",
  "/altro/profili",
  "/altro/impostazioni",
  "/altro/invito",
  "/altro/aspetto",
  "/altro/promemoria",
  "/altro/testi-email",
  "/altro/testi-email/riepilogo",
  "/altro/servizio-email",
  "/altro/info",
  "/guida",
  "/guida/budget",
];

/** Faults of the page as it is now. */
async function faults(page: Page, route: string, width: number): Promise<string[]> {
  const at = `${route} @${width}`;
  const found = await page.evaluate(async () => {
    await document.fonts.ready;
    const sideways = document.documentElement.scrollWidth - window.screen.width;
    const h1 = [...document.querySelectorAll("h1")].filter(
      (el) => el.getClientRects().length > 0,
    ).length;
    // Cormorant under 20 px: any element with its own text whose first family is Cormorant
    const small: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      // the invitation (miniature on the Home, preview in Inviti) keeps its own type
      if (!own || el.getClientRects().length === 0 || el.closest("[inert], [data-style]")) continue;
      const style = getComputedStyle(el);
      const family = style.fontFamily.split(",")[0]!.toLowerCase();
      const box = el.getBoundingClientRect();
      if (/cormorant/.test(family) && parseFloat(style.fontSize) < 20 && box.width > 1) {
        small.push(`${el.tagName.toLowerCase()} "${el.textContent!.trim().slice(0, 30)}"`);
      }
    }
    // the check is not vacuous: somewhere the page title is in Cormorant
    const title = document.querySelector("h1");
    return { sideways, h1, small, titleFont: title ? getComputedStyle(title).fontFamily : "" };
  });
  const out: string[] = [];
  if (found.sideways > 0) out.push(`${at}: scrolls sideways by ${found.sideways}px`);
  if (found.h1 !== 1) out.push(`${at}: ${found.h1} h1`);
  if (found.small.length) out.push(`${at}: Cormorant under 20 px: ${found.small.join(", ")}`);
  if (!/cormorant/i.test(found.titleFont)) out.push(`${at}: the h1 is not in Cormorant`);
  return out;
}

/** Under 768 px: the end of the page and whatever has the keyboard focus stay above the bar. */
async function underTheBar(page: Page, route: string, width: number): Promise<string[]> {
  const bar = page.locator("nav[data-app-nav]");
  if ((await bar.count()) === 0) return [];
  const top = (await bar.boundingBox())!.y;
  const out: string[] = [];

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const last = await page.evaluate((barTop) => {
    const hidden: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(
      "main :is(a, button, input, select, textarea, p, li, h2, h3, td)",
    )) {
      const box = el.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) continue;
      if (getComputedStyle(el).visibility === "hidden") continue;
      if (box.bottom > barTop + 1 && box.top < window.innerHeight) {
        hidden.push(`${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 30)}"`);
      }
    }
    return hidden;
  }, top);
  if (last.length) out.push(`${route} @${width}: at the bottom, under the bar: ${last.join(", ")}`);

  await page.evaluate(() => window.scrollTo(0, 0));
  const covered: string[] = [];
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press("Tab");
    const hit = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return "end";
      if (el.closest("nav[data-app-nav]") || !el.closest("main")) return null;
      const box = el.getBoundingClientRect();
      const nav = document.querySelector("nav[data-app-nav]")!.getBoundingClientRect();
      // taller than the room between the top margin the page keeps for the focus and the bar: it
      // cannot be wholly clear, the browser aligns its top to that margin (a tab panel in Tavoli)
      const margin = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const aligned = box.top >= 0 && box.top <= margin + 1;
      // or it fills the whole room, from above the margin to under the bar (a table of the guide at 320)
      const fills = box.top <= margin + 1 && box.bottom >= nav.top;
      if (box.height >= nav.top - margin && (aligned || fills)) return null;
      return box.bottom > nav.top + 1 && box.width > 1
        ? `${el.tagName.toLowerCase()}#${el.id} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30)}" ${Math.round(box.top)}-${Math.round(box.bottom)}, bar at ${Math.round(nav.top)}`
        : null;
    });
    if (hit === "end") break;
    if (hit) covered.push(hit);
  }
  if (covered.length) out.push(`${route} @${width}: focus under the bar: ${covered.join(", ")}`);
  return out;
}

async function visit(page: Page, route: string): Promise<void> {
  await page.goto(route);
  await page.waitForLoadState("networkidle");
}

test.describe("every page at every width (AC8, AC9)", () => {
  let seeded: Seeded;
  test.beforeAll(async () => {
    seeded = await seedEverything();
  });

  for (const [width, height] of WIDTHS) {
    test(`signed-in pages at ${width}x${height}`, async ({ page, isMobile }) => {
      test.skip(!isMobile, "the matrix sets its own widths: run once");
      test.setTimeout(400_000);
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await loginAs(page, seeded.w.wedding.founder, uniqueIp());
      const failures: string[] = [];
      for (const route of appRoutes(seeded)) {
        await visit(page, route);
        failures.push(...(await faults(page, route, width)));
        if (width < 768) failures.push(...(await underTheBar(page, route, width)));
      }
      expect(failures, failures.join("\n")).toEqual([]);
    });
  }

  test("public pages and onboarding at every width", async ({ page, isMobile, browser }) => {
    test.skip(!isMobile, "the matrix sets its own widths: run once");
    test.setTimeout(400_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    const failures: string[] = [];
    const sweep = async (target: Page, route: string, go = true) => {
      for (const [width, height] of WIDTHS) {
        await target.setViewportSize({ width, height });
        if (go) await visit(target, route);
        failures.push(...(await faults(target, route, width)));
      }
    };
    await page.context().setExtraHTTPHeaders({ "x-forwarded-for": uniqueIp() });
    await sweep(page, "/accesso");
    await sweep(page, seeded.rsvpPath);
    await sweep(page, "/invito/non-valido");

    const stray = await newPage(browser);
    await loginAs(stray.page, await strayAccount(), uniqueIp());
    await sweep(stray.page, "/su-invito");
    await stray.close();

    const founder = await newPage(browser);
    await loginAs(founder.page, await newFounder(), uniqueIp());
    await sweep(founder.page, "/onboarding");
    await founder.close();
    expect(failures, failures.join("\n")).toEqual([]);
  });
});

async function newPage(browser: Browser) {
  const context = await browser.newContext({ locale: "it-IT", timezoneId: "Europe/Rome" });
  return { page: await context.newPage(), close: () => context.close() };
}

test.describe("menu (AC3)", () => {
  test("Regali and Data e location are two taps away below 1024 px, with 'Altro' lit", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "phone menu");
    const w = await seedWedding({ templateTasks: false });
    await loginAs(page, w.wedding.founder, uniqueIp());
    const nav = page.getByRole("navigation", { name: "Principale" });
    for (const [name, url] of [
      ["Regali", /\/regali$/],
      ["Data e location", /\/scelte$/],
    ] as const) {
      await page.goto("/");
      await nav.getByRole("link", { name: "Altro", exact: true }).click();
      await expect(page).toHaveURL(/\/altro$/);
      await page
        .getByTestId("altro-cards")
        .getByRole("link", { name: new RegExp(`^${name}`) })
        .click();
      await expect(page).toHaveURL(url);
      await expect(nav.getByRole("link", { name: "Altro", exact: true })).toHaveAttribute(
        "aria-current",
        "true",
      );
    }
  });
});

const taskRow = async (id: string) =>
  (await serviceClient().from("tasks").select("status, version").eq("id", id).single()).data!;

/** A wedding whose Home shows the late task "Chiamare il fioraio" first. */
async function seedTodo() {
  const w = await seedWedding({
    templateTasks: false,
    scenarios: [{ kind: "fixed", date_from: romeDate(400) }],
  });
  const first = await addTask(w, { title: "Chiamare il fioraio", due: romeDate(-9) });
  const second = await addTask(w, { title: "Provare la torta", due: romeDate(-2) });
  // the open decisions come before the tasks: take the date and the location out of the way
  await chooseDate(w);
  await chooseLocation(w, "Villa Aurora", "Tivoli");
  return { w, first, second };
}

const todo = (page: Page) => page.getByRole("region", { name: "Da fare adesso" });

test.describe("Home, 'Fatto' and 'Apri' (AC5, AC6)", () => {
  test("'Fatto' marks the task, the next one takes its place, 'Annulla' brings it back", async ({
    page,
  }) => {
    const { w, first } = await seedTodo();
    await loginAs(page, w.wedding.founder, uniqueIp());
    const before = await taskRow(first);
    const title = todo(page).getByRole("heading", { level: 2 });
    await expect(title).toHaveText("Chiamare il fioraio");
    await expect(todo(page)).toContainText(/In ritardo dal \d/);
    // two taps in the same frame send once
    await todo(page)
      .getByRole("button", { name: "Fatto" })
      .evaluate((button: HTMLButtonElement) => {
        button.click();
        button.click();
      });
    await expect(title).toHaveText("Provare la torta");
    await expect(title).toBeFocused();
    // the next title is shown before the save has come back
    await expect
      .poll(() => taskRow(first))
      .toEqual({ status: "done", version: before.version + 1 });

    await page.locator("li[data-sonner-toast]").getByRole("button", { name: "Annulla" }).click();
    await expect(title).toHaveText("Chiamare il fioraio");
    // one save for "Fatto", one for "Annulla"
    await expect
      .poll(() => taskRow(first))
      .toEqual({ status: "todo", version: before.version + 2 });
  });

  test("a change made meanwhile is said and reloaded, nothing is overwritten", async ({ page }) => {
    const { w, first } = await seedTodo();
    await loginAs(page, w.wedding.founder, uniqueIp());
    await expect(todo(page).getByRole("heading", { level: 2 })).toHaveText("Chiamare il fioraio");
    const changed = await w.wedding.founderClient
      .from("tasks")
      .update({ title: "Chiamare il fioraio di Tivoli" })
      .eq("id", first);
    expect(changed.error).toBeNull();
    await todo(page).getByRole("button", { name: "Fatto" }).click();
    await expect(page.locator("li[data-sonner-toast]")).toContainText(
      "Nel frattempo qualcosa è cambiato",
    );
    await expect(todo(page).getByRole("heading", { level: 2 })).toHaveText(
      "Chiamare il fioraio di Tivoli",
    );
    expect((await taskRow(first)).status).toBe("todo");
  });

  test("a save that fails leaves the task as it was and says so", async ({ page }) => {
    const { w, first } = await seedTodo();
    await loginAs(page, w.wedding.founder, uniqueIp());
    await expect(todo(page).getByRole("button", { name: "Fatto" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.route("**/*", (route) =>
      route.request().method() === "POST" ? route.abort() : route.fallback(),
    );
    await todo(page).getByRole("button", { name: "Fatto" }).click();
    await expect(page.locator("li[data-sonner-toast]")).toContainText(
      "Non sono riuscito a salvare. Riprova.",
    );
    await expect(todo(page).getByRole("heading", { level: 2 })).toHaveText("Chiamare il fioraio");
    await expect(todo(page).getByRole("button", { name: "Fatto" })).toBeEnabled();
    expect((await taskRow(first)).status).toBe("todo");
  });

  test("'Apri' opens the sheet of that task; an unknown id gives the plain Percorso", async ({
    page,
  }) => {
    const { w, first } = await seedTodo();
    await loginAs(page, w.wedding.founder, uniqueIp());
    await todo(page).getByRole("link", { name: "Apri" }).click();
    // FEAT-2026-032: the sheet on a phone, the column on a computer, where the address is then cleaned
    const wide = page.viewportSize()!.width >= 1024;
    if (!wide) await expect(page).toHaveURL(new RegExp(`/percorso\\?compito=${first}$`));
    await expect(page.getByTestId(wide ? "task-panel" : "task-sheet")).toContainText(
      "Chiamare il fioraio",
    );
    await expect(page.getByTestId("task-sheet")).toHaveCount(wide ? 0 : 1);
    await page.goto("/percorso?compito=00000000-0000-4000-8000-000000000000");
    await expect(page.getByTestId("percorso")).toBeVisible();
    await expect(page.getByTestId("task-sheet")).toHaveCount(0);
  });
});

test.describe("Home, the picture and the movement (AC5, AC9, AC11)", () => {
  test("with the roses blocked the header reads the same and keeps its height", async ({
    page,
  }) => {
    const { w } = await seedTodo();
    await loginAs(page, w.wedding.founder, uniqueIp());
    const hero = page.getByTestId("home-hero");
    await expect(hero).toBeVisible();
    const height = (await hero.boundingBox())!.height;
    let blocked = 0;
    await page.route(/\.webp(\?|$)/, (route) => {
      blocked += 1;
      return route.abort();
    });
    await page
      .context()
      .newCDPSession(page)
      .then(async (cdp) => {
        await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
      });
    await page.reload();
    await page.waitForLoadState("networkidle");
    expect(blocked, "the picture was really refused").toBeGreaterThan(0);
    await expect(hero.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(hero.getByRole("region", { name: "Conto alla rovescia" })).toContainText(
      /Mancano \d+ giorni/,
    );
    expect((await hero.boundingBox())!.height).toBeCloseTo(height, 0);
  });

  test("with reduced motion nothing moves; without it the blocks do (the check is real)", async ({
    page,
  }) => {
    const { w } = await seedTodo();
    await loginAs(page, w.wedding.founder, uniqueIp());
    // the longest CSS animation that starts on the page, in seconds
    await page.addInitScript(() => {
      const seen: number[] = [];
      Object.assign(window, { seenAnimations: seen });
      document.addEventListener("animationstart", (event) => {
        seen.push(parseFloat(getComputedStyle(event.target as Element).animationDuration));
      });
    });
    const longest = async () => {
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(700);
      return page.evaluate(() =>
        Math.max(0, ...(window as unknown as { seenAnimations: number[] }).seenAnimations),
      );
    };
    await page.emulateMedia({ reducedMotion: "no-preference" });
    expect(await longest()).toBeGreaterThan(0.1);
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await longest()).toBeLessThanOrEqual(0.001);
  });

  for (const [theme, scheme] of [
    ["giardino", "light"],
    ["velluto", "dark"],
    ["mediterraneo", "light"],
    ["provenza", "dark"],
  ] as const) {
    test(`a cold Home on a phone, ${theme} ${scheme}: fonts and roses at most 120 KB, one picture (AC11)`, async ({
      page,
      browser,
      baseURL,
      isMobile,
    }) => {
      test.skip(!isMobile, "AC11 is about the phone");
      const { w } = await seedTodo();
      await serviceClient().from("weddings").update({ theme_id: theme }).eq("id", w.weddingId);
      await loginAs(page, w.wedding.founder, uniqueIp());
      const state = await page.context().storageState();
      // a second browser with the session and an empty cache
      const context = await browser.newContext({
        baseURL: baseURL!,
        storageState: state,
        viewport: { width: 390, height: 844 },
        colorScheme: scheme,
      });
      const cold = await context.newPage();
      const files: Array<{ url: string; bytes: Promise<number> }> = [];
      cold.on("response", (response) => {
        if (/\.(woff2?|webp)(\?|$)/.test(response.url())) {
          files.push({ url: response.url(), bytes: response.body().then((b) => b.length) });
        }
      });
      await cold.goto("/");
      await expect(cold.locator("html")).toHaveAttribute("data-theme", theme);
      await cold.waitForLoadState("networkidle");
      await cold.evaluate(() => document.fonts.ready);
      const sizes = await Promise.all(
        files.map(async (f) => ({ name: f.url.split("/").pop()!, bytes: await f.bytes })),
      );
      const total = sizes.reduce((sum, f) => sum + f.bytes, 0);
      const list = sizes.map((f) => `${f.name} ${f.bytes}`).join(", ");
      test.info().annotations.push({ type: "weight", description: `${total} B: ${list}` });
      console.log(`[AC11 ${theme} ${scheme}] ${total} B: ${list}`);
      const pictures = sizes.filter((f) => f.name.includes(".webp"));
      expect(
        pictures.map((f) => f.name),
        list,
      ).toHaveLength(1);
      expect(pictures[0]!.name).toContain(`${theme}-${scheme}`);
      expect(total, list).toBeLessThanOrEqual(120 * 1024);
      expect(sizes.length, list).toBeGreaterThan(1); // the fonts were counted too
      await context.close();
    });
  }
});

test.describe("a removed theme still saved (AC1, AC2)", () => {
  test("shown as the closest one everywhere, never rewritten, until 'Tieni Velluto'", async ({
    page,
    ip,
  }) => {
    const { w, rsvpPath } = await seedEverything();
    const set = await serviceClient()
      .from("weddings")
      .update({ theme_id: "toscana" })
      .eq("id", w.weddingId);
    expect(set.error).toBeNull();
    const saved = async () =>
      (await serviceClient().from("weddings").select("theme_id").eq("id", w.weddingId).single())
        .data!.theme_id;
    await loginAs(page, w.wedding.founder, ip);
    for (const route of ["/", "/altro", "/percorso", "/budget", "/altro/aspetto", rsvpPath]) {
      await page.goto(route);
      await expect(page.locator("html"), route).toHaveAttribute("data-theme", "velluto");
    }
    expect(await saved()).toBe("toscana");

    await page.goto("/altro/aspetto");
    await expect(
      page.getByText(
        "Toscana non c'è più. Ora vedete Velluto, il più vicino: potete cambiarlo quando volete.",
      ),
    ).toBeVisible();
    await expect(page.getByRole("radio", { name: /^Velluto/ })).toBeChecked();
    await page.getByRole("button", { name: "Tieni Velluto" }).click();
    await expect(page.getByText("Tema applicato.").first()).toBeVisible();
    expect(await saved()).toBe("velluto");
    await page.reload();
    await expect(page.getByText("non c'è più")).toHaveCount(0);
  });
});

test.describe("`?compito=` of a task that is not there (AC6)", () => {
  for (const which of ["unknown", "deleted"] as const) {
    test(`${which} id: the address is rewritten once, reload, leaving and Back work, no sheet`, async ({
      page,
    }) => {
      const { w, second } = await seedTodo();
      let id = "00000000-0000-4000-8000-000000000000";
      if (which === "deleted") {
        const gone = await w.wedding.founderClient
          .from("tasks")
          .update({ deleted_at: new Date().toISOString() })
          .eq("id", second);
        expect(gone.error).toBeNull();
        id = second;
      }
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.goto("/");
      await page.goto(`/percorso?compito=${id}`);
      const plain = /\/percorso$/;
      const sheet = page.getByTestId("task-sheet");
      const length = () => page.evaluate(() => window.history.length);
      await expect(page).toHaveURL(plain);
      const entries = await length();
      await page.reload();
      await expect(page.getByTestId("percorso")).toBeVisible();
      await expect(page).toHaveURL(plain);
      await expect(sheet).toHaveCount(0);
      expect(await length()).toBe(entries);

      await page
        .getByRole("navigation", { name: "Principale" })
        .getByRole("link", { name: "Soldi", exact: true })
        .click();
      await expect(page).toHaveURL(/\/budget$/);
      await page.goBack();
      await expect(page).toHaveURL(plain);
      await expect(page.getByTestId("percorso")).toBeVisible();
      await expect(sheet).toHaveCount(0);
      // the entry before is still the Home: the rewrite added nothing and ate nothing
      await page.goBack();
      await expect(page).toHaveURL(/:\d+\/$/);
      await expect(page.getByTestId("home-hero")).toBeVisible();
    });
  }

  test("'Apri', close the sheet, reload and Back: the sheet does not come back by itself", async ({
    page,
  }) => {
    const { w } = await seedTodo();
    await loginAs(page, w.wedding.founder, uniqueIp());
    await todo(page).getByRole("link", { name: "Apri" }).click();
    const sheet = page.getByTestId("task-sheet");
    if (page.viewportSize()!.width >= 1024) {
      // the column: there is no sheet to close
      await expect(page.getByTestId("task-panel")).toContainText("Chiamare il fioraio");
      await expect(sheet).toHaveCount(0);
    } else {
      await expect(sheet).toContainText("Chiamare il fioraio");
      await page.keyboard.press("Escape");
    }
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL(/\/percorso$/);
    await page.reload();
    await expect(page.getByTestId("percorso")).toBeVisible();
    await expect(sheet).toHaveCount(0);
    await page.goBack();
    await expect(page.getByTestId("home-hero")).toBeVisible();
    await page.goForward();
    await expect(page.getByTestId("percorso")).toBeVisible();
    await expect(sheet).toHaveCount(0);
  });
});

test.describe("Home inside a provisional period", () => {
  test("the long headline fits the hero at 320, 390 and 1280, light and dark", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "sets its own widths: run once");
    const w = await seedWedding({
      templateTasks: false,
      scenarios: [{ kind: "period", date_from: romeDate(-10), date_to: romeDate(30) }],
    });
    await addTask(w, { title: "Chiamare il fioraio", due: romeDate(3) });
    await loginAs(page, w.wedding.founder, uniqueIp());
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      for (const [width, height] of [
        [320, 700],
        [390, 844],
        [1280, 800],
      ] as const) {
        await page.setViewportSize({ width, height });
        await visit(page, "/");
        const hero = page.getByTestId("home-hero");
        const headline = hero.getByText("Siete nel periodo che avevate in mente", { exact: true });
        await expect(headline).toBeVisible();
        await expect(hero.getByRole("link", { name: "Scegli la data" })).toBeVisible();
        // asked once: the card goes on to the next step (DES-3)
        await expect(page.getByRole("link", { name: "Scegli la data" })).toHaveCount(1);
        await expect(todo(page).getByRole("heading", { level: 2 })).not.toHaveText(
          "Scegli la data",
        );
        const lines = await headline.evaluate(
          (el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight),
        );
        expect(lines, `${width} ${scheme}`).toBeLessThan(3.5);
        const clipped = await hero.evaluate((el) => {
          const outer = el.getBoundingClientRect();
          return [...el.querySelectorAll<HTMLElement>("h1, span, p, a")]
            .filter((child) => {
              const box = child.getBoundingClientRect();
              if (box.width <= 1) return false;
              return (
                box.left < outer.left - 1 ||
                box.right > outer.right + 1 ||
                box.bottom > outer.bottom + 1 ||
                (getComputedStyle(child).display !== "inline" &&
                  child.scrollWidth > child.clientWidth + 1)
              );
            })
            .map((child) => (child.textContent ?? "").trim().slice(0, 30));
        });
        expect(clipped, `${width} ${scheme}`).toEqual([]);
        if (process.env["E2E_SHOTS"])
          await page.screenshot({
            path: `${process.env["E2E_SHOTS"]}/home-periodo-${width}x${height}-giardino-${scheme}.png`,
            fullPage: false,
          });
      }
    }
  });
});

test.describe("things that sit side by side line up", () => {
  const box = async (locator: Locator) => {
    const found = await locator.boundingBox();
    if (!found) throw new Error("not on the page");
    return { ...found, middle: found.y + found.height / 2, right: found.x + found.width };
  };

  test("Regali: 'Lista' and 'Ricevuti' start on the same line, each with its button beside it", async ({
    page,
  }) => {
    const w = await seedWedding({ templateTasks: false });
    await loginAs(page, w.wedding.founder, uniqueIp());
    for (const width of [1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/regali");
      const list = await box(page.getByRole("heading", { name: "Lista", exact: true }));
      const received = await box(page.getByRole("heading", { name: "Ricevuti", exact: true }));
      // FEAT-2026-032: "Aggiungi un regalo" is the button of the header, beside the title
      const add = await box(page.getByRole("button", { name: "Aggiungi un regalo" }));
      const title = await box(page.getByRole("heading", { level: 1 }));
      expect(Math.abs(add.middle - title.middle), `header at ${width} px`).toBeLessThanOrEqual(1);
      const mark = await box(page.getByRole("button", { name: "Segna un regalo ricevuto" }));
      for (const other of [received, mark]) {
        expect(Math.abs(other.middle - list.middle), `at ${width} px`).toBeLessThanOrEqual(1);
      }
    }
  });

  test("Invitati: the buttons of a group are in line; search, 'Filtri' and 'Altro' are as tall", async ({
    page,
  }) => {
    const w = await seedWedding({ templateTasks: false });
    const group = await addGuestGroup(w, "Famiglia Verdi");
    await addGuest(w, { firstName: "Mario", lastName: "Verdi", groupId: group });
    await loginAs(page, w.wedding.founder, uniqueIp());
    await page.goto("/invitati");
    const card = page.getByTestId("guest-group").filter({ hasText: "Famiglia Verdi" });
    await openGroup(page, "Famiglia Verdi"); // closed on a phone, its buttons with it
    const menu = await box(card.getByRole("button", { name: "Azioni del gruppo Famiglia Verdi" }));
    const send = await box(card.getByRole("button", { name: "Invia il link di Famiglia Verdi" }));
    const edge = await box(card);
    expect(edge.right - menu.right).toBeGreaterThanOrEqual(8);
    expect(send.height).toBe(menu.height);
    // phone and computer alike (FEAT-2026-031, D 3): the button and "Azioni" side by side
    expect(Math.abs(send.middle - menu.middle)).toBeLessThanOrEqual(1);
    expect(send.right).toBeLessThan(menu.x);
    // With a link, in the narrowest wide layout: still one line, inside the card, title readable.
    await addRsvpLink(w, { groupId: group });
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.reload();
    const row = await Promise.all(
      [/^Manda l'invito a/, /^Azioni del gruppo/].map((name) =>
        box(card.getByRole("button", { name })),
      ),
    );
    for (const button of row)
      expect(Math.abs(button.middle - row[0]!.middle)).toBeLessThanOrEqual(1);
    expect(row[1]!.right).toBeLessThan((await box(card)).right);
    expect((await box(card.getByRole("heading", { level: 2 }))).width).toBeGreaterThan(200);
    const search = await box(page.getByRole("searchbox"));
    for (const name of [/^Filtri/, "Altro"]) {
      const button = await box(page.getByRole("main").getByRole("button", { name }).first());
      expect([button.y, button.height]).toEqual([search.y, search.height]);
    }
    // the link is one tap further, in "Azioni"
    await card.getByRole("button", { name: "Azioni del gruppo Famiglia Verdi" }).click();
    await expect(
      page.getByRole("dialog").getByRole("button", { name: "Invia il link di Famiglia Verdi" }),
    ).toBeVisible();
  });

  test("Inviti: the cards share their edges, the preview starts where 'Aspetto' does, the send buttons are centred", async ({
    page,
  }) => {
    const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
    await page.emulateMedia({ reducedMotion: "reduce" }); // the still card: the drawing is not looked at
    await loginAs(page, f.w.wedding.founder, uniqueIp());
    for (const width of [1280, 1024, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/invitati");
      await tapOwned(page.getByRole("tab", { name: "Inviti", exact: true }));
      const tab = page.getByTestId("invites-tab");
      const summary = await box(
        tab.locator('section[aria-labelledby="inv-summary"] > div').first(),
      );
      const preview = await box(
        tab.locator("div.shadow-card").filter({ has: page.getByLabel("Per chi") }),
      );
      const cards = await Promise.all(
        ["inv-look", "inv-words", "inv-messages", "inv-std-title", "inv-programma-title"].map(
          (id) => box(tab.locator(`section[aria-labelledby="${id}"]`)),
        ),
      );
      const same = (a: number, b: number, what: string) =>
        expect(Math.abs(a - b), `${what} at ${width} px`).toBeLessThanOrEqual(1);
      const look = cards[0]!;
      for (const card of cards) {
        same(card.x, summary.x, "left edge of a card");
        same(card.right, look.right, "right edge of a card");
      }
      if (width >= 1024) {
        same(preview.y, look.y, "top of the preview column");
        same(preview.right, summary.right, "right edge of the preview column");
        expect(preview.x, `two columns at ${width} px`).toBeGreaterThan(look.right);
      } else {
        same(preview.x, summary.x, "left edge of the preview");
        same(preview.right, summary.right, "right edge of the preview");
        same(look.right, summary.right, "right edge of 'Aspetto'");
        expect(preview.y + preview.height, `the preview comes first at ${width} px`).toBeLessThan(
          look.y,
        );
      }
      const send = await box(tab.getByRole("button", { name: "Manda gli inviti" }));
      if (width >= 768)
        same(send.middle, summary.middle, "'Manda gli inviti' in the middle of its card");
      else
        same(send.x + send.width / 2, summary.x + summary.width / 2, "'Manda gli inviti' centred");
      const trial = await box(tab.getByRole("button", { name: "Manda una prova" }));
      same(trial.x + trial.width / 2, preview.x + preview.width / 2, "'Manda una prova' centred");
      await noSidewaysScroll(page);
    }
  });

  // Drawing the invitation is slow without a graphics card: two widths a test, or the time runs out in CI.
  for (const widths of [
    [390, 768],
    [1000, 1280],
  ]) {
    test(`Inviti at ${widths.join(" and ")} px: nothing of the page covers the invitation at full screen; names of colours stay in their box`, async ({
      page,
    }) => {
      const w = await seedWedding({ templateTasks: false });
      await loginAs(page, w.wedding.founder, uniqueIp());
      for (const width of widths) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto("/invitati");
        const tab = page.getByTestId("invites-tab");
        // a tap before React has the tab does nothing: repeated until it opens
        await expect(async () => {
          await page.getByRole("tab", { name: "Inviti", exact: true }).click();
          await expect(tab).toBeVisible({ timeout: 2_000 });
        }).toPass({ timeout: 30_000 });
        const colours = tab.getByRole("radiogroup", { name: "Colori", exact: true });
        await expect(colours.getByRole("radio")).toHaveCount(5);
        const middles = (group: typeof colours) =>
          group.locator("label").evaluateAll((all) =>
            all.map((l) => {
              const r = l.getBoundingClientRect();
              return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y) };
            }),
          );
        const circles = await middles(colours);
        if (width < 480) {
          // three and two, each under the picture of a style
          const pictures = await middles(tab.getByRole("radiogroup", { name: "Stile" }));
          expect(circles.map((c) => c.x)).toEqual([0, 1, 2, 0, 1].map((i) => pictures[i]!.x));
        } else expect(new Set(circles.map((c) => c.y)).size, `one row at ${width} px`).toBe(1);
        const spilling = await colours
          .locator("label")
          .evaluateAll((all) => all.filter((l) => l.scrollWidth > l.clientWidth).length);
        expect(spilling, `colours at ${width} px`).toBe(0);
        await tab.getByRole("button", { name: "A tutto schermo" }).click();
        const layer = page.getByRole("dialog", { name: "Anteprima a tutto schermo" });
        await expect(layer).toBeVisible();
        // whatever the finger meets, on a grid over the whole window, belongs to the layer
        const strangers = await layer.evaluate((node) => {
          const found: string[] = [];
          for (let x = 0.03; x < 1; x += 0.047)
            for (let y = 0.03; y < 1; y += 0.047) {
              const hit = document.elementFromPoint(innerWidth * x, innerHeight * y);
              if (hit && !node.contains(hit)) found.push(hit.outerHTML.slice(0, 80));
            }
          return [...new Set(found)];
        });
        expect(strangers, `full screen at ${width} px`).toEqual([]);
      }
    });
  }

  test("Inviti beside the preview, party: the longest name of a colour stays in its box", async ({
    page,
  }) => {
    const w = await seedWedding({ templateTasks: false });
    await loginAs(page, w.wedding.founder, uniqueIp());
    // the narrowest box beside the preview, with the longest single word ("Crepuscolo")
    for (const width of [1024, 1100]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/invitati");
      const tab = page.getByTestId("invites-tab");
      await expect(async () => {
        await page.getByRole("tab", { name: "Inviti", exact: true }).click();
        await expect(tab).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
      await tab
        .getByRole("radiogroup", { name: "Invito per" })
        .getByText("Party", { exact: true })
        .click();
      await tab
        .getByRole("radiogroup", { name: "Stile" })
        .locator("label", { hasText: "Luci in giardino" })
        .click();
      const colours = tab.getByRole("radiogroup", { name: "Colori", exact: true });
      await expect(colours).toContainText("Crepuscolo");
      const spilling = await colours
        .locator("label")
        .evaluateAll((all) => all.filter((l) => l.scrollWidth > l.clientWidth).length);
      expect(spilling, `colours of Luci at ${width} px`).toBe(0);
    }
  });
});
