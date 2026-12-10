// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", async () => {
  const actual = await vi.importActual<typeof import("sonner")>("sonner");
  return { ...actual, toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }) };
});
const seatActions = vi.hoisted(() => ({ setSeatAction: vi.fn(), restoreSeatsAction: vi.fn() }));
vi.mock("./seats-actions", () => seatActions);
vi.mock("./actions", () => ({ assignGuestAction: vi.fn() }));
const tableActions = vi.hoisted(() => ({ addTableAction: vi.fn(), updateTableAction: vi.fn() }));
vi.mock("./tables-actions", () => tableActions);

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
const media = vi.hoisted(() => ({ desktop: false }));
vi.stubGlobal("matchMedia", (query: string) => ({
  matches: media.desktop && query.includes("768"),
  media: query,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
  dispatchEvent: () => false,
  onchange: null,
}));

import { toast } from "sonner";
import { occupancyByTable } from "@/domain/guests";
import { ChangeSeatDialog } from "./ChangeSeatDialog";
import type { GuestView, TableView } from "./data";
import { TableCard } from "./TableCard";
import { TableSheet } from "./TableSheet";
import { TablesTab } from "./TablesTab";

HTMLElement.prototype.setPointerCapture = () => {}; // vaul (Drawer) captures the pointer
const ok = <T,>(data: T) => ({ ok: true as const, data });
/** Mario (the first guest of a test) at seat 1 and Anna (the second) at seat 2 swap. */
const id = (k: number) => `00000000-0000-4000-8000-${String(k).padStart(12, "0")}`;
const swapPrevious = [
  { id: id(1), table_id: "t1", seat: 1 },
  { id: id(2), table_id: "t1", seat: 2 },
];
const actionsStub = {} as Parameters<typeof TableSheet>[0]["actions"];
let n = 0;
function guest(extra: Partial<GuestView> = {}): GuestView {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    firstName: `Nome${n}`,
    lastName: "Rossi",
    category: "adult",
    side: null,
    phone: null,
    email: null,
    notes: null,
    groupId: null,
    tableId: null,
    deletedAt: null,
    version: 1,
    ...extra,
  };
}
const table = (id: string, name: string, extra: Partial<TableView> = {}): TableView => ({
  id,
  name,
  capacity: 4,
  shape: "round",
  deletedAt: null,
  version: 1,
  ...extra,
});

function renderSheet(
  t: TableView,
  guests: GuestView[],
  extra: Partial<Parameters<typeof TableSheet>[0]> = {},
  others: TableView[] = [],
) {
  const tables = [t, ...others];
  const props = {
    table: t,
    occupancy: occupancyByTable(tables, guests).get(t.id) ?? null,
    tables,
    members: guests.filter((g) => g.tableId === t.id),
    guests,
    groups: [],
    actions: actionsStub,
    onClose: vi.fn(),
    onDelete: vi.fn(),
    onStale: vi.fn(),
    ...extra,
  };
  render(<TableSheet {...props} />);
  return props;
}

beforeEach(() => {
  vi.clearAllMocks();
  n = 0;
  media.desktop = false;
});
afterEach(cleanup);

