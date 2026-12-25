/**
 * QA T8 (FEAT-2026-032): Percorso, Data e location, Regali, Costi, Opzioni and Guida in the new look,
 * measured in the browser.
 *
 * AC map
 *  - AC2/AC5  the Percorso column: chosen row, focus, "Fatto"/"Riapri", filter, `?compito=`
 *  - AC3      one visible h1
 *  - AC6      the choice beside the options: the switch keeps column and focus
 *  - AC7      REV-1: requests die with `navigator.onLine` still true, nothing typed is lost
 *  - AC9      index and title do not move from page to page
 *  - AC11     alignment rules A1-A10 and A7b of design §14, at 1440 and 1920, full and near-empty
 *  - AC12     nothing sideways at 320, 390, 768, 1024, 1280 and at 200 % zoom (720x450)
 *
 * Every test sets its own widths: the file runs once, in the project of every PR (`mobile`).
 */
import type { Locator, Page } from "@playwright/test";
import { loginAs } from "./support/auth";
import { expect, serviceClient, test, uniqueIp } from "./support/fixtures";
import { owned, tapOwned } from "./support/hydration";
import {
  addGiftItem,
  addGiftReceived,
  addLocation,
  addOtherCost,
  addRsvpLink,
  addTask,
  addGuestGroup,
  addGuest,
  budgetCategoryId,
  chooseDate,
  romeDate,
  seedGiftsRich,
  seedWedding,
  setEstimateNumber,
  type SeededWedding,
} from "./support/seed";

test.describe.configure({ timeout: 180_000 });

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "sets its own widths: run once");
});

const NAMES = { a: "Tito", b: "Jolanda" };
const LONG_TASK =
  "Prenotare il quartetto d'archi per la cerimonia e per tutto l'aperitivo in giardino";
const LONG_GIFT = "Servizio di bicchieri in cristallo soffiato a mano per le occasioni importanti";
const LONG_WORD = "Supercalifragilistichespiralidosobombonieraartigianale";

async function seedFull() {
  const w = await seedWedding({
    templateTasks: false,
    names: NAMES,
    scenarios: [{ kind: "fixed", date_from: romeDate(400), label: "Primavera" }],
  });
  const task = (title: string, offset: number | null, extra = {}) =>
    addTask(w, { title, due: offset === null ? null : romeDate(offset), ...extra });
  await task("Scaduto da dieci giorni", -10, { assignee: "A", category: "location" });
  await task("Scaduto da tre giorni", -3, { assignee: "B", category: "catering" });
  await task("Chiamare il fioraio", 5, { assignee: "both" });
  await task(LONG_TASK, 12, { assignee: "both", category: "catering" });
  await task("Scegliere le fedi", 45, { assignee: "A" });
  await task("Ordinare le bomboniere", 75, { assignee: "B" });
  await task("Scegliere il viaggio", 200);
  await task("Scrivere le promesse", null);
  await task("Fissare il budget", -20, { done: true });
  await addLocation(w, "Antico Casale delle Ginestre", {
    comune: "Borgo Finto",
    prices: { adult: 10_000 },
  });
  await addLocation(w, "Villa dei Tigli", { prices: { adult: 12_345 } });
  await setEstimateNumber(w, { source: "manual", adults: 100, children: 0, infants: 0 });
  await seedGiftsRich(w);
  await addGiftItem(w, { name: LONG_GIFT, amountCents: 123_456 });
  await addGiftReceived(w, { giver: LONG_WORD, what: LONG_GIFT, amountCents: 1_234_567 });
  const categoryId = await budgetCategoryId(w, "foto-video");
  await addOtherCost(w, { name: "Drone", categoryId, kind: "one_off", amountCents: 50_000 });
  await addOtherCost(w, {
    name: "Noleggio delle sedie chiavarine e dei tavoli lunghi",
    categoryId,
    kind: "one_off",
    amountCents: 123_456_700,
  });
  return w;
}

