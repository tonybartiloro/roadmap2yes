// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NBSP } from "@/lib/money";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
  updatePlanned: vi.fn(),
  updateFromCost: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  actions: {
    addCategoryAction: vi.fn(),
    addItemAction: vi.fn(),
    addPaymentAction: vi.fn(),
    moveAndDeleteCategoryAction: vi.fn(),
    removeCategoryAction: vi.fn(),
    removeItemAction: vi.fn(),
    removePaymentAction: vi.fn(),
    restoreCategoryAction: vi.fn(),
    restoreItemAction: vi.fn(),
    restorePaymentAction: vi.fn(),
    setTotalAction: vi.fn(),
    updateCategoryAction: vi.fn(),
    updateItemAction: vi.fn(),
    updateItemAgreedAction: vi.fn(),
    updatePaymentAction: vi.fn(),
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: mocks.push }),
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("./actions", () => mocks.actions);
vi.mock("@/features/location-costs/actions", () => ({
  setEstimateAction: vi.fn(),
  bringToBudgetAction: vi.fn(),
  updatePlannedFromEstimateAction: mocks.updatePlanned,
}));
vi.mock("@/features/other-costs/actions", () => ({
  updatePlannedFromCostAction: mocks.updateFromCost,
  bringCostToBudgetAction: vi.fn(),
  categoryItemsAction: vi.fn(),
}));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
// Radix radio items measure themselves; jsdom has no ResizeObserver.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

import { BudgetOverview } from "./BudgetOverview";
import { CategoryDetail } from "./CategoryDetail";
import { ItemSheet } from "./ItemSheet";
import { PaymentRow } from "./PaymentRow";
import { UNDO_MS } from "./model";
import { PaymentSheet } from "./PaymentSheet";
import { TotalSheet } from "./TotalSheet";
import type { BudgetSnapshot, ItemView, PaymentView } from "./types";

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => cleanup());

const TODAY = "2026-11-24";

function snapshot(overrides: Partial<BudgetSnapshot> = {}): BudgetSnapshot {
  return {
    weddingId: "w",
    partnerName: "Jolanda",
    versions: [],
    categories: [
      {
        id: "cat",
        name: "Catering",
        assignedCents: 400_000,
        sortOrder: 0,
        version: 3,
        defaultKey: "catering",
      },
      {
        id: "loc",
        name: "Location",
        assignedCents: null,
        sortOrder: 1,
        version: 1,
        defaultKey: "location",
      },
    ],
    items: [],
    payments: [],
    ...overrides,
  };
}

const menu: ItemView = {
  id: "item-menu",
  categoryId: "cat",
  description: "Menu per 80 persone",
  status: "agreed",
  plannedCents: 500_000,
  agreedCents: 520_000,
  version: 2,
};

function pay(overrides: Partial<PaymentView> = {}): PaymentView {
  return {
    id: "pay-1",
    itemId: "item-menu",
    kind: "deposit",
    amountCents: 100_000,
    dueDate: "2026-12-01",
    paid: false,
    paidOn: null,
    version: 1,
    ...overrides,
  };
}

const withTotal = (totalCents: number) => ({
  versions: [
    {
      id: "v1",
      totalCents,
      createdAt: "2026-11-20T10:00:00.000Z",
      reason: null,
      authorName: "Tito",
    },
  ],
});

