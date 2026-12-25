/**
 * QA T4 (FEAT-2026-038, project `desktop`): "Proponi i posti" on a computer, and its alignment from
 * 320 to 1680 px, light and dark, with few and many tables. Invented data only.
 *
 * AC map
 *  - AC1  from the Sala
 *  - AC5  the preview table by table: boxes, names and right-hand texts on one vertical
 *  - AC7  the partner seats someone while the preview is open: nothing saved, a new proposal
 */
import type { Page } from "@playwright/test";
import { animationsDone, axeFindings, describeFindings } from "./support/axe";
import { loginAs } from "./support/auth";
import { expect, serviceClient, test, uniqueIp } from "./support/fixtures";
import { tapOwned } from "./support/hydration";
import {
  addGuest,
  addGuestGroup,
  addGuestTable,
  addPlacedTable,
  seedWedding,
  type SeededWedding,
} from "./support/seed";

test.describe.configure({ timeout: 180_000 });

const dialog = (page: Page) => page.getByRole("dialog", { name: "Proposta per i tavoli" });
const propose = (page: Page) => page.getByRole("button", { name: "Proponi i posti" });
const seed = () => seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
const seats = async (w: SeededWedding) =>
  Object.fromEntries(
    (
      (
        await serviceClient()
          .from("guests")
          .select("first_name,table_id")
          .eq("wedding_id", w.weddingId)
          .is("spouse", null)
      ).data ?? []
    ).map((g) => [g.first_name, g.table_id]),
  );

test("AC1, AC7: from the Sala, the partner seats someone while the preview is open: nothing saved, a new proposal, who was off stays off", async ({
  page,
}) => {
  const w = await seed();
  await addPlacedTable(w, "Tavolo 1", { x: 0, y: 0 });
  const due = await addPlacedTable(w, "Tavolo 2", { x: 10, y: 0 });
  const ids = new Map<string, string>();
  for (const first of ["Anna", "Bruno", "Carla"])
    ids.set(first, await addGuest(w, { firstName: first, lastName: "Prova" }));

  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/invitati?vista=sala");
  await expect(page.getByTestId("room-view")).toBeVisible();
  await tapOwned(propose(page));
  const sheet = dialog(page);
  const accept = sheet.getByRole("button", { name: /^Fai sedere/ });
  await expect(accept).toHaveText("Fai sedere 3 persone");
  const boxOf = (name: string) => sheet.getByRole("checkbox", { name: new RegExp(`^${name} `) });
  await boxOf("Carla Prova").click();
  await expect(accept).toHaveText("Fai sedere 2 persone");

  // the partner, meanwhile
  const moved = await w.partnerB!.client
    .from("guests")
    .update({ table_id: due })
    .eq("id", ids.get("Anna")!);
  expect(moved.error).toBeNull();

  await accept.click();
  const notice = sheet.getByRole("status").filter({ hasText: "Nel frattempo qualcosa è cambiato" });
  await expect(notice).toContainText("non ho salvato niente e ho rifatto la proposta");
  await expect(notice).toBeFocused();
  expect(await seats(w)).toEqual({ Anna: due, Bruno: null, Carla: null });
  await expect(boxOf("Anna Prova")).toHaveCount(0);
  await expect(sheet.getByText("Già qui: Anna Prova")).toBeVisible();
  await expect(boxOf("Carla Prova")).not.toBeChecked();
  await expect(accept).toHaveText("Fai sedere 1 persona");

  await accept.click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText("1 persona a tavola.")).toBeVisible();
  const end = await seats(w);
  expect(end["Bruno"]).not.toBeNull();
  expect(end["Carla"]).toBeNull();
});

