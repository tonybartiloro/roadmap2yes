// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
  segment: null as string | null,
  pending: false,
}));
// What the links ask of the router, readable on the anchor.
vi.mock("next/link", () => ({
  default: ({ scroll, href, ...props }: { scroll?: boolean; href: string }) => (
    <a href={href} data-scroll={String(scroll ?? true)} {...props} />
  ),
  useLinkStatus: () => ({ pending: nav.pending }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: nav.refresh, push: nav.push }),
  usePathname: () => (nav.segment ? `/budget/${nav.segment}` : "/budget"),
  useSelectedLayoutSegment: () => nav.segment,
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
const actions = vi.hoisted(() => ({
  removeCategoryAction: vi.fn(),
}));
vi.mock("./actions", () => actions);
vi.mock("@/features/location-costs/actions", () => ({}));
vi.mock("@/features/other-costs/actions", () => ({}));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

import { BudgetOverview } from "./BudgetOverview";
import { CategoryDetail } from "./CategoryDetail";
import { CategorySlot } from "./CategorySlot";
import { MoneyShell } from "./MoneyShell";
import type { BudgetSnapshot, ItemView } from "./types";

let wide = false;
const listeners = new Set<() => void>();
/** The window crosses 1024 px. */
const resize = (to: boolean) =>
  act(() => {
    wide = to;
    listeners.forEach((fn) => fn());
  });
beforeEach(() => {
  vi.clearAllMocks();
  nav.segment = null;
  nav.pending = false;
  wide = false;
  listeners.clear();
  vi.stubGlobal("matchMedia", () => ({
    get matches() {
      return wide;
    },
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  }));
});
afterEach(cleanup);

const TODAY = "2026-11-24";
const VILLA = "villa";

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
    // both come from Costi stimati: the count finds them there, not twice
    items: [
      { ...item("a", "catering", 300_000), otherCostId: "menu" },
      { ...item("b", "location", 900_000), locationOptionId: VILLA },
    ],
    payments: [],
    ...over,
  };
}

/** The estimate is the location alone. */
const ready = (cents: number) =>
  ({
    status: "ready",
    count: 1,
    state: "complete",
    totalCents: String(cents),
    sources: [{ id: VILLA, cents }],
    staleCount: 0,
  }) as const;

const text = () => document.body.textContent!.replaceAll("\u00a0", " ");

