/**
 * QA T8 (FEAT-2026-003 AC23): the bar with Invitati (five items; seven from 1024 px, FEAT-2026-029), Guida reachable from Opzioni, the
 * "Aiuto" link in every section header, and the `family` user (no `guests` permission) who sees no
 * Invitati item and finds the "Questo spazio e su invito" panel at /invitati. The label-width
 * matrix (12 themes x 3 widths) stays in guida.nav.spec.ts: nothing is doubled here.
 */
import { OPTIONS_SECTION_LABEL } from "@/components/section-label";
import { axeFindings, describeFindings } from "./support/axe";
import { loginAs } from "./support/auth";
import { expect, serviceClient, test, uniqueIp } from "./support/fixtures";
import { addFamilyMember, seedWedding } from "./support/seed";

test.describe.configure({ timeout: 60_000 });

const BAR = ["Home", "Percorso", "Invitati", "Soldi", "Altro"];
const MENU = [
  "Home",
  "Percorso",
  "Invitati",
  "Soldi",
  "Regali",
  "Data e location",
  OPTIONS_SECTION_LABEL,
];
const nav = (page: import("@playwright/test").Page) =>
  page.getByRole("navigation", { name: "Principale" });

/** What QA-6 measures on the bottom bar (AC1): fit, whole labels on one line, 44 px targets, 11 px text. */
const measureBar = async () => {
  await document.fonts.ready;
  const bar = document.querySelector('nav[aria-label="Principale"]')!;
  const links = [...bar.querySelectorAll("li a")].filter((a) => a.getClientRects().length > 0);
  return {
    pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    barOverflow: bar.scrollWidth - bar.clientWidth,
    barRight: bar.getBoundingClientRect().right,
    viewport: innerWidth,
    items: links.map((a) => {
      const label = a.querySelector(":scope > span:last-child") as HTMLElement;
      const range = document.createRange();
      range.selectNodeContents(label);
      const style = getComputedStyle(label);
      const box = a.getBoundingClientRect();
      return {
        text: label.textContent ?? "",
        w: box.width,
        h: box.height,
        textW: range.getBoundingClientRect().width,
        clipped: label.scrollWidth - label.clientWidth,
        lines: Math.round(range.getBoundingClientRect().height / parseFloat(style.lineHeight)),
        font: parseFloat(style.fontSize),
      };
    }),
  };
};

for (const theme of ["giardino", "provenza"] as const) {
  test(`AC1: 5 items at 320/360/375 px and 7 at 1280, whole labels, 44 px targets, 11 px minimum, nothing sideways (${theme}, QA-6)`, async ({
    page,
  }) => {
    const w = await seedWedding({ templateTasks: false });
    const saved = await serviceClient()
      .from("weddings")
      .update({ theme_id: theme })
      .eq("id", w.weddingId);
    expect(saved.error).toBeNull();
    await loginAs(page, w.wedding.founder, uniqueIp());
    await page.emulateMedia({ colorScheme: "light" });
    for (const width of [320, 360, 375]) {
      await page.setViewportSize({ width, height: 700 });
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const links = nav(page).getByRole("link");
      // the logo link of the menu is hidden on a phone: these are the items only
      await expect(links).toHaveCount(5);
      await expect(links).toHaveText(BAR);
      await expect(nav(page).getByRole("link", { name: "Regali", exact: true })).toHaveCount(0);
      await expect(nav(page).getByRole("link", { name: "Guida" })).toHaveCount(0);
      const m = await page.evaluate(measureBar);
      const at = `${theme} @${width}`;
      expect(m.pageOverflow, `${at}: horizontal scroll`).toBeLessThanOrEqual(0);
      expect(m.barOverflow, `${at}: bar overflows`).toBeLessThanOrEqual(0);
      expect(m.barRight, `${at}: bar past the screen`).toBeLessThanOrEqual(m.viewport + 0.5);
      for (const item of m.items) {
        expect(item.textW, `${at}: "${item.text}" wider than its item`).toBeLessThanOrEqual(
          item.w + 0.5,
        );
        expect(item.clipped, `${at}: "${item.text}" clipped`).toBeLessThanOrEqual(0);
        expect(item.lines, `${at}: "${item.text}" wraps`).toBe(1);
        expect(item.w, `${at}: "${item.text}" target width`).toBeGreaterThanOrEqual(44);
        expect(item.h, `${at}: "${item.text}" target height`).toBeGreaterThanOrEqual(44);
        expect(item.font, `${at}: "${item.text}" font size`).toBeGreaterThanOrEqual(11);
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    const items = nav(page).locator("li").getByRole("link");
    await expect(items).toHaveText(MENU);
    await expect(nav(page).getByRole("link", { name: "Regali", exact: true })).toHaveAttribute(
      "href",
      "/regali",
    );
    await expect(nav(page).getByRole("link", { name: "Guida" })).toHaveCount(0);
  });
}

test("AC1: a family user (no gifts/read) has no Regali item and /regali shows 'Questo spazio è su invito'", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false });
  const family = await addFamilyMember(w);
  await loginAs(page, family.user, uniqueIp());
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(nav(page).getByRole("link", { name: "Regali", exact: true })).toHaveCount(0);
  await page.goto("/regali");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Questo spazio è su invito");
  await expect(nav(page).getByRole("link", { name: "Regali", exact: true })).toHaveCount(0);
});

