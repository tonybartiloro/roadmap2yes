// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setReadingAgain } from "@/components/return-read";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  toast: vi.fn(),
  save: vi.fn(),
  update: vi.fn(),
  assign: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("./actions", () => ({
  saveSupplierAction: mocks.save,
  updateSupplierAction: mocks.update,
}));
vi.mock("@/features/budget/actions", () => ({ updateItemSupplierAction: mocks.assign }));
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
import { AssignSheet, type AssignSheetProps } from "./AssignSheet";
import { EditSheet } from "./EditSheet";
import { SupplierSheet, type SupplierSheetData } from "./SupplierSheet";
import type { SupplierStart, SupplierView } from "./types";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.save.mockResolvedValue({
    ok: true,
    data: { supplierId: "s9", itemId: "i9", repeated: false },
  });
});
afterEach(() => cleanup());

function item(over: Partial<ItemView> = {}): ItemView {
  return {
    id: "i1",
    version: 3,
    categoryId: "loc",
    description: "Location",
    status: "planned",
    plannedCents: 100_000,
    agreedCents: null,
    ...over,
  };
}

const payment = (over: Partial<PaymentView> = {}): PaymentView => ({
  id: "p1",
  version: 1,
  itemId: "i1",
  kind: "deposit",
  amountCents: 30_000,
  dueDate: null,
  paid: true,
  paidOn: "2026-12-02",
  ...over,
});

const supplier: SupplierView = {
  id: "s1",
  version: 2,
  createdAt: "2026-12-01T10:00:00Z",
  name: "Fiori Prova",
  contactName: null,
  phone: "333 000 0000",
  email: null,
  site: null,
  notes: null,
};

function data(over: Partial<SupplierSheetData> = {}): SupplierSheetData {
  return {
    categories: [
      { id: "fiori", name: "Fiori" },
      { id: "loc", name: "Location" },
    ],
    items: [],
    payments: [],
    suppliers: [supplier],
    offers: [],
    today: "2026-12-25",
    weddingDay: "2027-09-03",
    ...over,
  };
}

const offer = (estimateCents: number | null, plannedCents = estimateCents) => ({
  source: { kind: "location" as const, locationOptionId: "opt" },
  title: "Tenuta Prova",
  description: "Location: Tenuta Prova",
  estimateCents,
  plannedCents,
  followedCents: plannedCents,
  site: null as string | null,
  categoryId: "loc",
});

const BLANK: SupplierStart = { kind: "blank", categoryId: null };
const LOCATION: SupplierStart = { kind: "location", locationOptionId: "opt" };

function renderSheet(start: SupplierStart = BLANK, over: Partial<SupplierSheetData> = {}) {
  const onSaved = vi.fn();
  const onOpenChange = vi.fn();
  const element = (next: Partial<SupplierSheetData>) => (
    <SupplierSheet
      open
      start={start}
      data={data(next)}
      onOpenChange={onOpenChange}
      onSaved={onSaved}
    />
  );
  const view = render(element(over));
  return {
    onSaved,
    onOpenChange,
    update: (next: Partial<SupplierSheetData>) => view.rerender(element(next)),
  };
}

const box = (name: string | RegExp) => screen.getByRole("textbox", { name });
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const save = () => userEvent.click(screen.getByRole("button", { name: /^Salva/ }));
const sent = () => mocks.save.mock.calls[0]![0];

