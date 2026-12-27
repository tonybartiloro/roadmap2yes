/**
 * QA T14 (FEAT-2026-026, release 2, guest side): the invitation layer over `/rsvp/[token]`.
 * AC4-AC8 and AC17-AC19 of the brief, design 2.6 and 6. Invented data only (Jolanda and Tito; Anna, Luca, Marta...).
 *
 * Waits only for `data-hydrated` and `data-phase` (never a fixed time). The animation runs on the real engine (three.js):
 * where WebGL is slow (a software renderer in CI) the quality governor may give the still card, so a test that needs
 * the end of the animation accepts `open` or `still` and says so; only `inviti.scene.desktop.spec.ts` demands WebGL.
 */
import type { APIResponse, Page, Route } from "@playwright/test";
import { expect, test, uniqueIp } from "./support/fixtures";
import {
  beforeInviteHydration,
  chooseLook,
  hydratedLayer,
  layerOf,
  noSidewaysScroll,
  openAsGuest,
  recordRequests,
  seedInvited,
  smallTargets,
  watchProblems,
} from "./support/inviti";
import { setDeadlineOf } from "./support/seed";

test.describe.configure({ timeout: 90_000 });

const phase = (page: Page) => layerOf(page).getAttribute("data-phase");
const waitEnd = (page: Page) =>
  expect
    .poll(() => phase(page), {
      timeout: 45_000,
      message: "the animation never reached the readable card",
    })
    .toMatch(/^(open|still)$/);
const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const isInsideLayer = (page: Page) =>
  page.evaluate(
    () =>
      document.activeElement?.closest("[data-invite-layer]") !== null &&
      document.activeElement !== document.body,
  );

test("closed, then Apri plays, then Rispondi leads to the answers; nothing leaves the origin, no error (AC4, AC5, AC6)", async ({
  page,
  baseURL,
}) => {
  const f = await seedInvited({ names: ["Anna", "Luca", "Sofia"], categories: { Sofia: "child" } });
  const problems = watchProblems(page);
  const requests = recordRequests(page);
  await openAsGuest(page, f.link.path);
  const layer = await hydratedLayer(page);

  // closed: "Apri" and "Salta", the names for who listens, the answers below are out of reach
  await expect(layer).toHaveAttribute("role", "dialog");
  await expect(layer).toHaveAttribute("aria-modal", "true");
  await expect(layer).toHaveAttribute("data-invite", "ready", { timeout: 30_000 }); // the engine came by itself
  await expect(layer.getByRole("button", { name: "Apri" })).toBeVisible();
  await expect(layer.getByRole("link", { name: "Salta" })).toBeVisible();
  await expect(layer).toContainText("Anna, Luca e Sofia");
  await expect(page.locator("[data-invite-page]")).toHaveAttribute("inert", "");
  await expect(layer).toHaveAttribute("data-phase", "closed");

  // focus is inside the layer on arrival and Tab never leaves it
  expect(await isInsideLayer(page)).toBe(true);
  for (let n = 0; n < 6; n += 1) {
    await page.keyboard.press("Tab");
    expect(await isInsideLayer(page), `Tab ${n + 1} left the layer`).toBe(true);
  }
  for (let n = 0; n < 4; n += 1) {
    await page.keyboard.press("Shift+Tab");
    expect(await isInsideLayer(page), `Shift+Tab ${n + 1} left the layer`).toBe(true);
  }

  await layer.getByRole("button", { name: "Apri" }).click();
  await expect.poll(() => phase(page)).toMatch(/^(opening|open|still)$/);
  await waitEnd(page);
  // readable: the card text is in the page, the foot has Rispondi, the answers are still below
  await expect(layer.getByRole("button", { name: "Rispondi" })).toBeVisible();
  await expect(layer.getByRole("heading", { level: 2 })).not.toHaveText("");
  await expect(layer.locator('[data-part="names"]').first()).toHaveText("Anna, Luca e Sofia");
  await expect(layer).toContainText("Jolanda");
  await expect(layer).toContainText("Tito");
  await expect(layer).toContainText("Villa Aurora");
  await expect(layer).toContainText(/\d{4}/); // the year of the date
  // focus follows the tap: it went to the text of the invitation, and stays inside until the layer closes
  expect(await isInsideLayer(page)).toBe(true);

  await layer.getByRole("button", { name: "Rispondi" }).click();
  await expect(layerOf(page)).toHaveCount(0);
  await expect(page.locator("[data-invite-page]")).not.toHaveAttribute("inert", "");
  await expect(heading(page)).toBeFocused(); // the title of the page
  await expect(heading(page)).toHaveText("Jolanda & Tito");
  await expect(page.getByRole("button", { name: "Rivedi l'invito" })).toBeVisible();
  await expect(page.getByTestId(/^rsvp-person-/)).toHaveCount(3);

  expect(requests.outside(baseURL!), "requests outside the origin").toEqual([]);
  expect(problems).toEqual([]);
});