describe("BudgetOverview (AC33, AC37)", () => {
  it("without a total: 'Budget da definire' and one action to set it", () => {
    render(<BudgetOverview snapshot={snapshot()} today={TODAY} canWrite />);
    expect(screen.getByText("Budget da definire")).toBeTruthy();
    expect(screen.getByText("Parti da una cifra indicativa: potrai cambiarla.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Imposta il budget" })).toBeTruthy();
    expect(screen.queryByTestId("budget-total")).toBeNull();
  });

  it("with data: total, Assegnato/Previsto/Concordato/Pagato/Ancora da pagare and Non assegnato", () => {
    render(
      <BudgetOverview
        snapshot={snapshot({
          ...withTotal(2_500_000),
          items: [menu],
          payments: [pay({ paid: true, paidOn: "2026-11-01", amountCents: 100_000 })],
        })}
        today={TODAY}
        canWrite
      />,
    );
    expect(screen.getByTestId("budget-total").textContent).toBe("€\u00a025.000");
    expect(screen.getByTestId("sum-assigned").textContent).toBe("€\u00a04.000");
    expect(screen.getByTestId("sum-planned").textContent).toBe("€\u00a05.000");
    expect(screen.getByTestId("sum-agreed").textContent).toBe("€\u00a05.200");
    expect(screen.getByTestId("sum-paid").textContent).toBe("€\u00a01.000");
    expect(screen.getByTestId("sum-remaining").textContent).toBe("€\u00a04.200");
    expect(within(screen.getByTestId("budget-unassigned")).getByText("€ 21.000")).toBeTruthy();
  });

  it("a category over its Assegnato gets a warm notice with icon and text, and the bar a text equivalent", () => {
    render(
      <BudgetOverview
        snapshot={snapshot({
          ...withTotal(2_500_000),
          items: [{ ...menu, agreedCents: 520_000 }],
        })}
        today={TODAY}
        canWrite
      />,
    );
    const warnings = screen.getByTestId("budget-warnings");
    expect(within(warnings).getByText("Sei oltre di € 1.200 su Catering.")).toBeTruthy();
    // Not full red: the notice carries colour on the border only, text stays foreground.
    expect(warnings.innerHTML).not.toMatch(/text-destructive|bg-destructive/);
    expect(warnings.querySelector("svg")).not.toBeNull();
    const card = screen.getByTestId("category-catering");
    // the bar is decorative: the words next to it say everything (FEAT-2026-031)
    expect(within(card).getByTestId("bar-text").textContent!.replaceAll("\u00a0", " ")).toBe(
      "130% di € 4.000 · oltre di € 1.200 · concordato",
    );
    expect(card.getAttribute("href")).toBe("/budget/cat");
  });

  it("a plain '62% di Assegnato' for a category within it", () => {
    render(
      <BudgetOverview
        snapshot={snapshot({
          ...withTotal(2_500_000),
          items: [{ ...menu, agreedCents: 248_000 }],
        })}
        today={TODAY}
        canWrite
      />,
    );
    expect(screen.getByText("62% di € 4.000 · concordato")).toBeTruthy();
    expect(screen.queryByTestId("budget-warnings")).toBeNull();
  });

  it("Assegnato above the total is a warm notice, never a negative number", () => {
    render(
      <BudgetOverview
        snapshot={snapshot({
          ...withTotal(300_000),
          categories: [
            {
              id: "cat",
              name: "Catering",
              assignedCents: 400_000,
              sortOrder: 0,
              version: 1,
              defaultKey: "catering",
            },
          ],
        })}
        today={TODAY}
        canWrite
      />,
    );
    expect(screen.getByText("Hai assegnato € 1.000 oltre il totale.")).toBeTruthy();
    expect(within(screen.getByTestId("budget-unassigned")).getByText("€ 0")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/-\s?€|€\s?-/);
  });

  it("'Prossimi pagamenti' are in due-date order, overdue first, with a calm label", () => {
    render(
      <BudgetOverview
        snapshot={snapshot({
          ...withTotal(2_500_000),
          items: [menu],
          payments: [
            pay({ id: "late", amountCents: 300_000, dueDate: "2027-03-01", kind: "balance" }),
            pay({ id: "soon", amountCents: 100_000, dueDate: "2026-12-01" }),
            pay({ id: "over", amountCents: 50_000, dueDate: "2026-11-20", kind: "other" }),
            pay({ id: "done", amountCents: 70_000, dueDate: "2026-11-01", paid: true }),
          ],
        })}
        today={TODAY}
        canWrite
      />,
    );
    const rows = within(screen.getByTestId("upcoming-payments")).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining("Scaduto da 4 giorni"),
      // only the soonest says how far it is; the others carry kind and date
      expect.stringContaining("Acconto · 1 dicembre 2026"),
      expect.stringContaining("Saldo · 1 marzo 2027"),
    ]);
  });

  it("'Prossimi pagamenti' name the supplier first, else the item; all are one tap away", () => {
    const flowers: ItemView = {
      ...menu,
      id: "item-flowers",
      description: "Fiori",
      supplierId: "s1",
    };
    render(
      <BudgetOverview
        snapshot={snapshot({
          items: [menu, flowers],
          supplierNames: { s1: "Fiori Prova" },
          payments: [
            pay({ id: "a", itemId: "item-flowers", dueDate: "2026-12-01" }),
            pay({ id: "b", dueDate: "2027-01-01" }),
          ],
        })}
        today={TODAY}
        canWrite
      />,
    );
    const rows = within(screen.getByTestId("upcoming-payments")).getAllByRole("listitem");
    expect(within(rows[0]!).getByRole("link", { name: "Fiori Prova · Fiori" }).textContent).toBe(
      "Fiori Prova",
    );
    expect(rows[0]!.textContent).toContain("Acconto · Catering");
    expect(within(rows[1]!).getByRole("link", { name: "Menu per 80 persone" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Tutti i pagamenti" }).getAttribute("href")).toBe(
      "/budget/pagamenti",
    );
    expect(screen.getByRole("button", { name: "Altro 1 pagamento" })).toBeTruthy();
    expect(document.body.textContent).not.toContain("da fare");
  });

  it("with nothing due, 'Tutti i pagamenti' is still there", () => {
    render(<BudgetOverview snapshot={snapshot()} today={TODAY} canWrite />);
    expect(screen.getByRole("link", { name: "Tutti i pagamenti" })).toBeTruthy();
  });

  it("'Fornitori' says how many and what is left; none, failed read and old schema", () => {
    const view = (suppliers: Parameters<typeof BudgetOverview>[0]["suppliers"]) =>
      render(
        <BudgetOverview
          snapshot={snapshot({ items: [menu] })}
          today={TODAY}
          canWrite
          suppliers={suppliers!}
        />,
      );
    // one for the phone and one for the computer's left column
    const texts = () =>
      screen
        .queryAllByTestId("suppliers-link")
        .map((a) => a.textContent!.replaceAll("\u00a0", " "));

    view({ status: "ready", data: { s1: "Fiori Prova", s2: "Foto Prova" } });
    expect(texts()).toEqual(Array(2).fill("Fornitori2 fornitoriAncora da pagare€ 5.200"));
    expect(screen.getAllByTestId("suppliers-link")[0]!.getAttribute("href")).toBe(
      "/budget/fornitori",
    );
    cleanup();
    view({ status: "ready", data: {} });
    expect(texts()).toEqual(Array(2).fill("FornitoriNessuno ancora"));
    cleanup();
    view({ status: "error" });
    expect(texts()).toEqual(Array(2).fill("Fornitori"));
    cleanup();
    view({ status: "off" });
    expect(texts()).toEqual([]);
  });

  it("'Segna pagato' sends the payment as paid today", async () => {
    mocks.actions.updatePaymentAction.mockResolvedValue({ ok: true, data: { version: 2 } });
    render(
      <BudgetOverview
        snapshot={snapshot({ ...withTotal(2_500_000), items: [menu], payments: [pay()] })}
        today={TODAY}
        canWrite
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Segna pagato" }));
    expect(mocks.actions.updatePaymentAction).toHaveBeenCalledWith({
      paymentId: "pay-1",
      version: 1,
      payment: {
        kind: "deposit",
        amountCents: 100_000,
        dueDate: "2026-12-01",
        paid: true,
        paidOn: TODAY,
      },
    });
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith("Pagamento segnato come pagato."));
  });

  it("the history sheet lists every version with author and reason", async () => {
    render(
      <BudgetOverview
        snapshot={snapshot({
          versions: [
            {
              id: "v2",
              totalCents: 3_000_000,
              createdAt: "2026-11-22T10:00:00.000Z",
              reason: "Regalo dei nonni",
              authorName: "Jolanda",
            },
            {
              id: "v1",
              totalCents: 2_500_000,
              createdAt: "2026-11-20T10:00:00.000Z",
              reason: null,
              authorName: "Tito",
            },
          ],
        })}
        today={TODAY}
        canWrite
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /Storico/ }));
    const history = screen.getByTestId("budget-history");
    expect(within(history).getAllByRole("listitem")).toHaveLength(2);
    expect(within(history).getByText("Regalo dei nonni")).toBeTruthy();
    expect(history.textContent).toContain("Jolanda");
  });
});

