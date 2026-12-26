/**
 * QA T10 (FEAT-2026-014, R-12 logo and favicon; projects `mobile` and `desktop`): the logo, the icons
 * and the manifest, the way a visitor meets them.
 *
 * Titles carry the step they need, so the subsets run with `--grep`:
 *   S1 (PublicShell, Info, icons, manifest): `npm run e2e -- e2e/brand.spec.ts --grep "\[S1\]"`
 *   S2 (logged header, static HTML):          `npm run e2e -- e2e/brand.spec.ts --grep "\[S2\]"`
 *
 * AC map
 *  - AC2  [S1] logo on /accesso and onboarding: one img "roadmap2yes", before the h1, no sideways
 *         scroll at 320 px; [S2] /email/disattiva has it too
 *  - AC3  [S2] one visible banner on every logged route, link to "/", no heading, h1 unchanged
 *  - AC6  colour of the logo = `--primary` in a non-default theme, light and dark (QA-3)
 *  - AC7  [S1] icon/apple-touch links read from the HTML, files served with the right type; manifest
 *         lists 192, 512 and 512 maskable, all served
 *  - AC8  [S1] same-origin requests only
 */
import type { Locator, Page } from "@playwright/test";
import { axeFindings, describeFindings } from "./support/axe";
import { loginAs } from "./support/auth";
import { expect, newFounder, serviceClient, test, uniqueIp } from "./support/fixtures";
import { waitForMessage } from "./support/mailbox";
import { seedWedding } from "./support/seed";
import { uniqueEmail } from "../tests/support/supabase";

const NAME = "roadmap2yes";
const THEME = "velluto"; // not the default (giardino)
const THEME_COOKIE = "r2y-theme";

