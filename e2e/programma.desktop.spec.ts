/**
 * QA T7 (FEAT-2026-037): the programme of the day on a computer (project `desktop`). AC4, AC9: the couple's page and
 * the guest's page with 1 and 40 moments and long texts, at 1024, 1440 and 1680 px, light and dark, measured and
 * checked with axe.
 */
import type { Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { animationsDone, axeFindings, describeFindings } from "./support/axe";
import { expect, test, uniqueIp } from "./support/fixtures";
import { guestSession, noSidewaysScroll, watchProblems } from "./support/inviti";
import {
  addMoments,
  expectAlignedList,
  expectAlignedTimeline,
  manyMoments,
  programme,
  sayYes,
  seedDay,
  showProgramme,
} from "./support/programma";

test.describe.configure({ timeout: 180_000 });

const axeClean = async (page: Page, label: string) => {
  await animationsDone(page);
  const found = await axeFindings(page);
  expect(found, `${label}\n${describeFindings(found)}`).toEqual([]);
};

/** What the drawing says and how big its pieces are, to compare the preview with the guest's page. */
const drawing = (page: Page, scope: string) =>
  page.locator(`${scope} [data-testid="programme"]`).evaluate((root) => ({
    words: [...root.querySelectorAll("ol h3, ol time, ol p")].map((el) => el.textContent),
    styles: ["h2", "ol h3", "ol time"].map((s) => {
      const c = getComputedStyle(root.querySelector(s)!);
      return `${c.fontFamily} ${c.fontSize} ${c.fontWeight}`;
    }),
  }));

for (const count of [1, 40] as const) {
  test(`${count} moment(s): columns, line and preview at 1024, 1440 and 1680 px, light and dark`, async ({
    page,
    browser,
  }, info) => {
    const f = await seedDay();
    const moments = manyMoments(count);
    if (count === 1) moments[0] = { starts: "16:30", title: "Cerimonia", audience: "all" };
    await addMoments(f.w, moments);
    await showProgramme(f.w);
    const forEverything = moments.filter((m) => m.audience !== "party").length;
    const problems = watchProblems(page);
    await loginAs(page, f.w.wedding.founder, uniqueIp());
    await page.goto("/invitati/programma");
    const preview = page.getByTestId("programme-preview").filter({ visible: true });
    await expect(preview.getByTestId("programme")).toBeVisible();
    if (count === 40) {
      await expect(page.getByRole("button", { name: "Aggiungi un momento" })).toBeDisabled();
      await expect(page.getByText("Avete raggiunto i 40 momenti.")).toBeVisible();
    }

    const guest = await guestSession(browser, info);
    await guest.page.goto(f.links.full.path);
    await sayYes(guest.page, [f.ids.paolo]);
    await expect(programme(guest.page)).toBeVisible();

    for (const width of [1024, 1440, 1680]) {
      for (const scheme of ["light", "dark"] as const) {
        const label = `${width} ${scheme}`;
        await test.step(label, async () => {
          for (const p of [page, guest.page]) {
            await p.setViewportSize({ width, height: 900 });
            await p.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
          }
          await noSidewaysScroll(page);
          await noSidewaysScroll(guest.page);
          await expectAlignedList(page, count);
          await expectAlignedTimeline(preview.getByTestId("programme"), forEverything);
          await expectAlignedTimeline(programme(guest.page), forEverything);
          // two columns: the preview beside the list, at its fixed width
          const list = (await page.getByTestId("moment-list").boundingBox())!;
          const side = (await preview.boundingBox())!;
          expect(side.x).toBeGreaterThan(list.x + list.width);
          expect(Math.round(side.width)).toBe(width < 1280 ? 384 : 420);
          // AC4: the same drawing
          expect(await drawing(page, '[data-testid="programme-preview"]')).toEqual(
            await drawing(guest.page, "body"),
          );
          await axeClean(page, `couple ${label}`);
          await axeClean(guest.page, `guest ${label}`);
        });
      }
    }

    // AC4: the list scrolls, the preview stays
    if (count === 40) {
      await page.evaluate(() => window.scrollTo(0, 1500));
      await expect.poll(async () => (await preview.boundingBox())!.y).toBeLessThan(40);
      expect((await preview.boundingBox())!.y).toBeGreaterThanOrEqual(0);
    }
    expect(problems).toEqual([]);
    await guest.context.close();
  });
}