describe("seat list (AC20)", () => {
  it("numbers the seats, shows the free ones, and infants take a seat", () => {
    const t = table("t1", "Rossi");
    renderSheet(t, [
      guest({ firstName: "Mario", tableId: "t1", seat: 1 }),
      guest({ firstName: "Sara", tableId: "t1", seat: 3, category: "infant" }),
    ]);
    const list = screen.getByRole("list", { name: "Posti" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(4);
    expect(rows[0]!.textContent).toContain("1 · Mario Rossi");
    expect(rows[1]!.textContent).toContain("2 · libero");
    expect(within(rows[1]!).getByRole("button", { name: "Aggiungi" })).toBeTruthy();
    expect(rows[2]!.textContent).toContain("Neonato");
    expect(screen.getByText("2 / 4 posti.")).toBeTruthy();
    expect(screen.queryByText(/non occupano posto/)).toBeNull();
  });

  it("puts people beyond the seats under 'Senza posto' with 'Oltre la capienza'", () => {
    renderSheet(table("t1", "Rossi", { capacity: 1 }), [
      guest({ firstName: "Mario", tableId: "t1", seat: 1 }),
      guest({ firstName: "Anna", tableId: "t1", seat: null }),
    ]);
    const section = screen.getByRole("heading", { name: "Senza posto (1)" }).closest("section")!;
    expect(within(section).getByText("Oltre la capienza")).toBeTruthy();
    expect(within(section).getByRole("button", { name: /Cambia posto Anna/ })).toBeTruthy();
  });

  it("wedding-party table: seats 1 and 2 labelled for the spouses, no capacity, no Elimina, witnesses slot", () => {
    const t = table("t1", "Tavolo degli sposi", { capacity: null, shape: "rect", spouses: true });
    renderSheet(
      t,
      [guest({ firstName: "Partner 1", lastName: null, tableId: "t1", seat: 1, spouse: "A" })],
      { witnesses: <p>SLOT-TESTIMONI</p> },
    );
    expect(screen.getAllByText("Posto degli sposi")).toHaveLength(1); // seat 2, empty
    const seat2 = screen.getByRole("list", { name: "Posti" }).querySelectorAll("li")[1]!;
    expect(seat2.textContent).toContain("2 · libero");
    expect(screen.queryByRole("textbox", { name: "Capienza" })).toBeNull();
    expect(screen.getByText("Un posto per ogni persona.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Elimina il tavolo" })).toBeNull();
    expect(screen.getByText("Il tavolo degli sposi non si elimina.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Rimuovi dal tavolo Partner 1/ })).toBeNull();
    expect(screen.getByText("SLOT-TESTIMONI")).toBeTruthy();
  });

  it("read only: everything visible, nothing to edit", () => {
    renderSheet(table("t1", "Rossi"), [guest({ tableId: "t1", seat: 1 })], { readOnly: true });
    expect(screen.getByText("Puoi guardare, non modificare.")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /Cambia posto|Aggiungi|Elimina|Salva/ }),
    ).toBeNull();
    expect(screen.queryByTestId("seat-handle-1")).toBeNull();
    expect(screen.getByRole("list", { name: "Posti" }).textContent).toContain("1 · Nome1 Rossi");
  });
});

describe("shape and capacity (AC9, AC25)", () => {
  it("creates with the chosen shape; the round default is not sent", async () => {
    tableActions.addTableAction.mockResolvedValue(ok({ tableId: "t", placed: false }));
    render(
      <TableSheet
        table={null}
        occupancy={null}
        tables={[]}
        members={[]}
        guests={[]}
        groups={[]}
        actions={actionsStub}
        onClose={vi.fn()}
        onDelete={vi.fn()}
        onStale={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByRole("textbox", { name: "Nome del tavolo" }), "Zii");
    await userEvent.click(screen.getByRole("radio", { name: "Rettangolare verticale" }));
    await userEvent.click(screen.getByRole("button", { name: "Crea tavolo" }));
    await waitFor(() =>
      expect(tableActions.addTableAction).toHaveBeenCalledWith({
        name: "Zii",
        capacity: null,
        shape: "rect_v",
      }),
    );
  });

  it.each([
    [true, "Tavolo creato."],
    [false, "La sala è piena: il tavolo è in Da posizionare."],
  ])("placeOnCreate sends place and reports placed=%s", async (placed, text) => {
    tableActions.addTableAction.mockResolvedValue(ok({ tableId: "tn", placed }));
    const onCreated = vi.fn();
    render(
      <TableSheet
        table={null}
        occupancy={null}
        tables={[]}
        members={[]}
        guests={[]}
        groups={[]}
        actions={actionsStub}
        onClose={vi.fn()}
        onDelete={vi.fn()}
        onStale={vi.fn()}
        placeOnCreate
        onCreated={onCreated}
      />,
    );
    await userEvent.type(screen.getByRole("textbox", { name: "Nome del tavolo" }), "Zii");
    await userEvent.click(screen.getByRole("button", { name: "Crea tavolo" }));
    await waitFor(() =>
      expect(tableActions.addTableAction).toHaveBeenCalledWith({
        name: "Zii",
        capacity: null,
        place: true,
      }),
    );
    expect(onCreated).toHaveBeenCalledWith("tn", placed);
    expect(toast).toHaveBeenCalledWith(text);
  });

  it("without placeOnCreate no place is sent", async () => {
    tableActions.addTableAction.mockResolvedValue(ok({ tableId: "tn", placed: false }));
    render(
      <TableSheet
        table={null}
        occupancy={null}
        tables={[]}
        members={[]}
        guests={[]}
        groups={[]}
        actions={actionsStub}
        onClose={vi.fn()}
        onDelete={vi.fn()}
        onStale={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByRole("textbox", { name: "Nome del tavolo" }), "Zii");
    await userEvent.click(screen.getByRole("button", { name: "Crea tavolo" }));
    await waitFor(() =>
      expect(tableActions.addTableAction).toHaveBeenCalledWith({ name: "Zii", capacity: null }),
    );
    expect(toast).toHaveBeenCalledWith("Tavolo creato.");
  });

  it("edits the shape and sends only what changed", async () => {
    tableActions.updateTableAction.mockResolvedValue({ ok: true, data: { version: 2 } });
    renderSheet(table("t1", "Rossi"), []);
    await userEvent.click(screen.getByRole("radio", { name: "Rettangolare orizzontale" }));
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() =>
      expect(tableActions.updateTableAction).toHaveBeenCalledWith({
        tableId: "t1",
        version: 1,
        table: { name: "Rossi", capacity: 4, shape: "rect" },
      }),
    );
  });

  it("warns above Salva who loses the seat, without blocking, then counts them", async () => {
    tableActions.updateTableAction.mockResolvedValue({ ok: true, data: { version: 2 } });
    const people = [
      guest({ firstName: "Mario", tableId: "t1", seat: 3 }),
      guest({ firstName: "Anna", lastName: "Bianchi", tableId: "t1", seat: 4 }),
      guest({ firstName: "Luca", tableId: "t1", seat: 5 }),
      guest({ firstName: "Gina", tableId: "t1", seat: 6 }),
    ];
    renderSheet(table("t1", "Rossi", { capacity: 6 }), people);
    const input = screen.getByRole("textbox", { name: "Capienza" });
    await userEvent.clear(input);
    await userEvent.type(input, "2");
    expect(screen.getByText("Mario Rossi, Anna Bianchi e altri 2 perdono il posto.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("4 persone sono senza posto."));
  });
});

describe("Cambia posto (AC23)", () => {
  const setup = (extra: Partial<Parameters<typeof ChangeSeatDialog>[0]> = {}) => {
    const mario = guest({ firstName: "Mario", tableId: "t1", seat: 1 });
    const anna = guest({ firstName: "Anna", lastName: "Bianchi", tableId: "t1", seat: 2 });
    const t1 = table("t1", "Rossi");
    const t2 = table("t2", "Bianchi", { capacity: 2 });
    const far = guest({ firstName: "Pia", tableId: "t2", seat: 1 });
    const props = {
      guest: mario,
      tables: [t1, t2],
      guests: [mario, anna, far],
      onClose: vi.fn(),
      onStale: vi.fn(),
      ...extra,
    };
    render(<ChangeSeatDialog {...props} />);
    return { mario, anna, far, props };
  };

  it("lists libero / occupato / il suo posto and swaps through setSeat with the expected occupant", async () => {
    seatActions.setSeatAction.mockResolvedValue(ok({ previous: swapPrevious, swapped: true }));
    const { mario, anna, props } = setup();
    expect(screen.getByLabelText("Posto 1 · il suo posto")).toHaveProperty("disabled", true);
    expect(screen.getByLabelText("Posto 3 · libero")).toBeTruthy();
    await userEvent.click(screen.getByLabelText("Posto 2 · occupato da Anna: vi scambiate"));
    await userEvent.click(screen.getByRole("button", { name: "Conferma" }));
    await waitFor(() =>
      expect(seatActions.setSeatAction).toHaveBeenCalledWith({
        guestId: mario.id,
        tableId: "t1",
        seat: 2,
        expected: anna.id,
      }),
    );
    expect(toast).toHaveBeenCalledWith(
      "Mario Rossi al posto 2, Anna Bianchi al posto 1.",
      expect.objectContaining({ duration: expect.any(Number) }),
    );
    expect(props.onClose).toHaveBeenCalled();
  });

  it("undo through the toast restores both people", async () => {
    const previous = [{ id: "m", table_id: "t1", seat: 1 }];
    seatActions.setSeatAction.mockResolvedValue(ok({ previous, swapped: false }));
    seatActions.restoreSeatsAction.mockResolvedValue(ok({ restored: 1 }));
    setup();
    await userEvent.click(screen.getByLabelText("Posto 3 · libero"));
    await userEvent.click(screen.getByRole("button", { name: "Conferma" }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    const options = vi.mocked(toast).mock.calls[0]![1] as unknown as {
      duration: number;
      action: { onClick: () => void };
    };
    expect(options.duration).toBeGreaterThanOrEqual(8000);
    options.action.onClick();
    await waitFor(() => expect(seatActions.restoreSeatsAction).toHaveBeenCalledWith({ previous }));
  });

  it.each([
    ["seat_taken", "Il posto 3 è appena stato occupato."],
    ["seat_out_of_range", "Quel posto non c'è più: la capienza è cambiata."],
    ["seat_spouse", "Gli sposi siedono sempre al loro tavolo."],
    ["table_deleted", "Questo tavolo è stato eliminato: scegline un altro."],
  ])("shows the message of %s and asks the screen to reload when stale", async (code, message) => {
    seatActions.setSeatAction.mockResolvedValue({ ok: false, code, message });
    const { props } = setup();
    await userEvent.click(screen.getByLabelText("Posto 3 · libero"));
    await userEvent.click(screen.getByRole("button", { name: "Conferma" }));
    expect((await screen.findByRole("alert")).textContent).toBe(message);
    expect(props.onClose).not.toHaveBeenCalled();
    expect(props.onStale === undefined ? 0 : vi.mocked(props.onStale!).mock.calls.length).toBe(
      code === "seat_spouse" ? 0 : 1,
    );
  });

  it("changes table: another table, its own seats", async () => {
    setup();
    await userEvent.selectOptions(screen.getByLabelText("Tavolo"), "t2");
    expect(screen.getByLabelText("Posto 1 · occupato da Pia: vi scambiate")).toBeTruthy();
    expect(screen.getByLabelText("Posto 2 · libero")).toBeTruthy();
    expect(screen.queryByLabelText(/Posto 3/)).toBeNull();
  });

  it("a spouse can only pick the wedding-party table", () => {
    const sposi = table("ts", "Tavolo degli sposi", {
      capacity: null,
      shape: "rect",
      spouses: true,
    });
    const partner = guest({ firstName: "Partner 1", tableId: "ts", seat: 1, spouse: "A" });
    render(
      <ChangeSeatDialog
        guest={partner}
        tables={[table("t1", "Rossi"), sposi]}
        guests={[partner]}
        onClose={vi.fn()}
      />,
    );
    const select = screen.getByLabelText("Tavolo") as HTMLSelectElement;
    expect([...select.options].map((o) => o.text)).toEqual(["Tavolo degli sposi"]);
    expect(screen.getByText("Gli sposi siedono sempre al loro tavolo.")).toBeTruthy();
    expect(screen.getByLabelText("Posto 2 · libero · posto degli sposi")).toBeTruthy();
  });

  it("is a Dialog from 768 px and a Drawer below", () => {
    media.desktop = true;
    setup();
    expect(screen.getByRole("dialog").getAttribute("data-slot")).toBe("dialog-content");
  });
});

describe("panel layout and toasts over the modal (DESV-1, REV-32)", () => {
  it("the name of a seat row keeps a floor width so it never collapses beside the buttons", () => {
    renderSheet(table("t1", "Rossi"), [
      guest({ firstName: "Mario", tableId: "t1", seat: 1 }),
      guest({ firstName: "Anna", tableId: "t1", seat: null }),
    ]);
    const row = screen.getByRole("list", { name: "Posti" }).querySelectorAll("li")[0]!;
    const name = [...row.querySelectorAll("span")].find((s) => s.textContent?.includes("Mario"))!;
    expect(name.className).toContain("min-w-[10rem]");
    expect(name.className).toContain("basis-40");
    expect(name.className).not.toContain("min-w-0");
    expect(row.className).toContain("flex-wrap");
    const lost = screen.getByRole("heading", { name: /Senza posto/ }).closest("section")!;
    const lostName = [...lost.querySelectorAll("span")].find((s) =>
      s.textContent?.includes("Anna"),
    )!;
    expect(lostName.className).toContain("basis-40");
  });

  it("the helper options keep the toast clickable, with the undo duration", async () => {
    const { toastOverModal, undoToastOverModal } = await import("./toast-over-modal");
    expect(toastOverModal.style).toEqual({ pointerEvents: "auto" });
    expect(undoToastOverModal.style).toEqual({ pointerEvents: "auto" });
    expect(undoToastOverModal.duration).toBeGreaterThanOrEqual(8000);
  });

  it("the seat toast carries the pointer-events style", async () => {
    seatActions.setSeatAction.mockResolvedValue(
      ok({ previous: [{ id: id(1), table_id: "t1", seat: 1 }], swapped: false }),
    );
    const mario = guest({ firstName: "Mario", tableId: "t1", seat: 1 });
    render(
      <ChangeSeatDialog
        guest={mario}
        tables={[table("t1", "Rossi")]}
        guests={[mario]}
        onClose={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByLabelText("Posto 2 · libero"));
    await userEvent.click(screen.getByRole("button", { name: "Conferma" }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ style: { pointerEvents: "auto" } }),
      ),
    );
  });
});

describe("drag between seats in the panel (AC22)", () => {
  it("shows 'Scambia con Anna' on the target and swaps on release, with Annulla", async () => {
    seatActions.setSeatAction.mockResolvedValue(ok({ previous: swapPrevious, swapped: true }));
    const mario = guest({ firstName: "Mario", tableId: "t1", seat: 1 });
    const anna = guest({ firstName: "Anna", lastName: "Bianchi", tableId: "t1", seat: 2 });
    renderSheet(table("t1", "Rossi"), [mario, anna]);
    const target = screen.getByRole("list", { name: "Posti" }).querySelectorAll("li")[1]!;
    document.elementFromPoint = () => target;
    const handle = screen.getByTestId("seat-handle-1");
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1, pointerType: "touch" });
    fireEvent.pointerMove(handle, { clientX: 0, clientY: 40, pointerId: 1, pointerType: "touch" });
    expect(await screen.findByText("Scambia con Anna")).toBeTruthy();
    fireEvent.pointerUp(handle, { clientX: 0, clientY: 40, pointerId: 1, pointerType: "touch" });
    await waitFor(() =>
      expect(seatActions.setSeatAction).toHaveBeenCalledWith({
        guestId: mario.id,
        tableId: "t1",
        seat: 2,
        expected: anna.id,
      }),
    );
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        "Mario Rossi al posto 2, Anna Bianchi al posto 1.",
        expect.objectContaining({ action: expect.objectContaining({ label: "Annulla" }) }),
      ),
    );
  });

  it("does nothing under the 4 px threshold, and Esc cancels", async () => {
    const mario = guest({ firstName: "Mario", tableId: "t1", seat: 1 });
    renderSheet(table("t1", "Rossi"), [mario]);
    const target = screen.getByRole("list", { name: "Posti" }).querySelectorAll("li")[2]!;
    document.elementFromPoint = () => target;
    const handle = screen.getByTestId("seat-handle-1");
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 0, clientY: 2, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 0, clientY: 2, pointerId: 1 });
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 0, clientY: 50, pointerId: 1 });
    expect(await screen.findByText("Libero")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByText("Libero")).toBeNull());
    expect(seatActions.setSeatAction).not.toHaveBeenCalled();
  });
});

