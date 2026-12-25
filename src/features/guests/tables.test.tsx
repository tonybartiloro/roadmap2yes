// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/invitati" }));

vi.mock("sonner", async () => {
  const actual = await vi.importActual<typeof import("sonner")>("sonner");
  const toast = Object.assign(vi.fn(actual.toast), {
    error: vi.fn(),
    dismiss: actual.toast.dismiss,
  });
  return { ...actual, toast };
});

const actions = vi.hoisted(() => ({
  addGuestAction: vi.fn(),
  updateGuestAction: vi.fn(),
  assignGuestAction: vi.fn(),
  addGroupAction: vi.fn(),
  updateGroupAction: vi.fn(),
  createFamilyAction: vi.fn(),
  removeEntityAction: vi.fn(),
  restoreEntityAction: vi.fn(),
  purgeEntityAction: vi.fn(),
  emptyDeletedAction: vi.fn(),
  bulkGuestsAction: vi.fn(),
  undoBulkAction: vi.fn(),
  setPartyOnlyAction: vi.fn(),
  undoPartyAction: vi.fn(),
}));
vi.mock("./actions", () => actions);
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
// sonner captures the pointer on a toast; jsdom has no pointer capture.
HTMLElement.prototype.setPointerCapture = () => {};
vi.stubGlobal("matchMedia", (query: string) => ({
  matches: false,
  media: query,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
  dispatchEvent: () => false,
  onchange: null,
}));

import { toast, Toaster } from "sonner";
import type { GroupView, GuestView, GuestsSnapshot, TableView } from "./data";
import { GuestsScreen } from "./GuestsScreen";
import { successorTable } from "./TableOrder";
import { waitForToastTimers } from "../../../tests/support/toasts";

waitForToastTimers();

const PARTNERS = { a: "Tito", b: "Jolanda" };
const ok = <T,>(data: T) => ({ ok: true as const, data });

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
const group = (id: string, name: string, deletedAt: string | null = null): GroupView => ({
  id,
  name,
  deletedAt,
  version: 1,
});

function renderScreen(snapshot: Partial<GuestsSnapshot> = {}) {
  const full: GuestsSnapshot = { guests: [], groups: [], tables: [], ...snapshot };
  return render(
    <>
      <GuestsScreen snapshot={full} partners={PARTNERS} canWrite />
      <Toaster />
    </>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  n = 0;
});
afterEach(() => {
  toast.dismiss();
  cleanup();
  vi.useRealTimers();
});

const tbl = (
  id: string,
  name: string,
  capacity: number | null,
  deletedAt: string | null = null,
): TableView => ({
  id,
  name,
  capacity,
  deletedAt,
  version: 1,
});

