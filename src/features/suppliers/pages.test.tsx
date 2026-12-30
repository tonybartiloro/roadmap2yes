// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  segment: null as string | null,
  query: "",
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  remove: vi.fn(),
  restore: vi.fn(),
  assign: vi.fn(),
  markPaid: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: mocks.push, replace: mocks.replace }),
  usePathname: () => (mocks.segment ? `/budget/fornitori/${mocks.segment}` : "/budget/fornitori"),
  useSelectedLayoutSegment: () => mocks.segment,
  useSearchParams: () => new URLSearchParams(mocks.query),
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("./actions", () => ({
  saveSupplierAction: vi.fn(),
  updateSupplierAction: vi.fn(),
  deleteSupplierAction: mocks.remove,
  restoreSupplierAction: mocks.restore,
}));
vi.mock("@/features/budget/actions", () => ({
  updateItemSupplierAction: mocks.assign,
  updatePaymentAction: mocks.markPaid,
  addPaymentAction: vi.fn(),
  removePaymentAction: vi.fn(),
  restorePaymentAction: vi.fn(),
}));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

import type { ItemView, PaymentView } from "@/features/budget/types";
import type { SupplierOffer } from "./offers";
import { SuppliersShell, type SuppliersData } from "./SuppliersShell";
import type { SupplierView } from "./types";