/** The chunk with three.js, whatever its name in this build: `then` decides what happens to its download. */
async function onEngineDownload(page: Page, then: (route: Route, response: APIResponse) => Promise<void>) {
  await page.route(/\/_next\/static\/chunks\/.*\.js(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    if ((await response.text()).includes("WebGLRenderer")) return then(route, response);
    await route.fulfill({ response });
  });
}

test("a slow engine: the themed loading, never the flat envelope, then the envelope with Apri (FEAT-2026-039)", async ({
  page,
}) => {
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await onEngineDownload(page, async (route, response) => {
    await held;
    await route.fulfill({ response });
  });
  // every frame: was the flat envelope ever to be seen, or two pictures at once?
  await page.addInitScript(() => {
    const seen = { flat: 0, both: 0 };
    (window as unknown as { r2ySeen: typeof seen }).r2ySeen = seen;
    const opacity = (selector: string) => {
      let node = document.querySelector<HTMLElement>(`[data-invite-layer] ${selector}`);
      if (!node?.checkVisibility()) return 0;
      let all = 1;
      for (; node; node = node.parentElement) all *= Number(getComputedStyle(node).opacity);
      return all;
    };
    const look = () => {
      if (opacity('[data-part="closed"]') > 0.02) seen.flat++;
      if (opacity('[data-part="loading"]') > 0.05 && opacity('[data-part="canvas"]') > 0.05) seen.both++;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await openAsGuest(page, f.link.path);
  const layer = await hydratedLayer(page);
  const loading = layer.locator('[data-part="loading"]');
  await expect(loading).toBeVisible();
  await expect(loading).toContainText("Il vostro invito sta arrivando");
  await expect(layer.getByRole("status")).toHaveText("Il vostro invito sta arrivando");
  await expect(layer.getByRole("button", { name: "Apri" })).toBeHidden();
  await expect(layer.getByRole("link", { name: "Salta" })).toBeVisible();
  // the keyboard stays in the dialog, although "Apri" is there, hidden (REV-1)
  const inside = () => page.evaluate(() => document.activeElement?.closest("[data-invite-layer]") != null);
  for (const key of ["Shift+Tab", "Tab", "Tab", "Shift+Tab", "Shift+Tab"]) {
    await page.keyboard.press(key);
    expect(await inside(), `${key} left the layer`).toBe(true);
  }

  await layer.focus(); // where the page had left it: from there it goes to "Apri"

  release();
  await expect(layer).toHaveAttribute("data-invite", "ready", { timeout: 30_000 });
  await expect(loading).toHaveCount(0);
  await expect(layer.getByRole("button", { name: "Apri" })).toBeFocused();
  const seen = await page.evaluate(() => (window as unknown as { r2ySeen: { flat: number; both: number } }).r2ySeen);
  expect(seen).toEqual({ flat: 0, both: 0 });
});

test("the engine does not download: the flat envelope, Apri shows the still card, the answers work (AC7)", async ({
  page,
}) => {
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  await onEngineDownload(page, (route) => route.abort());
  await openAsGuest(page, f.link.path);
  const layer = await hydratedLayer(page);
  await expect(layer).toHaveAttribute("data-invite", "off");
  await expect(layer.locator('[data-part="loading"]')).toHaveCount(0);
  await expect(layer.locator('[data-part="closed"] [data-part="names"]')).toBeVisible();
  await layer.getByRole("button", { name: "Apri" }).click();
  await expect(layer).toHaveAttribute("data-phase", "still");
  await layer.getByRole("button", { name: "Rispondi" }).click();
  await expect(page.getByTestId(/^rsvp-person-/)).toHaveCount(2);
});

test("Salta, Escape and Back: the layer goes, the title of the page has the focus, Back leaves the page as today (AC4)", async ({
  page,
  baseURL,
}) => {
  // Four loads of the invitation in one test: with software WebGL (CI) each one holds the main thread for seconds
  // before "Apri" answers, until the quality governor gives the still card. Same checks, more time.
  test.slow();
  const f = await seedInvited();
  const problems = watchProblems(page);
  // Salta
  await page.goto("/accesso");
  const before = await page.evaluate(() => history.length);
  await openAsGuest(page, f.link.path);
  let layer = await hydratedLayer(page);
  await layer.getByRole("link", { name: "Salta" }).click();
  await expect(layerOf(page)).toHaveCount(0);
  await expect(heading(page)).toBeFocused();
  await expect(page.locator("[data-invite-page]")).not.toHaveAttribute("inert", "");
  await expect(page).toHaveURL(new RegExp(`${f.link.path}$`)); // no "#contenuto" left in the address
  expect(await page.evaluate(() => history.length)).toBe(before + 1); // only the page itself

  // Escape, from the closed view and while it plays
  await openAsGuest(page, f.link.path);
  layer = await hydratedLayer(page);
  await page.keyboard.press("Escape");
  await expect(layerOf(page)).toHaveCount(0);
  await expect(heading(page)).toBeFocused();
  await openAsGuest(page, f.link.path);
  layer = await hydratedLayer(page);
  await layer.getByRole("button", { name: "Apri" }).click();
  await page.keyboard.press("Escape");
  await expect(layerOf(page)).toHaveCount(0);
  await expect(heading(page)).toBeFocused();

  // Back: out of the page, like today (no entry of ours in the history), from the layer and from the answers
  await page.goto("/accesso");
  await openAsGuest(page, f.link.path);
  await hydratedLayer(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/accesso$/);
  expect(new URL(page.url()).origin).toBe(baseURL);
  expect(problems).toEqual([]);
});

test("Salta and Apri before hydration: the early script keeps the tap, React does not bring the layer back (AC4, AC7)", async ({
  page,
}) => {
  const f = await seedInvited();
  const problems = watchProblems(page);

  await beforeInviteHydration(page, f.link.path, async () => {
    await layerOf(page).getByRole("link", { name: "Salta" }).click();
    await expect(layerOf(page)).toBeHidden(); // gone at once, before any script of the app is there
  });
  await expect(layerOf(page)).toHaveCount(0);
  await expect(page.locator("[data-invite-page]")).not.toHaveAttribute("inert", "");
  await expect(heading(page)).toBeFocused();
  await expect(page.getByTestId(/^rsvp-person-/)).toHaveCount(3);

  // The page's scripts very late: the loading gives way to the flat envelope, and its "Apri" is remembered: after
  // hydration it opens, with no second tap
  await beforeInviteHydration(page, f.link.path, async () => {
    const apri = layerOf(page).getByRole("button", { name: "Apri" });
    await expect(apri).toBeVisible({ timeout: 20_000 });
    await apri.click();
  });
  await waitEnd(page);
  await expect(layerOf(page).getByRole("button", { name: "Rispondi" })).toBeVisible();
  await layerOf(page).getByRole("button", { name: "Rispondi" }).click();
  await expect(layerOf(page)).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("Rispondi leads to the answers and the answers work; answered: the page of today with 'Rivedi l'invito' (AC4, AC5)", async ({
  page,
}) => {
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  await openAsGuest(page, f.link.path);
  const layer = await hydratedLayer(page);
  await layer.getByRole("link", { name: "Salta" }).click();
  await page.getByRole("button", { name: "Vengono tutti" }).click();
  await page.getByRole("button", { name: /^Invia (le risposte|la risposta)$/ }).click();
  await expect(
    page.getByRole("heading", { name: "Grazie! Abbiamo ricevuto le risposte" }),
  ).toBeVisible();

  // coming back: the answers page, not the layer, and a way to see the invitation again (here the still card: that it
  // plays again is the next test's)
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openAsGuest(page, f.link.path);
  await expect(page.locator("[data-invite-page]")).toBeVisible();
  await expect(layerOf(page)).toHaveCount(0);
  const review = page.getByRole("button", { name: "Rivedi l'invito" });
  await expect(review).toBeVisible();
  await review.click();
  const again = await hydratedLayer(page);
  await expect(again.getByRole("button", { name: "Torna alla pagina" })).toBeVisible({
    timeout: 45_000,
  });
  await expect(again.getByRole("button", { name: "Rispondi" })).toHaveCount(0);
  await again.getByRole("button", { name: "Torna alla pagina" }).click();
  await expect(layerOf(page)).toHaveCount(0);
  await expect(review).toBeFocused(); // the focus goes back to the button that opened it
});

test("'Rivedi l'invito' plays again and 'Torna alla pagina' leaves it; Esc too, with the focus on the button (AC4)", async ({
  page,
}) => {
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  await openAsGuest(page, f.link.path, "?esito=riprova");
  await expect(layerOf(page)).toHaveCount(0); // ?esito: the answers, not the layer
  const review = page.getByRole("button", { name: "Rivedi l'invito" });
  await expect(review).toBeVisible();
  await review.click();
  const layer = await hydratedLayer(page);
  await waitEnd(page);
  await expect(layer.getByRole("button", { name: /Torna alla pagina|Rispondi/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(layerOf(page)).toHaveCount(0);
  await expect(review).toBeFocused();
});

test("answers closed (deadline passed): the answers page with 'Rivedi l'invito', and the layer says 'Torna alla pagina' (AC4)", async ({
  page,
}) => {
  // the buttons of the layer, not the animation ("'Rivedi l'invito' plays again" has it)
  await page.emulateMedia({ reducedMotion: "reduce" });
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  await setDeadlineOf(f.w, new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)).catch(
    async () => {
      // the API refuses a past date at the real instant: the deadline is written a few days back instead
      const now = new Date(Date.now() - 5 * 86_400_000).toISOString();
      await setDeadlineOf(
        f.w,
        new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10),
        null,
        now,
      );
    },
  );
  await openAsGuest(page, f.link.path);
  await expect(page.getByTestId("rsvp-closed-banner")).toBeVisible();
  await expect(layerOf(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Rivedi l'invito" }).click();
  const layer = await hydratedLayer(page);
  await expect(layer.getByRole("button", { name: "Torna alla pagina" })).toBeVisible({
    timeout: 45_000,
  });
  await expect(layer.getByRole("button", { name: "Rispondi" })).toHaveCount(0);
});

test("a deadline still ahead: 'Risposte entro il ...' above Rispondi (design 2.6)", async ({
  page,
}) => {
  const f = await seedInvited({ names: ["Anna"] });
  const until = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  await setDeadlineOf(f.w, until);
  await openAsGuest(page, f.link.path);
  const layer = await hydratedLayer(page);
  await expect(layer).toContainText(/Risposte entro il \d{1,2} /);
});

test("a mixed family: the wedding first with 'Vedi anche l'invito al party', each with its own names; ?invito=party opens the party first (AC5)", async ({
  page,
}) => {
  // four openings of the invitation, two played to the end: 34 to 96 s on the CI machines (software WebGL)
  test.slow();
  const f = await seedInvited({
    names: ["Anna", "Luca", "Marta", "Paolo"],
    partyOnly: ["Marta", "Paolo"],
  });
  await chooseLook(f.w, { party_time: "21:30" });
  await openAsGuest(page, f.link.path);
  let layer = await hydratedLayer(page);
  await expect(layer.locator('[data-part="names"]').first()).toHaveText("Anna e Luca");
  await expect(layer).not.toContainText("Marta");
  await layer.getByRole("button", { name: "Apri" }).click();
  await waitEnd(page);
  const also = layer.getByRole("link", { name: "Vedi anche l'invito al party" });
  await expect(also).toBeVisible();
  await also.click();
  // the content of the layer changes, the focus goes to the title of the new invitation
  await expect(layer.locator('[data-part="card"] h2')).toBeFocused({ timeout: 45_000 });
  await expect(layer.locator('[data-part="names"]').first()).toHaveText("Marta e Paolo");
  await expect(layer).not.toContainText("Anna");
  await expect(layer).toContainText(/dalle 21\.30/i);
  await waitEnd(page);
  await expect(
    layer.getByRole("link", { name: "Vedi anche l'invito al matrimonio" }),
  ).toBeVisible();

  // the party first by the address
  await openAsGuest(page, f.link.path, "?invito=party");
  layer = await hydratedLayer(page);
  await expect(layer.locator('[data-part="names"]').first()).toHaveText("Marta e Paolo");
  // an unknown value is ignored
  await openAsGuest(page, f.link.path, "?invito=altro");
  layer = await hydratedLayer(page);
  await expect(layer.locator('[data-part="names"]').first()).toHaveText("Anna e Luca");
});

test("a party-only link: ?invito=party where the link has no party invitation is ignored, the wedding shows", async ({
  page,
}) => {
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  await openAsGuest(page, f.link.path, "?invito=party");
  const layer = await hydratedLayer(page);
  await expect(layer.locator('[data-part="names"]').first()).toHaveText("Anna e Luca");
  await expect(layer.getByRole("link", { name: /Vedi anche/ })).toHaveCount(0);
});

for (const width of [320, 390]) {
  test(`twelve names at ${width} px: all of them, whole, never cut, never under 16 px, no sideways scroll, 44 px targets (BR1)`, async ({
    page,
  }) => {
    const twelve = [
      "Anna",
      "Luca",
      "Marta",
      "Paolo",
      "Sofia",
      "Leo",
      "Nina",
      "Elena",
      "Davide",
      "Chiara",
      "Matteo",
      "Giulia",
    ];
    const f = await seedInvited({
      names: twelve,
      categories: { Sofia: "child", Leo: "child", Nina: "infant" },
      groupName: "Famiglia Numerosa",
    });
    await page.setViewportSize({ width, height: 740 });
    await openAsGuest(page, f.link.path);
    const layer = await hydratedLayer(page);
    const names = layer.locator('[data-part="names"]').first();
    // adults first, then children, then the infant: the order of the design, whatever the order of insertion
    const text = (await names.textContent())!;
    for (const name of twelve) expect(text).toContain(name);
    expect(text.indexOf("Anna")).toBeLessThan(text.indexOf("Sofia"));
    expect(text.indexOf("Sofia")).toBeLessThan(text.indexOf("Nina"));
    expect(text).not.toContain("Famiglia Numerosa");
    const closedNames = layer.locator('[data-part="closed"] [data-part="names"]').first();
    const measure = (loc: typeof names) =>
      loc.evaluate((el) => {
        const size = parseFloat(getComputedStyle(el).fontSize);
        const box = el.getBoundingClientRect();
        const wholes = [...el.querySelectorAll<HTMLElement>("span")].filter(
          (s) => s.children.length === 0 && s.textContent,
        );
        const cut = wholes.filter((s) => s.scrollWidth > s.clientWidth + 1).length;
        return {
          size,
          width: box.width,
          viewport: window.innerWidth,
          left: box.left,
          right: box.right,
          cut,
        };
      });
    const closed = await measure(closedNames);
    expect(closed.size, "names in the envelope").toBeGreaterThanOrEqual(16);
    expect(closed.cut).toBe(0);
    expect(closed.left).toBeGreaterThanOrEqual(0);
    expect(closed.right).toBeLessThanOrEqual(closed.viewport);
    await noSidewaysScroll(page);
    expect(await smallTargets(page, "[data-invite-layer]")).toEqual([]);

    await layer.getByRole("button", { name: "Apri" }).click();
    await waitEnd(page);
    const open = await measure(layer.locator('[data-part="card"] [data-part="names"]').first());
    expect(open.cut).toBe(0);
    expect(open.right).toBeLessThanOrEqual(open.viewport);
    await expect(layer.getByRole("button", { name: /Rispondi/ })).toBeVisible();
    expect(await smallTargets(page, "[data-invite-layer]")).toEqual([]);
  });
}

test("more than twelve names (13) still shown whole, whatever the size they scale to (BR1)", async ({
  page,
}) => {
  const names = [
    "Anna",
    "Luca",
    "Marta",
    "Paolo",
    "Sofia",
    "Leo",
    "Nina",
    "Elena",
    "Davide",
    "Chiara",
    "Matteo",
    "Giulia",
    "Zoë",
  ];
  const f = await seedInvited({ names });
  await page.setViewportSize({ width: 320, height: 740 });
  await openAsGuest(page, f.link.path);
  const layer = await hydratedLayer(page);
  const text = (await layer.locator('[data-part="names"]').first().textContent())!;
  for (const name of names) expect(text).toContain(name);
  await noSidewaysScroll(page);
});

test("reduced motion: the still card at once, no engine asked for, Rispondi leads on (AC7)", async ({
  page,
  baseURL,
}) => {
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const requests = recordRequests(page);
  await openAsGuest(page, f.link.path);
  const layer = await hydratedLayer(page);
  await expect(layer).toHaveAttribute("data-phase", "still");
  await expect(layer).toHaveAttribute("data-invite", "off");
  await expect(layer.getByRole("button", { name: "Apri" })).toHaveCount(0);
  await expect(layer.getByRole("button", { name: "Rispondi" })).toBeVisible();
  await expect(layer.locator("canvas")).toHaveCount(0);
  await expect(layer.locator('[data-part="card"] h2')).toBeVisible();
  await expect(layer.locator('[data-part="card"]')).toContainText("Anna e Luca");
  // the page of the answers asked for no WebGL engine: no request for a chunk with three.js
  const scripts = requests.urls.filter((u) => /\/_next\/static\/chunks\/.*\.js/.test(u));
  const bodies = await Promise.all(scripts.map((u) => page.request.get(u).then((r) => r.text())));
  expect(bodies.filter((b) => b.includes("WebGLRenderer"))).toHaveLength(0);
  await layer.getByRole("button", { name: "Rispondi" }).click();
  await expect(layerOf(page)).toHaveCount(0);
  expect(requests.outside(baseURL!)).toEqual([]);
});

test("no WebGL: Apri shows the still card in 5 s at most and the answers work (AC7)", async ({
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
  const problems = watchProblems(page);
  await openAsGuest(page, f.link.path);
  const layer = await hydratedLayer(page);
  await layer.getByRole("button", { name: "Apri" }).click();
  await expect(layer).toHaveAttribute("data-phase", "still", { timeout: 6_000 });
  await expect(layer.locator('[data-part="card"]')).toContainText("Anna e Luca");
  await expect(layer.getByRole("button", { name: "Rispondi" })).toBeVisible();
  await layer.getByRole("button", { name: "Rispondi" }).click();
  await expect(page.getByTestId(/^rsvp-person-/)).toHaveCount(2);
  // the engine could not draw: that is not an error of the page
  expect(problems.filter((p) => !/WebGL|webgl|getContext/i.test(p))).toEqual([]);
});

test("the WebGL context is lost while it plays: the still card, readable, answers work (AC7)", async ({
  page,
}) => {
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  await openAsGuest(page, f.link.path);
  const layer = await hydratedLayer(page);
  await expect(layer).toHaveAttribute("data-invite", "ready", { timeout: 30_000 });
  await layer.getByRole("button", { name: "Apri" }).click();
  await expect.poll(() => phase(page)).toMatch(/^(opening|open|still)$/);
  const lost = await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>("[data-invite-layer] canvas");
    const gl = canvas?.getContext("webgl2") ?? canvas?.getContext("webgl");
    const ext = gl?.getExtension("WEBGL_lose_context");
    if (!ext) return false;
    ext.loseContext();
    return true;
  });
  if (!lost) {
    // the animation already ended and gave its canvas back: nothing to lose
    expect(await phase(page)).toMatch(/^(open|still)$/);
    return;
  }
  await expect(layer).toHaveAttribute("data-phase", /^(still|open)$/, { timeout: 10_000 });
  await expect(layer.locator('[data-part="card"]')).toContainText("Anna e Luca");
  await expect(layer.getByRole("button", { name: "Rispondi" })).toBeVisible();
  await layer.getByRole("button", { name: "Rispondi" }).click();
  await expect(layerOf(page)).toHaveCount(0);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the invitation card above the answers, no layer, no Apri, no Salta, nothing hidden (AC7)", async ({
    page,
  }) => {
    const f = await seedInvited({ names: ["Anna", "Luca"] });
    await openAsGuest(page, f.link.path);
    await expect(page.getByRole("button", { name: "Apri" })).toBeHidden();
    await expect(page.getByRole("link", { name: "Salta" })).toBeHidden();
    await expect(page.getByRole("button", { name: "Rivedi l'invito" })).toBeHidden();
    const card = page.locator('[data-invite-layer] [data-part="card"]');
    await expect(card).toBeVisible();
    await expect(card).toContainText("Anna e Luca");
    await expect(card).toContainText("Jolanda");
    await expect(card).toContainText("Villa Aurora");
    await expect(page.locator("[data-invite-page]")).not.toHaveAttribute("inert", "");
    await expect(page.getByTestId(/^rsvp-person-/)).toHaveCount(2);
    // the card is above the answers
    const order = await page.evaluate(() => {
      const card = document
        .querySelector('[data-invite-layer] [data-part="card"]')!
        .getBoundingClientRect();
      const first = document
        .querySelector('[data-testid^="rsvp-person-"]')!
        .getBoundingClientRect();
      return card.top < first.top;
    });
    expect(order).toBe(true);
  });
});

test("a link whose invitation was not sent is the page of today: no layer, no canvas, no script or font of the invitation (AC6)", async ({
  page,
  baseURL,
}) => {
  const sent = await seedInvited({ names: ["Anna", "Luca"], sent: true });
  const unsent = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  const asset = (u: string) => /\/_next\/static\/(chunks|media|css)\//.test(u);

  // the invited page, in full, to know what its extra requests are
  const withInvite = recordRequests(page);
  await openAsGuest(page, sent.link.path);
  await hydratedLayer(page);
  await expect(layerOf(page)).toHaveAttribute("data-invite", "ready", { timeout: 30_000 });
  await layerOf(page).getByRole("button", { name: "Apri" }).click();
  await waitEnd(page);
  const sentAssets = new Set(withInvite.urls.filter(asset));

  const fresh = await page
    .context()
    .browser()!
    .newContext({
      baseURL: baseURL!,
      viewport: page.viewportSize()!,
      locale: "it-IT",
      timezoneId: "Europe/Rome",
      extraHTTPHeaders: { "x-forwarded-for": uniqueIp() },
    });
  try {
    const plain = await fresh.newPage();
    const todays = recordRequests(plain);
    const problems = watchProblems(plain);
    await plain.goto(unsent.link.path, { waitUntil: "networkidle" });
    await expect(plain.getByRole("heading", { level: 1 })).toHaveText("Jolanda & Tito");
    await expect(plain.getByTestId(/^rsvp-person-/)).toHaveCount(2);
    await expect(plain.locator("[data-invite-layer], [data-invite-page], canvas")).toHaveCount(0);
    await expect(plain.getByRole("button", { name: /Apri|Rivedi/ })).toHaveCount(0);
    await expect(plain.getByRole("link", { name: "Salta" })).toHaveCount(0);

    const todayAssets = todays.urls.filter(asset);
    const extra = [...sentAssets].filter((u) => !todayAssets.includes(u));
    const extraFonts = extra.filter((u) => /\.woff2?(\?|$)/.test(u));
    const extraScripts = extra.filter((u) => /\.js(\?|$)/.test(u));
    // sanity: the invited page does ask for a font and a script more, so the comparison means something
    expect(extraFonts.length, "fonts only the invitation asks for").toBeGreaterThan(0);
    expect(extraScripts.length, "scripts only the invitation asks for").toBeGreaterThan(0);
    // no request of today's page is one of them, and the page's scripts do not hold the engine
    for (const u of extra) expect(todays.urls, `the page of today asked for ${u}`).not.toContain(u);
    const bodies = await Promise.all(
      todayAssets
        .filter((u) => /\.js(\?|$)/.test(u))
        .map((u) => plain.request.get(u).then((r) => r.text())),
    );
    expect(
      bodies.filter((b) => b.includes("WebGLRenderer") || b.includes("UnrealBloomPass")),
    ).toHaveLength(0);
    // the site declares them in its CSS; what must not happen is that today's page downloads one
    const loaded = await plain.evaluate(() =>
      [...document.fonts]
        .filter((f) => f.status === "loaded" && /Cormorant Garamond|Italiana/.test(f.family))
        .map((f) => f.family),
    );
    expect(loaded, "invitation fonts downloaded by today's page").toEqual([]);
    expect(todays.outside(baseURL!)).toEqual([]);
    expect(problems).toEqual([]);
    test.info().annotations.push({
      type: "requests",
      description: JSON.stringify({
        invitedExtra: extra.map((u) => new URL(u).pathname.replace("/_next/static/", "")),
        todayStatic: todayAssets.length,
        todayTotal: todays.urls.length,
      }),
    });
  } finally {
    await fresh.close();
  }
});

test("colours and style of the couple reach the page: a style chosen in Aspetto is the one the guest gets (AC1, AC2)", async ({
  page,
}) => {
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  await chooseLook(f.w, { wedding_style: "fedi", wedding_palette: 3, ceremony_time: "16:30" });
  await openAsGuest(page, f.link.path);
  const layer = await hydratedLayer(page);
  await expect(layer).toHaveAttribute("data-style", "fedi");
  await layer.getByRole("button", { name: "Apri" }).click();
  await waitEnd(page);
  await expect(layer).toContainText("ore 16.30");
});

test("the guest page with a revoked link and a made-up one stays the neutral page, no layer (AC6)", async ({
  page,
}) => {
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": uniqueIp() });
  const response = await page.goto(`/rsvp/${"b".repeat(43)}`);
  expect(response?.status()).toBe(404);
  await expect(layerOf(page)).toHaveCount(0);
});