describe("Elenco (AC10)", () => {
  it("the card shows shape and 'N / M posti' with infants counted; the list leads with the spouses and hints", () => {
    const sposi = table("ts", "Tavolo degli sposi", {
      capacity: null,
      shape: "rect",
      spouses: true,
    });
    const rossi = table("t1", "Rossi", { capacity: 2 });
    const guests = [
      guest({ tableId: "t1", seat: 1 }),
      guest({ tableId: "t1", seat: 2, category: "infant" }),
    ];
    render(
      <TablesTab
        tables={[rossi, sposi]}
        occupancies={occupancyByTable([rossi, sposi], guests)}
        onCreate={vi.fn()}
        onOpen={vi.fn()}
      />,
    );
    const cards = screen.getAllByTestId("table-card");
    expect(cards[0]!.textContent).toContain("Tavolo degli sposi");
    expect(cards[0]!.textContent).toContain("Rettangolare orizzontale");
    expect(cards[1]!.textContent).toContain("2 / 2 posti");
    expect(cards[1]!.textContent).toContain("Rotondo");
    expect(screen.getByText("Ti servono altri tavoli? Creali quando vuoi.")).toBeTruthy();
  });

  it("read only: no 'Crea tavolo' and no hint", () => {
    const rossi = table("t1", "Rossi");
    render(
      <TablesTab
        tables={[rossi]}
        occupancies={occupancyByTable([rossi], [])}
        onCreate={vi.fn()}
        onOpen={vi.fn()}
        readOnly
      />,
    );
    expect(screen.queryByRole("button", { name: "Crea tavolo" })).toBeNull();
    expect(screen.queryByText(/Ti servono altri tavoli/)).toBeNull();
  });

  it("occupancy leaves party-only people out", () => {
    const t = table("t1", "Rossi", { capacity: 2 });
    const guests = [guest({ tableId: "t1" }), guest({ tableId: "t1", partyOnly: true })];
    expect(occupancyByTable([t], guests).get("t1")!.seated).toBe(1);
  });

  it("TableCard says nothing about infants not taking a seat", () => {
    const t = table("t1", "Rossi");
    const o = occupancyByTable([t], [guest({ tableId: "t1", category: "infant" })]).get("t1")!;
    render(<TableCard table={t} occupancy={o} onOpen={vi.fn()} />);
    expect(screen.getByTestId("table-card").textContent).not.toContain("neonat");
  });
});

