// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

import type { GiftItem, GiftReceived, GiftReservation } from "@/domain/gifts";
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
      partnerName="Jolanda"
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
    expect(within(first).getByText("27 feb 2027")).toBeTruthy();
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
    // DESV-1: the pressed state is the primary button (no outline hover on a primary background)
    expect(toggle.className).toContain("bg-primary");
    expect(toggle.className).not.toContain("hover:bg-muted");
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
    await userEvent.click(screen.getByRole("button", { name: "Segna ringraziato: Da a" }));
    expect(mocks.thank).toHaveBeenCalledWith({ id: "a", version: 3, thankedOn: TODAY });
    const [text, options] = mocks.toast.mock.calls[0] as [
      string,
      { duration: number; action: { label: string; onClick: () => Promise<void> } },
    ];
    expect(text).toBe("Ringraziato il 10 mar 2027");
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
    const buttons = screen.getAllByRole("button", { name: /^Segna ringraziato/ });
    await userEvent.click(buttons[0] as HTMLElement);
    await waitFor(() => {
      const rowB = document.querySelector('[data-received-id="b"]');
      expect(document.activeElement).toBe(rowB);
    });
  });

  it("AC8 Cambia data e Togli ringraziato stanno in Altre azioni", async () => {
    render(<Harness received={[gift("a", { thankedOn: "2027-03-02" })]} />);
    expect(screen.getByText("Ringraziato il 2 mar 2027")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /Altre azioni/ }));
    await userEvent.click(screen.getByRole("button", { name: "Togli ringraziato" }));
    expect(mocks.thank).toHaveBeenCalledWith({ id: "a", version: 3, thankedOn: null });
  });

  it("AC8 Togli ringraziato subito dopo Cambia data usa la versione appena salvata, non quella della pagina", async () => {
    mocks.thank.mockResolvedValueOnce(ok(4)).mockResolvedValueOnce(ok(5));
    // the page data is not refreshed in between (the server revalidation is still on its way)
    render(<Harness received={[gift("a", { thankedOn: "2027-03-02" })]} />);
    await userEvent.click(screen.getByRole("button", { name: /Altre azioni/ }));
    await userEvent.click(screen.getByRole("button", { name: "Cambia data" }));
    fireEvent.change(screen.getByLabelText("Ringraziato il"), { target: { value: "2027-03-05" } });
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: /Altre azioni/ }));
    await userEvent.click(screen.getByRole("button", { name: "Togli ringraziato" }));
    expect(mocks.thank).toHaveBeenLastCalledWith({ id: "a", version: 4, thankedOn: null });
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