describe("the total (design §5)", () => {
  it("what is left, the legend adding up to the budget", () => {
    render(
      <BudgetOverview snapshot={snapshot()} today={TODAY} canWrite costs={ready(1_200_000)} />,
    );
    expect(screen.getByRole("heading", { name: "Vi restano" })).toBeTruthy();
    expect(screen.getByTestId("money-headline").textContent).toBe("€\u00a08.000");
    expect(text()).toContain("di € 20.000 · spesa stimata € 12.000");
    expect(text()).toContain("Stimato€ 12.000");
    expect(screen.queryByTestId("money-notice")).toBeNull();
  });

  it("over: the notice first, the amount over, never a negative number", () => {
    render(
      <BudgetOverview snapshot={snapshot()} today={TODAY} canWrite costs={ready(2_016_800)} />,
    );
    expect(screen.getByTestId("money-notice").textContent).toContain(
      "La spesa stimata supera il budget di €\u00a0168.",
    );
    expect(screen.getByRole("heading", { name: "Oltre il budget" })).toBeTruthy();
    expect(screen.getByTestId("money-headline").textContent).toBe("€\u00a0168");
    expect(text()).not.toMatch(/-\s?€|€\s?-/);
  });

  it("near: from 95 per cent", () => {
    render(
      <BudgetOverview snapshot={snapshot()} today={TODAY} canWrite costs={ready(1_900_000)} />,
    );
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
        canWrite
        costs={{ ...ready(1), state, totalCents: state === "no_location" ? "1" : null }}
      />,
    );
    expect(screen.queryByText("Vi restano")).toBeNull();
    expect(screen.getByText(say, { exact: false })).toBeTruthy();
    expect(screen.getByRole("link", { name: link })).toBeTruthy();
    expect(text()).toContain("Non ancora concordato");
  });

  it("unreadable costs: the budget alone, no sentence about the estimate", () => {
    render(
      <BudgetOverview snapshot={snapshot()} today={TODAY} canWrite costs={{ status: "error" }} />,
    );
    expect(screen.getByRole("heading", { name: "Budget" })).toBeTruthy();
    expect(text()).not.toMatch(/Stima parziale|Ancora nessun costo/);
  });

  it("an agreed price takes the place of its estimate", () => {
    render(
      <BudgetOverview
        snapshot={snapshot({
          items: [
            {
              ...item("b", "location", 900_000),
              status: "agreed",
              agreedCents: 1_500_000,
              locationOptionId: VILLA,
            },
          ],
        })}
        today={TODAY}
        canWrite
        costs={ready(1_200_000)}
      />,
    );
    expect(screen.getByTestId("money-headline").textContent).toBe("€\u00a05.000");
    expect(text()).toContain("spesa stimata € 15.000");
    expect(screen.queryByTestId("money-outside")).toBeNull();
  });

  it("an item that is not in the estimate is added, and the card says so", () => {
    render(
      <BudgetOverview
        snapshot={snapshot({
          items: [{ ...item("b", "catering", 0), status: "agreed", agreedCents: 250_000 }],
        })}
        today={TODAY}
        canWrite
        costs={ready(1_200_000)}
      />,
    );
    expect(screen.getByTestId("money-headline").textContent).toBe("€\u00a05.500");
    expect(screen.getByTestId("money-outside").textContent!.replaceAll("\u00a0", " ")).toBe(
      "Comprende € 2.500 di voci che non sono nei Costi stimati. Se una è anche lì, conta due volte: tenetene una sola.",
    );
  });

  it("over, with something agreed and something estimated: the notice names the whole", () => {
    render(
      <BudgetOverview
        snapshot={snapshot({
          items: [{ ...item("b", "catering", 0), status: "agreed", agreedCents: 1_900_000 }],
        })}
        today={TODAY}
        canWrite
        costs={ready(200_000)}
      />,
    );
    const notice = screen.getByTestId("money-notice");
    expect(notice.textContent).toContain("La spesa stimata supera il budget di €\u00a01.000.");
    // the highest figures are the agreed ones, in the categories of this page
    expect(within(notice).getByRole("button", { name: "Vedi le voci più alte" })).toBeTruthy();
  });
});