let wide = true;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.segment = null;
  mocks.query = "";
  wide = true;
  vi.stubGlobal("matchMedia", () => ({
    get matches() {
      return wide;
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(cleanup);

const supplier = (id: string, name: string, over: Partial<SupplierView> = {}): SupplierView => ({
  id,
  version: 1,
  createdAt: "2026-12-01T10:00:00Z",
  name,
  contactName: null,
  phone: null,
  email: null,
  site: null,
  notes: null,
  ...over,
});

const item = (id: string, over: Partial<ItemView> = {}): ItemView => ({
  id,
  version: 1,
  categoryId: "fiori",
  description: `Voce ${id}`,
  status: "agreed",
  plannedCents: 100_000,
  agreedCents: 100_000,
  ...over,
});

const payment = (id: string, itemId: string, over: Partial<PaymentView> = {}): PaymentView => ({
  id,
  version: 1,
  itemId,
  kind: "deposit",
  amountCents: 30_000,
  dueDate: "2027-03-01",
  paid: false,
  ...over,
});

const locationOffer: SupplierOffer = {
  source: { kind: "location", locationOptionId: "opt" },
  title: "Tenuta Prova",
  description: "Location: Tenuta Prova",
  categoryId: "loc",
  estimateCents: 1_480_000,
  plannedCents: 1_480_000,
  followedCents: 1_480_000,
};

interface Parts {
  suppliers?: SupplierView[];
  items?: ItemView[];
  payments?: PaymentView[];
  offers?: SupplierOffer[];
  canWrite?: boolean;
}

function data({
  suppliers = [],
  items = [],
  payments = [],
  offers = [],
  canWrite = true,
}: Parts): SuppliersData {
  return {
    snapshot: {
      weddingId: "w",
      partnerName: "Jolanda",
      versions: [],
      categories: [
        { id: "loc", name: "Location", assignedCents: null, version: 1, defaultKey: "location" },
        { id: "fiori", name: "Fiori", assignedCents: null, version: 1, defaultKey: "fiori" },
      ],
      items,
      payments,
      supplierNames: Object.fromEntries(suppliers.map((s) => [s.id, s.name])),
    },
    suppliers,
    offers,
    location: { comune: "Fiesole", people: "per 90 persone" },
    today: "2026-12-25",
    weddingDay: null,
    canWrite,
  };
}

const show = (parts: Parts) => render(<SuppliersShell {...data(parts)} />);
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const column = () => within(screen.getByRole("region", { name: /Prova/ }));
const list = () => within(screen.getByRole("list", { name: "Fornitori" }));

const FIORI = supplier("s1", "Fiori Prova", { phone: "333 000 0000" });
const FOTO = supplier("s2", "Foto Prova");
/** Fiori has a late deposit and 700 uncovered; Foto is settled. */
const BOTH: Parts = {
  suppliers: [FOTO, FIORI],
  items: [item("i1", { supplierId: "s1" }), item("i2", { supplierId: "s2", agreedCents: 50_000 })],
  payments: [
    payment("p1", "i1", { dueDate: "2026-12-21" }),
    payment("p2", "i2", { amountCents: 50_000, paid: true, paidOn: "2026-12-02" }),
  ],
};

describe("first visit", () => {
  it("offers the chosen location and the categories not covered", () => {
    show({ offers: [locationOffer] });
    screen.getByRole("heading", { name: "Cominciate da quello che avete già" });
    screen.getByText("Stimato per 90 persone");
    screen.getByText("Fiesole");
    button("Fiori");
    button("Altro fornitore");
    expect(screen.queryByRole("button", { name: "Location" })).toBeNull();
  });

  it("without location or costs shows only the categories", () => {
    show({});
    expect(screen.queryByRole("heading", { name: /Cominciate/ })).toBeNull();
    button("Location");
    button("Fiori");
  });

  it("says a location is already in Soldi, without listing its item twice", () => {
    show({
      offers: [locationOffer],
      items: [item("i1", { locationOptionId: "opt" }), item("i2")],
    });
    screen.getByText("Già in Soldi");
    const orphans = within(screen.getByRole("region", { name: "Voci senza fornitore" }));
    orphans.getByText("Voce i2");
    expect(orphans.queryByText("Voce i1")).toBeNull();
  });

  it("read only has no offers and no commands", () => {
    show({ offers: [locationOffer], items: [item("i2")], canWrite: false });
    screen.getByText("Nessun fornitore ancora.");
    screen.getByText("Voce i2");
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("list and supplier", () => {
  it("shows the late one beside the list, settled ones at the bottom", () => {
    show(BOTH);
    const rows = list().getAllByRole("link");
    expect(rows[0]!.textContent).toContain("Fiori Prova");
    expect(rows[0]!.getAttribute("aria-current")).toBe("true");
    expect(rows[1]!.textContent).toContain("Saldato");
    screen.getByText("Un pagamento è scaduto");
    screen.getByText(/Fiori Prova · acconto di €\s300, da 4 giorni/);
    column().getByRole("heading", { name: "Fiori Prova", level: 2 });
    column().getByRole("link", { name: "Chiama Fiori Prova" });
    expect(
      column()
        .getByRole("link", { name: /WhatsApp/ })
        .getAttribute("href"),
    ).toBe("https://wa.me/393330000000");
    expect(column().queryByRole("link", { name: /Email/ })).toBeNull();
    column().getByText(/Restano €\s700 senza un pagamento/);
  });

  it("encodes an address that would add a hidden copy", () => {
    show({ suppliers: [supplier("s1", "Fiori Prova", { email: "a?bcc=x@example.test" })] });
    expect(column().getByRole("link", { name: "Email a Fiori Prova" }).getAttribute("href")).toBe(
      "mailto:a%3Fbcc%3Dx@example.test",
    );
  });

  it("keeps the same supplier beside the list after its late payment is paid", () => {
    const late: PaymentView[] = [
      payment("p1", "i1", { dueDate: "2026-12-01" }),
      payment("p3", "i2", { dueDate: "2026-12-21" }),
    ];
    const parts = { ...BOTH, payments: late };
    const view = show(parts);
    column().getByRole("heading", { name: "Fiori Prova", level: 2 });
    view.rerender(
      <SuppliersShell {...data({ ...parts, payments: [{ ...late[0]!, paid: true }, late[1]!] })} />,
    );
    column().getByRole("heading", { name: "Fiori Prova", level: 2 });
  });

  it("does not say all is paid while an item has no payment", () => {
    // Soldi nets the two in their category: its own total is zero.
    show({
      suppliers: [FIORI],
      items: [item("i1", { supplierId: "s1" }), item("i2", { agreedCents: 20_000 })],
      payments: [payment("p1", "i1", { amountCents: 120_000, paid: true })],
    });
    expect(within(document.body).queryByText("Tutto pagato", { selector: "p.bg-card" })).toBeNull();
    expect(screen.getByTestId("suppliers-left").textContent).toMatch(/€\s0/);
  });

  it("does not say all is paid while an item without a supplier is still to pay", () => {
    show({
      suppliers: [FIORI],
      items: [item("i1", { supplierId: "s1" }), item("i2", { agreedCents: 20_000 })],
      payments: [
        payment("p1", "i1", { amountCents: 100_000, paid: true }),
        payment("p2", "i2", { amountCents: 20_000 }),
      ],
    });
    expect(screen.getByTestId("suppliers-left").textContent).not.toMatch(/€\s0/);
    expect(within(document.body).queryByText("Tutto pagato", { selector: "p.bg-card" })).toBeNull();
  });

  it("counts several late payments and says when all is paid", () => {
    show({
      ...BOTH,
      payments: [
        payment("p1", "i1", { dueDate: "2026-12-21" }),
        payment("p3", "i1", { dueDate: "2026-12-01" }),
      ],
    });
    screen.getByText("2 pagamenti sono scaduti");
    screen.getByRole("link", { name: "Vedi i pagamenti" });
    cleanup();
    show({
      suppliers: [FOTO],
      items: [BOTH.items![1]!],
      payments: [BOTH.payments![1]!],
    });
    expect(screen.getAllByText("Tutto pagato")).toHaveLength(2);
  });

  it("adds a missing payment with the amount already written", async () => {
    show(BOTH);
    await userEvent.click(column().getByRole("button", { name: "Aggiungi il pagamento" }));
    screen.getByRole("heading", { name: "Registra un pagamento" });
    expect(screen.getByLabelText<HTMLInputElement>("Importo").value).toBe("700,00");
    expect(screen.getByRole("radio", { name: "Saldo" }).getAttribute("aria-checked")).toBe("true");
  });

  it("says when payments exceed the price", () => {
    show({
      suppliers: [FIORI],
      items: [item("i1", { supplierId: "s1" })],
      payments: [payment("p1", "i1", { amountCents: 120_000 })],
    });
    column().getByText(/I pagamenti superano il concordato di €\s200/);
  });

  it("asks a price for contacts only and for a previsto item", async () => {
    show({ suppliers: [FIORI] });
    column().getByText("Nessun prezzo ancora");
    expect(column().queryByText("Concordato")).toBeNull();
    await userEvent.click(column().getByRole("button", { name: "Aggiungi il prezzo" }));
    screen.getByRole("heading", { name: "Aggiungi il prezzo" });
    cleanup();
    show({
      suppliers: [FIORI],
      items: [item("i1", { supplierId: "s1", status: "planned", agreedCents: null })],
    });
    column().getByText(/Previsto €\s1\.000/);
  });

  it("lists the items without a supplier and keeps cancelled ones out", () => {
    show({
      ...BOTH,
      items: [...BOTH.items!, item("i8"), item("i9", { status: "cancelled" })],
    });
    button("Dai un fornitore a Voce i8");
    expect(screen.queryByText("Voce i9")).toBeNull();
  });

  it("stops at 100 suppliers", () => {
    show({
      suppliers: Array.from({ length: 100 }, (_, n) => supplier(`s${n}`, `Prova ${n}`)),
    });
    expect(button("Aggiungi un fornitore")).toHaveProperty("disabled", true);
    screen.getByText("Hai raggiunto i 100 fornitori.");
  });

  it("read only keeps the contacts and drops the commands", () => {
    show({ ...BOTH, canWrite: false });
    column().getByRole("link", { name: "Chiama Fiori Prova" });
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("is a page of its own on a phone", () => {
    wide = false;
    mocks.segment = "s1";
    show(BOTH);
    screen.getByRole("heading", { name: "Fiori Prova", level: 1 });
    screen.getByRole("link", { name: "Indietro: Fornitori" });
    expect(screen.queryByRole("list", { name: "Fornitori" })).toBeNull();
  });

  it("shows the list for an unknown address", () => {
    wide = false;
    mocks.segment = "gone";
    show(BOTH);
    screen.getByRole("heading", { name: "Fornitori", level: 1 });
    list();
  });
});

describe("opened from an address", () => {
  it("opens the sheet on the location and cleans the address on closing", async () => {
    mocks.query = "location=opt";
    const replaceState = vi.spyOn(window.history, "replaceState");
    show({ offers: [locationOffer] });
    expect(screen.getByRole("textbox", { name: "Nome" })).toHaveProperty("value", "Tenuta Prova");
    await userEvent.click(button("Annulla"));
    expect(replaceState).toHaveBeenCalledWith(null, "", "/budget/fornitori");
    await waitFor(() => expect(document.activeElement).toBe(button("Aggiungi un fornitore")));
  });

  it("opens nothing for a location that has a supplier", () => {
    mocks.query = "location=opt";
    show({
      suppliers: [FIORI],
      offers: [locationOffer],
      items: [item("i1", { locationOptionId: "opt", supplierId: "s1" })],
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("focus", () => {
  const deleted = {
    ok: true,
    data: { requestKey: "k", contacts: FIORI, itemIds: ["i1", "i8"] },
  };

  async function remove() {
    await userEvent.click(button("Elimina Fiori Prova"));
    screen.getByText(
      "I contatti si cancellano per sempre. Le voci e i pagamenti restano in Soldi.",
    );
    await userEvent.click(button("Elimina"));
  }

  it("moves to the next supplier after a delete, and to the restored one", async () => {
    mocks.remove.mockResolvedValue(deleted);
    mocks.restore.mockResolvedValue({ ok: true, data: { supplierId: "s2", relinked: 1 } });
    show(BOTH);
    await remove();
    expect(mocks.remove).toHaveBeenCalledWith({ supplierId: "s1", version: 1 });
    expect(mocks.replace).toHaveBeenCalledWith("/budget/fornitori/s2", { scroll: false });
    await waitFor(() => expect(document.activeElement?.id).toBe("supplier-row-s2"));

    const [message, options] = mocks.toast.mock.calls[0]!;
    expect(message).toBe("«Fiori Prova» eliminato.");
    expect(options.duration).toBe(10_000);
    await act(() => options.action.onClick());
    expect(mocks.toast).toHaveBeenLastCalledWith("È tornato; 1 voce aveva già un altro fornitore.");
  });

  it("says when it cannot be restored", async () => {
    mocks.remove.mockResolvedValue(deleted);
    mocks.restore.mockResolvedValue({ ok: false, message: "Non è stato possibile rimetterlo." });
    show(BOTH);
    await remove();
    await act(() => mocks.toast.mock.calls[0]![1].action.onClick());
    expect(mocks.toast.error).toHaveBeenCalledWith(
      "Non è stato possibile rimetterlo.",
      expect.anything(),
    );
  });

  it("keeps the contacts and offers to try again when Annulla fails", async () => {
    mocks.remove.mockResolvedValue(deleted);
    mocks.restore
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({ ok: false, code: "session", message: "altro" })
      .mockResolvedValueOnce({ ok: true, data: { supplierId: "s2", relinked: 2 } });
    show(BOTH);
    await remove();
    await act(() => mocks.toast.mock.calls[0]![1].action.onClick());
    const failed = () => mocks.toast.error.mock.calls.at(-1)!;
    expect(failed()[0]).toBe("Non è stato possibile rimetterlo.");
    expect(failed()[1]).toMatchObject({ duration: Infinity, action: { label: "Riprova" } });
    await act(async () => failed()[1].action.onClick());
    expect(failed()[1].description).toContain("poi toccate «Riprova»");
    await act(async () => failed()[1].action.onClick());
    expect(mocks.restore).toHaveBeenCalledTimes(3);
    expect(mocks.restore).toHaveBeenLastCalledWith(deleted.data);
    expect(mocks.toast.error).toHaveBeenCalledTimes(2);
  });

  it("says when a delete gets no answer", async () => {
    mocks.remove.mockRejectedValue(new TypeError("Failed to fetch"));
    show(BOTH);
    await remove();
    expect(mocks.toast.error).toHaveBeenCalledWith(
      "Non so se l'eliminazione di Fiori Prova è stata salvata. Controlla.",
    );
  });

  it("comes back to the supplier's card after a price added on a phone", async () => {
    wide = false;
    mocks.segment = "s1";
    const view = show({ suppliers: [FIORI] });
    await userEvent.click(button("Aggiungi il prezzo"));
    view.rerender(
      <SuppliersShell
        {...data({ suppliers: [FIORI], items: [item("i1", { supplierId: "s1" })] })}
      />,
    );
    await userEvent.click(button("Annulla"));
    await waitFor(() => expect(document.activeElement?.id).toBe("supplier-detail"));
  });

  it("goes to the In Soldi title after a change of supplier", async () => {
    mocks.assign.mockResolvedValue({ ok: true, data: { version: 2 } });
    show({
      ...BOTH,
      items: [...BOTH.items!, item("i3", { supplierId: "s1" })],
    });
    await userEvent.click(button("Cambia il fornitore di Voce i1"));
    await userEvent.click(screen.getByRole("radio", { name: /Foto Prova/ }));
    await userEvent.click(button("Salva"));
    await waitFor(() => expect(document.activeElement?.textContent).toBe("In Soldi"));
  });

  it("goes to the next item without a supplier", async () => {
    mocks.assign.mockResolvedValue({ ok: true, data: { version: 2 } });
    show({ ...BOTH, items: [...BOTH.items!, item("i8"), item("i9")] });
    await userEvent.click(button("Dai un fornitore a Voce i8"));
    await userEvent.click(screen.getByRole("radio", { name: /Foto Prova/ }));
    await userEvent.click(button("Salva"));
    await waitFor(() => expect(document.activeElement?.id).toBe("orphan-i9"));
  });
});
