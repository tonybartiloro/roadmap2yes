// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
  segment: null as string | null,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: nav.refresh, push: nav.push }),
  usePathname: () => (nav.segment ? `/budget/${nav.segment}` : "/budget"),
  useSelectedLayoutSegment: () => nav.segment,
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("./actions", () => ({}));
vi.mock("@/features/location-costs/actions", () => ({}));
vi.mock("@/features/other-costs/actions", () => ({}));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

import { BudgetOverview } from "./BudgetOverview";
import { CategorySlot } from "./CategorySlot";
import { MoneyShell } from "./MoneyShell";
import type { BudgetSnapshot, ItemView } from "./types";

let wide = false;
beforeEach(() => {
  vi.clearAllMocks();
  nav.segment = null;
  wide = false;
  vi.stubGlobal("matchMedia", () => ({
    matches: wide,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(cleanup);

const TODAY = "2026-11-24";

const category = (id: string, name: string, sortOrder: number) => ({
  id,
  name,
  assignedCents: 1_000_000,
  sortOrder,
  version: 1,
  defaultKey: id,
});

const item = (id: string, categoryId: string, cents: number): ItemView => ({
  id,
  categoryId,
  description: `Voce ${id}`,
  status: "planned",
  plannedCents: cents,
  agreedCents: null,
  version: 1,
});

function snapshot(over: Partial<BudgetSnapshot> = {}, total = 2_000_000): BudgetSnapshot {
  return {
    weddingId: "w",
    partnerName: "Jolanda",
    versions: [
      {
        id: "v",
        totalCents: total,
        createdAt: "2026-11-20T10:00:00.000Z",
        reason: null,
        authorName: "Tito",
      },
    ],
    categories: [
      category("fiori", "Fiori", 0),
      category("catering", "Catering", 1),
      category("location", "Location", 2),
    ],
    items: [item("a", "catering", 300_000), item("b", "location", 900_000)],
    payments: [],
    ...over,
  };
}

const ready = (cents: number) =>
  ({
    status: "ready",
    count: 1,
    state: "complete",
    totalCents: String(cents),
    staleCount: 0,
  }) as const;

const text = () => document.body.textContent!.replaceAll("\u00a0", " ");

describe("the total (design §5)", () => {
  it("what is left, the legend adding up to the budget", () => {
    render(<BudgetOverview snapshot={snapshot()} today={TODAY} costs={ready(1_200_000)} />);
    expect(screen.getByRole("heading", { name: "Vi restano" })).toBeTruthy();
    expect(screen.getByTestId("money-headline").textContent).toBe("€\u00a08.000");
    expect(text()).toContain("di € 20.000 · spesa stimata € 12.000");
    expect(text()).toContain("Stimato€ 12.000");
    expect(screen.queryByTestId("money-notice")).toBeNull();
  });

  it("over: the notice first, the amount over, never a negative number", () => {
    render(<BudgetOverview snapshot={snapshot()} today={TODAY} costs={ready(2_016_800)} />);
    expect(screen.getByTestId("money-notice").textContent).toContain(
      "La stima supera il budget di €\u00a0168.",
    );
    expect(screen.getByRole("heading", { name: "Oltre il budget" })).toBeTruthy();
    expect(screen.getByTestId("money-headline").textContent).toBe("€\u00a0168");
    expect(text()).not.toMatch(/-\s?€|€\s?-/);
  });

  it("near: from 95 per cent", () => {
    render(<BudgetOverview snapshot={snapshot()} today={TODAY} costs={ready(1_900_000)} />);
    expect(screen.getByTestId("money-notice").textContent).toContain(
      "Siete vicini al budget: restano €\u00a01.000.",
    );
  });

  it.each([
    ["to_enter", "Ancora nessun costo stimato.", "Stima i costi"],
    ["incomplete", "Stima parziale: manca ancora qualche dato.", "Completa la stima"],
    ["no_location", "Stima senza la location: manca la voce più grossa.", "Scegli la location"],
  ] as const)("without a complete estimate (%s) there is no 'Vi restano'", (state, say, link) => {
    render(
      <BudgetOverview
        snapshot={snapshot()}
        today={TODAY}
        costs={{ ...ready(1), state, totalCents: state === "no_location" ? "1" : null }}
      />,
    );
    expect(screen.queryByText("Vi restano")).toBeNull();
    expect(screen.getByText(say, { exact: false })).toBeTruthy();
    expect(screen.getByRole("link", { name: link })).toBeTruthy();
    expect(text()).toContain("Non ancora concordato");
  });

  it("unreadable costs: the budget alone, no sentence about the estimate", () => {
    render(<BudgetOverview snapshot={snapshot()} today={TODAY} costs={{ status: "error" }} />);
    expect(screen.getByRole("heading", { name: "Budget" })).toBeTruthy();
    expect(text()).not.toMatch(/Stima parziale|Ancora nessun costo/);
  });

  it("agreed beyond the estimate counts, and it says so", () => {
    render(
      <BudgetOverview
        snapshot={snapshot({
          items: [{ ...item("b", "location", 900_000), status: "agreed", agreedCents: 1_500_000 }],
        })}
        today={TODAY}
        costs={ready(1_200_000)}
      />,
    );
    expect(screen.getByTestId("money-headline").textContent).toBe("€\u00a05.000");
    expect(text()).toContain(
      "Avete concordato € 15.000, più dei Costi stimati (€ 12.000): contiamo la cifra più alta.",
    );
  });
});

describe("categories (design §5)", () => {
  it("biggest first, the ones at zero folded away until asked", async () => {
    render(<BudgetOverview snapshot={snapshot()} today={TODAY} />);
    const names = () =>
      screen.queryAllByTestId(/^category-(fiori|catering|location)$/).map((l) => l.dataset.testid);
    expect(names()).toEqual(["category-location", "category-catering"]);
    await userEvent.click(screen.getByRole("button", { name: /1 ancora da stimare\s*Fiori/ }));
    expect(names()).toEqual(["category-location", "category-catering", "category-fiori"]);
  });

  it("all at zero: nothing is folded", () => {
    render(<BudgetOverview snapshot={snapshot({ items: [] })} today={TODAY} />);
    expect(screen.queryByRole("button", { name: /ancora da stimare/ })).toBeNull();
    expect(screen.getByTestId("category-fiori")).toBeTruthy();
  });

  it("amounts with cents: every amount of the list has two decimals", () => {
    render(
      <BudgetOverview
        snapshot={snapshot({
          items: [item("a", "catering", 300_050), item("b", "location", 900_000)],
        })}
        today={TODAY}
      />,
    );
    expect(screen.getAllByTestId("category-key-number").map((n) => n.textContent)).toEqual([
      "€\u00a09.000,00",
      "€\u00a03.000,50",
    ]);
  });
});

const shell = (s: BudgetSnapshot, canWrite = true) => (
  <MoneyShell snapshot={s} today={TODAY} costs={ready(1_200_000)} canWrite={canWrite}>
    <CategorySlot id={nav.segment} />
  </MoneyShell>
);

describe("MoneyShell (plan §3)", () => {
  it("phone: /budget has no category column, /budget/[id] only the category", () => {
    render(shell(snapshot()));
    expect(screen.getByTestId("budget-overview")).toBeTruthy();
    expect(screen.queryByTestId("budget-category-location")).toBeNull();
    cleanup();
    nav.segment = "catering";
    render(shell(snapshot()));
    expect(screen.queryByTestId("budget-overview")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Catering" })).toBeTruthy();
  });

  it("computer: the biggest category is chosen at opening and kept while it exists", () => {
    wide = true;
    const view = render(shell(snapshot()));
    const current = () => document.querySelector('[aria-current="true"]')?.textContent;
    expect(current()).toContain("Location");
    expect(screen.getByRole("region", { name: "Location" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    // the other one grows: the column does not change
    view.rerender(
      shell(
        snapshot({
          items: [item("a", "catering", 2_000_000), item("b", "location", 900_000)],
        }),
      ),
    );
    expect(current()).toContain("Location");
    // deleted: the biggest of what is left
    view.rerender(shell(snapshot({ categories: [category("catering", "Catering", 1)] })));
    expect(current()).toContain("Catering");
  });

  it("asks for the data again at each change of address, not at opening", () => {
    const view = render(shell(snapshot()));
    expect(nav.refresh).not.toHaveBeenCalled();
    nav.segment = "catering";
    view.rerender(shell(snapshot()));
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  it("read only: no commands, the history stays", () => {
    wide = true;
    render(
      shell(
        snapshot({
          items: [{ ...item("b", "location", 900_000), status: "agreed", agreedCents: 900_000 }],
          payments: [
            {
              id: "p",
              itemId: "b",
              kind: "deposit",
              amountCents: 100,
              dueDate: "2026-12-01",
              paid: false,
              paidOn: null,
              version: 1,
            },
          ],
        }),
        false,
      ),
    );
    const names = screen
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label") ?? b.textContent);
    expect(names.join("|")).not.toMatch(/Modifica|Elimina|Aggiungi|Segna|Registra|Cambia/);
    expect(screen.getByRole("button", { name: "Storico" })).toBeTruthy();
    expect(within(screen.getByTestId("upcoming-payments")).getAllByRole("listitem")).toHaveLength(
      1,
    );
  });

  it("computer without categories: the same invitation on the right", () => {
    wide = true;
    render(shell(snapshot({ categories: [], items: [] })));
    expect(
      screen.getByRole("heading", { name: "Nessuna categoria: aggiungi la prima." }),
    ).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Aggiungi categoria" })).toHaveLength(2);
  });
});