describe("Fornitore di una voce (FEAT-2026-034)", () => {
  const detail = (item: ItemView, names?: Record<string, string>) =>
    render(
      <CategoryDetail
        snapshot={snapshot({ items: [item], ...(names ? { supplierNames: names } : {}) })}
        categoryId="cat"
        today={TODAY}
        canWrite={false}
      />,
    );

  it("is named under the item and leads to its page", () => {
    detail({ ...menu, supplierId: "s1" }, { s1: "Fiori Prova" });
    expect(screen.getByRole("link", { name: "Fiori Prova" }).getAttribute("href")).toBe(
      "/budget/fornitori/s1",
    );
    expect(screen.getByTestId("item-item-menu").textContent).toContain(
      "Concordato · fornitore Fiori Prova",
    );
  });

  it("is not there without the names", () => {
    detail({ ...menu, supplierId: "s1" });
    expect(screen.getByTestId("item-item-menu").textContent).not.toContain("fornitore");
  });
});

describe("PaymentRow", () => {
  it("names its commands after the payment and shows only those it has", async () => {
    const paid = vi.fn();
    const edit = vi.fn();
    const view = render(
      <ul>
        <PaymentRow
          title="Fiori Prova"
          amount="€ 600"
          detail="Acconto · 21 dic"
          name="Fiori Prova, € 600"
          onPaid={paid}
          onEdit={edit}
        />
      </ul>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Segna pagato, Fiori Prova, € 600" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Modifica il pagamento, Fiori Prova, € 600" }),
    );
    expect([paid.mock.calls.length, edit.mock.calls.length]).toEqual([1, 1]);
    view.rerender(
      <ul>
        <PaymentRow title="Fiori Prova" amount="€ 600" detail="Saldo" name="x" />
      </ul>,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("CostsLink (FEAT-2026-013 AC1)", () => {
  const ready = (over: Record<string, unknown> = {}) =>
    ({
      status: "ready",
      count: 2,
      state: "complete",
      totalCents: "950000",
      sources: [{ id: "villa", cents: 950_000 }],
      staleCount: 0,
      ...over,
    }) as never;
  const overview = (costs: never, s = snapshot()) =>
    render(<BudgetOverview snapshot={s} today={TODAY} canWrite costs={costs} />);

  it("is a link to /budget/costi with the total, even without a Budget total", () => {
    overview(ready());
    const link = screen.getByRole("link", {
      name: /^Costi stimati\s*Fotografo, musica, fiori e il resto\s*Totale\s*€\s*9\.500$/,
    });
    expect(link.hasAttribute("aria-label")).toBe(false);
    expect(link.getAttribute("href")).toBe("/budget/costi");
    expect(screen.getByText("Fotografo, musica, fiori e il resto")).toBeTruthy();
    expect(screen.getByText("Budget da definire")).toBeTruthy();
    expect(screen.queryByText(/stim[ae] cambiat/)).toBeNull();
  });

  it("says 'Da inserire' without a figure, and 'N stime cambiate' only above 0", () => {
    overview(
      ready({ totalCents: null, state: "to_enter", staleCount: 2 }),
      snapshot(withTotal(2_500_000)),
    );
    expect(screen.getByText("Da inserire")).toBeTruthy();
    expect(screen.getByText("2 stime cambiate")).toBeTruthy();
    expect(screen.getByRole("link", { name: /2 stime cambiate/ })).toBeTruthy();
  });

  it("a costs-only total (no location chosen) says 'senza la location', also in the name", () => {
    overview(ready({ state: "no_location" }));
    expect(screen.getByText("senza la location")).toBeTruthy();
    expect(
      screen.getByRole("link", {
        name: /^Costi stimati\s*Fotografo, musica, fiori e il resto\s*Totale\s*€\s*9\.500\s*senza la location$/,
      }),
    ).toBeTruthy();
  });

  it("with costs but a withheld total it gives the short reason, never 'Da inserire' or € 0", () => {
    overview(ready({ totalCents: null, state: "incomplete" }));
    const link = screen.getByRole("link", { name: /^Costi stimati.*resto\s*Incompleta$/ });
    expect(link.textContent).not.toMatch(/Da inserire|€/);
    cleanup();
    overview(ready({ totalCents: null, state: "no_number" }));
    expect(screen.getByText("Numero non disponibile")).toBeTruthy();
    cleanup();
    overview(ready({ totalCents: null, state: "no_location_access" }));
    expect(screen.getByText("Location non disponibile")).toBeTruthy();
  });

  it("on a read error the card has no figure, and on the old schema it is absent", () => {
    overview({ status: "error" } as never);
    const link = screen.getByRole("link", { name: /^Costi stimati\s*Fotografo.*resto$/ });
    expect(link.textContent).not.toMatch(/€|Da inserire/);
    cleanup();
    overview({ status: "off" } as never);
    expect(screen.queryByTestId("costs-link")).toBeNull();
  });
});

describe("Category delete with estimated costs (BR5)", () => {
  it("an empty category with costs asks first, then deletes", async () => {
    mocks.actions.removeCategoryAction.mockResolvedValue({ ok: true, data: { version: 4 } });
    render(
      <CategoryDetail
        snapshot={snapshot({ costCounts: { cat: 2 } })}
        categoryId="cat"
        today={TODAY}
        canWrite
      />,
    );
    await userEvent.click(screen.getByTestId("category-delete"));
    expect(mocks.actions.removeCategoryAction).not.toHaveBeenCalled();
    expect(await screen.findByText("2 costi stimati andranno in Senza categoria.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Elimina" }));
    await waitFor(() =>
      expect(mocks.actions.removeCategoryAction).toHaveBeenCalledWith({
        categoryId: "cat",
        version: 3,
      }),
    );
  });

  it("'Annulla' keeps the category; one cost reads in the singular", async () => {
    render(
      <CategoryDetail
        snapshot={snapshot({ costCounts: { cat: 1 } })}
        categoryId="cat"
        today={TODAY}
        canWrite
      />,
    );
    await userEvent.click(screen.getByTestId("category-delete"));
    expect(await screen.findByText("1 costo stimato andrà in Senza categoria.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(mocks.actions.removeCategoryAction).not.toHaveBeenCalled();
  });

  it("'Sposta in…' says the costs go to Senza categoria, not to the chosen category", async () => {
    render(
      <CategoryDetail
        snapshot={snapshot({ items: [menu], costCounts: { cat: 3 } })}
        categoryId="cat"
        today={TODAY}
        canWrite
      />,
    );
    await userEvent.click(screen.getByTestId("category-delete"));
    expect(
      screen.getByText(
        "Le voci vanno nella categoria scelta. 3 costi stimati andranno in Senza categoria.",
      ),
    ).toBeTruthy();
  });

  it("without costs nothing changes: no confirmation, no note", async () => {
    mocks.actions.removeCategoryAction.mockResolvedValue({ ok: true, data: { version: 4 } });
    render(<CategoryDetail snapshot={snapshot()} categoryId="cat" today={TODAY} canWrite />);
    await userEvent.click(screen.getByTestId("category-delete"));
    expect(mocks.actions.removeCategoryAction).toHaveBeenCalled();
  });
});

describe("TotalSheet (AC33, AC38)", () => {
  it("the amount field has a numeric keypad and the exact error text", async () => {
    render(<TotalSheet open onOpenChange={() => {}} currentTotal={null} agreed={0} />);
    const field = screen.getByLabelText("Budget totale");
    expect(field.getAttribute("inputmode")).toBe("decimal");
    await userEvent.type(field, "12,345");
    fireEvent.blur(field);
    expect(screen.getByText("Inserisci un importo in euro, ad esempio 1.500,00")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(mocks.actions.setTotalAction).not.toHaveBeenCalled();
  });

  it("saves cents and the optional reason", async () => {
    mocks.actions.setTotalAction.mockResolvedValue({ ok: true, data: undefined });
    const onOpenChange = vi.fn();
    render(<TotalSheet open onOpenChange={onOpenChange} currentTotal={null} agreed={0} />);
    await userEvent.type(screen.getByLabelText("Budget totale"), "25.000");
    await userEvent.type(screen.getByLabelText("Motivo (facoltativo)"), "  Partenza ");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(mocks.actions.setTotalAction).toHaveBeenCalledWith({
      totalCents: 2_500_000,
      reason: "Partenza",
    });
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("lowering the total below the Concordato warns but never blocks", async () => {
    mocks.actions.setTotalAction.mockResolvedValue({ ok: true, data: undefined });
    render(<TotalSheet open onOpenChange={() => {}} currentTotal={2_500_000} agreed={520_000} />);
    const field = screen.getByLabelText("Budget totale");
    await userEvent.clear(field);
    await userEvent.type(field, "4000");
    const warning = screen.getByTestId("total-reduced-warning");
    expect(warning.textContent).toContain("Hai concordato € 1.200 oltre il totale.");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(mocks.actions.setTotalAction).toHaveBeenCalledWith({
      totalCents: 400_000,
      reason: null,
    });
  });
});

describe("ItemSheet (AC35, AC40)", () => {
  it("names the supplier the partner gave the item while the sheet was open", async () => {
    mocks.actions.updateItemAction.mockResolvedValue({
      ok: false,
      code: "conflict",
      message: "Modificato.",
      conflict: {
        current: {
          description: "Menu",
          status: "planned",
          plannedCents: 100_000,
          agreedCents: null,
          supplierId: "s1",
          version: 2,
        },
        changedByName: "Tito",
      },
    });
    render(
      <ItemSheet
        open
        onOpenChange={() => {}}
        categoryId="cat"
        item={{
          id: "i",
          categoryId: "cat",
          description: "Menu",
          status: "planned",
          plannedCents: 100_000,
          agreedCents: null,
          version: 1,
        }}
        partnerName="Jolanda"
        onStale={() => {}}
        supplierNames={{ s1: "Fiori Prova" }}
      />,
    );
    await userEvent.type(screen.getByLabelText("Descrizione"), " cena");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await userEvent.click(screen.getByRole("button", { name: "Vedi cosa è cambiato" }));
    expect(screen.getByRole("rowheader", { name: "Fornitore" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "Fiori Prova" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "Nessun fornitore" })).toBeTruthy();
  });

  it("adds an item with planned amount and status", async () => {
    mocks.actions.addItemAction.mockResolvedValue({ ok: true, data: { itemId: "x" } });
    render(
      <ItemSheet
        open
        onOpenChange={() => {}}
        categoryId="cat"
        item={null}
        partnerName="Jolanda"
        onStale={() => {}}
      />,
    );
    await userEvent.type(screen.getByLabelText("Descrizione"), "Torta");
    await userEvent.type(screen.getByLabelText("Importo previsto"), "350");
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi" }));
    expect(mocks.actions.addItemAction).toHaveBeenCalledWith({
      categoryId: "cat",
      item: { description: "Torta", status: "planned", plannedCents: 35_000, agreedCents: null },
    });
  });

  it("the agreed amount appears only for 'Concordato'", async () => {
    render(
      <ItemSheet
        open
        onOpenChange={() => {}}
        categoryId="cat"
        item={null}
        partnerName="Jolanda"
        onStale={() => {}}
      />,
    );
    expect(screen.queryByLabelText("Importo concordato")).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "Concordato" }));
    expect(screen.getByLabelText("Importo concordato")).toBeTruthy();
  });

  it("requires a description, inline", async () => {
    render(
      <ItemSheet
        open
        onOpenChange={() => {}}
        categoryId="cat"
        item={null}
        partnerName="Jolanda"
        onStale={() => {}}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi" }));
    expect(screen.getByText("Scrivi cos'è questa voce.")).toBeTruthy();
    expect(mocks.actions.addItemAction).not.toHaveBeenCalled();
  });

  it("a conflict opens the dialog with Italian labels; 'Salva comunque' retries with the current version", async () => {
    mocks.actions.updateItemAction
      .mockResolvedValueOnce({
        ok: false,
        code: "conflict",
        message: "Qualcuno ha modificato questo elemento mentre lo guardavi.",
        conflict: {
          current: {
            description: "Menu per 80 persone",
            status: "agreed",
            plannedCents: 500_000,
            agreedCents: 600_000,
            version: 5,
          },
          changedByName: "Jolanda",
          changedAt: new Date().toISOString(),
        },
      })
      .mockResolvedValueOnce({ ok: true, data: { version: 6 } });
    const onOpenChange = vi.fn();
    render(
      <ItemSheet
        open
        onOpenChange={onOpenChange}
        categoryId="cat"
        item={menu}
        partnerName="Jolanda"
        onStale={() => {}}
      />,
    );
    const field = screen.getByLabelText("Importo concordato");
    await userEvent.clear(field);
    await userEvent.type(field, "5300");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await screen.findByText(/Jolanda ha modificato questo elemento/);
    await userEvent.click(screen.getByRole("button", { name: "Vedi cosa è cambiato" }));
    expect(screen.getByRole("rowheader", { name: "Importo concordato" })).toBeTruthy();
    expect(screen.getByText("€ 6.000")).toBeTruthy();
    expect(screen.getByText("€ 5.300")).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Salva comunque" }));
    await waitFor(() =>
      expect(mocks.actions.updateItemAction).toHaveBeenLastCalledWith({
        itemId: "item-menu",
        version: 5,
        item: expect.objectContaining({ agreedCents: 530_000 }),
      }),
    );
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });
});

describe("PaymentSheet (AC36)", () => {
  const sheet = (payment: PaymentView | null, siblings: PaymentView[] = []) => (
    <PaymentSheet
      open
      onOpenChange={() => {}}
      item={menu}
      payment={payment}
      siblings={siblings}
      today={TODAY}
      partnerName="Jolanda"
      onStale={() => {}}
    />
  );

  it("registers a payment still to pay", async () => {
    mocks.actions.addPaymentAction.mockResolvedValue({ ok: true, data: { paymentId: "p" } });
    render(sheet(null));
    await userEvent.click(screen.getByRole("radio", { name: "Saldo" }));
    await userEvent.type(screen.getByLabelText("Importo"), "1.500,50");
    fireEvent.change(screen.getByLabelText("Scadenza (facoltativa)"), {
      target: { value: "2027-08-01" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Registra" }));
    expect(mocks.actions.addPaymentAction).toHaveBeenCalledWith({
      itemId: "item-menu",
      payment: {
        kind: "balance",
        amountCents: 150_050,
        dueDate: "2027-08-01",
        paid: false,
        paidOn: null,
      },
    });
  });

  it("paying more than the Concordato asks for a confirmation but never blocks", async () => {
    mocks.actions.addPaymentAction.mockResolvedValue({ ok: true, data: { paymentId: "p" } });
    render(sheet(null, [pay({ id: "a", paid: true, paidOn: "2026-11-01", amountCents: 500_000 })]));
    await userEvent.type(screen.getByLabelText("Importo"), "300");
    await userEvent.click(screen.getByLabelText("Già pagato"));
    expect(screen.getByTestId("overpaid-warning").textContent).toContain(
      "Hai pagato € 100 più di quanto concordato per «Menu per 80 persone».",
    );
    await userEvent.click(screen.getByRole("button", { name: "Registra comunque" }));
    expect(mocks.actions.addPaymentAction).toHaveBeenCalledWith({
      itemId: "item-menu",
      payment: expect.objectContaining({ amountCents: 30_000, paid: true, paidOn: TODAY }),
    });
  });

  it("a payment still to pay never carries a payment date", async () => {
    mocks.actions.updatePaymentAction.mockResolvedValue({ ok: true, data: { version: 2 } });
    render(sheet(pay({ paid: true, paidOn: "2026-11-01" })));
    await userEvent.click(screen.getByLabelText("Già pagato"));
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(mocks.actions.updatePaymentAction).toHaveBeenCalledWith({
      paymentId: "pay-1",
      version: 1,
      payment: expect.objectContaining({ paid: false, paidOn: null }),
    });
  });
});

describe("PaymentSheet with starting values", () => {
  it("opens with the kind and amount given", () => {
    render(
      <PaymentSheet
        open
        onOpenChange={() => {}}
        item={menu}
        payment={null}
        siblings={[]}
        today={TODAY}
        partnerName="Jolanda"
        onStale={() => {}}
        start={{ kind: "balance", amountCents: 50_000 }}
      />,
    );
    expect((screen.getByLabelText("Importo") as HTMLInputElement).value).toBe("500,00");
    expect(screen.getByRole("radio", { name: "Saldo" }).getAttribute("aria-checked")).toBe("true");
  });
});

describe("CategoryDetail (AC34, AC35)", () => {
  const detail = (s: BudgetSnapshot, categoryId = "cat") => (
    <CategoryDetail snapshot={s} categoryId={categoryId} today={TODAY} canWrite />
  );

  it("shows the totals, items and payments of the category", () => {
    render(
      detail(
        snapshot({
          ...withTotal(2_500_000),
          items: [menu],
          payments: [
            pay({ paid: true, paidOn: "2026-11-01" }),
            pay({ id: "p2", amountCents: 200_000 }),
          ],
        }),
      ),
    );
    expect(screen.getByTestId("cat-assigned").textContent).toBe("€\u00a04.000");
    expect(screen.getByTestId("cat-agreed").textContent).toBe("€\u00a05.200");
    expect(screen.getByTestId("cat-paid").textContent).toBe("€\u00a01.000");
    expect(screen.getByTestId("cat-remaining").textContent).toBe("€\u00a04.200");
    expect(screen.getByText("Menu per 80 persone")).toBeTruthy();
    expect(screen.getByText(/Pagato il 1 nov 2026/)).toBeTruthy();
    expect(screen.getByText(/Da pagare entro il 1 dic 2026/)).toBeTruthy();
  });

  it("a category with items asks 'Sposta in…' first and never deletes directly", async () => {
    mocks.actions.moveAndDeleteCategoryAction.mockResolvedValue({
      ok: true,
      data: { moved: 1, version: 9 },
    });
    render(detail(snapshot({ items: [menu] })));
    await userEvent.click(screen.getByTestId("category-delete"));
    expect(mocks.actions.removeCategoryAction).not.toHaveBeenCalled();
    expect(screen.getByText("Sposta le voci prima di eliminare")).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Sposta ed elimina" }));
    expect(screen.getByText("Scegli dove spostare le voci.")).toBeTruthy();
    expect(mocks.actions.moveAndDeleteCategoryAction).not.toHaveBeenCalled();

    await userEvent.selectOptions(screen.getByLabelText("Sposta in…"), "loc");
    await userEvent.click(screen.getByRole("button", { name: "Sposta ed elimina" }));
    expect(mocks.actions.moveAndDeleteCategoryAction).toHaveBeenCalledWith({
      fromId: "cat",
      toId: "loc",
    });
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/budget"));
    const [, options] = mocks.toast.mock.calls.at(-1)!;
    expect(options.duration).toBeGreaterThanOrEqual(8000);
    expect(options.action.label).toBe("Annulla");
  });

  it("an empty category is deleted with an Annulla toast of at least 8 s that restores it", async () => {
    mocks.actions.removeCategoryAction.mockResolvedValue({ ok: true, data: { version: 4 } });
    mocks.actions.restoreCategoryAction.mockResolvedValue({ ok: true, data: { version: 5 } });
    render(detail(snapshot()));
    await userEvent.click(screen.getByTestId("category-delete"));
    expect(mocks.actions.removeCategoryAction).toHaveBeenCalledWith({
      categoryId: "cat",
      version: 3,
    });
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/budget"));
    const [message, options] = mocks.toast.mock.calls.at(-1)!;
    expect(message).toBe("«Catering» è stata eliminata.");
    expect(options.duration).toBe(UNDO_MS);
    expect(UNDO_MS).toBeGreaterThanOrEqual(8000);
    await options.action.onClick();
    expect(mocks.actions.restoreCategoryAction).toHaveBeenCalledWith({
      categoryId: "cat",
      version: 4,
    });
  });

  it("deleting an item shows Annulla (at least 8 s) and restores it with the new version", async () => {
    mocks.actions.removeItemAction.mockResolvedValue({ ok: true, data: { version: 3 } });
    mocks.actions.restoreItemAction.mockResolvedValue({ ok: true, data: { version: 4 } });
    render(detail(snapshot({ items: [menu] })));
    await userEvent.click(
      screen.getByRole("button", { name: "Elimina la voce «Menu per 80 persone»" }),
    );
    await waitFor(() => expect(mocks.toast).toHaveBeenCalled());
    const [, options] = mocks.toast.mock.calls.at(-1)!;
    expect(options.duration).toBeGreaterThanOrEqual(8000);
    await options.action.onClick();
    expect(mocks.actions.restoreItemAction).toHaveBeenCalledWith({
      itemId: "item-menu",
      version: 3,
    });
  });

  it("a failed delete says why and keeps the screen", async () => {
    mocks.actions.removeCategoryAction.mockResolvedValue({
      ok: false,
      code: "category_not_empty",
      message: "Questa categoria ha ancora delle voci: spostale prima in un'altra.",
    });
    render(detail(snapshot()));
    await userEvent.click(screen.getByTestId("category-delete"));
    await waitFor(() =>
      expect(mocks.toast.error).toHaveBeenCalledWith(
        "Questa categoria ha ancora delle voci: spostale prima in un'altra.",
      ),
    );
    expect(mocks.push).not.toHaveBeenCalled();
  });
});

describe("T13 review round 1", () => {
  it("REV-2: a failure after the move refreshes and says the items were moved", async () => {
    mocks.actions.moveAndDeleteCategoryAction.mockResolvedValue({
      ok: false,
      code: "moved_not_deleted",
      message: "Ho spostato le voci, ma non sono riuscito a eliminare la categoria. Riprova.",
    });
    render(
      <CategoryDetail
        snapshot={snapshot({ items: [menu] })}
        categoryId="cat"
        today={TODAY}
        canWrite
      />,
    );
    await userEvent.click(screen.getByTestId("category-delete"));
    await userEvent.selectOptions(screen.getByLabelText("Sposta in…"), "loc");
    await userEvent.click(screen.getByRole("button", { name: "Sposta ed elimina" }));
    await screen.findByText(/Ho spostato le voci/);
    expect(mocks.refresh).toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("REV-3: undoing a move says the category is back empty and where the items stay", async () => {
    mocks.actions.moveAndDeleteCategoryAction.mockResolvedValue({
      ok: true,
      data: { moved: 1, version: 9 },
    });
    mocks.actions.restoreCategoryAction.mockResolvedValue({ ok: true, data: { version: 10 } });
    render(
      <CategoryDetail
        snapshot={snapshot({ items: [menu] })}
        categoryId="cat"
        today={TODAY}
        canWrite
      />,
    );
    await userEvent.click(screen.getByTestId("category-delete"));
    await userEvent.selectOptions(screen.getByLabelText("Sposta in…"), "loc");
    await userEvent.click(screen.getByRole("button", { name: "Sposta ed elimina" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalled());
    const [, options] = mocks.toast.mock.calls.at(-1)!;
    await options.action.onClick();
    expect(mocks.toast).toHaveBeenLastCalledWith(
      "«Catering» è tornata, vuota. Le voci restano in «Location».",
    );
  });

  it("REV-4: no overpayment notice for an item that is not agreed", async () => {
    const planned: ItemView = { ...menu, status: "planned", agreedCents: null };
    render(
      <PaymentSheet
        open
        onOpenChange={() => {}}
        item={planned}
        payment={null}
        siblings={[]}
        today={TODAY}
        partnerName="Jolanda"
        onStale={() => {}}
      />,
    );
    await userEvent.type(screen.getByLabelText("Importo"), "300");
    await userEvent.click(screen.getByLabelText("Già pagato"));
    expect(screen.queryByTestId("overpaid-warning")).toBeNull();
    expect(screen.getByRole("button", { name: "Registra" })).toBeTruthy();
  });

  it("REV-5: the typed agreed amount survives a status change but is saved only when agreed", async () => {
    mocks.actions.updateItemAction.mockResolvedValue({ ok: true, data: { version: 3 } });
    render(
      <ItemSheet
        open
        onOpenChange={() => {}}
        categoryId="cat"
        item={menu}
        partnerName="Jolanda"
        onStale={() => {}}
      />,
    );
    await userEvent.click(screen.getByRole("radio", { name: "Previsto" }));
    expect(screen.queryByLabelText("Importo concordato")).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "Concordato" }));
    expect((screen.getByLabelText("Importo concordato") as HTMLInputElement).value).toBe(
      "5.200,00",
    );
    await userEvent.click(screen.getByRole("radio", { name: "Annullata" }));
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(mocks.actions.updateItemAction).toHaveBeenCalledWith({
      itemId: "item-menu",
      version: 2,
      item: expect.objectContaining({ status: "cancelled", agreedCents: null }),
    });
  });

  it("'Segna pagato' on a stale payment opens the conflict dialog and retries on the new version", async () => {
    mocks.actions.updatePaymentAction
      .mockResolvedValueOnce({
        ok: false,
        code: "conflict",
        message: "Qualcuno ha modificato questo elemento mentre lo guardavi.",
        conflict: {
          current: {
            kind: "deposit",
            amountCents: 120_000,
            dueDate: "2026-12-01",
            paid: false,
            paidOn: null,
            version: 4,
          },
          changedByName: "Jolanda",
          changedAt: new Date().toISOString(),
        },
      })
      .mockResolvedValueOnce({ ok: true, data: { version: 5 } });
    render(
      <BudgetOverview
        snapshot={snapshot({ ...withTotal(2_500_000), items: [menu], payments: [pay()] })}
        today={TODAY}
        canWrite
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Segna pagato" }));
    await screen.findByText(/Jolanda ha modificato questo elemento/);
    await userEvent.click(screen.getByRole("button", { name: "Salva comunque" }));
    await waitFor(() =>
      expect(mocks.actions.updatePaymentAction).toHaveBeenLastCalledWith(
        expect.objectContaining({ paymentId: "pay-1", version: 4 }),
      ),
    );
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith("Pagamento segnato come pagato."));
  });
});

describe("Voce collegata a una location (FEAT-2026-006, AC11, AC12)", () => {
  const OPTION_ID = "6f0c0000-0000-4000-8000-000000000001";
  const linkedItem: ItemView = {
    id: "item-loc",
    categoryId: "loc",
    description: "Location: Villa Bella",
    status: "planned",
    plannedCents: 800_000,
    agreedCents: null,
    version: 3,
    locationOptionId: OPTION_ID,
  };
  // 80 adults + 10 children at 100 euro = 9.000 euro.
  const location = {
    id: OPTION_ID,
    title: "Villa Bella",
    status: "chosen" as const,
    deletedAt: null,
    prices: { adultCents: 10_000, childCents: null, infantCents: null },
    costItems: [],
  };
  const estimateContext = {
    setting: null,
    counts: {
      guestList: { adult: 80, child: 10, infant: 2 },
      yes: { adult: 40, child: 0, infant: 0 },
    },
    band: null,
    writesReady: true,
  };
  const linked = (over: Partial<BudgetSnapshot> = {}) =>
    snapshot({
      items: [linkedItem],
      linkedLocations: [location],
      estimateContext,
      ...over,
    });
  const page = (s: BudgetSnapshot) => (
    <CategoryDetail snapshot={s} categoryId="loc" today={TODAY} canWrite />
  );

  it("changed estimate: the notice on the item, a confirmation with both amounts, then the write", async () => {
    mocks.updatePlanned.mockResolvedValue({ ok: true, data: { version: 4 } });
    render(page(linked()));
    expect(
      screen.getByText("La stima della location è cambiata: € 9.000 (in Soldi € 8.000)"),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Aggiorna il previsto" }));
    expect(screen.getByText("Il previsto passa da € 8.000 a € 9.000?")).toBeTruthy();
    expect(mocks.updatePlanned).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Sì, aggiorna" }));
    await waitFor(() =>
      expect(mocks.updatePlanned).toHaveBeenCalledWith({
        itemId: "item-loc",
        version: 3,
        plannedCents: 900_000,
      }),
    );
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith("Previsto aggiornato a €\u00a09.000"),
    );
  });

  it("read only: the changed estimate is told, without the command (REV-3)", () => {
    render(<CategoryDetail snapshot={linked()} categoryId="loc" today={TODAY} canWrite={false} />);
    expect(screen.getByTestId("estimate-changed").textContent).toContain("La stima della location");
    expect(screen.queryByRole("button", { name: /Aggiorna il previsto/, hidden: true })).toBeNull();
  });

  it("the same notice in the item sheet", async () => {
    render(page(linked()));
    await userEvent.click(
      screen.getByRole("button", { name: "Modifica la voce «Location: Villa Bella»" }),
    );
    const sheet = within(await screen.findByRole("dialog", { name: "Modifica la voce" }));
    expect(
      sheet.getByText("La stima della location è cambiata: € 9.000 (in Soldi € 8.000)"),
    ).toBeTruthy();
  });

  it("estimate equal to the planned amount, agreed or cancelled item: no notice", () => {
    const { rerender } = render(
      page(linked({ items: [{ ...linkedItem, plannedCents: 900_000 }] })),
    );
    expect(screen.queryByTestId("estimate-changed")).toBeNull();
    rerender(page(linked({ items: [{ ...linkedItem, status: "agreed", agreedCents: 1 }] })));
    expect(screen.queryByTestId("estimate-changed")).toBeNull();
    rerender(page(linked({ items: [{ ...linkedItem, status: "cancelled" }] })));
    expect(screen.queryByTestId("estimate-changed")).toBeNull();
  });

  it("location no longer chosen or deleted: a state text and no 'Aggiorna il previsto'", () => {
    const { rerender } = render(
      page(linked({ linkedLocations: [{ ...location, status: "candidate" }] })),
    );
    expect(screen.getByText("La location collegata non è più scelta")).toBeTruthy();
    rerender(
      page(linked({ linkedLocations: [{ ...location, deletedAt: "2026-11-29T10:00:00Z" }] })),
    );
    expect(screen.getByText("La location collegata è stata eliminata")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Aggiorna il previsto" })).toBeNull();
  });

  // Agreed at 8.500 on an estimate of 8.000; the estimate is 9.000 now.
  const agreedItem: ItemView = { ...linkedItem, status: "agreed", agreedCents: 850_000 };

  it("agreed price: the notice, the proposed figure in a field, then both amounts are written", async () => {
    mocks.actions.updateItemAgreedAction.mockResolvedValue({ ok: true, data: { version: 4 } });
    render(page(linked({ items: [agreedItem] })));
    expect(screen.queryByTestId("estimate-changed")).toBeNull();
    expect(screen.getByTestId("agreed-changed").textContent).toContain(
      `ora €${NBSP}9.000, prima €${NBSP}8.000. Il prezzo concordato è €${NBSP}8.500`,
    );
    await userEvent.click(screen.getByRole("button", { name: "Aggiorna il concordato" }));
    const field = screen.getByLabelText("Nuovo prezzo concordato") as HTMLInputElement;
    expect(field.value).toBe("9.500,00");
    expect(mocks.actions.updateItemAgreedAction).not.toHaveBeenCalled();
    await userEvent.clear(field);
    await userEvent.click(screen.getByRole("button", { name: "Aggiorna" }));
    expect(screen.getByText("Scrivete il nuovo prezzo.")).toBeTruthy();
    await userEvent.type(field, "9400");
    await userEvent.click(screen.getByRole("button", { name: "Aggiorna" }));
    await waitFor(() =>
      expect(mocks.actions.updateItemAgreedAction).toHaveBeenCalledWith({
        itemId: "item-loc",
        version: 3,
        plannedCents: 900_000,
        agreedCents: 940_000,
      }),
    );
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
  });

  it("agreed price: 'Lascia così' keeps it and takes the new estimate as seen", async () => {
    mocks.actions.updateItemAgreedAction.mockResolvedValue({ ok: true, data: { version: 4 } });
    render(page(linked({ items: [agreedItem] })));
    await userEvent.click(screen.getByRole("button", { name: "Lascia così" }));
    await waitFor(() =>
      expect(mocks.actions.updateItemAgreedAction).toHaveBeenCalledWith({
        itemId: "item-loc",
        version: 3,
        plannedCents: 900_000,
        agreedCents: null,
      }),
    );
  });

  it("agreed price: read only without commands; nothing for fixed costs or a location left", () => {
    render(
      <CategoryDetail
        snapshot={linked({ items: [agreedItem] })}
        categoryId="loc"
        today={TODAY}
        canWrite={false}
      />,
    );
    expect(screen.getByTestId("agreed-changed")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Aggiorna il concordato" })).toBeNull();
    cleanup();
    const fixed = {
      ...location,
      prices: { adultCents: null, childCents: null, infantCents: null },
      costItems: [
        {
          id: "f",
          name: "Affitto",
          kind: "one_off" as const,
          amountCents: 1_000,
          childAmountCents: null,
          included: true,
        },
      ],
    };
    render(page(linked({ items: [agreedItem], linkedLocations: [fixed] })));
    expect(screen.queryByTestId("agreed-changed")).toBeNull();
    cleanup();
    render(
      page(
        linked({ items: [agreedItem], linkedLocations: [{ ...location, status: "candidate" }] }),
      ),
    );
    expect(screen.queryByTestId("agreed-changed")).toBeNull();
  });

  it("a plain item, or a location the viewer cannot read: nothing extra", () => {
    render(page(snapshot({ items: [{ ...linkedItem, locationOptionId: null }] })));
    expect(screen.queryByTestId("estimate-changed")).toBeNull();
    cleanup();
    render(page(linked({ linkedLocations: [] })));
    expect(screen.queryByTestId("estimate-changed")).toBeNull();
    expect(screen.queryByText(/La location collegata/)).toBeNull();
  });
});

describe("Voce collegata a un costo (FEAT-2026-013, AC12)", () => {
  const COST_ID = "c0570000-0000-4000-8000-000000000001";
  const costItem: ItemView = {
    id: "item-cost",
    categoryId: "loc",
    description: "Fotografo",
    status: "planned",
    plannedCents: 200_000,
    agreedCents: null,
    version: 5,
    otherCostId: COST_ID,
  };
  const cost = {
    id: COST_ID,
    name: "Fotografo",
    included: true,
    perPerson: false,
    deletedAt: null,
    cents: "250000",
  };
  const page = (over: Partial<BudgetSnapshot> = {}, item: ItemView = costItem) => (
    <CategoryDetail
      snapshot={snapshot({ items: [item], linkedCosts: [cost], ...over })}
      categoryId="loc"
      today={TODAY}
      canWrite
    />
  );

  it("read only: the changed cost is told, without the command (REV-3)", () => {
    render(
      <CategoryDetail
        snapshot={snapshot({ items: [costItem], linkedCosts: [cost] })}
        categoryId="loc"
        today={TODAY}
        canWrite={false}
      />,
    );
    expect(screen.getByTestId("cost-changed")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Aggiorna il previsto/, hidden: true })).toBeNull();
  });

  it("changed amount: the notice, a link to the cost, and the update with the confirmation", async () => {
    mocks.updateFromCost.mockResolvedValue({ ok: true, data: { version: 6 } });
    render(page());
    expect(screen.getByText("La stima è cambiata: € 2.500 (in Soldi € 2.000)")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Vedi il costo" }).getAttribute("href")).toBe(
      `/budget/costi#cost-${COST_ID}`,
    );
    await userEvent.click(screen.getByRole("button", { name: "Aggiorna il previsto" }));
    await userEvent.click(screen.getByRole("button", { name: "Sì, aggiorna" }));
    await waitFor(() =>
      expect(mocks.updateFromCost).toHaveBeenCalledWith({
        itemId: "item-cost",
        version: 5,
        plannedCents: 250_000,
      }),
    );
  });

  it("same amount, agreed or cancelled item, no amount: no 'La stima è cambiata'", () => {
    const { rerender } = render(page({ linkedCosts: [{ ...cost, cents: "200000" }] }));
    expect(screen.queryByTestId("cost-changed")).toBeNull();
    rerender(page({}, { ...costItem, status: "agreed", agreedCents: 1 }));
    expect(screen.queryByTestId("cost-changed")).toBeNull();
    rerender(page({}, { ...costItem, status: "cancelled" }));
    expect(screen.queryByTestId("cost-changed")).toBeNull();
    rerender(page({ linkedCosts: [{ ...cost, cents: null }] }));
    expect(screen.queryByTestId("cost-changed")).toBeNull();
  });

  it("agreed price: told for a cost per person, not for a fixed one", () => {
    const agreed: ItemView = { ...costItem, status: "agreed", agreedCents: 210_000 };
    const { rerender } = render(page({}, agreed));
    expect(screen.queryByTestId("agreed-changed")).toBeNull();
    rerender(page({ linkedCosts: [{ ...cost, perPerson: true }] }, agreed));
    expect(screen.getByTestId("agreed-changed")).toBeTruthy();
  });

  it("cost deleted: the text, no link and no 'Aggiorna il previsto'", () => {
    render(page({ linkedCosts: [{ ...cost, deletedAt: "2026-12-01T10:00:00Z" }] }));
    expect(screen.getByText("Il costo collegato è stato eliminato")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Vedi il costo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Aggiorna il previsto" })).toBeNull();
  });

  it("cost no longer counted: the text, the link, no 'Aggiorna il previsto'", () => {
    render(page({ linkedCosts: [{ ...cost, included: false }] }));
    expect(screen.getByText("Il costo collegato non è più contato")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Vedi il costo" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Aggiorna il previsto" })).toBeNull();
  });

  it("old schema or unreadable costs (no linkedCosts): the item shows as today", () => {
    render(
      <CategoryDetail
        snapshot={snapshot({ items: [costItem] })}
        categoryId="loc"
        today={TODAY}
        canWrite
      />,
    );
    expect(screen.queryByTestId("cost-changed")).toBeNull();
    expect(screen.queryByRole("link", { name: "Vedi il costo" })).toBeNull();
  });
});