/** Everything that must line up in the open preview and in the toolbar; returns what does not. */
function misaligned(page: Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    const rect = (e: Element) => e.getBoundingClientRect();
    const textRect = (e: Element) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      return range.getBoundingClientRect();
    };
    const mid = (r: DOMRect) => r.top + r.height / 2;
    const same = (what: string, a: number, b: number) => {
      if (Math.abs(a - b) > 1) out.push(`${what}: ${a.toFixed(1)} vs ${b.toFixed(1)}`);
    };
    const body = document.querySelector('[data-testid="proposal-body"]')!;
    const panel = body.closest('[data-slot="sheet-content"]')!;
    const wide = window.innerWidth >= 1024;
    for (const [name, e] of [
      ["page", document.documentElement],
      ["sheet", panel],
      ["body", body],
    ] as const) {
      if (e.scrollWidth > e.clientWidth) out.push(`${name} scrolls sideways`);
    }

    const cards = [...body.querySelectorAll('[data-testid="proposal-table"]')];
    cards.forEach((card, i) => {
      const at = `card ${i}`;
      const boxes = [...card.querySelectorAll('[role="checkbox"]')];
      const head = card.firstElementChild!;
      const title = head.querySelector("h3 span")!;
      const count = head.lastElementChild!;
      const names = [title];
      const rights = [count];
      same(`${at} head name/count centre`, mid(textRect(title)), mid(textRect(count)));
      same(`${at} head box/name centre`, mid(rect(boxes[0]!)), mid(rect(title)));
      for (const row of card.querySelectorAll("li > label")) {
        const [box, name, tags] = [...row.children] as [Element, Element, Element];
        names.push(name);
        rights.push(tags);
        same(`${at} row box/name centre`, mid(rect(box)), mid(rect(name)));
        if (tags.textContent) same(`${at} row box/tags centre`, mid(rect(box)), mid(rect(tags)));
      }
      for (const box of boxes) same(`${at} boxes on one vertical`, rect(box).left, rect(boxes[0]!).left);
      for (const n of names) same(`${at} names on one vertical`, rect(n).left, rect(title).left);
      for (const r of rights) same(`${at} right texts`, rect(r).right, rect(count).right);
      const bar = card.children[1]!;
      same(`${at} bar left/box`, rect(bar).left, rect(boxes[0]!).left);
      same(`${at} bar right/count`, rect(bar).right, rect(count).right);
      for (const label of card.querySelectorAll(":scope > div > p.font-semibold"))
        same(`${at} group label left`, rect(label).left, rect(boxes[0]!).left);
      for (const note of card.querySelectorAll("p:has(svg)")) {
        const icon = rect(note.querySelector("svg")!);
        const line = textRect(note.lastElementChild!);
        const first = [...note.lastElementChild!.getClientRects()][0]!;
        same(`${at} note icon/box centre x`, icon.left + icon.width / 2, rect(boxes[0]!).left + 12);
        same(`${at} note icon/first line`, mid(icon), first.top + 10);
        same(`${at} note text/names`, line.left, rect(title).left);
      }
    });
    // two columns on a computer: the two cards of a row start together, the columns are straight; the
    // height is each card's own (review 1: nothing is stretched)
    const columns = wide ? 2 : 1;
    cards.forEach((card, i) => {
      same(`card ${i} width`, rect(card).width, rect(cards[0]!).width);
      same(`card ${i} column left`, rect(card).left, rect(cards[i % columns]!).left);
      same(`card ${i} row top`, rect(card).top, rect(cards[i - (i % columns)]!).top);
    });

    // the column on the right (computer) or below (phone)
    const sections = [...body.querySelectorAll("section")];
    const aside = sections.filter((s) => !cards.includes(s));
    for (const s of aside) same("aside width", rect(s).width, rect(aside[0]!).width);
    if (aside.length > 0 && cards.length > 0) {
      if (wide) {
        same("aside top/first card", rect(aside[0]!).top, rect(cards[0]!).top);
        same("aside is 280 px", rect(aside[0]!).width, 280);
      } else {
        same("aside left/card", rect(aside[0]!).left, rect(cards[0]!).left);
        same("aside width/card", rect(aside[0]!).width, rect(cards[0]!).width);
      }
    }

    // header, body and footer share their margins
    const all = sections.map(rect);
    const left = Math.min(...all.map((r) => r.left));
    const right = Math.max(...all.map((r) => r.right));
    const title = panel.querySelector('[data-slot="sheet-header"] h2')!;
    same("title left/content", rect(title).left, left);
    const footer = panel.lastElementChild!.previousElementSibling!;
    const count = footer.querySelector("[aria-live]")!;
    same("count left/content", rect(count).left, left);
    const buttons = [...footer.querySelectorAll("button")];
    for (const b of buttons) {
      const r = rect(b);
      same("footer buttons top", r.top, rect(buttons[0]!).top);
      same("footer buttons height", r.height, rect(buttons[0]!).height);
      if (b.scrollWidth > b.clientWidth) out.push(`footer button cut: ${b.textContent}`);
      if (textRect(b).height > 30) out.push(`footer button on two lines: ${b.textContent}`);
      if (r.bottom > window.innerHeight + 0.5) out.push(`footer button below: ${b.textContent}`);
    }
    // the footer buttons reach the right margin; on a phone the first one starts at the left one too
    // (the content box of the body: one card alone takes one of the two columns)
    const inner = rect(body).right - parseFloat(getComputedStyle(body).paddingRight);
    same("footer right/margin", rect(buttons.at(-1)!).right, inner);
    if (aside.length > 0) same("content right/margin", right, inner);
    if (!wide) same("footer left/content", rect(buttons[0]!).left, left);
    else same("count/buttons centre", mid(textRect(count)), mid(rect(buttons[0]!)));
    return out;
  });
}

