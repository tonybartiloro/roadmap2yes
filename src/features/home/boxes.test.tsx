// @vitest-environment jsdom
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sampleContent } from "@/domain/invites";
import type { AnswersData, MoneyData } from "./box-data";
import { AnswersRing, MoneyRing, TasksRing } from "./Rings";
import { InvitesTile } from "./InvitesTile";
import { AnswersTile, DayCard, MoneyTile } from "./Tiles";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.mock("@/features/invites/fonts", () => ({ inviteFontClassName: "" }));
afterEach(cleanup);

const answers: AnswersData = {
  total: 81,
  yes: 23,
  no: 5,
  pending: 53,
  latest: [
    { name: "Marta Rossi", yes: 1, no: 0, people: 1, fromGuest: true, daysAgo: 1 },
    { name: "Famiglia Verdi", yes: 3, no: 0, people: 3, fromGuest: false, daysAgo: 0 },
    { name: "Famiglia Bianchi", yes: 2, no: 1, people: 3, fromGuest: true, daysAgo: 3 },
  ],
};
const VILLA = "villa";
const ready = (cents: number) => ({
  state: "ready" as const,
  cents,
  sources: [{ id: VILLA, cents }],
});
/** The location agreed at a price, part of it paid. */
const agreed = (paid: number, remaining: number, sourceId: string | null = VILLA) => ({
  paid,
  remaining,
  items: [
    {
      status: "agreed" as const,
      sourceId,
      plannedCents: 0,
      agreedCents: paid + remaining,
      paidCents: paid,
      scheduledCents: 0,
    },
  ],
});
const money: MoneyData = {
  budgetCents: 4850000,
  estimate: ready(1972000),
  categories: [
    { name: "Location", cents: 1597700 },
    { name: "Foto e video", cents: 280000 },
    { name: "Catering", cents: 94300 },
    { name: "Fiori", cents: 100 },
  ],
};

const text = () => document.body.textContent!.replaceAll("\u00a0", " ");

describe("rings", () => {
  it("answers: the number that answered, read with every state", () => {
    render(<AnswersRing data={answers} />);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/invitati");
    expect(screen.getByText("Risposte: 23 sì, 5 no, 53 in attesa, su 81")).toBeTruthy();
    expect(screen.getByText("28")).toBeTruthy();
  });

  it("with nobody on the list: an invitation, never '0'", () => {
    render(<AnswersRing data={{ ...answers, total: 0, yes: 0, no: 0, pending: 0 }} />);
    expect(screen.getByText("Invitati")).toBeTruthy();
    expect(screen.getByText("aggiungi")).toBeTruthy();
    expect(screen.queryByText("0")).toBeNull();
  });

  it("with no answer the ring is empty: not a full one in gold (QA)", () => {
    render(<AnswersRing data={{ ...answers, yes: 0, no: 0, pending: 81 }} />);
    expect(screen.getByText("0 su 81")).toBeTruthy();
    // no arc, the track only
    expect(document.querySelectorAll("circle[pathLength]")).toHaveLength(0);
  });

  it("money: the share of the budget and the estimate", () => {
    render(<MoneyRing data={money} />);
    expect(screen.getByText("41%")).toBeTruthy();
    expect(text()).toContain("€ 19.720");
  });

  it("over the budget: 101% or more, and by how much", () => {
    render(<MoneyRing data={{ ...money, estimate: ready(4866800) }} />);
    expect(screen.getByText("101%")).toBeTruthy();
    expect(text()).toContain("oltre di € 168");
  });

  it("the agreed price takes the place of the estimate, as on Soldi", () => {
    render(<MoneyRing data={money} ledger={agreed(500000, 4500000)} />);
    expect(screen.getByText("103%")).toBeTruthy();
    expect(text()).toContain("oltre di € 1.500");
  });

  it("over on commitments alone, without an estimate: no percentage", () => {
    render(
      <MoneyRing data={{ ...money, estimate: { state: "partial" } }} ledger={agreed(0, 4866800)} />,
    );
    expect(text()).toContain("oltre di € 168");
    expect(text()).not.toContain("%");
  });

  it("the tile takes what is written in Soldi from the payments", () => {
    const payments = {
      upcoming: [],
      open: [],
      budgetDefined: true,
      ledger: agreed(150000, 2850000),
    };
    render(<MoneyTile data={money} payments={payments} />);
    expect(text()).toContain("€ 18.500");
    expect(text()).toContain("liberi, su € 48.500");
  });

  it.each([
    [{ estimate: { state: "no_location" } }, "senza la location"],
    [{ budgetCents: null }, "da definire"],
    [{ estimate: { state: "partial" } }, "stima parziale"],
    [{ estimate: { state: "none" } }, "da stimare"],
  ] as const)("never a percentage: %o", (over, unit) => {
    render(<MoneyRing data={{ ...money, ...over }} />);
    expect(screen.getByText(unit)).toBeTruthy();
    expect(screen.queryByText(/%/)).toBeNull();
    expect(screen.queryByText("0")).toBeNull();
  });

  it("tasks: done out of all; with none done it says '0 su 20' (DES-4)", () => {
    const view = render(<TasksRing progress={{ done: 6, total: 20, overdue: 2 }} />);
    expect(screen.getByText("Attività: 6 fatte su 20, 2 in ritardo")).toBeTruthy();
    expect(screen.getByText("su 20, 2 in ritardo")).toBeTruthy(); // seen, not only read aloud: never by colour alone
    view.unmount();
    render(<TasksRing progress={{ done: 0, total: 20, overdue: 0 }} />);
    expect(screen.queryByText("0")).toBeNull();
    expect(screen.getByText("0 su 20")).toBeTruthy();
  });
});