describe("SupplierSheet", () => {
  it("saves with the name only, focused when it opens", async () => {
    const { onSaved, onOpenChange } = renderSheet();
    expect(box("Nome")).toHaveProperty("id", document.activeElement?.id);
    await userEvent.type(box("Nome"), "Foto Prova");
    await save();
    expect(sent()).toMatchObject({
      supplier: { kind: "new", contacts: { name: "Foto Prova" } },
      item: null,
      deposits: [],
      balance: null,
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onSaved).toHaveBeenCalledWith({ supplierId: "s9", itemId: "i9" });
  });

  it("shows the errors beside the fields and saves nothing", async () => {
    renderSheet();
    await userEvent.type(field("Acconto"), "100");
    await save();
    expect(box("Nome").getAttribute("aria-invalid")).toBe("true");
    screen.getByText("Scrivete il prezzo concordato per salvare l'acconto.");
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("derives the balance while typing until it is written by hand", async () => {
    renderSheet();
    await userEvent.type(field("Prezzo concordato"), "1900");
    expect(field("Saldo").value).toBe("1.900,00");
    await userEvent.type(field("Acconto"), "600");
    expect(field("Saldo").value).toBe("1.300,00");
    screen.getByText(/Acconto €\s600 \+ saldo €\s1\.300 = €\s1\.900/);
    await userEvent.clear(field("Saldo"));
    await userEvent.type(field("Saldo"), "1000");
    await userEvent.clear(field("Acconto"));
    expect(field("Saldo").value).toBe("1.000,00");
  });

  it("sends price, deposit already paid and balance on the wedding day", async () => {
    renderSheet();
    await userEvent.type(box("Nome"), "Fiori Prova");
    await userEvent.type(field("Prezzo concordato"), "1900");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Categoria" }), "fiori");
    await userEvent.type(field("Acconto"), "600");
    await userEvent.click(screen.getByRole("checkbox", { name: "Già pagato" }));
    expect(screen.getAllByLabelText("Entro il")).toHaveLength(1);
    expect(field("Data del pagamento").value).toBe("2026-12-25");
    await userEvent.click(screen.getByRole("button", { name: "Il giorno del matrimonio" }));
    await save();
    expect(sent()).toMatchObject({
      item: { mode: "new", categoryId: "fiori", agreedCents: 190_000 },
      deposits: [{ amountCents: 60_000, paid: true, paidOn: "2026-12-25", dueDate: null }],
      balance: { amountCents: 130_000, dueDate: "2027-09-03" },
    });
  });

  it("does not offer the wedding day without one", () => {
    renderSheet(BLANK, { weddingDay: null });
    expect(screen.queryByRole("button", { name: "Il giorno del matrimonio" })).toBeNull();
  });

  it("folds site, contact person and notes", async () => {
    renderSheet();
    expect(screen.queryByRole("textbox", { name: "Note" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Sito, referente e note" }));
    box("Note");
  });

  it("takes several deposits, each with its date, and the balance follows their sum", async () => {
    renderSheet();
    await userEvent.type(box("Nome"), "Fiori Prova");
    await userEvent.type(field("Prezzo concordato"), "1900");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Categoria" }), "fiori");
    await userEvent.type(field("Acconto"), "600");
    await userEvent.click(screen.getByRole("checkbox", { name: "Già pagato" }));
    expect(screen.queryByRole("button", { name: /^Togli/ })).toBeNull();

    const add = () =>
      userEvent.click(screen.getByRole("button", { name: "Aggiungi un altro acconto" }));
    await add();
    expect(field("Acconto 2")).toBe(document.activeElement);
    await userEvent.type(field("Acconto 2"), "300");
    const second = within(screen.getByRole("group", { name: "Dati dell'acconto 2" }));
    await userEvent.type(second.getByLabelText("Entro il"), "2027-03-01");
    await add();
    await userEvent.type(field("Acconto 3"), "50");
    expect(field("Saldo").value).toBe("950,00");
    screen.getByText(/Acconti €\s950 \+ saldo €\s950 = €\s1\.900/);

    await userEvent.click(screen.getByRole("button", { name: "Togli acconto 3" }));
    expect(screen.queryByLabelText("Acconto 3")).toBeNull();
    expect(document.activeElement?.textContent).toBe("Aggiungi un altro acconto");
    expect(field("Saldo").value).toBe("1.000,00");
    await save();
    expect(sent()).toMatchObject({
      deposits: [
        { amountCents: 60_000, paid: true, paidOn: "2026-12-25", dueDate: null },
        { amountCents: 30_000, paid: false, paidOn: null, dueDate: "2027-03-01" },
      ],
      balance: { amountCents: 100_000 },
    });
  });

  it("removing the first deposit keeps what the second one holds", async () => {
    renderSheet();
    await userEvent.type(field("Acconto"), "600");
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi un altro acconto" }));
    await userEvent.type(field("Acconto 2"), "300");
    await userEvent.click(screen.getByRole("button", { name: "Togli acconto 1" }));
    expect(field("Acconto").value).toBe("300,00");
  });

  it("an error beside a deposit does not move to another row", async () => {
    renderSheet();
    await userEvent.type(box("Nome"), "Fiori Prova");
    await userEvent.type(field("Prezzo concordato"), "1000");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Categoria" }), "fiori");
    await userEvent.type(field("Acconto"), "600");
    const add = () =>
      userEvent.click(screen.getByRole("button", { name: "Aggiungi un altro acconto" }));
    await add();
    await userEvent.type(field("Acconto 2"), "500");
    await save();
    screen.getByText("Gli acconti superano il prezzo concordato.");
    expect(field("Acconto 1").getAttribute("aria-invalid")).toBeNull();
    expect(field("Acconto 2").getAttribute("aria-invalid")).toBe("true");

    await userEvent.click(screen.getByRole("button", { name: "Togli acconto 2" }));
    expect(screen.queryByRole("alert")).toBeNull();
    await add();
    expect(field("Acconto 2").getAttribute("aria-invalid")).toBeNull();
    expect(mocks.save).not.toHaveBeenCalled();
    await save(); // the empty row makes no payment
    expect(sent()).toMatchObject({ deposits: [{ amountCents: 60_000 }] });
  });

  it("a location lost while the sheet is open gives the name back, to be seen", () => {
    const { update } = renderSheet(LOCATION, { offers: [offer(1_480_000)] });
    expect(screen.queryByRole("textbox", { name: "Nome" })).toBeNull();
    update({ offers: [] });
    expect(box("Nome")).toHaveProperty("value", "Tenuta Prova");
  });

  it("a name typed by hand stays in sight when the item loses its supplier", async () => {
    const mine = item({ locationOptionId: "opt" });
    const offers = [offer(1_480_000)];
    const { update } = renderSheet(
      { kind: "item", itemId: "i1" },
      { items: [{ ...mine, supplierId: "s1" }], offers },
    );
    await userEvent.type(box("Nome"), "Catering Prova");
    update({ items: [mine], offers });
    expect(box("Nome")).toHaveProperty("value", "Catering Prova");
  });

  it("the site of a location is its link, seen and still editable", async () => {
    const link = "https://tenuta.example.test";
    renderSheet(LOCATION, { offers: [{ ...offer(1_480_000), site: link }] });
    expect(box("Sito")).toHaveProperty("value", link);
    screen.getByText("È il link della location.");
    await userEvent.type(box("Sito"), "/matrimoni");
    expect(screen.queryByText("È il link della location.")).toBeNull();
    await save();
    expect(sent().supplier.contacts).toMatchObject({
      name: "Tenuta Prova",
      site: `${link}/matrimoni`,
    });
  });

  it("the location's item without a supplier: the same name and site; replacing one asks the name", async () => {
    const offers = [{ ...offer(1_480_000), site: "https://tenuta.example.test" }];
    const mine = item({ locationOptionId: "opt" });
    renderSheet({ kind: "item", itemId: "i1" }, { items: [mine], offers });
    expect(screen.queryByRole("textbox", { name: "Nome" })).toBeNull();
    await save();
    expect(sent()).toMatchObject({
      supplier: { contacts: { name: "Tenuta Prova", site: "https://tenuta.example.test" } },
      item: { mode: "link", itemId: "i1" },
    });
    cleanup();
    renderSheet({ kind: "item", itemId: "i1" }, { items: [{ ...mine, supplierId: "s1" }], offers });
    expect(box("Nome")).toHaveProperty("value", "");
  });

  it("starts from a complete estimate, and keeps it linked without a price", async () => {
    renderSheet(LOCATION, { offers: [offer(1_480_000)] });
    // the location is the supplier: its name is said, not asked
    expect(screen.queryByRole("textbox", { name: "Nome" })).toBeNull();
    screen.getByRole("dialog", { description: "Tenuta Prova" });
    expect(field("Prezzo concordato")).toBe(document.activeElement);
    // the price of the location comes later: the field starts empty, the item stays "Previsto"
    expect(field("Prezzo concordato").value).toBe("");
    const words =
      /^Lasciatelo vuoto se non è ancora concordato: in Soldi resta previsto, €\s14\.800, e si aggiorna da solo se cambia la stima\.$/;
    expect(screen.getByText(words).id).toBe(
      field("Prezzo concordato").getAttribute("aria-describedby"),
    );
    await save();
    expect(sent().supplier.contacts).toMatchObject({ name: "Tenuta Prova", site: null });
    expect(sent().item).toMatchObject({
      mode: "new",
      categoryId: "loc",
      agreedCents: null,
      source: { kind: "location", locationOptionId: "opt" },
      expectedCents: 1_480_000,
    });
  });

  it("keeps a partial total linked, and says that it is not complete yet", async () => {
    renderSheet(LOCATION, { offers: [offer(null, 40_000)] });
    expect(field("Prezzo concordato").value).toBe("");
    screen.getByText(
      /resta previsto, €\s400, e si aggiorna da solo .* Per ora è una cifra parziale\./,
    );
    await save();
    expect(sent().item).toMatchObject({ mode: "new", agreedCents: null, expectedCents: 40_000 });
  });

  it("says that without a total nothing is linked without a price", async () => {
    renderSheet(LOCATION, { offers: [offer(null)] });
    expect(field("Prezzo concordato").value).toBe("");
    screen.getByText(/^La stima non è completa: .*la stima non resta collegata\.$/);
    await save();
    expect(sent().item).toBeNull();
  });

  it("agrees a previsto item, with its category read only", async () => {
    renderSheet({ kind: "item", itemId: "i1" }, { items: [item()] });
    expect(box("Categoria")).toHaveProperty("readOnly", true);
    screen.getByText(
      /^Lasciatelo vuoto se non è ancora concordato: in Soldi resta previsto, €\s1\.000\.$/,
    );
    await userEvent.type(box("Nome"), "Villa Prova");
    await userEvent.type(field("Prezzo concordato"), "1200");
    screen.getByText(/Diventa Concordato; il previsto resta €\s1\.000\./);
    await save();
    expect(sent().item).toMatchObject({ mode: "agree", itemId: "i1", itemVersion: 3 });
  });

  it.each([
    ["concordato", item({ status: "agreed", agreedCents: 1_480_000 }), []],
    ["previsto with payments", item(), [payment()]],
  ])("shows the money of an item %s and only links it", async (_name, there, payments) => {
    renderSheet({ kind: "item", itemId: "i1" }, { items: [there], payments });
    screen.getByText("Già in Soldi.");
    expect(screen.queryByLabelText("Prezzo concordato")).toBeNull();
    if (payments.length) screen.getByText("Acconto, pagato il 2 dic");
    await userEvent.type(box("Nome"), "Villa Prova");
    await save();
    expect(sent()).toMatchObject({ item: { mode: "link" }, deposits: [], balance: null });
  });

  it("only links a cancelled item while the box is off", async () => {
    renderSheet({ kind: "item", itemId: "i1" }, { items: [item({ status: "cancelled" })] });
    screen.getByText("Questa voce è annullata.");
    expect(screen.queryByLabelText("Prezzo concordato")).toBeNull();
    await userEvent.type(box("Nome"), "Villa Prova");
    await save();
    expect(sent().item).toMatchObject({ mode: "link" });
  });

  it("asks only the price to agree a cancelled item that has payments", async () => {
    renderSheet(
      { kind: "item", itemId: "i1" },
      { items: [item({ status: "cancelled" })], payments: [payment()] },
    );
    await userEvent.click(screen.getByRole("checkbox", { name: "La concordiamo di nuovo" }));
    screen.getByText("I pagamenti di prima tornano a contare.");
    expect(screen.queryByLabelText("Acconto")).toBeNull();
    expect(screen.queryByLabelText("Saldo")).toBeNull();
    await userEvent.type(box("Nome"), "Villa Prova");
    await userEvent.type(field("Prezzo concordato"), "1200");
    await save();
    expect(sent()).toMatchObject({ item: { mode: "agree" }, deposits: [], balance: null });
  });

  describe("Aggiungi il prezzo", () => {
    const START: SupplierStart = { kind: "price", supplierId: "s1", itemId: "i1" };

    it("asks no contacts and sends the supplier's version", async () => {
      renderSheet(START, { items: [item({ supplierId: "s1" })] });
      screen.getByRole("heading", { name: "Aggiungi il prezzo" });
      expect(screen.queryByRole("textbox", { name: "Nome" })).toBeNull();
      expect(screen.queryByRole("textbox", { name: "Telefono" })).toBeNull();
      await userEvent.type(field("Prezzo concordato"), "1200");
      await save();
      expect(sent()).toMatchObject({
        supplier: { kind: "existing", id: "s1", version: 2 },
        item: { mode: "agree" },
      });
    });

    it("asks only the price of an item with payments", () => {
      renderSheet(START, { items: [item()], payments: [payment()] });
      field("Prezzo concordato");
      expect(screen.queryByLabelText("Acconto")).toBeNull();
    });

    it("makes a new item when the supplier has none", async () => {
      renderSheet({ ...START, itemId: null });
      await userEvent.type(field("Prezzo concordato"), "1200");
      await userEvent.selectOptions(screen.getByRole("combobox"), "fiori");
      await save();
      expect(sent().item).toMatchObject({ mode: "new", categoryId: "fiori" });
    });
  });

  it("says which supplier a new one replaces", async () => {
    renderSheet({ kind: "item", itemId: "i1" }, { items: [item({ supplierId: "s1" })] });
    await userEvent.type(box("Nome"), "Forno Prova");
    await save();
    expect(sent().item).toMatchObject({ mode: "link", fromSupplierId: "s1" });
  });

  it("frees the sheet and keeps the typing when a save gets no answer", async () => {
    mocks.save.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    renderSheet();
    await userEvent.type(box("Nome"), "Foto Prova");
    await save();
    screen.getByText("Non so se la scheda di Foto Prova è stata salvata. Controlla.");
    expect(box("Nome")).toHaveProperty("value", "Foto Prova");
    expect(screen.getByRole("button", { name: "Annulla" })).toHaveProperty("disabled", false);
    await save();
    expect(mocks.save.mock.calls[1]![0].supplier.requestKey).toBe(sent().supplier.requestKey);
  });

  it("keeps what was typed after a failure, with the same request key", async () => {
    mocks.save.mockResolvedValue({ ok: false, code: "unreachable", message: "Non raggiungibile." });
    const { onOpenChange } = renderSheet();
    await userEvent.type(box("Nome"), "Foto Prova");
    await save();
    await save();
    screen.getByText("Non raggiungibile.");
    expect(box("Nome")).toHaveProperty("value", "Foto Prova");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
    const [first, second] = mocks.save.mock.calls;
    expect(second![0].supplier.requestKey).toBe(first![0].supplier.requestKey);
  });

  it("reloads the item that is already in Soldi and keeps what was typed", async () => {
    mocks.save.mockResolvedValue({ ok: false, code: "already_linked", message: "È già in Soldi." });
    const offers = [offer(1_480_000)];
    const { update } = renderSheet(LOCATION, { offers });
    await userEvent.type(box("Telefono"), "333 000 0000");
    await save();
    expect(mocks.refresh).toHaveBeenCalled();
    update({
      offers,
      items: [item({ status: "agreed", agreedCents: 900_000, locationOptionId: "opt" })],
    });
    screen.getByText("Già in Soldi.");
    screen.getByText("È già in Soldi.");
    expect(box("Telefono")).toHaveProperty("value", "333 000 0000");
  });

  it("closes on a repeated save and says to check the figures", async () => {
    mocks.save.mockResolvedValue({
      ok: true,
      data: { supplierId: "s9", itemId: null, repeated: true },
    });
    const { onOpenChange, onSaved } = renderSheet();
    await userEvent.type(box("Nome"), "Foto Prova");
    await save();
    expect(mocks.toast).toHaveBeenCalledWith("Era già salvato: controllate le cifre.");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onSaved).toHaveBeenCalledWith({ supplierId: "s9", itemId: null });
  });

  it("gives the focus back to what opened it", async () => {
    function Page() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Apri
          </button>
          <SupplierSheet
            open={open}
            start={BLANK}
            data={data()}
            onOpenChange={setOpen}
            onSaved={vi.fn()}
          />
        </>
      );
    }
    render(<Page />);
    await userEvent.click(screen.getByRole("button", { name: "Apri" }));
    await userEvent.click(screen.getByRole("button", { name: "Annulla" }));
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Apri"));
  });
});

describe("EditSheet", () => {
  function renderEdit() {
    const onOpenChange = vi.fn();
    render(
      <EditSheet open supplier={supplier} partnerName="Jolanda" onOpenChange={onOpenChange} />,
    );
    return onOpenChange;
  }

  it("shows every contact field and no money", () => {
    renderEdit();
    box("Note");
    box("Persona di riferimento");
    expect(screen.queryByLabelText("Prezzo concordato")).toBeNull();
    screen.getByText("Prezzo e pagamenti si cambiano dai pagamenti e da Vedi in Soldi.");
  });

  it("closes without writing when nothing changed", async () => {
    const onOpenChange = renderEdit();
    await save();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("frees the sheet when the save gets no answer", async () => {
    mocks.update.mockRejectedValue(new TypeError("Failed to fetch"));
    renderEdit();
    await userEvent.type(box("Note"), "Bouquet");
    await save();
    screen.getByText("Non so se la scheda di Fiori Prova è stata salvata. Controlla.");
    expect(box("Note")).toHaveProperty("value", "Bouquet");
    expect(screen.getByRole("button", { name: "Salva" })).toHaveProperty("disabled", false);
  });

  it("opens the conflict dialog and saves over the newer version", async () => {
    mocks.update
      .mockResolvedValueOnce({
        ok: false,
        code: "conflict",
        message: "Modificato.",
        conflict: { current: { ...supplier, version: 5, phone: "1" }, changedByName: "Tito" },
      })
      .mockResolvedValueOnce({ ok: true, data: { version: 6 } });
    const onOpenChange = renderEdit();
    await userEvent.type(box("Note"), "Bouquet");
    await save();
    await userEvent.click(screen.getByRole("button", { name: "Salva comunque" }));
    expect(mocks.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ supplierId: "s1", version: 5 }),
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("AssignSheet", () => {
  function renderAssign(over: Partial<AssignSheetProps> = {}) {
    const props: AssignSheetProps = {
      open: true,
      item: item({ description: "Torta" }),
      suppliers: [supplier],
      categories: data().categories,
      items: [],
      payments: [],
      today: "2026-12-25",
      partnerName: "Jolanda",
      onOpenChange: vi.fn(),
      onAddNew: vi.fn(),
      onAssigned: vi.fn(),
      ...over,
    };
    render(<AssignSheet {...props} />);
    return props;
  }

  it("asks to choose a supplier", async () => {
    renderAssign();
    screen.getByRole("heading", { name: "Dai un fornitore" });
    expect(screen.queryByRole("radio", { name: "Nessun fornitore" })).toBeNull();
    await save();
    screen.getByText("Scegliete un fornitore.");
    expect(mocks.assign).not.toHaveBeenCalled();
  });

  it("removes the supplier", async () => {
    mocks.assign.mockResolvedValue({ ok: true, data: { version: 4 } });
    const props = renderAssign({ item: item({ description: "Torta", supplierId: "s1" }) });
    screen.getByRole("heading", { name: "Cambia fornitore" });
    await userEvent.click(screen.getByRole("radio", { name: "Nessun fornitore" }));
    await save();
    expect(mocks.assign).toHaveBeenCalledWith({ itemId: "i1", version: 3, supplierId: null });
    expect(mocks.toast).toHaveBeenCalledWith("«Torta» ora è senza fornitore.");
    expect(props.onAssigned).toHaveBeenCalledWith(null);
  });

  it("names the supplier, never the id, in a conflict", async () => {
    mocks.assign.mockResolvedValue({
      ok: false,
      code: "conflict",
      message: "Modificato.",
      conflict: { current: { supplierId: "s2", version: 8 }, changedByName: "Tito" },
    });
    renderAssign({ suppliers: [supplier, { ...supplier, id: "s2", name: "Foto Prova" }] });
    await userEvent.click(screen.getByRole("radio", { name: /Fiori Prova/ }));
    await save();
    await userEvent.click(screen.getByRole("button", { name: "Vedi cosa è cambiato" }));
    screen.getByRole("cell", { name: "Foto Prova" });
    screen.getByRole("cell", { name: "Fiori Prova" });
  });

  it("frees the sheet when the choice gets no answer", async () => {
    mocks.assign.mockRejectedValue(new TypeError("Failed to fetch"));
    renderAssign();
    await userEvent.click(screen.getByRole("radio", { name: /Fiori Prova/ }));
    await save();
    screen.getByText(/Non so se la scelta del fornitore di «Torta» è stata salvata/);
    expect(screen.getByRole("button", { name: "Salva" })).toHaveProperty("disabled", false);
  });

  it("reads the page again when the supplier is gone", async () => {
    mocks.assign.mockResolvedValue({ ok: false, code: "supplier_gone", message: "Non c'è più." });
    renderAssign();
    await userEvent.click(screen.getByRole("radio", { name: /Fiori Prova/ }));
    await save();
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("passes to the whole sheet, at once when there is no supplier", async () => {
    const some = renderAssign();
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi un fornitore nuovo" }));
    expect(some.onAddNew).toHaveBeenCalledTimes(1);
    cleanup();
    const none = renderAssign({ suppliers: [] });
    expect(none.onAddNew).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

/** REV-1: what reaches the page while a sheet is open must not become what "Salva" says it saw. */
describe("sheets keep the version they were opened with", () => {
  beforeEach(() => setReadingAgain(true));
  afterEach(() => setReadingAgain(false));
  it("EditSheet", async () => {
    mocks.update.mockResolvedValue({ ok: true, data: { version: 10 } });
    const sheet = (of: typeof supplier) => (
      <EditSheet open supplier={of} partnerName="Jolanda" onOpenChange={vi.fn()} />
    );
    const view = render(sheet(supplier));
    await userEvent.type(box("Note"), "Bouquet");
    view.rerender(sheet({ ...supplier, version: 9, phone: "999" }));
    await save();
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({ version: supplier.version }),
    );
  });

  it("AssignSheet", async () => {
    mocks.assign.mockResolvedValue({ ok: true, data: { version: 10 } });
    const props: AssignSheetProps = {
      open: true,
      item: item({ description: "Torta" }),
      suppliers: [supplier],
      categories: data().categories,
      items: [],
      payments: [],
      today: "2026-12-25",
      partnerName: "Jolanda",
      onOpenChange: vi.fn(),
      onAddNew: vi.fn(),
      onAssigned: vi.fn(),
    };
    const view = render(<AssignSheet {...props} />);
    view.rerender(<AssignSheet {...props} item={{ ...props.item, version: 9 }} />);
    await userEvent.click(screen.getByRole("radio", { name: /Fiori Prova/ }));
    await save();
    expect(mocks.assign).toHaveBeenCalledWith(expect.objectContaining({ version: 3 }));
  });
});