/** The toolbar with "Crea tavolo" and "Proponi i posti": icon beside the word, rows that line up. */
function toolbarMisaligned(page: Page) {
  return propose(page).evaluate((proposeButton) => {
    const out: string[] = [];
    const bar = proposeButton.parentElement!;
    const buttons = [...bar.children].filter((e) => e.tagName === "BUTTON");
    const rect = (e: Element) => e.getBoundingClientRect();
    for (const b of buttons) {
      const r = rect(b);
      if (Math.abs(r.height - rect(proposeButton).height) > 1) out.push(`height: ${b.textContent}`);
      const icon = b.querySelector("svg");
      const range = document.createRange();
      range.selectNodeContents([...b.childNodes].find((n) => n.nodeType === Node.TEXT_NODE)!);
      const lines = range.getClientRects();
      const text = range.getBoundingClientRect();
      if (lines.length > 1) out.push(`two lines: ${b.textContent}`);
      if (icon) {
        const i = rect(icon);
        const off = i.top + i.height / 2 - (text.top + text.height / 2);
        if (Math.abs(off) > 1) out.push(`icon off by ${off.toFixed(1)}: ${b.textContent}`);
        if (i.right > text.left) out.push(`icon not beside the word: ${b.textContent}`);
      }
      const sameRow = buttons.filter((o) => Math.abs(rect(o).top - r.top) <= 1);
      if (sameRow[0] === b && Math.abs(r.left - rect(buttons[0]!).left) > 1)
        out.push(`row does not start at the left: ${b.textContent}`);
    }
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth)
      out.push("page scrolls sideways");
    return out;
  });
}

const SIZES = [
  [320, 640],
  [390, 844],
  [1024, 700],
  [1280, 800],
  [1440, 900],
  [1680, 950],
] as const;