describe("Sala without party-only people (R-10, AC6)", () => {
  const bulk = vi.fn();
  const party = (extra: Partial<GuestView> = {}) => guest({ partyOnly: true, ...extra });
  const open = async (name: string, guests: GuestView[], groups = [] as never[]) => {
    bulk.mockImplementation(async (_op, _ids, message: (n: number) => string) => {
      message(0);
      return true;
    });
    renderSheet(table("t1", "Rossi"), guests, {
      groups,
      actions: { bulk } as unknown as typeof actionsStub,
    });
    await userEvent.click(screen.getByRole("button", { name: name }));
  };
  const group = { id: "gp", name: "Colleghi", deletedAt: null, version: 1 };

  it("'Aggiungi persone' never lists them and says how many have no table", async () => {
    await open("Aggiungi persone", [
      guest({ firstName: "Libero" }),
      party({ firstName: "Festa" }),
      party({ firstName: "Festa2" }),
    ]);
    expect(screen.getByRole("checkbox", { name: "Aggiungi Libero Rossi" })).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /Festa/ })).toBeNull();
    expect(screen.getByText("2 persone solo al party non hanno tavolo.")).toBeTruthy();
  });

  it("a group made only of party people is disabled with the reason", async () => {
    await open("Aggiungi un gruppo intero", [party({ groupId: "gp" }), party({ groupId: "gp" })], [
      group,
    ] as never[]);
    const option = screen.getByRole("option", { name: /Colleghi/ }) as HTMLOptionElement;
    expect(option.disabled).toBe(true);
    expect(option.textContent).toContain("Sono tutti solo al party.");
  });

  it("a mixed group seats only the others, with the outcome text", async () => {
    const a = guest({ groupId: "gp" });
    await open(
      "Aggiungi un gruppo intero",
      [a, party({ groupId: "gp" }), party({ groupId: "gp" })],
      [group] as never[],
    );
    await userEvent.selectOptions(screen.getByRole("combobox"), "gp");
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi il gruppo" }));
    expect(bulk).toHaveBeenCalledWith("assign_table", [a.id], expect.any(Function), "t1");
    const message = bulk.mock.calls[0]![2] as (n: number) => string;
    expect(message(3)).toBe("Aggiunte 3 persone; 2 solo al party non hanno posto.");
  });

  it("a mixed group with nobody left to seat still says how many have no seat", async () => {
    await open(
      "Aggiungi un gruppo intero",
      [guest({ groupId: "gp", tableId: "t1" }), party({ groupId: "gp" }), party({ groupId: "gp" })],
      [group] as never[],
    );
    await userEvent.selectOptions(screen.getByRole("combobox"), "gp");
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi il gruppo" }));
    expect(bulk).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      "Nessuno aggiunto: sono rimasti dove erano; 2 solo al party non hanno posto.",
    );
  });

  it("the witnesses switch does not count party-only witnesses", async () => {
    const { WitnessesSwitch } = await import("./WitnessesSwitch");
    render(
      <WitnessesSwitch
        table={{ id: "ts", spouses: true, seatWitnesses: false }}
        guests={[guest({ witness: true }), party({ witness: true })]}
        canEdit
      />,
    );
    expect(screen.getByText("1 testimone, senza tavolo")).toBeTruthy();
  });
});
