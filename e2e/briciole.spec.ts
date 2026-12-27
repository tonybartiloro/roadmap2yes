/**
 * FEAT-2026-039, seguito 15: the way up from every inner page. The arrow goes up one page, the names go to any page
 * above, and the row lines up with the title and with the content at every width.
 */
import type { Page } from "@playwright/test";
import { TRAILS, type Trail } from "../src/components/trails";
import { loginAs } from "./support/auth";
import { animationsDone } from "./support/axe";
import { expect, test, uniqueIp } from "./support/fixtures";
import { addGiftItem, addGuest, addLocation, budgetCategoryId, seedWedding } from "./support/seed";

/** With a folder here every page is also photographed there. */
const SHOTS = process.env.E2E_SHOTS;

const PHONE = [
  [360, 740],
  [390, 844],
] as const;
const COMPUTER = [
  [820, 1180],
  [1280, 800],
  [1920, 1080],
] as const;

async function wedding() {
  const w = await seedWedding({ templateTasks: false, budgetCents: 2_000_000 });
  await addGuest(w, { firstName: "Anna", lastName: "Rossi" });
  await addGiftItem(w, { name: "Servizio di piatti", amountCents: 12_000 });
  await addLocation(w, "Tenuta di Castelvecchio");
  const category = await budgetCategoryId(w, "location");
  const supplier = await w.wedding.founderClient
    .from("suppliers")
    .insert({ wedding_id: w.weddingId, name: "Fiori di Marta" })
    .select("id")
    .single();
  if (supplier.error) throw new Error(supplier.error.message);
  const address = (route: string) =>
    route
      .replace("/budget/[id]", `/budget/${category}`)
      .replace("/fornitori/[id]", `/fornitori/${supplier.data.id}`)
      .replace("[email]", "invito")
      .replace("[...pagina]", "budget")
      .replace("[key]", "location")
      .replace("/foto-ospiti/prova", "/foto-ospiti/prova?servizio=drive");
  return { w, address };
}

const way = (page: Page) =>
  page.getByRole("navigation", { name: "Pagine sopra questa" }).filter({ visible: true });