/** One task, one option, one gift: nothing may collapse or stretch (A10). */
async function seedNearEmpty() {
  const w = await seedWedding({ templateTasks: false, names: NAMES });
  await addTask(w, { title: "Uno solo", due: romeDate(5) });
  await addLocation(w, "Villa dei Tigli");
  await addGiftItem(w, { name: "Un vaso", amountCents: 5_000 });
  return w;
}

async function login(page: Page, w: SeededWedding) {
  await page.context().clearCookies();
  await loginAs(page, w.wedding.founder, uniqueIp());
}

/** The page is read once it has settled and its fonts are in. */
async function ready(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((done) => setTimeout(done, 200));
  });
}

type Box = { x: number; y: number; width: number; height: number; right: number; bottom: number };

const box = async (locator: Locator): Promise<Box> => {
  await expect(locator).toBeVisible();
  const b = (await locator.boundingBox())!;
  return { ...b, right: b.x + b.width, bottom: b.y + b.height };
};

const same = (a: number, b: number, what: string, within = 1) =>
  expect
    .soft(Math.abs(a - b), `${what}: ${a.toFixed(1)} / ${b.toFixed(1)}`)
    .toBeLessThanOrEqual(within);

/**
 * The two edges of A1: x 236 and 28 px from the window at 1440. Wider than the shell of the app
 * (1456 px, as in the two releases before) the content is centred, so they are those of `main`.
 */
const edges = (page: Page) =>
  page.locator("main").evaluate((main) => {
    const b = main.getBoundingClientRect();
    const style = getComputedStyle(main);
    return {
      left: b.x + parseFloat(style.paddingLeft),
      right: b.right - parseFloat(style.paddingRight),
    };
  });

const visibleH1 = (page: Page) =>
  page.evaluate(
    () =>
      [...document.querySelectorAll("h1")].filter(
        (el) => el.getClientRects().length > 0 && el.getBoundingClientRect().width > 1,
      ).length,
  );

const PAGES = [
  "/percorso",
  "/scelte",
  "/scelte/date",
  "/scelte/location",
  "/regali",
  "/altro",
  "/guida",
  "/budget/costi",
  "/altro/profili",
  "/altro/aspetto",
  "/altro/testi-email/invito",
  "/guida/percorso",
] as const;