test("Guida is a distinct card at the top of Opzioni and opens the guide; Opzioni stays current", async ({
  page,
  isMobile,
}) => {
  const w = await seedWedding({ templateTasks: false });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro");
  const card = page.getByRole("main").getByRole("link", { name: /^Guida/ });
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute("href", "/guida");
  await card.click();
  await expect(page).toHaveURL(/\/guida$/);
  // from 1024 px the index is at the side and `/guida` opens "Panoramica" (FEAT-2026-032)
  await expect(page.locator("h1")).toHaveText(isMobile ? "Guida" : "Panoramica");
  await expect(
    nav(page).getByRole("link", { name: isMobile ? "Altro" : OPTIONS_SECTION_LABEL, exact: true }),
  ).toHaveAttribute("aria-current", "page");
});

test("every section header has 'Aiuto', pointing at its own page of the Guida", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false });
  await loginAs(page, w.wedding.founder, uniqueIp());
  const sections: [string, string][] = [
    ["/", "home-e-novita"],
    ["/percorso", "percorso"],
    ["/scelte", "scelte"],
    ["/budget", "budget"],
    ["/invitati", "invitati"],
    ["/regali", "lista-nozze"],
    ["/altro", "opzioni"],
  ];
  for (const [route, slug] of sections) {
    await page.goto(route);
    const help = page.getByRole("main").getByRole("link", { name: "Aiuto" });
    await expect(help, route).toHaveCount(1);
    await expect(help, route).toHaveAttribute("href", `/guida/${slug}`);
  }
  // and it really opens that page
  await page.goto("/invitati");
  await page.getByRole("main").getByRole("link", { name: "Aiuto" }).click();
  await expect(page).toHaveURL(/\/guida\/invitati$/);
  await expect(page.locator("h1")).toBeVisible();
});

test("a `family` user has no Invitati item and is shown 'Questo spazio è su invito' at /invitati", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false });
  const family = await addFamilyMember(w);
  await loginAs(page, family.user, uniqueIp());
  await page.goto("/");
  await expect(nav(page).getByRole("link", { name: "Invitati", exact: true })).toHaveCount(0);

  await page.goto("/invitati");
  // Brief: the direct URL shows the existing "su invito" screen. Today the proxy does not see a
  // `family` membership (RLS) and sends the user to /su-invito, so the in-page panel of the plan (P5,
  // data-testid guests-invite-only) is not reached: either place satisfies the brief (QA-1).
  await expect(page).toHaveURL(/\/(invitati|su-invito)$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Questo spazio è su invito");
  await expect(nav(page).getByRole("link", { name: "Invitati", exact: true })).toHaveCount(0);
  // nothing of the module is on screen
  await expect(page.getByRole("button", { name: "Aggiungi invitato" })).toHaveCount(0);
  const findings = await axeFindings(page);
  expect(findings, describeFindings(findings)).toEqual([]);
});