/** Left edges and middles of the row, the title and what follows it. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const seen = (el: Element) => {
      const { width, height } = el.getBoundingClientRect();
      return width > 1 && height > 1 && getComputedStyle(el).visibility !== "hidden";
    };
    const box = (el: Element) => {
      const { left, top, width, height } = el.getBoundingClientRect();
      return { left, top, width, height, middle: top + height / 2 };
    };
    const nav = [...document.querySelectorAll('nav[aria-label="Pagine sopra questa"]')].find(seen)!;
    const links = [...nav.querySelectorAll("a")].filter(seen);
    const titles = [...document.querySelectorAll("main h1, main p.text-page")].filter(seen);
    const range = document.createRange();
    const text = links.slice(1).map((a) => {
      range.selectNodeContents(a);
      return box({ getBoundingClientRect: () => range.getBoundingClientRect() } as Element);
    });
    const below = titles.map(box).sort((a, b) => a.top - b.top)[0]!;
    return {
      arrow: box(links[0]!.querySelector("[data-up]")!),
      links: links.map(box),
      text,
      arrows: [...nav.querySelectorAll("li > svg")].filter(seen).map(box),
      title: below,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      end: document.documentElement.clientWidth,
    };
  });

test("every inner page: the row is there, in line with the title, at every width", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(240_000);
  const { w, address } = await wedding();
  await loginAs(page, w.wedding.founder, uniqueIp());
  for (const [width, height] of isMobile ? PHONE : COMPUTER) {
    await page.setViewportSize({ width, height });
    const wide = width >= 1024;
    for (const [route, trail] of Object.entries(TRAILS) as [string, Trail][]) {
      const what = `${route} at ${width} px`;
      const names = trail
        .filter((crumb) => !(wide && crumb.only))
        .map((crumb) => (wide && crumb.wideLabel) || crumb.label);
      await page.goto(address(route));
      await expect(page.getByRole("heading", { level: 1 }).first(), what).toBeVisible();
      if (names.length === 0) {
        await expect(way(page), what).toHaveCount(0);
        continue;
      }
      await expect(way(page), what).toHaveCount(1);
      await expect
        .poll(() => way(page).locator("li:visible a").allInnerTexts(), { message: what })
        .toEqual(names);
      await animationsDone(page);
      await expect(async () => {
        const m = await measure(page);
        expect(m.sideways, `${what}: sideways`).toBeLessThanOrEqual(0);
        expect(Math.abs(m.arrow.left - m.title.left), `${what}: left edge`).toBeLessThanOrEqual(1);
        expect(m.title.top, `${what}: title below`).toBeGreaterThanOrEqual(
          m.arrow.top + m.arrow.height,
        );
        // a title on one line is always as far from the row: it does not jump from page to page
        if (m.title.height < 48)
          expect(
            Math.abs(m.title.middle - (m.arrow.top + m.arrow.height) - 28),
            `${what}: title height`,
          ).toBeLessThanOrEqual(1);
        for (const part of [...m.text, ...m.arrows])
          expect(Math.abs(part.middle - m.arrow.middle), `${what}: one line`).toBeLessThanOrEqual(
            1.5,
          );
        for (const link of m.links) {
          expect(link.left + link.width, `${what}: inside`).toBeLessThanOrEqual(m.end);
          expect(
            Math.min(link.width, link.height),
            `${what}: big enough to tap`,
          ).toBeGreaterThanOrEqual(44);
        }
      }).toPass({ timeout: 5_000 });
      if (SHOTS)
        await page.screenshot({
          path: `${SHOTS}/${width}${route.replaceAll(/[/[\].]+/g, "-")}.png`,
        });
    }
  }
});

test("from the deepest page: up one, or straight to the section", async ({ page, isMobile }) => {
  const { w } = await wedding();
  await loginAs(page, w.wedding.founder, uniqueIp());
  const top = isMobile ? "Altro" : "Opzioni";

  await page.goto("/altro/foto-ospiti/drive");
  await way(page).getByRole("link", { name: "Indietro: Foto degli ospiti" }).click();
  await expect(page).toHaveURL(/\/altro\/foto-ospiti$/);
  await way(page)
    .getByRole("link", { name: `Indietro: ${top}` })
    .click();
  await expect(page).toHaveURL(/\/altro$/);

  await page.goto("/altro/foto-ospiti/drive");
  await way(page).getByRole("link", { name: top, exact: true }).click();
  await expect(page).toHaveURL(/\/altro$/);
  await expect(way(page)).toHaveCount(0);

  // a page opened from a tab goes back to that tab
  await page.goto("/invitati/programma");
  await way(page).getByRole("link", { name: "Inviti", exact: true }).click();
  await expect(page).toHaveURL(/\/invitati\?vista=inviti$/);
  await expect(page.getByRole("tab", { name: "Inviti" })).toHaveAttribute("aria-selected", "true");
});

test("text at 200%: a long title keeps its words whole, the buttons go below it", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "a phone's problem");
  const { w } = await wedding();
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/invitati/programma");
  await page.addStyleTag({ content: "html { font-size: 200% !important }" });
  const title = page.getByRole("heading", { level: 1 });
  await expect(async () => {
    const m = await measure(page);
    expect(m.sideways).toBeLessThanOrEqual(0);
    const row = await title.evaluate((h1) => h1.parentElement!.getBoundingClientRect().width);
    expect(Math.abs(m.title.width - row), "the title has the whole row").toBeLessThanOrEqual(1);
  }).toPass({ timeout: 5_000 });
  const add = (await page.getByRole("link", { name: "Aiuto" }).first().boundingBox())!;
  const box = (await title.boundingBox())!;
  expect(add.y).toBeGreaterThanOrEqual(box.y + box.height - 1);
});
