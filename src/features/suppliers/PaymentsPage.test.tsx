// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  addPaymentAction: vi.fn(),
  updatePaymentAction: vi.fn(),
  removePaymentAction: vi.fn(),
  restorePaymentAction: vi.fn(),
}));
vi.mock("@/features/budget/actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

import type { BudgetSnapshot, ItemView, PaymentView } from "@/features/budget/types";
import { PaymentsPage } from "./PaymentsPage";

const TODAY = "2026-11-24";

const item = (id: string, over: Partial<ItemView> = {}): ItemView => ({
  id,
  categoryId: "cat",
  description: id,
  status: "agreed",
  plannedCents: 100_000,
  agreedCents: 100_000,
  version: 1,
  ...over,
});

const pay = (id: string, itemId: string, over: Partial<PaymentView> = {}): PaymentView => ({
  id,
  itemId,
  kind: "deposit",
  amountCents: 10_000,
  dueDate: "2027-01-15",
  paid: false,
  paidOn: null,
  version: 1,
  ...over,
});

const snapshot = (items: ItemView[], payments: PaymentView[]): BudgetSnapshot => ({
  weddingId: "w",
  partnerName: "Jolanda",
  versions: [],
  categories: [
    {
      id: "cat",
      name: "Fiori",
      assignedCents: null,
      sortOrder: 0,
      version: 1,
      defaultKey: "flowers",
    },
  ],
  items,
  payments,
  supplierNames: { s1: "Fiori Prova" },
});

const full = () =>
  snapshot(
    [
      item("Bouquet", { supplierId: "s1", agreedCents: 100_000 }),
      item("Torta", { agreedCents: 50_000 }),
      item("Auto", { status: "cancelled" }),
    ],
    [
      pay("late1", "Bouquet", { dueDate: "2026-11-20" }),
      pay("late2", "Bouquet", { dueDate: "2026-11-01" }),
      pay("jan", "Bouquet", { kind: "other", amountCents: 20_000 }),
      pay("undated", "Bouquet", { kind: "balance", dueDate: null }),
      pay("done", "Bouquet", { paid: true, paidOn: "2026-11-02" }),
      pay("off", "Auto"),
    ],
  );

const READY = { status: "ready", data: { s1: "Fiori Prova" } } as const;

const show = (data: BudgetSnapshot, props: Partial<Parameters<typeof PaymentsPage>[0]> = {}) =>
  render(<PaymentsPage snapshot={data} suppliers={READY} today={TODAY} canWrite {...props} />);

const text = (element: Element) => element.textContent!.replaceAll("\u00a0", " ");

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

describe("PaymentsPage (AC9)", () => {
  it("shows Soldi's figure and the groups in order, the folded ones closed", async () => {
    show(full());
    expect(text(screen.getByTestId("to-pay"))).toBe("€ 1.400");
    expect(screen.getAllByRole("heading", { level: 2 }).map(text)).toEqual([
      "Da pagare",
      "In ritardo",
      "Gennaio 2027",
      "Senza data",
      "Senza un pagamento",
      "Pagati (1)€ 100",
      "Non contati (1)voci annullate",
    ]);
    const late = screen.getByRole("region", { name: "In ritardo" });
    expect(within(late).getAllByRole("listitem")).toHaveLength(2);
    expect(text(late)).toContain("Fiori Prova");
    expect(screen.queryByTestId("payment-row-done")).toBeNull();
    expect(screen.queryByTestId("rows-over")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: /Pagati/ }));
    const done = screen.getByTestId("payment-row-done");
    expect(text(done)).toContain("pagato il 2 nov");
    expect(within(done).queryByRole("button", { name: /Segna pagato/ })).toBeNull();
    expect(within(done).getByRole("button", { name: /Modifica il pagamento/ })).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: /Non contati/ }));
    const off = screen.getByTestId("payment-row-off");
    expect(text(off)).toContain("voce annullata");
    expect(within(off).queryByRole("button", { name: /Segna pagato/ })).toBeNull();
  });

  it("'Segna pagato' pays today; 'Aggiungi' opens the sheet with what is uncovered", async () => {
    actions.updatePaymentAction.mockResolvedValue({ ok: true, data: { version: 2 } });
    show(full());
    const row = screen.getByTestId("payment-row-jan");
    await userEvent.click(within(row).getByRole("button", { name: /Segna pagato/ }));
    expect(actions.updatePaymentAction).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: "jan",
        payment: expect.objectContaining({ paid: true, paidOn: TODAY }),
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: /^Aggiungi, Torta/ }));
    expect((screen.getByLabelText("Importo") as HTMLInputElement).value).toBe("500,00");
    expect(screen.getByRole("radio", { name: "Saldo" }).getAttribute("aria-checked")).toBe("true");
  });

  it("gives the focus back after the sheet, to the group's title if the row is gone", async () => {
    const view = show(full());
    const pencil = () =>
      within(screen.getByTestId("payment-row-jan")).getByRole("button", { name: /Modifica/ });
    await userEvent.click(pencil());
    await userEvent.click(screen.getByRole("button", { name: "Annulla" }));
    await waitFor(() => expect(document.activeElement).toBe(pencil()));

    await userEvent.click(screen.getByRole("button", { name: /^Aggiungi, Torta/ }));
    view.rerender(
      <PaymentsPage
        // Both covered now: the "Senza un pagamento" group is gone.
        snapshot={snapshot(
          [item("Bouquet", { supplierId: "s1" }), item("Torta", { agreedCents: 50_000 })],
          [
            pay("jan", "Bouquet", { amountCents: 100_000 }),
            pay("new", "Torta", { amountCents: 50_000 }),
          ],
        )}
        suppliers={READY}
        today={TODAY}
        canWrite
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Annulla" }));
    await waitFor(() => expect(document.activeElement?.id).toBe("to-pay-heading"));
  });

  it("says when the rows add up to more than the total, naming the only item", () => {
    show(snapshot([item("Bouquet")], [pay("p", "Bouquet", { amountCents: 120_000 })]));
    expect(text(screen.getByTestId("rows-over"))).toBe(
      "Le righe fanno € 200 più del totale: su «Bouquet» i pagamenti superano il concordato.",
    );
    expect(screen.getByRole("link", { name: "«Bouquet»" }).getAttribute("href")).toBe(
      "/budget/cat",
    );
  });

  it("all paid", () => {
    show(snapshot([item("Bouquet")], [pay("p", "Bouquet", { paid: true, amountCents: 100_000 })]));
    expect(screen.getByText("Tutto pagato")).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Indice dei pagamenti" })).toBeNull();
  });

  it("a deposit on a previsto item: not 'Tutto pagato', and what is still expected", () => {
    const villa = item("Villa", { status: "planned", plannedCents: 320_000, agreedCents: null });
    show(snapshot([villa], [pay("p", "Villa", { paid: true, amountCents: 50_000 })]));
    expect(screen.queryByText("Tutto pagato")).toBeNull();
    expect(text(screen.getByTestId("forecast"))).toBe("più € 2.700 previsti, ancora da concordare");
  });

  it("empty: the way to the suppliers, unless they are not there yet", () => {
    show(snapshot([], []));
    expect(screen.getByText("Ancora nessun pagamento.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Vai ai fornitori" })).toBeTruthy();
    cleanup();
    show(snapshot([], []), { suppliers: { status: "off" } });
    expect(screen.queryByRole("link", { name: /ornitori/ })).toBeNull();
  });

  it("read only: no commands", async () => {
    show(full(), { canWrite: false });
    await userEvent.click(screen.getByRole("button", { name: /Pagati/ }));
    expect(screen.queryByRole("button", { name: /Segna|Aggiungi|Modifica/ })).toBeNull();
  });

  it("without the suppliers table the rows carry the item's words and nothing leads there", () => {
    const data = { ...full(), supplierNames: {} };
    show(data, { suppliers: { status: "off" } });
    expect(text(screen.getByTestId("payment-row-jan"))).toContain("Bouquet");
    expect(screen.queryByRole("link", { name: /Fornitori/ })).toBeNull();
  });
});
