// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  add: vi.fn(),
  update: vi.fn(),
  thank: vi.fn(),
  remove: vi.fn(),
  restore: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("./actions", () => ({
  addReceivedAction: mocks.add,
  updateReceivedAction: mocks.update,
  setThankedAction: mocks.thank,
  removeReceivedAction: mocks.remove,
  restoreReceivedAction: mocks.restore,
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

import type { GiftItem, GiftReceived } from "@/domain/gifts";
import { ReceivedPanel } from "./ReceivedPanel";
import { ReceivedSheet } from "./ReceivedSheet";

const TODAY = "2027-03-10";
const item = (id: string, name: string, over: Partial<GiftItem> = {}): GiftItem => ({
  id,
  kind: "item",
  name,
  url: null,
  amountCents: null,
  notes: null,
  promised: false,
  promisedBy: null,
  deletedAt: null,
  version: 1,
  createdAt: "2027-01-01T00:00:00Z",
  ...over,
});
const gift = (id: string, over: Partial<GiftReceived> = {}): GiftReceived => ({
  id,
  itemId: null,
  giver: `Da ${id}`,
  what: `Cosa ${id}`,
  amountCents: null,
  receivedOn: "2027-03-01",
  thankedOn: null,
  notes: null,
  deletedAt: null,
  version: 3,
  createdAt: `2027-03-01T10:00:0${id.length}Z`,
  ...over,
});

function Harness({
  items = [],
  received,
  canWrite = true,
  initialFilter = false,
}: {
  items?: GiftItem[];
  received: GiftReceived[];
  canWrite?: boolean;
  initialFilter?: boolean;
}) {
  const [filter, setFilter] = useState(initialFilter);
  return (
    <ReceivedPanel
      items={items}
      received={received}
      canWrite={canWrite}
      suggestions={["Anna Rossi"]}
      today={TODAY}
      partnerName="Jessica"
      filter={filter}
      onFilterChange={setFilter}
    />
  );
}

const ok = (version = 4) => ({ ok: true as const, data: { version } });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.thank.mockResolvedValue(ok());
});
afterEach(cleanup);

describe("AC7 elenco Ricevuti", () => {
  it("AC7 dal più recente, 20 righe e Mostra altri 20", async () => {
    const received = Array.from({ length: 45 }, (_, i) =>
      gift(`g${i}`, {
        receivedOn: `2027-02-${String((i % 27) + 1).padStart(2, "0")}`,
        giver: `Persona ${i}`,
      }),
    );
    render(<Harness received={received} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(20);
    const first = screen.getAllByRole("listitem")[0] as HTMLElement;
    expect(within(first).getByText("27/02/2027")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Mostra altri 20" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(40);
    expect(screen.getByRole("button", { name: "Mostra altri 5" })).toBeTruthy();
  });

  it("AC7 filtro Da ringraziare (N) con aria-pressed e Hai ringraziato tutti", async () => {
    const received = [gift("a"), gift("b", { thankedOn: "2027-03-02" })];
    render(<Harness received={received} />);
    const toggle = screen.getByRole("button", { name: "Da ringraziare (1)" });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    await userEvent.click(toggle);
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("AC7 filtro vuoto: Hai ringraziato tutti e Mostra tutti", async () => {
    render(<Harness received={[gift("b", { thankedOn: "2027-03-02" })]} initialFilter />);
    expect(screen.getByText("Hai ringraziato tutti.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Mostra tutti" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("AC7 stato vuoto, e sola lettura senza pulsanti", () => {
    render(<Harness received={[]} canWrite={false} />);
    expect(screen.getByText("Quando arriva un regalo, segnalo qui.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Segna/ })).toBeNull();
  });

  it("BR4 una voce eliminata si mostra fuori lista con il suo nome", () => {
    const gone = item("i1", "Servizio di piatti", { deletedAt: "2027-03-05T00:00:00Z" });
    render(<Harness items={[gone]} received={[gift("a", { itemId: "i1", what: null })]} />);
    expect(screen.getByText(/Servizio di piatti/)).toBeTruthy();
    expect(screen.getByText(/Fuori lista/)).toBeTruthy();
  });
});

describe("AC8 ringraziato", () => {
  it("AC8 un tocco salva oggi, toast con Annulla di almeno 8 s, Annulla lo toglie", async () => {
    render(<Harness received={[gift("a")]} />);
    await userEvent.click(screen.getByRole("button", { name: "Segna ringraziato" }));
    expect(mocks.thank).toHaveBeenCalledWith({ id: "a", version: 3, thankedOn: TODAY });
    const [text, options] = mocks.toast.mock.calls[0] as [
      string,
      { duration: number; action: { label: string; onClick: () => Promise<void> } },
    ];
    expect(text).toBe("Ringraziato il 10/03/2027");
    expect(options.duration).toBeGreaterThanOrEqual(8000);
    expect(options.action.label).toBe("Annulla");
    await options.action.onClick();
    expect(mocks.thank).toHaveBeenLastCalledWith({ id: "a", version: 4, thankedOn: null });
  });

  it("AC8 nel filtro il focus va alla riga successiva", async () => {
    const received = [
      gift("a", { receivedOn: "2027-03-05" }),
      gift("b", { receivedOn: "2027-03-04" }),
    ];
    render(<Harness received={received} initialFilter />);
    const buttons = screen.getAllByRole("button", { name: "Segna ringraziato" });
    await userEvent.click(buttons[0] as HTMLElement);
    await waitFor(() => {
      const rowB = document.querySelector('[data-received-id="b"]');
      expect(document.activeElement).toBe(rowB);
    });
  });

  it("AC8 Cambia data e Togli ringraziato stanno in Altre azioni", async () => {
    render(<Harness received={[gift("a", { thankedOn: "2027-03-02" })]} />);
    expect(screen.getByText("Ringraziato il 02/03/2027")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /Altre azioni/ }));
    await userEvent.click(screen.getByRole("button", { name: "Togli ringraziato" }));
    expect(mocks.thank).toHaveBeenCalledWith({ id: "a", version: 3, thankedOn: null });
  });

  it("AC8 Cambia data: errore sul campo se prima del regalo, il dialogo resta", async () => {
    mocks.thank.mockResolvedValue({
      ok: false,
      code: "thanked_before",
      message: "La data non può essere prima del regalo, il 01/03/2027.",
      field: "thankedOn",
    });
    render(<Harness received={[gift("a", { thankedOn: "2027-03-02" })]} />);
    await userEvent.click(screen.getByRole("button", { name: /Altre azioni/ }));
    await userEvent.click(screen.getByRole("button", { name: "Cambia data" }));
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(await screen.findByText(/non può essere prima del regalo/)).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});

describe("AC10 elimina un ricevuto", () => {
  it("AC10 subito, toast con Annulla di almeno 8 s; Annulla ripristina o spiega", async () => {
    mocks.remove.mockResolvedValue(ok(5));
    mocks.restore.mockResolvedValue({
      ok: false,
      code: "item_already_received",
      message: "Non posso ripristinarlo: la voce ha già un regalo ricevuto.",
    });
    render(<Harness received={[gift("a")]} />);
    await userEvent.click(screen.getByRole("button", { name: /Altre azioni/ }));
    await userEvent.click(screen.getByRole("button", { name: "Elimina" }));
    expect(mocks.remove).toHaveBeenCalledWith({ id: "a", version: 3 });
    const [text, options] = mocks.toast.mock.calls[0] as [
      string,
      { duration: number; action: { onClick: () => Promise<void> } },
    ];
    expect(text).toBe("Regalo ricevuto eliminato");
    expect(options.duration).toBeGreaterThanOrEqual(8000);
    await options.action.onClick();
    expect(mocks.restore).toHaveBeenCalledWith({ id: "a", version: 5 });
    expect(mocks.toast.error).toHaveBeenCalledWith(
      "Non posso ripristinarlo: la voce ha già un regalo ricevuto.",
    );
  });
});

describe("AC6 foglio Regalo ricevuto", () => {
  const items = [
    item("i1", "Frullatore"),
    item("i2", "Servizio di piatti"),
    item("f1", "Viaggio di nozze", { kind: "fund", amountCents: 300000 }),
  ];
  const sheet = (extra: Partial<React.ComponentProps<typeof ReceivedSheet>> = {}) => (
    <ReceivedSheet
      open
      onOpenChange={vi.fn()}
      items={items}
      received={[gift("r1", { itemId: "i2", what: null })]}
      suggestions={["Anna Rossi"]}
      today={TODAY}
      partnerName="Jessica"
      {...extra}
    />
  );

  it("AC6 i Regali già ricevuti non compaiono, le Quote sì; Cosa solo per Fuori lista", async () => {
    render(sheet());
    const select = screen.getByLabelText("Per quale voce *") as HTMLSelectElement;
    const labels = [...select.options].map((o) => o.textContent);
    expect(labels).toContain("Frullatore");
    expect(labels).not.toContain("Servizio di piatti");
    expect(labels).toContain("Viaggio di nozze (quota)");
    expect(screen.queryByLabelText("Cosa *")).toBeNull();
    await userEvent.selectOptions(select, "Fuori lista");
    expect(screen.getByLabelText("Cosa *")).toBeTruthy();
  });

  it("AC6 voce preselezionata e importo obbligatorio per una Quota", async () => {
    render(sheet({ initialItemId: "f1" }));
    expect((screen.getByLabelText("Per quale voce *") as HTMLSelectElement).value).toBe("f1");
    expect(screen.getByText("Obbligatorio per una quota.")).toBeTruthy();
    await userEvent.type(screen.getByLabelText("Da chi *"), "Anna");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(mocks.add).not.toHaveBeenCalled();
    expect(screen.getAllByText("Scrivi un importo valido, come 95,50.").length).toBeGreaterThan(0);
  });

  it("AC6 Fuori lista richiede Cosa; salva con data di oggi", async () => {
    mocks.add.mockResolvedValue({ ok: true, data: { receivedId: "n1" } });
    render(sheet());
    await userEvent.selectOptions(screen.getByLabelText("Per quale voce *"), "Fuori lista");
    await userEvent.type(screen.getByLabelText("Da chi *"), "Anna Rossi");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(screen.getByText("Scrivi cosa avete ricevuto, per esempio «Busta».")).toBeTruthy();
    await userEvent.type(screen.getByLabelText("Cosa *"), "Busta");
    await userEvent.type(screen.getByLabelText(/Importo/), "100");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(mocks.add).toHaveBeenCalled());
    expect(mocks.add).toHaveBeenCalledWith({
      itemId: null,
      giver: "Anna Rossi",
      what: "Busta",
      amountCents: 10000,
      receivedOn: TODAY,
      thankedOn: null,
      notes: null,
    });
  });

  it("AC6 al limite di 1.000 il comando è disattivato con il motivo", () => {
    const many = Array.from({ length: 1000 }, (_, i) => gift(`g${i}`));
    render(<Harness received={many} />);
    const button = screen.getByRole("button", { name: "Segna un regalo ricevuto" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Hai raggiunto il massimo di 1.000 regali ricevuti.")).toBeTruthy();
  });

  it("AC11 voce eliminata nel frattempo: errore sul campo, il modulo resta aperto", async () => {
    mocks.add.mockResolvedValue({
      ok: false,
      code: "item_deleted",
      message: "Questa voce non c'è più. Scegline un'altra o «Fuori lista».",
      field: "itemId",
    });
    const onOpenChange = vi.fn();
    render(sheet({ onOpenChange, initialItemId: "i1" }));
    await userEvent.type(screen.getByLabelText("Da chi *"), "Anna");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(await screen.findByText(/Questa voce non c'è più/)).toBeTruthy();
    expect((screen.getByLabelText("Per quale voce *") as HTMLSelectElement).value).toBe("");
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("AC11 conflitto in modifica: dialogo con i valori leggibili", async () => {
    mocks.update.mockResolvedValue({
      ok: false,
      code: "conflict",
      message: "x",
      conflict: {
        current: { version: 9, giver: "Marco", thankedOn: "2027-03-02" },
        changedByName: "Jessica",
        changedAt: "2027-03-09T10:00:00Z",
      },
    });
    const editing = gift("r2", { itemId: null, what: "Busta", giver: "Anna" });
    render(sheet({ editing }));
    await userEvent.type(screen.getByLabelText("Da chi *"), " Rossi");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await userEvent.click(await screen.findByRole("button", { name: "Vedi cosa è cambiato" }));
    expect(await screen.findByText("Ringraziato il 02/03/2027")).toBeTruthy();
  });
});