describe("AC8 ringraziato: doppio tocco, Cambia data dal toast, focus", () => {
  it("AC8 un doppio tocco su Segna ringraziato invia una sola richiesta", async () => {
    let release: (value: unknown) => void = () => {};
    mocks.thank.mockReturnValue(new Promise((resolve) => (release = resolve)));
    render(<Harness received={[gift("a")]} />);
    const button = screen.getByRole("button", { name: "Segna ringraziato: Da a" });
    await userEvent.click(button);
    expect((button as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(button);
    expect(mocks.thank).toHaveBeenCalledTimes(1);
    await act(async () => release(ok()));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalled());
  });

  it("AC8 Cambia data dal toast apre il dialogo e salva la nuova data", async () => {
    mocks.thank.mockResolvedValueOnce(ok(4)).mockResolvedValueOnce(ok(5));
    render(<Harness received={[gift("a")]} />);
    await userEvent.click(screen.getByRole("button", { name: "Segna ringraziato: Da a" }));
    const [, options] = mocks.toast.mock.calls[0] as [
      string,
      { cancel: { label: string; onClick: () => void } },
    ];
    expect(options.cancel.label).toBe("Cambia data");
    act(() => options.cancel.onClick());
    expect(await screen.findByRole("dialog")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Ringraziato il"), { target: { value: "2027-03-05" } });
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() =>
      expect(mocks.thank).toHaveBeenLastCalledWith({
        id: "a",
        version: 4,
        thankedOn: "2027-03-05",
      }),
    );
    expect(mocks.toast).toHaveBeenLastCalledWith("Ringraziato il 5 mar 2027");
  });

  it("AC8 Annulla o Escape in Cambia data riporta il focus sulla riga, mai sul body", async () => {
    render(<Harness received={[gift("a", { thankedOn: "2027-03-02" })]} />);
    await userEvent.click(screen.getByRole("button", { name: "Altre azioni: Da a" }));
    await userEvent.click(screen.getByRole("button", { name: "Cambia data" }));
    await userEvent.click(screen.getByRole("button", { name: "Annulla" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Altre azioni: Da a" }),
      ),
    );
  });

  it("AC8 not_found: il messaggio resta e la pagina si ricarica davvero", async () => {
    mocks.thank.mockResolvedValue({
      ok: false,
      code: "not_found",
      message: "Questo regalo non c'è più. Ho ricaricato la pagina.",
    });
    render(<Harness received={[gift("a")]} />);
    await userEvent.click(screen.getByRole("button", { name: "Segna ringraziato: Da a" }));
    await waitFor(() =>
      expect(mocks.toast.error).toHaveBeenCalledWith(
        "Questo regalo non c'è più. Ho ricaricato la pagina.",
        { description: "Regalo di Da a" },
      ),
    );
    expect(mocks.refresh).toHaveBeenCalled();
  });
});

describe("REV-20 AC7 l'errore dopo un conflitto nomina il regalo", () => {
  it("Salva comunque rifiutato: il messaggio dice di chi è il regalo", async () => {
    mocks.thank
      .mockResolvedValueOnce({
        ok: false,
        code: "conflict",
        message: "x",
        conflict: {
          current: { version: 9, thankedOn: "2027-03-02" },
          changedByName: "Jolanda",
          changedAt: "2027-03-09T10:00:00Z",
        },
      })
      .mockResolvedValueOnce({
        ok: false,
        code: "unknown",
        message: "Non sono riuscito a salvare.",
      });
    render(<Harness received={[gift("a")]} />);
    await userEvent.click(screen.getByRole("button", { name: "Segna ringraziato: Da a" }));
    await userEvent.click(await screen.findByRole("button", { name: "Salva comunque" }));
    await waitFor(() =>
      expect(mocks.toast.error).toHaveBeenCalledWith("Non sono riuscito a salvare.", {
        description: "Regalo di Da a",
      }),
    );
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
      { description: "Regalo di Da a" },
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
      partnerName="Jolanda"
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
    expect(screen.getAllByText("Per una quota serve l'importo.").length).toBeGreaterThan(0);
  });

  const reservation = (itemId: string, label: string | null): GiftReservation => ({
    id: `res-${itemId}`,
    itemId,
    kind: "item",
    groupId: "g1",
    guestId: null,
    createdAt: "2027-02-01T00:00:00Z",
    label,
    active: true,
  });

  it("AC10 un Regalo prenotato propone «Da chi» col nome, modificabile, e lo dice", async () => {
    mocks.add.mockResolvedValue({ ok: true, data: { receivedId: "n1" } });
    render(sheet({ initialItemId: "i1", reservations: [reservation("i1", "Famiglia Verdi")] }));
    const giver = screen.getByLabelText("Da chi *") as HTMLInputElement;
    expect(giver.value).toBe("Famiglia Verdi");
    expect(screen.getByText("Puoi cambiarlo.")).toBeTruthy();
    await userEvent.clear(giver);
    await userEvent.type(giver, "Marco Verdi");
    expect(screen.queryByText("Puoi cambiarlo.")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(mocks.add).toHaveBeenCalled());
    expect(mocks.add).toHaveBeenCalledWith(expect.objectContaining({ giver: "Marco Verdi" }));
  });

  it("REV-20 modificando un ricevuto, cambiare voce non cancella «Da chi»", async () => {
    render(
      sheet({
        editing: gift("r9", { itemId: null, giver: "Zia Lella" }),
        reservations: [reservation("i1", "Famiglia Verdi")],
      }),
    );
    await userEvent.selectOptions(screen.getByLabelText("Per quale voce *"), "i1");
    expect((screen.getByLabelText("Da chi *") as HTMLInputElement).value).toBe("Zia Lella");
  });

  it("AC10/PO-3 senza nome del destinatario «Da chi» resta vuoto", () => {
    render(sheet({ initialItemId: "i1", reservations: [reservation("i1", null)] }));
    expect((screen.getByLabelText("Da chi *") as HTMLInputElement).value).toBe("");
    expect(screen.queryByText("Puoi cambiarlo.")).toBeNull();
  });

  it("AC10 cambiando voce il nome proposto segue; un nome scritto a mano resta", async () => {
    render(sheet({ reservations: [reservation("i1", "Famiglia Verdi")] }));
    const select = screen.getByLabelText("Per quale voce *");
    const giver = screen.getByLabelText("Da chi *") as HTMLInputElement;
    expect(giver.value).toBe("");
    await userEvent.selectOptions(select, "i1");
    expect(giver.value).toBe("Famiglia Verdi");
    await userEvent.selectOptions(select, "Fuori lista");
    expect(giver.value).toBe("");
    await userEvent.type(giver, "Anna");
    await userEvent.selectOptions(select, "i1");
    expect(giver.value).toBe("Anna");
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
        changedByName: "Jolanda",
        changedAt: "2027-03-09T10:00:00Z",
      },
    });
    const editing = gift("r2", { itemId: null, what: "Busta", giver: "Anna" });
    render(sheet({ editing }));
    await userEvent.type(screen.getByLabelText("Da chi *"), " Rossi");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await userEvent.click(await screen.findByRole("button", { name: "Vedi cosa è cambiato" }));
    expect(await screen.findByText("Ringraziato il 2 mar 2027")).toBeTruthy();
  });

  it("AC6 una data nel futuro è rifiutata e non salva", async () => {
    render(sheet());
    await userEvent.selectOptions(screen.getByLabelText("Per quale voce *"), "Fuori lista");
    await userEvent.type(screen.getByLabelText("Da chi *"), "Anna");
    await userEvent.type(screen.getByLabelText("Cosa *"), "Busta");
    fireEvent.change(screen.getByLabelText("Data *"), { target: { value: "2027-03-11" } });
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(screen.getAllByText("Scrivi una data che non sia nel futuro.").length).toBeGreaterThan(
      0,
    );
    expect(mocks.add).not.toHaveBeenCalled();
  });

  it("AC6 Da chi propone i nomi di invitati e gruppi", () => {
    render(sheet());
    const options = [...document.querySelectorAll("#received-givers option")];
    expect(options.map((o) => o.getAttribute("value"))).toEqual(["Anna Rossi"]);
  });

  it("AC6 dopo il salvataggio il toast Segnato come ricevuto offre Vedi", async () => {
    mocks.add.mockResolvedValue({ ok: true, data: { receivedId: "n1" } });
    const onView = vi.fn();
    const onOpenChange = vi.fn();
    render(sheet({ onView, onOpenChange, initialItemId: "i1" }));
    await userEvent.type(screen.getByLabelText("Da chi *"), "Anna");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    const [text, options] = mocks.toast.mock.calls[0] as [
      string,
      { action: { label: string; onClick: () => void } },
    ];
    expect(text).toBe("Segnato come ricevuto");
    expect(options.action.label).toBe("Vedi");
    options.action.onClick();
    expect(onView).toHaveBeenCalledWith("n1");
  });

  it("AC7 modificare un ricevuto usa lo stesso modulo e invia i nuovi valori", async () => {
    mocks.update.mockResolvedValue(ok(4));
    const onOpenChange = vi.fn();
    const editing = gift("r2", { itemId: null, what: "Busta", giver: "Anna" });
    render(sheet({ editing, onOpenChange }));
    await userEvent.type(screen.getByLabelText("Da chi *"), " Rossi");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(mocks.update).toHaveBeenCalledWith({
      id: "r2",
      version: 3,
      itemId: null,
      giver: "Anna Rossi",
      what: "Busta",
      amountCents: null,
      receivedOn: "2027-03-01",
      thankedOn: null,
      notes: null,
    });
    expect(mocks.toast).toHaveBeenCalledWith("Salvato");
  });

  it("AC11 voce già segnata come ricevuta: il messaggio sta sotto Per quale voce", async () => {
    mocks.add.mockResolvedValue({
      ok: false,
      code: "item_already_received",
      message: "È già segnato come ricevuto. Per un secondo regalo uguale scegli «Fuori lista».",
      field: "itemId",
    });
    const onOpenChange = vi.fn();
    render(sheet({ onOpenChange, initialItemId: "i1" }));
    await userEvent.type(screen.getByLabelText("Da chi *"), "Anna");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    const message = await screen.findByText(/È già segnato come ricevuto/);
    const select = screen.getByLabelText("Per quale voce *");
    expect(select.getAttribute("aria-describedby")).toContain(message.id);
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});

describe("scritture senza risposta", () => {
  const lost = () => Promise.reject(new TypeError("Failed to fetch"));

  it("ringraziato: il messaggio nomina la persona e il pulsante torna attivo", async () => {
    // The screen is read again only once the app answers the probe (REV-1).
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }));
    mocks.thank.mockImplementation(lost);
    render(<Harness received={[gift("a")]} />);
    const button = screen.getByRole("button", { name: "Segna ringraziato: Da a" });
    await userEvent.click(button);
    await waitFor(() =>
      expect(mocks.toast.error).toHaveBeenCalledWith(
        "Non so se la data del ringraziamento a Da a è stata salvata. Controlla.",
      ),
    );
    expect((button as HTMLButtonElement).disabled).toBe(false);
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
  });

  it("elimina: il messaggio nomina la persona", async () => {
    mocks.remove.mockImplementation(lost);
    render(<Harness received={[gift("a")]} />);
    await userEvent.click(screen.getByRole("button", { name: /Altre azioni/ }));
    await userEvent.click(screen.getByRole("button", { name: "Elimina" }));
    await waitFor(() =>
      expect(mocks.toast.error).toHaveBeenCalledWith(
        "Non so se l'eliminazione del regalo di Da a è stata salvata. Controlla.",
      ),
    );
  });
});