describe("categories (design §5)", () => {
  it("biggest first, the ones at zero folded away until asked", async () => {
    render(<BudgetOverview snapshot={snapshot()} today={TODAY} canWrite />);
    const names = () =>
      screen.queryAllByTestId(/^category-(fiori|catering|location)$/).map((l) => l.dataset.testid);
    expect(names()).toEqual(["category-location", "category-catering"]);
    await userEvent.click(screen.getByRole("button", { name: /1 ancora da stimare\s*Fiori/ }));
    expect(names()).toEqual(["category-location", "category-catering", "category-fiori"]);
  });

  it("all at zero: nothing is folded", () => {
    render(<BudgetOverview snapshot={snapshot({ items: [] })} today={TODAY} canWrite />);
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
        canWrite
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

const paidMore = () =>
  snapshot({
    items: [
      {
        ...item("b", "location", 1_000_000),
        status: "agreed",
        agreedCents: 1_000_000,
        locationOptionId: VILLA,
      },
    ],
    payments: [
      {
        id: "p",
        itemId: "b",
        kind: "deposit",
        amountCents: 1_200_000,
        dueDate: null,
        paid: true,
        paidOn: "2026-11-01",
        version: 1,
      },
    ],
  });

describe("review code-1", () => {
  it("REV-1: a phone's links open the page at its top, a computer's keep the scroll", () => {
    const rows = () => document.querySelector('a[href="/budget/location"]');
    const view = render(shell(snapshot()));
    expect(rows()?.getAttribute("data-scroll")).toBe("true");
    view.unmount();
    wide = true;
    render(shell(snapshot()));
    expect(rows()?.getAttribute("data-scroll")).toBe("false");
  });

  it("REV-1: back on /budget a phone is where it left it", async () => {
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    vi.stubGlobal("scrollY", 640);
    const view = render(shell(snapshot()));
    await userEvent.click(document.querySelector('a[href="/budget/location"]')!);
    nav.segment = "location";
    view.rerender(shell(snapshot()));
    expect(scrollTo).not.toHaveBeenCalled();
    nav.segment = null;
    view.rerender(shell(snapshot()));
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith(0, 640));
  });

  it("REV-13: the browser's own restoring is never switched off", async () => {
    vi.stubGlobal("scrollTo", vi.fn());
    window.history.scrollRestoration = "auto";
    const click = (href: string) => userEvent.click(document.querySelector(`a[href="${href}"]`)!);
    const view = render(shell(snapshot()));
    await click("/budget/costi");
    expect(window.history.scrollRestoration).toBe("auto");
    await click("/budget/location");
    nav.segment = "location";
    view.rerender(shell(snapshot()));
    expect(window.history.scrollRestoration).toBe("auto");
    view.unmount();
    expect(window.history.scrollRestoration).toBe("auto");
  });

  it("D2: coming back, the fold that was open is open again; a fresh opening starts closed", async () => {
    vi.stubGlobal("scrollTo", vi.fn());
    const fold = () => screen.getByRole("button", { name: /ancora da stimare/ });
    const view = render(shell(snapshot()));
    expect(fold().getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(fold());
    await userEvent.click(document.querySelector('a[href="/budget/fiori"]')!);
    nav.segment = "fiori";
    view.rerender(shell(snapshot()));
    nav.segment = null;
    view.rerender(shell(snapshot()));
    expect(fold().getAttribute("aria-expanded")).toBe("true");
    view.unmount();
    render(shell(snapshot()));
    expect(fold().getAttribute("aria-expanded")).toBe("false");
  });

  it('D3: Escape on the sheet opened by "+" gives the focus back to "+"', async () => {
    render(shell(snapshot()));
    const add = screen.getByTestId("category-add");
    await userEvent.click(add);
    expect(screen.getByRole("dialog")).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(add));
  });

  it("REV-2: paid beyond the agreed is not called agreed, in the card and in the notice", () => {
    render(
      <BudgetOverview snapshot={paidMore()} today={TODAY} canWrite costs={ready(1_000_000)} />,
    );
    expect(text()).toContain("spesa stimata € 12.000");
    cleanup();
    render(
      <BudgetOverview
        snapshot={{ ...paidMore(), versions: snapshot({}, 1_100_000).versions }}
        today={TODAY}
        canWrite
        costs={ready(1_000_000)}
      />,
    );
    expect(screen.getByTestId("money-notice").textContent).toContain(
      "Tra pagato e da pagare superate il budget di",
    );
  });

  it("REV-7: deleting from the column leaves the focus on the next row", async () => {
    wide = true;
    actions.removeCategoryAction.mockResolvedValue({ ok: true, data: { version: 2 } });
    nav.segment = "catering";
    render(shell(snapshot()));
    // biggest first: Location, Catering, then Fiori in the fold
    await userEvent.click(screen.getByRole("button", { name: /ancora da stimare/ }));
    nav.segment = "fiori";
    cleanup();
    render(shell(snapshot()));
    await userEvent.click(screen.getByTestId("category-delete"));
    await waitFor(() =>
      expect(document.activeElement?.getAttribute("href")).toBe("/budget/catering"),
    );
  });

  it("REV-8: the column stays while a dialog is open, whatever the window does", async () => {
    wide = true;
    render(shell(snapshot()));
    const dialog = document.body.appendChild(document.createElement("div"));
    dialog.setAttribute("role", "dialog");
    resize(false);
    expect(screen.getByTestId("budget-category-location")).toBeTruthy();
    dialog.remove();
    await waitFor(() => expect(screen.queryByTestId("budget-category-location")).toBeNull());
  });

  it("REV-9: the tapped row says it is opening", () => {
    nav.pending = true;
    render(shell(snapshot()));
    expect(screen.getAllByRole("status")[0]!.textContent).toContain("Apro la categoria");
  });

  it("REV-12: phone line without an amount to compare; headings one level down in the column", () => {
    const zero = snapshot({
      categories: [{ ...category("location", "Location", 0), assignedCents: 0 }],
    });
    render(<CategoryDetail snapshot={zero} categoryId="location" today={TODAY} canWrite />);
    expect(screen.getByTestId("bar-text").textContent!.replaceAll("\u00a0", " ")).toBe(
      "oltre di € 9.000",
    );
    expect(screen.getByRole("heading", { level: 2, name: "Voci" })).toBeTruthy();
    cleanup();
    render(<CategoryDetail snapshot={zero} categoryId="location" today={TODAY} canWrite wide />);
    expect(screen.getByRole("heading", { level: 3, name: "Voci" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 4, name: "Voce b" })).toBeTruthy();
  });
});