async function measureEverywhere(page: Page, label: string) {
  const problems: string[] = [];
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      for (const view of ["", "?vista=sala"]) {
        await page.goto(`/invitati${view}`);
        if (!view) await page.getByRole("tab", { name: "Tavoli" }).click();
        await expect(propose(page)).toBeVisible();
        await animationsDone(page);
        const where = `${label} ${scheme} ${width} ${view ? "Sala" : "Elenco"}`;
        problems.push(...(await toolbarMisaligned(page)).map((p) => `${where} toolbar: ${p}`));
      }
      await tapOwned(propose(page));
      await expect(dialog(page).getByTestId("proposal-table").first()).toBeVisible();
      await animationsDone(page);
      const where = `${label} ${scheme} ${width}`;
      problems.push(...(await misaligned(page)).map((p) => `${where}: ${p}`));
      if (width === 320 || width === 1280) {
        const found = await axeFindings(page, { include: '[data-slot="sheet-content"]' });
        expect(found, `${where}\n${describeFindings(found)}`).toEqual([]);
      }
      await page.keyboard.press("Escape");
      await expect(dialog(page)).toHaveCount(0);
    }
  }
  return [...new Set(problems)];
}

test("alignment, few: one table and one person, then a second one left out", async ({ page }) => {
  const w = await seed();
  await addGuestTable(w, "Tavolo 1", { capacity: 2 });
  await addGuest(w, { firstName: "Anna", lastName: "Prova" });
  await loginAs(page, w.wedding.founder, uniqueIp());
  expect(await measureEverywhere(page, "few")).toEqual([]);
});

test("alignment, many: 20 tables, about 150 people, a divided group, notes, who stays out, tables not used", async ({
  page,
}) => {
  const w = await seed();
  const full = await addGuestTable(w, "Tavolo 01", { capacity: 1 });
  await addGuestTable(w, "Tavolo senza numero di posti", { capacity: null });
  const crowded = await addGuestTable(w, "Tavolo 02", { capacity: 12 });
  for (let i = 3; i <= 20; i += 1)
    await addGuestTable(w, `Tavolo ${String(i).padStart(2, "0")}`, { capacity: 8 });
  const neri = await addGuestGroup(w, "Famiglia Neri");
  await addGuest(w, { firstName: "Marta", lastName: "Neri", groupId: neri, tableId: full });
  for (const first of ["Piero", "Paola"])
    await addGuest(w, { firstName: first, lastName: "Neri", groupId: neri });
  // more than six already there: "e altri 3"
  for (let i = 1; i <= 9; i += 1)
    await addGuest(w, { firstName: `Seduto${i}`, lastName: "Prova", tableId: crowded });
  const sea = await addGuestGroup(w, "Amici del mare e della montagna di lunghissima data");
  const people: Record<string, unknown>[] = [];
  const person = (first: string, last: string, extra: Record<string, unknown> = {}) =>
    people.push({
      wedding_id: w.weddingId,
      first_name: first,
      last_name: last,
      category: "adult",
      group_id: null,
      ...extra,
    });
  for (let i = 1; i <= 13; i += 1) person(`Mare${i}`, "Costa", { group_id: sea });
  person(
    "Massimiliano Ferdinando Alessandro",
    "Buonaccorsi-Sanguinetti della Roveremontefeltro",
    { group_id: sea, category: "child" },
  );
  for (let i = 1; i <= 140; i += 1) person(`Ospite${i}`, "Prova");
  person("Luca", "Solo", { category: "infant" });
  const inserted = await w.wedding.founderClient.from("guests").insert(people as never);
  expect(inserted.error).toBeNull();

  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await page.getByRole("tab", { name: "Tavoli" }).click();
  await tapOwned(propose(page));
  const sheet = dialog(page);
  // the case really holds what it is meant to measure
  await expect(sheet.getByText(/è diviso fra/).first()).toBeVisible();
  await expect(sheet.getByText(/dello stesso gruppo, è già al/).first()).toBeVisible();
  await expect(sheet.getByText(/e altri 3/)).toBeVisible();
  await expect(sheet.getByRole("heading", { name: /^Restano? fuori/ })).toBeVisible();
  await expect(sheet.getByRole("heading", { name: "Tavoli non usati" })).toBeVisible();
  expect(await measureEverywhere(page, "many")).toEqual([]);
});
