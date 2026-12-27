/**
 * Seeds and measures of the programme specs (FEAT-2026-037). Invented data only: Jolanda and Tito are the couple,
 * Anna, Marta, Paolo and Sofia the guests, Fiesole the town.
 */
import type { Locator, Page } from "@playwright/test";
import { expect } from "./fixtures";
import {
  addGuest,
  addGuestGroup,
  addRsvpLink,
  chooseDate,
  chooseLocation,
  romeDate,
  seedWedding,
  type SeededLink,
  type SeededWedding,
} from "./seed";

export const TITLE_80 =
  "Accoglienza degli invitati nel giardino all'italiana con le fontane e i limoni ok".slice(0, 80);
export const PLACE_120 =
  "Tenuta di Castelvecchio, terrazza degli ulivi dietro la limonaia grande, via del Poggio alle Ginestre 12, Fiesole (FI)"
    .padEnd(120, ".")
    .slice(0, 120);
export const NOTE_300 =
  "Portate scarpe comode: il prato è morbido e la sera rinfresca.\n" +
  "Precipitevolissimevolmenteprecipitevolissimevolmenteprecipitevolissimevolmente. "
    .repeat(3)
    .slice(0, 236);

export type Audience = "all" | "wedding" | "party";
export type Moment = {
  starts: string;
  title: string;
  audience?: Audience;
  place?: string | null;
  note?: string | null;
};

/** One wedding with a mixed link (Anna: everything, Marta: party only) and one link of each kind (Paolo, Sofia). */
export async function seedDay(options: { date?: boolean; templateTasks?: boolean } = {}) {
  const w = await seedWedding({
    templateTasks: options.templateTasks === true,
    names: { a: "Jolanda", b: "Tito" },
    scenarios:
      options.date === false ? [] : [{ kind: "fixed", date_from: romeDate(200), label: "Prova" }],
  });
  if (options.date !== false) await chooseDate(w);
  await chooseLocation(w, "Tenuta di Castelvecchio", "Fiesole");
  const groupId = await addGuestGroup(w, "Famiglia Esempio");
  const person = (firstName: string, group: string | null = null) =>
    addGuest(w, {
      firstName,
      lastName: "Esempio",
      groupId: group,
      email: `${firstName.toLowerCase()}@example.test`,
    });
  const anna = await person("Anna", groupId);
  const marta = await person("Marta", groupId);
  const paolo = await person("Paolo");
  const sofia = await person("Sofia");
  const marked = await w.wedding.founderClient
    .from("guests")
    .update({ party_only: true })
    .in("id", [marta, sofia]);
  if (marked.error) throw new Error(`seed: party only: ${marked.error.message}`);
  const mixed = await addRsvpLink(w, { groupId });
  const full = await addRsvpLink(w, { guestId: paolo });
  const evening = await addRsvpLink(w, { guestId: sofia });
  return { w, ids: { anna, marta, paolo, sofia }, links: { mixed, full, evening } };
}
export type Day = Awaited<ReturnType<typeof seedDay>>;
export type { SeededLink };

export async function addMoments(w: SeededWedding, moments: readonly Moment[]): Promise<void> {
  // one by one: the order of writing breaks a tie (BR7)
  for (const m of moments) {
    const added = await w.wedding.founderClient.from("programme_moments").insert({
      wedding_id: w.weddingId,
      starts_at: m.starts,
      title: m.title,
      audience: m.audience ?? "wedding",
      place: m.place ?? null,
      note: m.note ?? null,
    });
    if (added.error) throw new Error(`seed: moment: ${added.error.message}`);
  }
}

export async function showProgramme(w: SeededWedding, visible = true): Promise<void> {
  const set = await w.wedding.founderClient.rpc("programme_set_visible", { p_visible: visible });
  if (set.error) throw new Error(`seed: show programme: ${set.error.message}`);
}

/** `n` moments from 10.00, a quarter apart, the long texts on some, the last ones after midnight. */
export function manyMoments(n: number): Moment[] {
  return Array.from({ length: n }, (_, i) => {
    const minutes = i < n - 2 ? 10 * 60 + i * 20 : (i - (n - 2)) * 30 + 30;
    const starts = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    return {
      starts,
      title: i === 1 ? TITLE_80 : `Momento ${i + 1}`,
      audience: (["all", "wedding", "party"] as const)[i % 3]!,
      place: i === 1 ? PLACE_120 : i % 4 === 0 ? "Limonaia" : null,
      note: i === 1 ? NOTE_300 : i % 5 === 0 ? "Due righe di nota.\nLa seconda." : null,
    };
  });
}

/** A guest answers yes on the open form. */
export async function sayYes(page: Page, ids: readonly string[]): Promise<void> {
  await expect(page.getByText("Solo se vieni")).toHaveCount(0);
  for (const id of ids)
    await page.getByTestId(`rsvp-person-${id}`).getByText("Sì, ci sono").click();
  await page.getByRole("button", { name: /^Invia (le risposte|la risposta)$/ }).click();
  await expect(
    page.getByRole("heading", { name: "Grazie! Abbiamo ricevuto le risposte" }),
  ).toBeVisible();
}

export const programme = (page: Page) => page.getByTestId("programme").filter({ visible: true });

/** The titles the guest reads, in order. */
export const titlesOf = (section: Locator) =>
  section.getByRole("heading", { level: 3 }).allTextContents();

/**
 * The timeline as drawn: for each moment the baselines of hour and title, how far the dot's centre is from the
 * centre of the title's first line, and whether the line goes unbroken from the first dot to the last.
 */
