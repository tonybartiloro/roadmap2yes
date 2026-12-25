// @vitest-environment jsdom
// "Proponi i posti" (FEAT-2026-038): the button, the preview, its states and the toast. Invented names.
import { useEffect, useState } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { occupancyByTable } from "@/domain/guests";

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const actions = vi.hoisted(() => ({
  acceptSeatsAction: vi.fn(),
  undoAcceptSeatsAction: vi.fn(),
}));
vi.mock("./proposal-actions", () => actions);
vi.mock("./tables-actions", () => ({}));
vi.mock("./seats-actions", () => ({}));
vi.mock("./actions", () => ({}));

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
vi.stubGlobal("matchMedia", (query: string) => ({
  matches: false,
  media: query,
  addEventListener() {},
  removeEventListener() {},
}));

import type { GroupView, GuestView, TableView } from "./data";
import { TablesPane } from "./TablesPane";
import { undoneText } from "./use-seat-proposal";

const guest = (id: string, firstName: string, patch: Partial<GuestView> = {}): GuestView => ({
  id,
  firstName,
  lastName: "Prova",
  category: "adult",
  side: null,
  phone: null,
  email: null,
  notes: null,
  groupId: null,
  tableId: null,
  deletedAt: null,
  version: 1,
  ...patch,
});
const table = (
  id: string,
  name: string,
  capacity: number | null = 8,
  patch: Partial<TableView> = {},
): TableView => ({ id, name, capacity, deletedAt: null, version: 1, ...patch });
const group: GroupView = { id: "g", name: "Famiglia Prova", deletedAt: null, version: 1 };

interface Data {
  guests: GuestView[];
  tables: TableView[];
  answers: [string, "yes" | "no" | "pending"][] | null;
}
const base: Data = {
  guests: [
    guest("a", "Anna", { groupId: "g" }),
    guest("b", "Bruno", { groupId: "g" }),
    guest("c", "Carla", { groupId: "g", category: "child" }),
    guest("m", "Marta", { tableId: "t1" }),
  ],
  tables: [table("t1", "Tavolo 1", 8), table("s", "Sposi", 4, { spouses: true })],
  answers: [
    ["a", "yes"],
    ["b", "yes"],
  ],
};

/** What `router.refresh()` will bring: set by a test before it happens. */
let fresh: Data | null = null;
let replace: (data: Data) => void = () => {};
const onForm = vi.fn();

function Screen({ initial, canWrite = true }: { initial: Data; canWrite?: boolean }) {
  const [data, setData] = useState(initial);
  useEffect(() => {
    replace = setData;
  }, []);
  return (
    <TablesPane
      tables={data.tables}
      guests={data.guests}
      groups={[group]}
      occupancies={occupancyByTable(data.tables, data.guests)}
      presence={data.answers && new Map(data.answers.map(([id, presence]) => [id, { presence }]))}
      canWrite={canWrite}
      roomReady
      actions={{} as never}
      vista="lista"
      tableId={null}
      onTable={() => {}}
      onOpen={() => {}}
      onForm={onForm}
      onDelete={() => {}}
      onMove={() => {}}
      focusRequest={null}
      moveRequest={null}
      onFocusHandled={() => {}}
      onMoveHandled={() => {}}
    />
  );
}

async function open(data: Data = base) {
  const user = userEvent.setup();
  render(<Screen initial={data} />);
  await user.click(screen.getByRole("button", { name: "Proponi i posti" }));
  return user;
}
const sheet = () => screen.getByRole("dialog");
const person = (name: string) =>
  within(sheet()).getByRole("checkbox", { name: `${name} Prova al Tavolo 1` });
const primary = () => within(sheet()).getByRole("button", { name: /^Fai sedere/ });