describe("tables (AC14-AC16)", () => {
  it("shows the Tavoli tab with 'Crea tavolo' and no trace of tables elsewhere when there are none", async () => {
    renderScreen({ guests: [guest(), guest()] });
    expect(screen.getByRole("tab", { name: "Tavoli" })).toBeTruthy();
    // no table filter, no table field, no 'Assegna a tavolo', no summary line
    await userEvent.click(screen.getByRole("button", { name: /Filtri/ }));
    expect(screen.queryByLabelText("Tavolo")).toBeNull();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi" }));
    await userEvent.click(screen.getByRole("button", { name: "Una persona" }));
    expect(screen.queryByLabelText("Tavolo")).toBeNull();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("tab", { name: "Tavoli" }));
    expect(screen.getByText("Ti servono i tavoli? Creali quando vuoi.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Crea tavolo" })).toBeTruthy();
  });

  it("creates a table; a capacity outside 1-50 is refused in Italian", async () => {
    tableActions.addTableAction.mockResolvedValue(ok({ tableId: "t" }));
    renderScreen();
    await userEvent.click(screen.getByRole("tab", { name: "Tavoli" }));
    await userEvent.click(screen.getByRole("button", { name: "Crea tavolo" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Nome del tavolo" }), "Rossi");
    await userEvent.type(screen.getByRole("textbox", { name: "Capienza" }), "51");
    await userEvent.click(screen.getByRole("button", { name: "Crea tavolo" }));
    expect(screen.getByText(/numero intero da 1 a 50/)).toBeTruthy();
    expect(tableActions.addTableAction).not.toHaveBeenCalled();
    await userEvent.clear(screen.getByRole("textbox", { name: "Capienza" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Capienza" }), "8");
    await userEvent.click(screen.getByRole("button", { name: "Crea tavolo" }));
    await waitFor(() =>
      expect(tableActions.addTableAction).toHaveBeenCalledWith({ name: "Rossi", capacity: 8 }),
    );
  });

  it("shows seats in text, 'Oltre la capienza' without colour alone, infants apart, and the summary line", async () => {
    const t = tbl("t1", "Rossi", 2);
    const seated = [
      guest({ tableId: "t1" }),
      guest({ tableId: "t1" }),
      guest({ tableId: "t1", category: "child" }),
      guest({ tableId: "t1", category: "infant" }),
    ];
    renderScreen({ guests: seated, tables: [t] });
    expect(screen.getByText("1 tavolo oltre la capienza")).toBeTruthy();
    await userEvent.click(screen.getByRole("tab", { name: "Tavoli" }));
    const card = screen.getByTestId("table-card");
    expect(card.textContent).toContain("4 / 2 posti");
    expect(card.textContent).toContain("Oltre la capienza di 2");
    expect(card.textContent).not.toContain("non occupano posto");
  });

  it("with a table: the person sheet has the table field, the filter works, the row shows it", async () => {
    const t = tbl("t1", "Rossi", 8);
    renderScreen({
      guests: [guest({ firstName: "Mario", tableId: "t1" }), guest({ firstName: "Luca" })],
      tables: [t],
    });
    expect(screen.getByText(/Tavolo Rossi/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /Filtri/ }));
    await userEvent.selectOptions(screen.getByLabelText("Tavolo"), "none");
    expect(screen.getByTestId("guests-count").textContent).toBe("1 di 2 persone");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(
      screen.getByRole("button", { name: "Rimuovi filtro Tavolo: Senza tavolo" }),
    );
    await userEvent.click(screen.getByRole("button", { name: /^Mario Rossi/ }));
    expect((screen.getByLabelText("Tavolo") as HTMLSelectElement).value).toBe("t1");
  });

  it("assigns the selected people to a table from the bar", async () => {
    actions.bulkGuestsAction.mockResolvedValue(ok({ previous: [], changed: 2 }));
    const guests = [guest(), guest()];
    renderScreen({ guests, tables: [tbl("t1", "Rossi", 8)] });
    await userEvent.click(screen.getByRole("button", { name: "Altro" }));
    await userEvent.click(screen.getByRole("button", { name: "Seleziona" }));
    await userEvent.click(screen.getByRole("button", { name: "Seleziona tutti i 2" }));
    await userEvent.click(screen.getByRole("button", { name: "Assegna a tavolo" }));
    await userEvent.selectOptions(screen.getByLabelText("Tavolo"), "t1");
    await userEvent.click(screen.getByRole("button", { name: "Assegna" }));
    await waitFor(() =>
      expect(actions.bulkGuestsAction).toHaveBeenCalledWith({
        ids: guests.map((g) => g.id),
        op: "assign_table",
        target: "t1",
      }),
    );
  });

  it("closes every sheet after seating people, so the Annulla toast can be clicked (AC7)", async () => {
    actions.bulkGuestsAction.mockResolvedValue(ok({ previous: [], changed: 1 }));
    const mario = guest({ firstName: "Mario" });
    renderScreen({ guests: [mario], tables: [tbl("t1", "Rossi", 8)] });
    await userEvent.click(screen.getByRole("tab", { name: "Tavoli" }));
    await userEvent.click(screen.getByRole("button", { name: /^Rossi/ }));
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi persone" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Aggiungi Mario Rossi" }));
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi 1 persona" }));
    await waitFor(() => expect(actions.bulkGuestsAction).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const toastButton = await screen.findAllByRole("button", { name: "Annulla" });
    expect(toastButton.some((b) => b.closest("[data-sonner-toast]"))).toBe(true);
  });

  describe("a whole group (AC15)", () => {
    const setup = async () => {
      actions.bulkGuestsAction.mockResolvedValue(ok({ previous: [], changed: 1 }));
      const free = guest({ groupId: "g1" });
      const elsewhere = guest({ groupId: "g1", tableId: "t2" });
      renderScreen({
        guests: [free, elsewhere],
        groups: [group("g1", "Famiglia Rossi")],
        tables: [tbl("t1", "Uno", 8), tbl("t2", "Due", 8)],
      });
      await userEvent.click(screen.getByRole("tab", { name: "Tavoli" }));
      await userEvent.click(screen.getByRole("button", { name: /^Uno/ }));
      await userEvent.click(screen.getByRole("button", { name: "Aggiungi un gruppo intero" }));
      await userEvent.selectOptions(screen.getByLabelText("Gruppo"), "g1");
      await userEvent.click(screen.getByRole("button", { name: "Aggiungi il gruppo" }));
      return { free, elsewhere };
    };

    it("asks first when someone sits elsewhere, and 'Sposta' moves everybody", async () => {
      const { free, elsewhere } = await setup();
      expect(screen.getByText("1 di loro è già al tavolo Due: li sposto qui?")).toBeTruthy();
      expect(actions.bulkGuestsAction).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole("button", { name: "Sposta" }));
      await waitFor(() =>
        expect(actions.bulkGuestsAction).toHaveBeenCalledWith({
          ids: [free.id, elsewhere.id],
          op: "assign_table",
          target: "t1",
        }),
      );
    });

    it("'Lascia dove sono' seats only the people without a table", async () => {
      const { free } = await setup();
      await userEvent.click(screen.getByRole("button", { name: "Lascia dove sono" }));
      await waitFor(() =>
        expect(actions.bulkGuestsAction).toHaveBeenCalledWith({
          ids: [free.id],
          op: "assign_table",
          target: "t1",
        }),
      );
    });

    async function openGroupSheet(guests: GuestView[]) {
      renderScreen({
        guests,
        groups: [group("g1", "Famiglia Rossi")],
        tables: [tbl("t1", "Uno", 8), tbl("t2", "Due", 8)],
      });
      await userEvent.click(screen.getByRole("tab", { name: "Tavoli" }));
      await userEvent.click(screen.getByRole("button", { name: /^Uno/ }));
      await userEvent.click(screen.getByRole("button", { name: "Aggiungi un gruppo intero" }));
      await userEvent.selectOptions(screen.getByLabelText("Gruppo"), "g1");
      await userEvent.click(screen.getByRole("button", { name: "Aggiungi il gruppo" }));
    }

    it("'Lascia dove sono' with nobody free says so and closes, never a silent no-op", async () => {
      await openGroupSheet([guest({ groupId: "g1", tableId: "t2" })]);
      await userEvent.click(screen.getByRole("button", { name: "Lascia dove sono" }));
      await waitFor(() =>
        expect(toast).toHaveBeenCalledWith("Nessuno aggiunto: sono rimasti dove erano."),
      );
      expect(actions.bulkGuestsAction).not.toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: "Aggiungi il gruppo" })).toBeNull();
    });

    it("a group without people shows a note and writes nothing", async () => {
      await openGroupSheet([guest()]);
      expect(screen.getByText(/Questo gruppo non ha ancora persone/)).toBeTruthy();
      expect(actions.bulkGuestsAction).not.toHaveBeenCalled();
    });
  });

  describe("on a computer: the chosen table in the right column", () => {
    const narrow = window.matchMedia;
    beforeEach(() => {
      vi.stubGlobal("matchMedia", (query: string) => ({ ...narrow(query), matches: true }));
    });
    afterEach(() => {
      vi.stubGlobal("matchMedia", narrow);
    });

    const open = async (guests: GuestView[], tables: TableView[]) => {
      renderScreen({ guests, tables });
      await userEvent.click(screen.getByRole("tab", { name: "Tavoli" }));
    };
    const column = () => within(screen.getByTestId("table-panel"));

    it("chooses the spouses' table, then the clicked one, and the focus stays on its card", async () => {
      await open(
        [],
        [tbl("t1", "Anna", 8), { ...tbl("t2", "Zeta", null), spouses: true, shape: "rect" }],
      );
      expect(screen.getByRole("region", { name: "Zeta" })).toBeTruthy();
      const card = screen.getByRole("button", { name: /^Anna/ });
      await userEvent.click(card);
      expect(card.getAttribute("aria-current")).toBe("true");
      expect(document.activeElement).toBe(card);
      expect(screen.getByRole("region", { name: "Anna" })).toBeTruthy();
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("'Nome, forma, capienza' opens the sheet with the form only", async () => {
      await open([guest({ tableId: "t1" })], [tbl("t1", "Rossi", 8)]);
      await userEvent.click(screen.getByRole("button", { name: "Nome, forma, capienza" }));
      const sheet = within(screen.getByRole("dialog"));
      expect(sheet.getByRole("textbox", { name: "Nome del tavolo" })).toBeTruthy();
      expect(sheet.queryByRole("button", { name: "Aggiungi persone" })).toBeNull();
      expect(sheet.queryByRole("button", { name: "Elimina il tavolo" })).toBeNull();
    });

    it("a person's commands are under '⋯'", async () => {
      actions.assignGuestAction.mockResolvedValue({ ok: true, data: undefined });
      const mario = guest({ firstName: "Mario", tableId: "t1" });
      await open([mario], [tbl("t1", "Rossi", 8)]);
      await userEvent.click(column().getByRole("button", { name: "Azioni per Mario Rossi" }));
      await userEvent.click(
        screen.getByRole("menuitem", { name: "Rimuovi dal tavolo Mario Rossi" }),
      );
      expect(actions.assignGuestAction).toHaveBeenCalledWith({ guestId: mario.id, tableId: null });
    });

    it("'Apri il Tavolo …' chooses the first table with too many people", async () => {
      const seated = [1, 2, 3].map(() => guest({ tableId: "t2" }));
      await open(seated, [tbl("t1", "Anna", 8), tbl("t2", "3", 2)]);
      const strip = within(screen.getByTestId("over-strip"));
      expect(screen.getByText("Il Tavolo 3 ha una persona in più.")).toBeTruthy();
      expect(screen.getByText("3 persone per 2 posti.")).toBeTruthy();
      await userEvent.click(strip.getByRole("button", { name: "Apri il Tavolo 3" }));
      expect(screen.getByRole("region", { name: "3" })).toBeTruthy();
    });
  });

  describe("on a computer: the focus and the read-only column", () => {
    const narrow = window.matchMedia;
    beforeEach(() => {
      vi.stubGlobal("matchMedia", (query: string) => ({ ...narrow(query), matches: true }));
    });
    afterEach(() => {
      vi.stubGlobal("matchMedia", narrow);
    });

    const view = (guests: GuestView[], canWrite = true) => (
      <GuestsScreen
        snapshot={{ guests, groups: [], tables: [{ ...tbl("t1", "Rossi", 8), shape: "round" }] }}
        partners={PARTNERS}
        canWrite={canWrite}
      />
    );
    const column = () => within(screen.getByTestId("table-panel"));

    it.each([
      ["Rimuovi dal tavolo", false],
      ["Cambia posto", true],
    ])("'%s' answered late: the focus goes to the freed seat (REV2-2)", async (command, dialog) => {
      actions.assignGuestAction.mockResolvedValue({ ok: true, data: undefined });
      const mario = guest({ firstName: "Mario", tableId: "t1", seat: 1 });
      const { rerender } = render(view([mario]));
      await userEvent.click(screen.getByRole("tab", { name: "Tavoli" }));
      await userEvent.click(column().getByRole("button", { name: "Azioni per Mario Rossi" }));
      await userEvent.click(screen.getByRole("menuitem", { name: `${command} Mario Rossi` }));
      if (dialog) await userEvent.keyboard("{Escape}");
      await new Promise((done) => setTimeout(done, 400));
      rerender(view([{ ...mario, tableId: null, seat: null }]));
      await waitFor(() =>
        expect(document.activeElement?.getAttribute("aria-label")).toBe("Aggiungi al posto 1"),
      );
    });

    it("read-only: the people, no command", async () => {
      render(view([guest({ firstName: "Mario", tableId: "t1", seat: 1 })], false));
      await userEvent.click(screen.getByRole("tab", { name: "Tavoli" }));
      expect(column().getByText("Puoi guardare, non modificare.")).toBeTruthy();
      expect(column().getByRole("list", { name: "Posti" }).textContent).toContain("Mario Rossi");
      expect(column().queryByRole("button")).toBeNull();
    });
  });

  it("after a delete the column takes the next table of the list", () => {
    expect(successorTable(["a", "b", "c"], "b", ["a", "c"])).toBe("c");
    expect(successorTable(["a", "b", "c"], "c", ["a", "b"])).toBe("b");
    expect(successorTable([], null, ["a"])).toBe("a");
    expect(successorTable(["a"], "a", [])).toBeNull();
  });

  it("deleting a group for good says how many people stay without a group", async () => {
    actions.purgeEntityAction.mockResolvedValue({ ok: true, data: undefined });
    renderScreen({
      guests: [guest({ groupId: "g1" }), guest({ groupId: "g1" }), guest({ groupId: "g1" })],
      groups: [group("g1", "Famiglia Rossi", "2026-11-01T10:00:00Z")],
    });
    await userEvent.click(screen.getByRole("button", { name: "Altro" }));
    await userEvent.click(screen.getByRole("button", { name: /Eliminati di recente/ }));
    await userEvent.click(
      screen.getByRole("button", { name: "Elimina definitivamente Famiglia Rossi" }),
    );
    expect(
      within(screen.getByRole("alertdialog")).getByText(
        /Le 3 persone che ne fanno parte restano, senza gruppo\./,
      ),
    ).toBeTruthy();
  });

  it("shows a stale edit of a table as the conflict dialog", async () => {
    tableActions.updateTableAction.mockResolvedValue({
      ok: false,
      code: "conflict",
      message: "x",
      conflict: {
        current: { name: "Altro", capacity: 4, version: 3 },
        changedByName: "Jolanda",
        changedAt: new Date().toISOString(),
      },
    });
    renderScreen({ tables: [tbl("t1", "Rossi", 8)] });
    await userEvent.click(screen.getByRole("tab", { name: "Tavoli" }));
    await userEvent.click(screen.getByRole("button", { name: /^Rossi/ }));
    await userEvent.type(screen.getByRole("textbox", { name: "Nome del tavolo" }), "x");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(await screen.findByText(/Jolanda ha modificato questo elemento/)).toBeTruthy();
  });

  it("removes a person from the table with a direct assignment", async () => {
    actions.assignGuestAction.mockResolvedValue({ ok: true, data: undefined });
    const mario = guest({ firstName: "Mario", tableId: "t1" });
    renderScreen({ guests: [mario], tables: [tbl("t1", "Rossi", 8)] });
    await userEvent.click(screen.getByRole("tab", { name: "Tavoli" }));
    await userEvent.click(screen.getByRole("button", { name: /^Rossi/ }));
    await userEvent.click(screen.getByRole("button", { name: "Rimuovi dal tavolo Mario Rossi" }));
    expect(actions.assignGuestAction).toHaveBeenCalledWith({ guestId: mario.id, tableId: null });
  });

  it("deleting a table asks first and says what happens to the people", async () => {
    actions.removeEntityAction.mockResolvedValue(ok({ version: 2 }));
    renderScreen({
      guests: [guest({ tableId: "t1" }), guest({ tableId: "t1" })],
      tables: [tbl("t1", "Rossi", 8)],
    });
    await userEvent.click(screen.getByRole("tab", { name: "Tavoli" }));
    await userEvent.click(screen.getByRole("button", { name: /^Rossi/ }));
    await userEvent.click(screen.getByRole("button", { name: "Elimina il tavolo" }));
    expect(screen.getByText(/Le 2 persone restano, senza tavolo/)).toBeTruthy();
    await userEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Elimina il tavolo" }),
    );
    await waitFor(() =>
      expect(actions.removeEntityAction).toHaveBeenCalledWith({
        kind: "table",
        id: "t1",
        version: 1,
      }),
    );
  });

  it("a deleted table sends its people to 'Senza tavolo', and permanent deletion names how many", async () => {
    const deleted = "2026-11-01T10:00:00Z";
    actions.purgeEntityAction.mockResolvedValue({ ok: true, data: undefined });
    renderScreen({
      guests: [guest({ tableId: "t1" }), guest({ tableId: "t1" })],
      tables: [tbl("t1", "Rossi", 8, deleted)],
    });
    // no live table: no table text on the rows, no filter
    expect(screen.queryByText(/Tavolo Rossi/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Altro" }));
    await userEvent.click(screen.getByRole("button", { name: /Eliminati di recente/ }));
    expect(screen.getByText("2 persone, rientrano se lo ripristini")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Elimina definitivamente Rossi" }));
    expect(screen.getByText(/Le 2 persone che ne fanno parte restano, senza tavolo/)).toBeTruthy();
    await userEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Elimina definitivamente",
      }),
    );
    expect(actions.purgeEntityAction).toHaveBeenCalledWith({ kind: "table", id: "t1" });
  });
});