test("nothing sideways and one h1, from 320 px to a computer and at 200 % zoom", async ({
  page,
}) => {
  const w = await seedFull();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${page.url()}: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${page.url()}: ${message.text()}`);
  });
  await login(page, w);
  const faults: string[] = [];
  for (const [width, height] of [
    [320, 700],
    [390, 844],
    [720, 450],
    [768, 1024],
    [1024, 768],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const path of PAGES) {
      await ready(page, path);
      const sideways = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      const h1 = await visibleH1(page);
      if (sideways > 0) faults.push(`${path} @${width}: ${sideways}px sideways`);
      if (h1 !== 1) faults.push(`${path} @${width}: ${h1} h1`);
    }
  }
  expect(faults, faults.join("\n")).toEqual([]);
  expect(errors, errors.join("\n")).toEqual([]);
});

test.describe("alignment on a computer (A1-A10, A7b)", () => {
  test.use({ isMobile: false, hasTouch: false, viewport: { width: 1440, height: 900 } });

  for (const width of [1440, 1920]) {
    test(`at ${width} px, with full and near-empty data`, async ({ page }) => {
      const full = await seedFull();
      const empty = await seedNearEmpty();
      await page.setViewportSize({ width, height: 900 });
      const measured: Record<string, number[]> = {};

      for (const [label, w] of [
        ["full", full],
        ["near-empty", empty],
      ] as const) {
        await login(page, w);
        const at = (what: string) => `${label} @${width} ${what}`;
        const widths = (key: string, found: number[]) => {
          const id = `${key}`;
          if (label === "full") measured[id] = found;
          else found.forEach((v, i) => same(v, measured[id]![i]!, at(`A10 ${key} column ${i}`)));
        };

        // ---- Percorso: A1, A2, A3, A4, A5
        await ready(page, "/percorso");
        const index = page.getByTestId("percorso-index");
        const line = page.getByTestId("timeline");
        const panel = page.getByTestId("task-panel");
        await expect(panel).toBeVisible();
        const { left, right } = await edges(page);
        if (width === 1440) {
          same(left, 236, at("A1 left edge of the content"));
          same(right, width - 28, at("A1 right edge of the content"));
        }
        const h1 = await box(page.getByRole("heading", { level: 1 }));
        const [i, l, p] = [await box(index), await box(line), await box(panel)];
        same(h1.x, left, at("A1 Percorso title x"));
        same(i.x, left, at("A1 Percorso index x"));
        same(p.right, right, at("A1 Percorso panel right"));
        same(i.y, p.y, at("A2 Percorso index / panel top"));
        same(l.y, p.y, at("A2 Percorso line / panel top"));
        widths("percorso", [i.width, l.width, p.width]);
        const groups = await line.locator("section").evaluateAll((all) =>
          all.map((section) => {
            const middle = (el: Element | null) => {
              const b = el?.getBoundingClientRect();
              return b && b.height ? b.y + b.height / 2 : null;
            };
            const dot = section.querySelector('[data-slot="group-dot"]')!.getBoundingClientRect();
            const name = section.querySelector("h2 span.flex > span");
            const action = section.querySelector('[data-slot="group-action"]');
            const box = section.querySelector('[data-testid="task-checkbox"]');
            return {
              id: section.getAttribute("data-testid"),
              dot: dot.y + dot.height / 2,
              dotCentre: dot.x + dot.width / 2,
              name: middle(name),
              action: middle(action),
              checkbox: box?.getClientRects().length ? box.getBoundingClientRect().x : null,
            };
          }),
        );
        const boxes = groups.flatMap((g) => (g.checkbox === null ? [] : [g.checkbox]));
        for (const g of groups) {
          same(g.name!, g.dot, at(`A3 ${g.id} name / dot`));
          if (g.action !== null) same(g.action, g.dot, at(`A3 ${g.id} "Apri" / dot`));
          same(g.dotCentre, l.x + 7, at(`A3 ${g.id} line through the dot`));
        }
        for (const x of boxes) same(x, boxes[0]!, at("A3 checkboxes x"));
        const rows = await line.getByTestId("task-row").evaluateAll((all) =>
          all
            .filter((el) => el.getClientRects().length > 0)
            .map((row) => {
              const r = (s: string) => row.querySelector(s)!.getBoundingClientRect();
              const all = row.getBoundingClientRect();
              const check = r('[data-testid="task-checkbox"]');
              const who = r('[data-testid="task-assignee"]');
              const title = r('[data-testid="task-title"]');
              const due = r('[data-testid="task-due"]');
              return {
                check: check.y + check.height / 2 - (all.y + all.height / 2),
                who: who.y + who.height / 2 - (all.y + all.height / 2),
                title: title.x,
                due: due.x,
              };
            }),
        );
        for (const row of rows) {
          same(row.check, 0, at("A4 checkbox centred in its row"));
          same(row.who, 0, at("A4 initials centred in their row"));
          same(row.due, row.title, at("A4 title and second line"));
        }
        const values = await panel
          .locator("dd")
          .evaluateAll((all) => all.map((el) => el.getBoundingClientRect().x));
        for (const x of values) same(x, values[0]!, at("A5 values x"));
        const remove = await box(panel.getByTestId("task-delete").locator("svg"));
        const edit = await box(panel.getByTestId("task-edit"));
        const due = await box(panel.getByTestId("task-panel-due"));
        same(edit.x, due.x, at("A7 Modifica on the edge of the text"));
        expect.soft(remove.x, at("Elimina drawn")).toBeGreaterThan(edit.right);

        // ---- Data e location: A1, A2, A10
        await ready(page, "/scelte/location");
        const list = page.getByTestId("decision-list");
        const detail = page.getByTestId("decision-location");
        const history = page.getByTestId("history");
        await expect(history).toBeVisible();
        // on a computer the detail has no box of its own: its parts sit in the grid of the frame
        const dd = await detail.evaluate((el) => {
          const parts = [...(getComputedStyle(el).display === "contents" ? el.children : [el])]
            .filter((part) => part !== el.querySelector('[data-testid="history"]'))
            .map((part) => part.getBoundingClientRect())
            .filter((r) => r.width > 1 && r.height > 1);
          const x = Math.min(...parts.map((r) => r.x));
          const right = Math.max(...parts.map((r) => r.right));
          return { x, right, width: right - x, y: Math.min(...parts.map((r) => r.y)) };
        });
        const [dl, dh] = [await box(list), await box(history)];
        const title = await box(page.getByRole("heading", { level: 1 }));
        same(title.x, left, at("A1 Data e location title x"));
        same(dl.x, left, at("A1 choices x"));
        same(dl.y, dd.y, at("A2 choices / options top"));
        if (width >= 1680) {
          same(dh.y, dd.y, at("A2 history / options top"));
          same(dh.right, right, at("A1 history right"));
        } else {
          same(dd.right, right, at("A1 options right"));
        }
        widths("scelte", [dl.width, dd.width, dh.width]);

        // ---- Regali: A1, A2, A7b, A8
        await ready(page, "/regali");
        const summary = page.getByTestId("gifts-summary");
        const lista = page.locator('section[aria-labelledby="items-title"]');
        const got = page.locator('section[aria-labelledby="received-title"]');
        const [s, a, b] = [await box(summary), await box(lista), await box(got)];
        same(s.x, left, at("A1 Regali numbers x"));
        same(b.right, right, at("A1 Regali right"));
        same(a.y, s.y, at("A2 Regali list / numbers top"));
        same(b.y, s.y, at("A2 Regali received / numbers top"));
        widths("regali", [s.width, a.width, b.width]);
        const tiles = await summary.locator("> div").evaluateAll((all) =>
          all.map((el) => {
            const r = el.getBoundingClientRect();
            return { x: r.x, width: r.width };
          }),
        );
        expect(tiles).toHaveLength(3);
        for (const tile of tiles) {
          same(tile.x, tiles[0]!.x, at("A7b three numbers x"));
          same(tile.width, tiles[0]!.width, at("A7b three numbers width"));
        }
        // name and amount of a row on one baseline, the amounts on one right edge
        const items = await lista.getByTestId("item-row").evaluateAll((all) =>
          all.map((row) => {
            const baseline = (el: Element) => {
              const probe = document.createElement("span");
              probe.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
              el.prepend(probe);
              const y = probe.getBoundingClientRect().top;
              probe.remove();
              return y;
            };
            const name = row.querySelector("h3")!;
            const amount = name.nextElementSibling!;
            const more = row.querySelector('button[aria-label^="Altre azioni"]');
            const range = document.createRange();
            range.selectNodeContents(amount);
            const icon = more?.querySelector("svg")?.getBoundingClientRect();
            return {
              name: baseline(name),
              amount: baseline(amount),
              right: amount.getBoundingClientRect().right,
              lines: new Set([...range.getClientRects()].map((r) => Math.round(r.y))).size,
              numeric: getComputedStyle(amount).fontVariantNumeric,
              icon: icon ? icon.right : null,
              name_: name.textContent,
            };
          }),
        );
        for (const item of items) {
          same(item.amount, item.name, at(`A7b baseline of "${item.name_?.slice(0, 20)}"`));
          same(item.right, items[0]!.right, at("A8 amounts right edge"));
          expect.soft(item.lines, at("A8 amount on one line")).toBe(1);
          if (item.icon !== null)
            same(item.icon, item.right, at("A7b the dots end on the edge"), 2);
        }

        // ---- Costi: A8
        await ready(page, "/budget/costi");
        const amounts = await page.locator('li[data-testid^="cost-"]').evaluateAll((all) =>
          all.flatMap((row) => {
            const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              if (!/^€\s?[\d.]+(,\d\d)?$/.test(node.textContent!.trim())) continue;
              const range = document.createRange();
              range.selectNodeContents(node);
              const rects = [...range.getClientRects()];
              return [{ right: rects.at(-1)!.right, lines: rects.length }];
            }
            return [];
          }),
        );
        for (const amount of amounts) {
          same(amount.right, amounts[0]!.right, at("A8 Costi amounts right edge"));
          expect.soft(amount.lines, at("A8 Costi amount on one line")).toBe(1);
        }

        // ---- Opzioni: A6
        await ready(page, "/altro");
        const optionRows = await page.locator('[data-slot="option-row"]').evaluateAll((all) =>
          all
            .filter((el) => el.getClientRects().length > 0)
            .map((row) => {
              const [icon, text] = [...row.children].map((c) => c.getBoundingClientRect());
              const arrow = row.lastElementChild!.getBoundingClientRect();
              const r = row.getBoundingClientRect();
              return {
                icon: icon!.width,
                iconX: icon!.x - r.x,
                text: text!.x - r.x,
                arrow: r.right - arrow.right,
              };
            }),
        );
        for (const row of optionRows) {
          same(row.icon, 40, at("A6 icon 40"));
          same(row.iconX, optionRows[0]!.iconX, at("A6 icon column"));
          same(row.text, optionRows[0]!.text, at("A6 text column"));
          same(row.arrow, optionRows[0]!.arrow, at("A6 arrow column"));
        }
        const columns = await page
          .locator(
            'main h2:visible:has-text("Voi"), main h2:visible:has-text("Matrimonio"), main h2:visible:has-text("Email")',
          )
          .evaluateAll((all) =>
            all.map((h) => {
              const r = h.parentElement!.getBoundingClientRect();
              return { x: r.x, y: r.y, width: r.width, right: r.right };
            }),
          );
        expect(columns, at("three columns of Opzioni")).toHaveLength(3);
        for (const c of columns) {
          same(c.width, columns[0]!.width, at("A6 columns as wide"));
          same(c.y, columns[0]!.y, at("A2 Opzioni columns top"));
        }
        same(columns[0]!.x, left, at("A1 Opzioni x"));
        same(columns[2]!.right, right, at("A1 Opzioni right"));
        widths(
          "altro",
          columns.map((c) => c.width),
        );
      }
    });
  }

  test("A9: the index and the title do not move from page to page (Opzioni, Guida)", async ({
    page,
  }) => {
    const w = await seedFull();
    await login(page, w);
    for (const width of [1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [name, paths] of [
        [
          "Opzioni",
          [
            "profili",
            "account",
            "invito",
            "impostazioni",
            "aspetto",
            "promemoria",
            "testi-email",
            "servizio-email",
            "info",
          ].map((p) => `/altro/${p}`),
        ],
        [
          "Pagine della Guida",
          ["/guida", "/guida/percorso", "/guida/scelte", "/guida/lista-nozze"],
        ],
      ] as const) {
        let first: { index: Box; title: Box } | null = null;
        for (const path of paths) {
          await ready(page, path);
          const index = await box(page.getByRole("navigation", { name, exact: true }));
          const title = await box(page.getByRole("heading", { level: 1 }));
          first ??= { index, title };
          same(index.x, first.index.x, `@${width} ${path} index x`, 0);
          same(index.y, first.index.y, `@${width} ${path} index y`, 0);
          same(index.width, first.index.width, `@${width} ${path} index width`, 0);
          same(title.x, first.title.x, `@${width} ${path} title x`, 0);
          same(title.y, first.title.y, `@${width} ${path} title y`, 0);
          expect(await visibleH1(page), `${path} @${width}: one h1`).toBe(1);
        }
      }
    }
  });
});

test.describe("the Percorso column (AC2, AC5)", () => {
  test.use({ isMobile: false, hasTouch: false, viewport: { width: 1280, height: 800 } });

  const titleOf = (page: Page) => page.locator("#task-panel-title");
  const rowButton = (page: Page, name: string) =>
    page.getByTestId("task-row").getByRole("button", { name, exact: true });

  test("select, Fatto then Riapri on the same task, a filter releases it", async ({ page }) => {
    const w = await seedFull();
    await login(page, w);
    await page.goto("/percorso");
    // never blank: the first one drawn
    await expect(titleOf(page)).toHaveText("Scaduto da dieci giorni");
    const flowers = rowButton(page, "Chiamare il fioraio");
    await tapOwned(flowers);
    await expect(titleOf(page)).toHaveText("Chiamare il fioraio");
    await expect(flowers).toHaveAttribute("aria-current", "true");
    await expect(flowers).toBeFocused();
    await expect(page.getByRole("region", { name: "Chiamare il fioraio" })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const done = page.getByTestId("task-done");
    await done.focus();
    await page.keyboard.press("Enter");
    await expect(done).toHaveText(/Riapri/);
    await expect(titleOf(page)).toHaveText("Chiamare il fioraio");
    await expect(done).toBeFocused();
    await done.click();
    await expect(done).toHaveText(/Fatto/);

    // keyboard: the row, "Vai al compito", the title
    await flowers.press("Enter");
    const skip = page.getByRole("button", { name: "Vai al compito" });
    await page.keyboard.press("Tab");
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(titleOf(page)).toBeFocused();
    await page.keyboard.press("Shift+Tab"); // "Torna alla lista", above the title
    await expect(page.getByRole("button", { name: "Torna alla lista" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(flowers).toBeFocused();

    // a filter of the user that hides it: the first of those shown
    await done.click();
    await expect(done).toHaveText(/Riapri/);
    await page.getByTestId("filters-button").click();
    await page.getByTestId("filters-panel").getByText("Da fare", { exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(titleOf(page)).toHaveText("Scaduto da dieci giorni");
  });

  test("?compito=: the column on a computer, the sheet on a phone, the address cleaned", async ({
    page,
  }) => {
    const w = await seedFull();
    const id = await addTask(w, { title: "Ritirare i documenti", due: null });
    await login(page, w);
    await page.goto("/percorso");
    const before = await page.evaluate(() => history.length);
    await page.goto(`/percorso?compito=${id}`);
    await expect(titleOf(page)).toHaveText("Ritirare i documenti");
    await expect(page).toHaveURL(/\/percorso$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(rowButton(page, "Ritirare i documenti")).toBeInViewport();
    expect(await page.evaluate(() => history.length)).toBe(before + 1);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/percorso?compito=${id}`);
    await expect(page.getByRole("dialog")).toContainText("Ritirare i documenti");
    await expect(page.getByTestId("task-panel")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(/\/percorso$/);
  });
});