beforeEach(() => {
  fresh = null;
  nav.refresh.mockImplementation(() => {
    if (fresh) replace(fresh);
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Proponi i posti", () => {
  it("is not offered to who cannot write", () => {
    render(<Screen initial={base} canWrite={false} />);
    expect(screen.queryByRole("button", { name: "Proponi i posti" })).toBeNull();
  });

  it("shows the preview, writes nothing and gives the focus back (AC1, AC5)", async () => {
    const user = await open();
    const view = within(sheet());
    expect(document.activeElement).toBe(view.getByRole("heading", { name: /Proposta per/ }));
    const card = within(view.getByRole("region", { name: "Tavolo 1" }));
    expect(card.getByText("4 / 8 posti")).toBeTruthy();
    expect(card.getByText("Famiglia Prova")).toBeTruthy();
    expect(card.getByText("Già qui: Marta Prova")).toBeTruthy();
    expect(card.getByText("bambino · in attesa")).toBeTruthy();
    expect(view.getByText("3 persone su 3, in 1 tavolo")).toBeTruthy();
    await user.click(view.getAllByRole("button", { name: "Chiudi" })[0]!);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(actions.acceptSeatsAction).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Proponi i posti" }));
  });

  it("takes out and puts back a person or a whole table (AC6)", async () => {
    const user = await open();
    await user.click(person("Bruno"));
    expect(within(sheet()).getByText("3 / 8 posti")).toBeTruthy();
    expect(primary().textContent).toBe("Fai sedere 2 persone");
    expect(person("Anna").getAttribute("aria-checked")).toBe("true");

    const all = within(sheet()).getByRole("checkbox", { name: "Tavolo 1, 3 persone proposte" });
    await user.click(all);
    expect(within(sheet()).getByText("Nessuno scelto")).toBeTruthy();
    expect((primary() as HTMLButtonElement).disabled).toBe(true);
    await user.click(all);
    expect(primary().textContent).toBe("Fai sedere 3 persone");
  });

  it("does not change while open, whatever happens behind it", async () => {
    await open();
    replace({ ...base, guests: [], tables: [] });
    await waitFor(() => expect(person("Anna")).toBeTruthy());
    expect(within(sheet()).getByText("4 / 8 posti")).toBeTruthy();
  });

  it("unticks a child left without an adult and brings them back (BR6)", async () => {
    const user = await open();
    await user.click(person("Anna"));
    expect(person("Carla").getAttribute("aria-checked")).toBe("true");
    await user.click(person("Bruno"));
    expect(person("Carla").getAttribute("aria-checked")).toBe("false");
    expect((person("Carla") as HTMLButtonElement).disabled).toBe(true);
    expect(within(sheet()).getByText("Nessuno scelto")).toBeTruthy();
    expect(
      within(sheet()).getByText("Carla resta senza un adulto del gruppo: scegliete voi."),
    ).toBeTruthy();
    await user.click(person("Anna"));
    expect(person("Carla").getAttribute("aria-checked")).toBe("true");
    expect(primary().textContent).toBe("Fai sedere 2 persone");
  });

  it("says it may already be saved after a save with no answer (AC7)", async () => {
    actions.acceptSeatsAction
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ ok: false, code: "seats_changed", message: "x" });
    const user = await open();
    await user.click(primary());
    await within(sheet()).findByRole("alert");
    await user.click(primary());
    const notice = await within(sheet()).findByRole("status");
    expect(notice.textContent).toBe("Forse erano già salvati: ricarico i tavoli.");
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("writes the ticked people, waits for the tables, closes and offers Annulla (AC6, AC8)", async () => {
    actions.acceptSeatsAction.mockResolvedValue({
      ok: true,
      data: { seated: [{ id: "a", table_id: "t1", seat: 2 }] },
    });
    actions.undoAcceptSeatsAction.mockResolvedValue({ ok: true, data: { removed: 0, kept: 1 } });
    const user = await open();
    await user.click(person("Bruno"));
    await user.click(person("Carla"));
    await user.click(primary());
    expect(actions.acceptSeatsAction).toHaveBeenCalledWith({
      items: [{ id: "a", table_id: "t1" }],
    });
    // saved, but the tables behind do not show it yet
    expect(within(sheet()).getByRole("button", { name: "Un attimo…" })).toBeTruthy();
    replace({
      ...base,
      guests: base.guests.map((g) => (g.id === "a" ? { ...g, tableId: "t1" } : g)),
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(toast.mock.calls[0]![0]).toBe("1 persona a tavola.");
    toast.mock.calls[0]![1].action.onClick();
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(2));
    expect(actions.undoAcceptSeatsAction).toHaveBeenCalledWith({
      items: [{ id: "a", table_id: "t1" }],
    });
  });

  it("makes a new proposal after seats_changed and keeps who was off (AC7)", async () => {
    actions.acceptSeatsAction.mockResolvedValue({ ok: false, code: "seats_changed", message: "x" });
    const user = await open();
    await user.click(person("Bruno"));
    fresh = {
      ...base,
      guests: base.guests.map((g) => (g.id === "a" ? { ...g, tableId: "t1" } : g)),
    };
    await user.click(primary());
    const notice = await within(sheet()).findByRole("status");
    expect(notice.textContent).toContain("non ho salvato niente e ho rifatto la proposta");
    expect(document.activeElement).toBe(notice);
    expect(within(sheet()).queryByRole("checkbox", { name: "Anna Prova al Tavolo 1" })).toBeNull();
    expect(person("Bruno").getAttribute("aria-checked")).toBe("false");
    expect(primary().textContent).toBe("Fai sedere 1 persona");
    expect((primary() as HTMLButtonElement).disabled).toBe(false);
  });

  it("keeps the choices after a failure and reloads at closing", async () => {
    actions.acceptSeatsAction.mockRejectedValue(new Error("offline"));
    const user = await open();
    await user.click(person("Bruno"));
    await user.click(primary());
    expect((await within(sheet()).findByRole("alert")).textContent).toContain("Riprova");
    expect(person("Bruno").getAttribute("aria-checked")).toBe("false");
    expect(nav.refresh).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    expect(nav.refresh).toHaveBeenCalledOnce();
  });

  it.each([
    ["answers not read", { ...base, answers: null }, /Non riesco a leggere le risposte/],
    ["nobody to seat", { ...base, guests: [] }, /Sono già tutti a tavola/],
  ])("offers no acceptance: %s (BR11)", async (_, data, text) => {
    await open(data as Data);
    expect(within(sheet()).getByText(text)).toBeTruthy();
    expect(within(sheet()).queryByRole("button", { name: /^Fai sedere/ })).toBeNull();
    expect(within(sheet()).queryByRole("button", { name: "Crea tavolo" })).toBeNull();
  });

  it("says who stays out and why, and opens today's form (AC5, BR11)", async () => {
    const user = await open({
      ...base,
      tables: [table("t1", "Tavolo 1", 1), table("n", "Tavolo 4", null)],
    });
    const view = within(sheet());
    expect(view.getByText("Non c'è un tavolo con posti liberi.")).toBeTruthy();
    expect(view.getByText("Restano fuori 3 persone")).toBeTruthy();
    expect(
      view.getByText("Famiglia Prova, 3 persone: anche dividendoli, i posti non bastano."),
    ).toBeTruthy();
    expect(view.getByText("Già pieno: Tavolo 1.")).toBeTruthy();
    expect(view.getByText("Senza capienza: Tavolo 4. Scrivetela per usarlo.")).toBeTruthy();
    expect(view.getByText(/Servono altri 3 posti/)).toBeTruthy();
    await user.click(view.getByRole("button", { name: "Crea tavolo" }));
    expect(onForm).toHaveBeenCalledWith(null);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says what Annulla could not take back (AC8)", () => {
    expect(undoneText(10, 0)).toBe("Annullato: 10 persone di nuovo senza tavolo.");
    expect(undoneText(9, 1)).toBe(
      "Annullato per 9 persone. Una nel frattempo è cambiata e resta com'è.",
    );
    expect(undoneText(1, 2)).toBe(
      "Annullato per 1 persona. 2 nel frattempo sono cambiate e restano come sono.",
    );
  });
});
