import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/**
 * axe for the accessibility specs: WCAG 2.2 AA (A + AA tags of 2.0, 2.1, 2.2). The two rules the
 * plan names (`target-size`, `color-contrast`) carry those tags, so they are in the set; a tag
 * selection runs them even when axe disables a rule by default. Best practices (heading order,
 * landmarks) are NOT part of WCAG: they are reported through `bestPracticeFindings`, as notes.
 */
export const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

export type AxeFinding = { id: string; impact: string | null | undefined; nodes: string[] };

/**
 * A page comes up in 200 ms (`PageMotion`): read halfway, its words are paler than they are. Waits for the
 * animations that end; those that never do (a skeleton) and a page that stays busy do not hold it over 2 s.
 */
async function settled(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await new Promise<void>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done())),
    );
    const ending = document
      .getAnimations()
      .filter(
        (a) => a.playState === "running" && a.effect?.getComputedTiming().endTime !== Infinity,
      );
    await Promise.race([
      Promise.allSettled(ending.map((a) => a.finished)),
      new Promise((done) => setTimeout(done, 2_000)),
    ]);
  });
}

async function run(
  page: Page,
  tags: string[],
  options: { include?: string; exclude?: string[] },
): Promise<AxeFinding[]> {
  await settled(page);
  let builder = new AxeBuilder({ page }).withTags(tags);
  if (options.include) builder = builder.include(options.include);
  for (const selector of options.exclude ?? []) builder = builder.exclude(selector);
  const results = await builder.analyze();
  return results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    nodes: violation.nodes.slice(0, 4).map((node) => node.target.join(" ")),
  }));
}

export const axeFindings = (page: Page, options: { include?: string; exclude?: string[] } = {}) =>
  run(page, WCAG_TAGS, options);

export const bestPracticeFindings = (
  page: Page,
  options: { include?: string; exclude?: string[] } = {},
) => run(page, ["best-practice"], options);

/** A readable message for `expect(findings, describe(findings)).toEqual([])`. */
export function describeFindings(findings: AxeFinding[]): string {
  return findings.length === 0
    ? "no axe violations"
    : findings.map((f) => `${f.id} (${f.impact}): ${f.nodes.join(" | ")}`).join("\n");
}

/**
 * Waits until the page shows its final colours: call it before axe after any change (theme, light/dark, a dialog).
 * Right after `emulateMedia` the page has no animation YET: the new style, and the colour transitions it starts,
 * come with the next frame. Without the two frames the wait ends at once and axe reads half-changed colours.
 */
export async function animationsDone(page: Page, timeout?: number): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
  await expect
    .poll(() => page.evaluate(() => document.getAnimations().length), timeout ? { timeout } : {})
    .toBe(0);
}