test("Data e location on a computer: the switch keeps the column and the focus (AC6)", async ({
  page,
}) => {
  const w = await seedFull();
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page, w);
  await page.goto("/scelte");
  const list = page.getByTestId("decision-list");
  const location = page.getByTestId("decision-link-location");
  const date = page.getByTestId("decision-link-date");
  await expect(location).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("decision-location")).toBeVisible();
  await owned(date);
  await list.evaluate((el) => Object.assign(el, { __same: true }));
  const before = await box(list);
  for (const [link, key] of [
    [date, "date"],
    [location, "location"],
    [date, "date"],
  ] as const) {
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId(`decision-${key}`)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/scelte/${key}$`));
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(link).toBeFocused();
    expect(await list.evaluate((el) => (el as { __same?: boolean }).__same), "same column").toBe(
      true,
    );
    const now = await box(list);
    same(now.x, before.x, "column x");
    same(now.y, before.y, "column y");
    expect(await visibleH1(page)).toBe(1);
  }
});

/**
 * REV-1: the requests die while `navigator.onLine` stays true (weak signal). Nothing typed is lost,
 * the page is not loaded again, and it is read again once the app answers.
 */
test("no answer with onLine true: the typed text stays, no document load, read again after", async ({
  page,
}) => {
  const w = await seedWedding({ names: NAMES });
  await addLocation(w, "Tenuta di Castelvecchio");
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, w);

  for (const form of ["note", "cost"] as const) {
    await ready(page, form === "note" ? "/scelte/location" : "/budget/costi");
    let field: Locator;
    if (form === "note") {
      field = page.getByLabel("Aggiungi nota").filter({ visible: true });
      await owned(field);
      await field.fill("Richiamare la tenuta lunedì");
    } else {
      await tapOwned(page.getByRole("button", { name: "Aggiungi un costo" }));
      const sheet = page.getByRole("dialog");
      field = sheet.getByLabel("Nome");
      await field.fill("Fotografo di prova");
      await sheet.getByLabel("Categoria").selectOption({ index: 1 });
      await sheet.getByRole("radio", { name: /Una volta sola/ }).click();
      await sheet.getByLabel("Importo").fill("1500");
    }
    const typed = await field.inputValue();
    await page.evaluate(() => Object.assign(window, { __same: true }));
    let documents = 0;
    page.on("request", (r) => {
      if (r.isNavigationRequest()) documents++;
    });
    await page.route("**/*", (route) => route.abort("internetdisconnected"));
    expect(await page.evaluate(() => navigator.onLine)).toBe(true);
    const what =
      form === "note" ? "la nota sulla location" : "la voce di costo «Fotografo di prova»";
    await (
      form === "note"
        ? page.getByRole("button", { name: "Aggiungi nota" }).filter({ visible: true })
        : page.getByRole("dialog").getByRole("button", { name: "Salva", exact: true })
    ).click();
    await expect(
      page.getByText(`Non so se ${what} è stata salvata. Controlla.`).first(),
    ).toBeVisible();
    await page.waitForTimeout(8_000);
    expect(documents).toBe(0);
    await expect(field).toHaveValue(typed);

    const name = form === "note" ? "Villa dei Tigli" : "Cascina del Gelso";
    await addLocation(w, name);
    const reread = page.waitForRequest((r) => r.headers()["rsc"] === "1", { timeout: 80_000 });
    await page.unroute("**/*");
    await reread;
    if (form === "note") await expect(page.getByRole("heading", { name })).toBeVisible();
    await expect(field).toHaveValue(typed);
    expect(documents).toBe(0);
    expect(await page.evaluate(() => (window as { __same?: boolean }).__same)).toBe(true);
    page.removeAllListeners("request");
  }
});

test("the guests' answer is centred in its button, chosen or not, and moves nothing", async ({
  page,
}) => {
  const w = await seedWedding({
    templateTasks: false,
    names: NAMES,
    scenarios: [{ kind: "fixed", date_from: romeDate(200) }],
  });
  await chooseDate(w);
  const groupId = await addGuestGroup(w, "Famiglia Prova");
  await addGuest(w, { firstName: "Anna", lastName: "Prova", groupId });
  const link = await addRsvpLink(w, { groupId }, { shared: true });
  const row = await serviceClient().from("rsvp_links").select("id").eq("wedding_id", w.weddingId);
  expect(row.data).toHaveLength(1);
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(link.path);
    const labels = page.locator("label:has(input[name^='status:'])");
    await expect(labels).toHaveCount(2);
    await owned(labels.first().locator("input"));
    const measure = () =>
      labels.evaluateAll((all) =>
        all.map((label) => {
          const b = label.getBoundingClientRect();
          const text = label.querySelector("span")!.getBoundingClientRect();
          const icon = label.querySelector("svg")!.getBoundingClientRect();
          return {
            off: text.x + text.width / 2 - (b.x + b.width / 2),
            textX: text.x,
            gap: text.x - icon.right,
            y: b.y,
            height: b.height,
          };
        }),
      );
    const before = await measure();
    await labels.first().click();
    const after = await measure();
    for (const [i, one] of after.entries()) {
      same(one.off, 0, `@${width} label ${i} centred`);
      same(before[i]!.off, 0, `@${width} label ${i} centred before the choice`);
      same(one.textX, before[i]!.textX, `@${width} label ${i} does not move`);
      same(one.y, before[i]!.y, `@${width} label ${i} same place`);
      same(one.height, before[i]!.height, `@${width} label ${i} same height`);
      expect
        .soft(one.gap, `@${width} label ${i}: the check is outside the words`)
        .toBeGreaterThanOrEqual(0);
    }
  }
});