const logoOf = (page: Page) => page.getByRole("img", { name: NAME });
const bannerOf = (page: Page) => page.getByRole("banner").filter({ visible: true });
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** The colour a CSS token resolves to, read through a probe so the format matches `getComputedStyle`. */
const tokenColor = (page: Page, token: string) =>
  page.evaluate((t) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${t})`;
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, token);
const colorOf = (logo: Locator) => logo.evaluate((el) => getComputedStyle(el).color);

/** True when the logo comes before the first h1 in the document. */
const logoBeforeH1 = (logo: Locator) =>
  logo.evaluate(
    (el) =>
      !!(el.compareDocumentPosition(document.querySelector("h1")!) & Node.DOCUMENT_POSITION_FOLLOWING),
  );

test.describe("public pages [S1]", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("/accesso: one named logo before the h1, in the colour --primary, no sideways scroll (AC2, AC6)", async ({
    page,
    ip,
  }) => {
    await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ip });
    await page.goto("/accesso");
    await expect(page.getByTestId("login-form")).toBeVisible();
    await expect(logoOf(page)).toHaveCount(1);
    await expect(logoOf(page)).toBeVisible();
    expect(await logoBeforeH1(logoOf(page))).toBe(true);
    expect(await colorOf(logoOf(page))).toBe(await tokenColor(page, "--primary"));
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`/accesso in a non-default theme, ${scheme}: the logo follows --primary (AC6, QA-3)`, async ({
      page,
      ip,
      baseURL,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ip });
      await page.context().addCookies([{ name: THEME_COOKIE, value: THEME, url: baseURL! }]);
      await page.goto("/accesso");
      await expect(page.locator("html")).toHaveAttribute("data-theme", THEME);
      await expect(logoOf(page)).toHaveCount(1);
      const primary = await tokenColor(page, "--primary");
      expect(await colorOf(logoOf(page))).toBe(primary);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      // not the default theme's colour: the token really changed
      await page.context().clearCookies();
      await page.goto("/accesso");
      await expect(page.locator("html")).toHaveAttribute("data-theme", "giardino");
      expect(await tokenColor(page, "--primary")).not.toBe(primary);
    });
  }

  test("onboarding: one named logo before the h1, no sideways scroll (AC2)", async ({ page }) => {
    const founder = await newFounder();
    await loginAs(page, founder, uniqueIp());
    await expect(page.getByTestId("onboarding-title")).toBeVisible();
    await expect(logoOf(page)).toHaveCount(1);
    expect(await logoBeforeH1(logoOf(page))).toBe(true);
    expect(await colorOf(logoOf(page))).toBe(await tokenColor(page, "--primary"));
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
});

test.describe("icons and manifest [S1]", () => {
  const TYPES = {
    ico: /^image\/(x-icon|vnd\.microsoft\.icon)/,
    svg: /^image\/svg\+xml/,
    png: /^image\/png/,
  };

  test("the head links icons and apple-touch, and the files are served with the right type (AC7, AC8)", async ({
    page,
    ip,
    baseURL,
  }) => {
    await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ip });
    const origins = new Set<string>();
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.protocol.startsWith("http")) origins.add(url.origin);
    });
    await page.goto("/accesso");
    await expect(page.getByTestId("login-form")).toBeVisible();
    // hrefs are read from the HTML, never guessed (QA-6)
    const links = await page.$$eval("head link[rel]", (nodes) =>
      nodes.map((n) => ({
        rel: n.getAttribute("rel") ?? "",
        href: n.getAttribute("href") ?? "",
        type: n.getAttribute("type") ?? "",
        sizes: n.getAttribute("sizes") ?? "",
      })),
    );
    const icons = links.filter((l) => l.rel.split(/\s+/).includes("icon"));
    const ico = icons.find((l) => /\.ico(\?|$)/.test(l.href));
    const svg = icons.find((l) => /\.svg(\?|$)/.test(l.href));
    const apple = links.find((l) => l.rel.split(/\s+/).includes("apple-touch-icon"));
    expect(ico, "a <link rel=icon> to the .ico").toBeTruthy();
    expect(svg, "a <link rel=icon> to the .svg").toBeTruthy();
    expect(apple, "a <link rel=apple-touch-icon>").toBeTruthy();
    for (const [link, type] of [
      [ico!, TYPES.ico],
      [svg!, TYPES.svg],
      [apple!, TYPES.png],
    ] as const) {
      const response = await page.request.get(new URL(link.href, page.url()).toString());
      expect(response.status(), link.href).toBe(200);
      expect(response.headers()["content-type"], link.href).toMatch(type);
    }
    const email = await page.request.get("/brand/email/logo-giardino.png");
    expect(email.status()).toBe(200);
    expect(email.headers()["content-type"]).toMatch(TYPES.png);
    expect([...origins]).toEqual([new URL(baseURL!).origin]);
  });

  test("the manifest lists 192, 512 and 512 maskable, and they are served (AC7)", async ({
    page,
    ip,
  }) => {
    await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ip });
    await page.goto("/accesso");
    const href = await page.locator('head link[rel="manifest"]').getAttribute("href");
    expect(href, "a <link rel=manifest>").toBeTruthy();
    const response = await page.request.get(new URL(href!, page.url()).toString());
    expect(response.status()).toBe(200);
    const manifest = (await response.json()) as {
      icons?: { src: string; sizes: string; type?: string; purpose?: string }[];
    };
    const icons = manifest.icons ?? [];
    const has = (sizes: string, purpose: string) =>
      icons.filter((i) => i.sizes === sizes && (i.purpose ?? "any") === purpose);
    expect(has("192x192", "any")).toHaveLength(1);
    expect(has("512x512", "any")).toHaveLength(1);
    expect(has("512x512", "maskable")).toHaveLength(1);
    for (const icon of icons) {
      const file = await page.request.get(new URL(icon.src, page.url()).toString());
      expect(file.status(), icon.src).toBe(200);
      expect(file.headers()["content-type"], icon.src).toMatch(TYPES.png);
      const side = Number(icon.sizes.split("x")[0]);
      const png = await file.body();
      // IHDR: width and height are big-endian at bytes 16 and 20
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], icon.src).toEqual([side, side]);
    }
  });
});

test.describe("static HTML [S2]", () => {
  test("/email/disattiva: one named logo, axe in light and dark (AC2, AC8)", async ({
    page,
    ip,
  }) => {
    await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ip });
    const failures: string[] = [];
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      // no token: the neutral 400 page, which shares the header with the confirmation
      const response = await page.goto("/email/disattiva");
      expect(response?.status()).toBe(400);
      await expect(logoOf(page)).toHaveCount(1);
      await expect(logoOf(page)).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      const findings = await axeFindings(page);
      if (findings.length) failures.push(`${scheme}\n${describeFindings(findings)}`);
    }
    expect(failures, failures.join("\n\n")).toEqual([]);
  });
});

test.describe("email [S2]", () => {
  test("the partner invitation carries the roses and one logo with an absolute URL for the wedding theme and the alt (AC5)", async ({
    page,
  }) => {
    const w = await seedWedding({ withPartnerB: false });
    const saved = await serviceClient()
      .from("weddings")
      .update({ theme_id: THEME })
      .eq("id", w.weddingId);
    expect(saved.error).toBeNull();
    await loginAs(page, w.wedding.founder, uniqueIp());
    const to = uniqueEmail("invitee");
    await page.goto("/altro/invito");
    const form = page.getByTestId("invite-by-email-form");
    await form.locator("#invite-email").fill(to);
    await form.locator("#invite-first-name").fill("Giulia");
    await form.getByRole("button", { name: "Manda l'invito" }).click();
    await expect(page.getByTestId("partner-state-badge")).toHaveText("In attesa");
    const mail = await waitForMessage(to);
    const imgs = [...mail.HTML.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
    expect(imgs).toHaveLength(2);
    expect(imgs[0]).toMatch(/src="https?:\/\/[^"]+\/brand\/email\/header-velluto\.jpg"/);
    expect(imgs[0]).toContain('alt=""');
    expect(imgs[1]).toMatch(/src="https?:\/\/[^"]+\/brand\/email\/logo-velluto\.png"/);
    expect(imgs[1]).toContain('alt="roadmap2yes"');
    const roses = await page.request.get("/brand/email/header-velluto.jpg");
    expect(roses.status()).toBe(200);
    expect(roses.headers()["content-type"]).toBe("image/jpeg");
  });
});

test.describe("logged header [S2]", () => {
  test.describe("320 px", () => {
    test.use({ viewport: { width: 320, height: 640 } });

    const ROUTES = [
      "/",
      "/percorso",
      "/scelte",
      "/budget",
      "/invitati",
      "/regali",
      "/altro",
      "/guida",
      "/scelte/date", // a sub-page
      "/altro/info",
    ];

    test("every route has one visible logo link to Home (in the banner, on the Home on the hero), no logo heading, the h1 below it, nothing sideways (AC3)", async ({
      page,
      isMobile,
    }) => {
      test.skip(!isMobile, "320 px is run in the mobile project (QA-5)");
      const w = await seedWedding();
      await loginAs(page, w.wedding.founder, uniqueIp());
      const failures: string[] = [];
      for (const route of ROUTES) {
        await page.goto(route);
        await page.waitForLoadState("networkidle");
        // FEAT-2026-029: the Home carries the logo on its own header, every other page in the banner
        const onHome = route === "/";
        const banner = bannerOf(page);
        const count = await banner.count();
        if (count !== (onHome ? 0 : 1)) {
          failures.push(`${route}: ${count} visible banners`);
          continue;
        }
        const link = page.getByRole("link", { name: "roadmap2yes, home" });
        if ((await link.count()) !== 1) {
          failures.push(`${route}: no single "roadmap2yes, home" link`);
          continue;
        }
        if (!onHome && (await banner.getByRole("link", { name: "roadmap2yes, home" }).count()) !== 1)
          failures.push(`${route}: the logo link is not in the banner`);
        if ((await link.getAttribute("href")) !== "/") failures.push(`${route}: link is not "/"`);
        const logoHeadings = await page.getByRole("heading", { name: NAME }).count();
        if (logoHeadings) failures.push(`${route}: the logo is a heading`);
        const h1 = page.getByRole("heading", { level: 1 }).filter({ visible: true });
        if ((await h1.count()) !== 1) failures.push(`${route}: ${await h1.count()} visible h1`);
        else {
          const b = (await (onHome ? link : banner).boundingBox())!;
          const t = (await h1.boundingBox())!;
          // design "Logo e nome": a 44 px row, 6 px under the top edge
          if (b.height > 50) failures.push(`${route}: header is ${b.height}px high`);
          if (t.y < b.y + b.height - 1) failures.push(`${route}: the h1 is under the header`);
          // on the Home the logo is placed over the hero, which scrolls with the page
          const position = onHome
            ? await link.evaluate((el) => (getComputedStyle(el).position === "fixed" ? "fixed" : ""))
            : await banner.evaluate((el) => getComputedStyle(el).position);
          if (["fixed", "sticky"].includes(position)) failures.push(`${route}: header is ${position}`);
        }
        const side = await overflow(page);
        if (side > 0) failures.push(`${route}: scrolls sideways by ${side}px`);
      }
      expect(failures, failures.join("\n")).toEqual([]);
      // the h1 of the pages is the one of today
      await page.goto("/scelte");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Data e location");
      await page.goto("/altro/info");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Info");
      await expect(page.getByTestId("info-app-name")).toHaveText(NAME);
    });

    test("the header link goes to Home and the logo inside it is decorative, so the name is said once (AC3)", async ({
      page,
      isMobile,
    }) => {
      test.skip(!isMobile, "320 px is run in the mobile project (QA-5)");
      const w = await seedWedding();
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.goto("/budget");
      await page.getByRole("link", { name: "roadmap2yes, home" }).click();
      await expect(page).toHaveURL(/\/$/);
      // decorative inside the link: no img with the name next to the link name (said once)
      await expect(page.getByRole("img", { name: NAME })).toHaveCount(0);
    });
  });

  test("desktop: the logo is at the top of the menu, left of main, and there is no header row (AC3)", async ({ page, isMobile }) => {
    test.skip(isMobile, "desktop project only");
    const w = await seedWedding();
    await loginAs(page, w.wedding.founder, uniqueIp());
    await page.goto("/budget");
    await page.waitForLoadState("networkidle");
    await expect(bannerOf(page)).toHaveCount(0);
    const menu = page.getByRole("navigation", { name: "Principale" });
    await expect(page.getByRole("link", { name: "roadmap2yes, home" })).toHaveCount(1);
    const link = (await menu.getByRole("link", { name: "roadmap2yes, home" }).boundingBox())!;
    const main = (await page.locator("main").boundingBox())!;
    const first = (await menu.getByRole("link", { name: "Home", exact: true }).boundingBox())!;
    expect(link.x + link.width).toBeLessThanOrEqual(main.x);
    expect(link.y + link.height).toBeLessThanOrEqual(first.y);
    expect(link.height).toBeGreaterThanOrEqual(44);
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`non-default theme, ${scheme}: the header logo is in --primary (AC6, QA-3)`, async ({
      page,
    }) => {
      const w = await seedWedding();
      const saved = await serviceClient()
        .from("weddings")
        .update({ theme_id: THEME })
        .eq("id", w.weddingId);
      expect(saved.error).toBeNull();
      await page.emulateMedia({ colorScheme: scheme });
      await loginAs(page, w.wedding.founder, uniqueIp());
      await page.goto("/budget");
      await expect(page.locator("html")).toHaveAttribute("data-theme", THEME);
      const logo = page.getByRole("link", { name: "roadmap2yes, home" }).locator("svg:visible");
      await expect(logo).toBeVisible();
      expect(await colorOf(logo)).toBe(await tokenColor(page, "--primary"));
    });
  }
});
