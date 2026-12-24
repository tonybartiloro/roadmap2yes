/**
 * QA T10 (updated for FEAT-2026-029: five items below 1024 px, seven from there): the menu labels fit, whole, in every theme
 * (FEAT-2026-002 AC1, AC7; QA-1; FEAT-2026-009 AC1, DES-9). 4 themes x 320/768/1024 px, light only,
 * one seed and one login. After `document.fonts.ready`: the width of each label's text (Range) does
 * not exceed its link, the label is on one line, the targets are at least 44 px, and the bottom bar
 * does not overflow (DES-9: each `li` is `flex-auto min-w-11`, it grows with its label).
 */
import { OPTIONS_SECTION_LABEL } from "@/components/section-label";
import { loginAs } from "./support/auth";
import { expect, serviceClient, test, uniqueIp } from "./support/fixtures";
import { seedWedding } from "./support/seed";

test.describe.configure({ timeout: 240_000 });

// the four themes of FEAT-2026-029; the eight removed names are translated (nuova-grafica.spec.ts)
const THEMES = ["giardino", "velluto", "mediterraneo", "provenza"];
const WIDTHS = [320, 768, 1024];
/** The visible items at a width (design §4). */
const labelsAt = (width: number) =>
  width < 1024
    ? ["Home", "Percorso", "Invitati", "Soldi", "Altro"]
    : ["Home", "Percorso", "Invitati", "Soldi", "Regali", "Data e location", OPTIONS_SECTION_LABEL];
/** Test-only: a longer label that must be caught (local proof, see the 2nd test). */
const PROOF_LABEL = "Impostazioni";

const measure = async (label: string | null) => {
  await document.fonts.ready;
  const nav = document.querySelector('nav[aria-label="Principale"]')!;
  const items = [...nav.querySelectorAll("li")].filter((li) => li.getClientRects().length > 0);
  return {
    barOverflow: nav.scrollWidth - nav.clientWidth,
    pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    items: items.map((li, i) => {
      const link = li.querySelector("a")!;
      const span = link.querySelector(":scope > span:last-child") as HTMLElement;
      // the item before the last is the one swapped for the proof
      if (label && i === items.length - 2) span.textContent = label;
      const range = document.createRange();
      range.selectNodeContents(span);
      const box = link.getBoundingClientRect();
      return {
        text: span.textContent ?? "",
        text_w: range.getBoundingClientRect().width,
        link_w: box.width,
        link_h: box.height,
        lines: Math.round(
          range.getBoundingClientRect().height / parseFloat(getComputedStyle(span).lineHeight),
        ),
      };
    }),
  };
};

test("the menu labels fit in their item: 4 themes x 320/768/1024 px", async ({ page }) => {
  const w = await seedWedding({ templateTasks: false });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.emulateMedia({ colorScheme: "light" });
  const failures: string[] = [];
  for (const theme of THEMES) {
    const saved = await serviceClient()
      .from("weddings")
      .update({ theme_id: theme })
      .eq("id", w.weddingId);
    expect(saved.error).toBeNull();
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const m = await page.evaluate(measure, null);
      expect(m.items.map((r) => r.text)).toEqual(labelsAt(width));
      if (m.barOverflow > 0 || m.pageOverflow > 0) {
        failures.push(`${theme} @${width}: overflow bar ${m.barOverflow} page ${m.pageOverflow}`);
      }
      for (const r of m.items) {
        const at = `${theme} @${width}: "${r.text}"`;
        if (r.text_w > r.link_w + 0.5) failures.push(`${at} ${r.text_w.toFixed(1)} > ${r.link_w.toFixed(1)}`);
        if (r.lines !== 1) failures.push(`${at} wraps on ${r.lines} lines`);
        if (r.link_w < 44 || r.link_h < 44)
          failures.push(`${at} target ${r.link_w.toFixed(0)}x${r.link_h.toFixed(0)}`);
      }
    }
  }
  expect(failures, failures.join("\n")).toEqual([]);
});

test("the check is not vacuous: a longer label overflows the bar at 320 px", async ({ page }) => {
  const w = await seedWedding({ templateTasks: false });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/");
  const m = await page.evaluate(measure, PROOF_LABEL);
  const long = m.items.find((r) => r.text === PROOF_LABEL);
  expect(long, "label swapped in").toBeDefined();
  expect(m.barOverflow > 0 || m.pageOverflow > 0 || long!.text_w > long!.link_w + 0.5).toBe(true);
});