export async function measureTimeline(section: Locator) {
  return section.evaluate((root) => {
    const baseline = (el: Element) => {
      const probe = document.createElement("span");
      probe.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
      el.prepend(probe);
      const y = probe.getBoundingClientRect().bottom;
      probe.remove();
      return y;
    };
    const rows = [...root.querySelectorAll("ol > li")].map((li) => {
      const time = li.querySelector("time")!;
      const title = li.querySelector("h3")!;
      const dot = li.querySelector("span.rounded-full")!.getBoundingClientRect();
      const t = title.getBoundingClientRect();
      const details = [...title.parentElement!.querySelectorAll(":scope > p")].map(
        (p) => p.getBoundingClientRect().left - t.left,
      );
      return {
        baseline: baseline(time) - baseline(title),
        dot:
          dot.top + dot.height / 2 - (t.top + parseFloat(getComputedStyle(title).lineHeight) / 2),
        dotY: dot.top + dot.height / 2,
        dotX: dot.left + dot.width / 2,
        timeRight: time.getBoundingClientRect().right,
        titleX: t.left,
        details,
      };
    });
    const lines = [...root.querySelectorAll('[data-testid="programme-line"]')]
      .map((el) => el.getBoundingClientRect())
      .sort((a, b) => a.top - b.top);
    let gap = 0;
    for (let i = 1; i < lines.length; i++)
      gap = Math.max(gap, lines[i]!.top - lines[i - 1]!.bottom);
    const box = root.getBoundingClientRect();
    const spill = [...root.querySelectorAll("*")].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 1 && (r.right > box.right + 0.5 || r.left < box.left - 0.5);
    }).length;
    return {
      rows,
      gap,
      spill,
      lines: lines.length,
      above: lines.length ? rows[0]!.dotY - lines[0]!.top : 0,
      below: lines.length ? lines.at(-1)!.bottom - rows.at(-1)!.dotY : 0,
      lineX: lines.length
        ? Math.max(...lines.map((l) => Math.abs(l.left + l.width / 2 - rows[0]!.dotX)))
        : 0,
    };
  });
}

/** Hour, dot and title on one line, every column at the same x, the line from the first dot to the last. */
export async function expectAlignedTimeline(section: Locator, count: number): Promise<void> {
  await expect(() => alignedTimeline(section, count)).toPass({ timeout: 5_000 }); // as the list
}

async function alignedTimeline(section: Locator, count: number): Promise<void> {
  const m = await measureTimeline(section);
  expect(m.rows).toHaveLength(count);
  for (const [i, row] of m.rows.entries()) {
    expect(Math.abs(row.baseline), `hour and title baseline, row ${i + 1}`).toBeLessThanOrEqual(1);
    expect(Math.abs(row.dot), `dot and title centre, row ${i + 1}`).toBeLessThanOrEqual(1);
    expect(Math.abs(row.timeRight - m.rows[0]!.timeRight)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(row.titleX - m.rows[0]!.titleX)).toBeLessThanOrEqual(0.5);
    for (const dx of row.details)
      expect(Math.abs(dx), "place, note under the title").toBeLessThanOrEqual(0.5);
  }
  expect(m.spill, "something comes out of the card").toBe(0);
  if (count === 1) expect(m.lines).toBe(0);
  else {
    expect(m.gap, "the line is broken").toBeLessThanOrEqual(0.5);
    expect(Math.abs(m.above), "line above the first dot").toBeLessThanOrEqual(1);
    expect(Math.abs(m.below), "line below the last dot").toBeLessThanOrEqual(1);
    expect(m.lineX, "line off the dots").toBeLessThanOrEqual(1);
  }
}

/** The couple's list: hours, titles, chips and pencils each in one column; all on the first line. */
export async function measureList(page: Page) {
  return page.getByTestId("moment-list").evaluate((list) =>
    [...list.querySelectorAll('[data-testid="moment-row"]')].map((row) => {
      const box = (s: string) => row.querySelector(s)!.getBoundingClientRect();
      const time = box("time");
      const title = box("p");
      const chip = box('[data-slot="badge"]');
      const pencil = row.querySelector("button")?.getBoundingClientRect();
      const mid = title.top + 12;
      return {
        timeRight: time.right,
        titleX: title.left,
        chipX: chip.left,
        chipBelow: chip.top > title.top + 20,
        pencilX: pencil?.left ?? null,
        time: time.top + time.height / 2 - mid,
        chip: chip.top + chip.height / 2 - mid,
        pencil: pencil ? pencil.top + pencil.height / 2 - mid : 0,
      };
    }),
  );
}

export async function expectAlignedList(page: Page, count: number): Promise<void> {
  // right after a resize one frame can still have the old columns: the measure must settle
  await expect(() => alignedList(page, count)).toPass({ timeout: 5_000 });
}

async function alignedList(page: Page, count: number): Promise<void> {
  const rows = await measureList(page);
  expect(rows).toHaveLength(count);
  for (const [i, row] of rows.entries()) {
    expect(Math.abs(row.timeRight - rows[0]!.timeRight)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(row.titleX - rows[0]!.titleX)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(row.chipX - rows[0]!.chipX), `chip column, row ${i + 1}`).toBeLessThanOrEqual(
      0.5,
    );
    expect(Math.abs(row.pencilX! - rows[0]!.pencilX!)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(row.time), `hour on the title's line, row ${i + 1}`).toBeLessThanOrEqual(1);
    expect(Math.abs(row.pencil), `pencil on the title's line, row ${i + 1}`).toBeLessThanOrEqual(1);
    if (!row.chipBelow)
      expect(Math.abs(row.chip), "chip on the title's line").toBeLessThanOrEqual(1);
  }
}
