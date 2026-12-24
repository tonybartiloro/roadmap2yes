/**
 * QA T12 (FEAT-2026-010 AC15, DES-29, DESV-2, project `desktop`): axe on the Sala, on a table's panel and on
 * "Cambia posto", in the 4 themes, light and dark. Each check starts the same way: reduced motion, the mouse
 * at (0,0) (no hover state), `?vista=sala`, the theme from the wedding row, and waits for the animations to
 * end (the panels fade in for 0.4 s). `label-content-name-mismatch` (2.5.3) is switched on by name:
 * the accessible name of a table must start with the text it shows (DESV-2). The 3:1 of the lines and fills
 * is NOT axe's job: `src/lib/contrast.test.ts` computes it.
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { describeFindings, WCAG_TAGS, type AxeFinding } from "./support/axe";
import { expect, serviceClient, test } from "./support/fixtures";
import { addGuest, addPlacedTable, seedWedding } from "./support/seed";
import { mapTable, openRoom, ROOM_URL } from "./support/sala";

test.describe.configure({ timeout: 600_000 });

// the four themes of FEAT-2026-029; the eight removed names are translated (nuova-grafica.spec.ts)
const THEMES = ["giardino", "velluto", "mediterraneo", "provenza"];

async function axe(page: Page): Promise<AxeFinding[]> {
  await expect
    .poll(() => page.evaluate(() => document.getAnimations().length), { timeout: 5000 })
    .toBe(0);
  await page.mouse.move(0, 0);
  const results = await new AxeBuilder({ page })
    .withTags(WCAG_TAGS)
    .options({ rules: { "label-content-name-mismatch": { enabled: true } } })
    .analyze();
  return results.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    nodes: v.nodes.slice(0, 4).map((n) => n.target.join(" ")),
  }));
}

test("4 themes x light/dark: axe on the Sala, a table's panel and 'Cambia posto'; the table names match what they show", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false });
  const t1 = await addPlacedTable(w, "Tavolo 1", { x: 0, y: 0, capacity: 8 });
  await addPlacedTable(w, "Tavolo 2", { x: 10, y: 0, capacity: 20, shape: "rect" });
  await addPlacedTable(w, "Tavolo 3", { x: 3, y: 2, capacity: 4 }); // touches Tavolo 1: the dashed sign
  await addPlacedTable(w, "Tavolo 4", { x: 30, y: 10, capacity: 2 }); // over capacity below
  await addPlacedTable(w, "Tavolo 5", { x: null, y: null }); // "Da posizionare"
  for (const first of ["Anna", "Bruno", "Carla"]) await addGuest(w, { firstName: first, lastName: "Prova", tableId: t1 });
  const t4 = (await serviceClient().from("guest_tables").select("id").eq("wedding_id", w.weddingId).eq("name", "Tavolo 4").single()).data!.id;
  for (const first of ["Dino", "Elsa", "Fabio"]) await addGuest(w, { firstName: first, lastName: "Prova", tableId: t4 });

  const failures: string[] = [];
  const check = async (where: string) => {
    const findings = await axe(page);
    if (findings.length) failures.push(`${where}\n${describeFindings(findings)}`);
  };

  await openRoom(page, w);
  for (const theme of THEMES) {
    const saved = await serviceClient().from("weddings").update({ theme_id: theme }).eq("id", w.weddingId);
    expect(saved.error).toBeNull();
    for (const scheme of ["light", "dark"] as const) {
      const at = `${theme} / ${scheme}`;
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.goto(ROOM_URL);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(mapTable(page, "Tavolo 1")).toBeVisible();
      await check(`${at} / Sala`);

      await mapTable(page, "Tavolo 1").click();
      const panel = page.getByTestId("table-panel");
      await expect(panel.getByRole("list", { name: "Posti" })).toBeVisible();
      await check(`${at} / colonna`);

      await panel.getByRole("button", { name: "Azioni per Anna Prova" }).click();
      await expect(page.getByRole("menuitem", { name: "Cambia posto Anna Prova" })).toBeVisible();
      await check(`${at} / menu della persona`);
      await page.getByRole("menuitem", { name: "Cambia posto Anna Prova" }).click();
      await expect(page.getByRole("dialog").getByRole("heading", { name: "Cambia posto" })).toBeVisible();
      await check(`${at} / Cambia posto`);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
  }
  expect(failures, failures.join("\n\n")).toEqual([]);
});