describe("tiles", () => {
  it("answers: totals, legend and the last three", () => {
    render(<AnswersTile data={answers} />);
    const tile = screen.getByRole("region", { name: "Risposte" });
    expect(within(tile).getByText("53 in attesa")).toBeTruthy();
    expect(within(tile).getAllByRole("listitem").at(-3)!.textContent).toContain("dal suo link");
    expect(text()).toContain("oggi, segnata da voi");
    expect(text()).toContain("2 sì, 1 no");
  });

  it("money: what is free and where the estimate goes, three categories", () => {
    render(<MoneyTile data={money} payments={null} />);
    expect(text()).toContain("€ 28.780");
    expect(text()).toContain("liberi, su € 48.500");
    expect(text()).toContain("81% dei Costi stimati");
    expect(screen.queryByText("Fiori")).toBeNull();
  });

  it("money: partial estimate, over the budget, no budget", () => {
    const view = render(
      <MoneyTile data={{ ...money, estimate: { state: "partial" } }} payments={null} />,
    );
    expect(text()).toContain("Stima parziale");
    expect(text()).not.toContain("%");
    view.rerender(<MoneyTile data={{ ...money, estimate: ready(4866800) }} payments={null} />);
    expect(text()).toContain("oltre il budget di € 48.500");
    view.rerender(<MoneyTile data={{ ...money, budgetCents: null }} payments={null} />);
    expect(screen.getByRole("link", { name: "Definisci il budget" })).toBeTruthy();
  });

  it("money with no location chosen: nothing is called free (REV-3)", () => {
    render(
      <MoneyTile
        data={{ ...money, estimate: { state: "no_location" }, categories: [] }}
        payments={null}
      />,
    );
    expect(text()).toContain("senza la location");
    expect(text()).not.toMatch(/%|liberi/);
    expect(screen.getByRole("link", { name: "Scegli la location" })).toBeTruthy();
  });

  it("a family with only some answers is not 'Vengono' (REV-4)", () => {
    const family = { name: "Famiglia Verdi", fromGuest: true, daysAgo: 0, people: 3 };
    render(
      <AnswersTile
        data={{
          ...answers,
          latest: [
            { ...family, name: "A", yes: 1, no: 0 },
            { ...family, name: "B", yes: 0, no: 1 },
            { ...family, name: "C", yes: 0, no: 3 },
          ],
        }}
      />,
    );
    expect(text()).toContain("1 sì, 2 in attesa");
    expect(text()).toContain("1 no, 2 in attesa");
    expect(text()).toContain("Non vengono");
    expect(
      screen.queryByText("Vengono", { exact: false, selector: "span.text-success" }),
    ).toBeNull();
  });

  it("no answer yet: the empty state, not '0 su 81' (REV-5)", () => {
    render(<AnswersTile data={{ ...answers, yes: 0, no: 0, pending: 81, latest: [] }} />);
    expect(text()).toContain("Ancora nessuna risposta. In lista: 81 persone.");
    expect(screen.queryByText("0")).toBeNull();
  });

  it("invitations: how many are left, one link, the card is not read twice", () => {
    render(<InvitesTile data={{ content: sampleContent("wedding"), sent: 0, toSend: 48 }} />);
    expect(screen.getByText("Nessuno mandato, 48 pronti")).toBeTruthy();
    expect(screen.getByRole("link", { name: "I vostri inviti" }).getAttribute("href")).toBe(
      "/invitati?vista=inviti",
    );
    expect(document.querySelector("[inert]")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("the wedding day says only what is known", () => {
    const view = render(
      <DayCard
        data={{
          time: "16:30",
          place: { name: "Tenuta di Castelvecchio", town: null },
          guests: { coming: 74, tables: 8 },
        }}
      />,
    );
    expect(screen.getByText("ore 16.30")).toBeTruthy();
    expect(screen.getByText("74 persone vi aspettano")).toBeTruthy();
    view.rerender(<DayCard data={{ time: null, place: null, guests: null }} />);
    expect(screen.queryByRole("listitem")).toBeNull();
  });
});

describe("rose pictures (AC11)", () => {
  it("eight files, 30 KB at most each", () => {
    const folder = join(__dirname, "roses");
    const files = readdirSync(folder).sort();
    expect(files).toEqual(
      ["giardino", "mediterraneo", "provenza", "velluto"].flatMap((theme) => [
        `${theme}-dark.webp`,
        `${theme}-light.webp`,
      ]),
    );
    for (const file of files) {
      expect(statSync(join(folder, file)).size, file).toBeLessThanOrEqual(30 * 1024);
    }
  });
});
