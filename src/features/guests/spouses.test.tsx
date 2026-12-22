// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/invitati" }));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  Toaster: () => null,
}));

const guestActions = vi.hoisted(() => ({
  addGuestAction: vi.fn(),
  updateGuestAction: vi.fn(),
  bulkGuestsAction: vi.fn(),
  undoBulkAction: vi.fn(),
  emptyDeletedAction: vi.fn(),
  purgeEntityAction: vi.fn(),
  removeEntityAction: vi.fn(),
  restoreEntityAction: vi.fn(),
}));
vi.mock("./actions", () => guestActions);
const seatActions = vi.hoisted(() => ({
  setSeatWitnessesAction: vi.fn(),
  undoSeatWitnessesAction: vi.fn(),
  setSeatAction: vi.fn(),
  restoreSeatsAction: vi.fn(),
}));
vi.mock("./seats-actions", () => seatActions);
vi.mock("@/features/rsvp/actions", () => ({
  setResponseAction: vi.fn(),
  restoreResponsesAction: vi.fn(),
  markPresenceAction: vi.fn(),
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

import { toast } from "sonner";
import { MarkPresenceDialog } from "@/features/rsvp/MarkPresenceDialog";
import { markOutcomeText, undoneText } from "@/features/rsvp/use-presence-actions";
import { FilterChips } from "./FiltersSheet";
import { NO_FILTERS } from "@/domain/guests";
import type { GuestView, TableView } from "./data";
import { GuestRow } from "./GuestRow";
import { GuestSheet } from "./GuestSheet";
import { witnessesText, WitnessesSwitch } from "./WitnessesSwitch";
import { useGuestActions } from "./use-guest-actions";
import { SelectionBar } from "./SelectionBar";
import { renderHook } from "@testing-library/react";
import { waitForToastTimers } from "../../../tests/support/toasts";

waitForToastTimers();

const base: GuestView = {
  id: "00000000-0000-4000-8000-000000000001",
  firstName: "Anna",
  lastName: "Verdi",
  category: "adult",
  side: null,
  phone: null,
  email: null,
  notes: null,
  groupId: null,
  tableId: null,
  deletedAt: null,
  version: 3,
  witness: false,
  spouse: null,
};
const SPOUSE: GuestView = {
  ...base,
  id: "00000000-0000-4000-8000-000000000002",
  firstName: "Partner 1",
  lastName: null,
  side: "A",
  spouse: "A",
};
const TABLE: TableView = {
  id: "00000000-0000-4000-8000-0000000000a1",
  name: "Tavolo degli sposi",
  capacity: null,
  deletedAt: null,
  version: 1,
  spouses: true,
  seatWitnesses: false,
};
const PARTNERS = { a: "Tito", b: "Jolanda" };

function sheet(guest: GuestView, canWrite = true) {
  render(
    <GuestSheet
      open
      canWrite={canWrite}
      onOpenChange={vi.fn()}
      guest={guest}
      groups={[]}
      tables={[TABLE]}
      guests={[guest]}
      partners={PARTNERS}
      onDelete={vi.fn()}
      onStale={vi.fn()}
      rsvp={{ presence: "yes", response: null, invite: null, canWrite, writesReady: canWrite }}
    />,
  );
}

beforeEach(() => {
  guestActions.updateGuestAction.mockResolvedValue({ ok: true, data: { version: 4 } });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("spouses in the person sheet (AC17)", () => {
  it("locks name, group, table and deletion and says why", () => {
    sheet(SPOUSE);
    expect(screen.getByRole("textbox", { name: "Nome" })).toHaveProperty("readOnly", true);
    expect(screen.getAllByText("Il nome degli sposi si cambia in Opzioni.").length).toBe(2);
    expect(screen.getByText("Gli sposi non fanno parte di un gruppo.")).toBeTruthy();
    expect(screen.getByText("Gli sposi siedono sempre al loro tavolo.")).toBeTruthy();
    expect(screen.getByText("Gli sposi non sono testimoni.")).toBeTruthy();
    expect(screen.getByText("La presenza degli sposi è sempre Sì.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Elimina" })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Tavolo" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Testimone" })).toBeNull();
  });

  it("writes the name back as stored (null surname stays null)", async () => {
    sheet(SPOUSE);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Lato" }), "both");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(guestActions.updateGuestAction).toHaveBeenCalled());
    const sent = guestActions.updateGuestAction.mock.calls[0]![0];
    expect(sent.guest).toMatchObject({ firstName: "Partner 1", lastName: null, category: "adult" });
    expect(sent).not.toHaveProperty("witness");
    expect(sent).not.toHaveProperty("groupId");
    expect(sent).not.toHaveProperty("tableId");
  });
});

describe("witness in the person sheet (AC18, REV-20)", () => {
  it("sends witness only when the box changes", async () => {
    sheet(base);
    await userEvent.type(screen.getByRole("textbox", { name: "Cognome" }), "i");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(guestActions.updateGuestAction).toHaveBeenCalledTimes(1));
    expect(guestActions.updateGuestAction.mock.calls[0]![0]).not.toHaveProperty("witness");
  });

  it("sends witness: true when ticked", async () => {
    sheet(base);
    await userEvent.click(screen.getByRole("checkbox", { name: "Testimone" }));
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(guestActions.updateGuestAction).toHaveBeenCalledTimes(1));
    expect(guestActions.updateGuestAction.mock.calls[0]![0]).toMatchObject({ witness: true });
  });

  it("read-only people cannot change the box nor change seat", () => {
    sheet(base, false);
    expect(screen.getByRole("checkbox", { name: "Testimone" })).toHaveProperty("disabled", true);
    expect(screen.queryByRole("button", { name: "Cambia posto" })).toBeNull();
  });

  it("offers Cambia posto to who can write", () => {
    sheet(base);
    expect(screen.getByRole("button", { name: "Cambia posto" })).toBeTruthy();
  });
});

describe("marks and filter", () => {
  function row(guest: GuestView) {
    render(
      <ul>
        <GuestRow
          guest={guest}
          partners={PARTNERS}
          groupLabel={null}
          selecting={false}
          selected={false}
          onSelect={vi.fn()}
          onOpen={vi.fn()}
        />
      </ul>,
    );
  }
  it("a spouse row says Sposi, a witness row says Testimone", () => {
    row(SPOUSE);
    expect(screen.getByRole("button").textContent).toContain("Sposi");
    cleanup();
    row({ ...base, witness: true });
    expect(screen.getByRole("button").textContent).toContain("Testimone");
  });

  it("the Testimoni filter has a removable chip", async () => {
    const onChange = vi.fn();
    render(
      <FilterChips
        filters={{ ...NO_FILTERS, witnesses: true }}
        groups={[]}
        partners={PARTNERS}
        onChange={onChange}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Rimuovi filtro Testimoni" }));
    expect(onChange).toHaveBeenCalledWith({ ...NO_FILTERS, witnesses: false });
  });
});

describe("WitnessesSwitch (AC19)", () => {
  const W1: GuestView = { ...base, id: "00000000-0000-4000-8000-0000000000b1", witness: true };
  const W2: GuestView = {
    ...base,
    id: "00000000-0000-4000-8000-0000000000b2",
    witness: true,
    tableId: "00000000-0000-4000-8000-0000000000c1",
  };

  it("texts", () => {
    expect(witnessesText(0, 0)).toBe("Nessun testimone: segnalo dalla scheda di una persona.");
    expect(witnessesText(3, 0)).toBe("3 testimoni");
    expect(witnessesText(2, 1)).toBe("3 testimoni, 1 siede già a un altro tavolo");
    expect(witnessesText(0, 1)).toBe("1 testimone siede già a un altro tavolo");
    expect(witnessesText(0, 2)).toBe("2 testimoni siedono già ad altri tavoli");
  });

  it("renders nothing for another table", () => {
    const { container } = render(
      <WitnessesSwitch table={{ ...TABLE, spouses: false }} guests={[]} canEdit />,
    );
    expect(container.innerHTML).toBe("");
  });

  it("on with nobody elsewhere: seats the witnesses without a table, Annulla puts them back", async () => {
    const change = { previous: [], previousOn: false, changed: 1 };
    seatActions.setSeatWitnessesAction.mockResolvedValue({ ok: true, data: change });
    render(<WitnessesSwitch table={TABLE} guests={[W1]} canEdit />);
    await userEvent.click(screen.getByRole("switch"));
    await waitFor(() =>
      expect(seatActions.setSeatWitnessesAction).toHaveBeenCalledWith({
        tableId: TABLE.id,
        on: true,
        move: [W1.id],
      }),
    );
    expect(toast).toHaveBeenCalled();
  });

  it("on with witnesses elsewhere asks Sposta / Lascia dove sono", async () => {
    seatActions.setSeatWitnessesAction.mockResolvedValue({
      ok: true,
      data: { previous: [], previousOn: false, changed: 2 },
    });
    render(<WitnessesSwitch table={TABLE} guests={[W1, W2]} canEdit />);
    await userEvent.click(screen.getByRole("switch"));
    expect(seatActions.setSeatWitnessesAction).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Lascia dove sono" }));
    await waitFor(() =>
      expect(seatActions.setSeatWitnessesAction).toHaveBeenCalledWith({
        tableId: TABLE.id,
        on: true,
        move: [W1.id],
      }),
    );
    cleanup();
    seatActions.setSeatWitnessesAction.mockClear();
    render(<WitnessesSwitch table={TABLE} guests={[W1, W2]} canEdit />);
    await userEvent.click(screen.getByRole("switch"));
    await userEvent.click(screen.getByRole("button", { name: "Sposta" }));
    await waitFor(() =>
      expect(seatActions.setSeatWitnessesAction.mock.calls[0]![0].move).toEqual([W1.id, W2.id]),
    );
  });

  it("off: toast with Annulla; read-only disables the switch", async () => {
    seatActions.setSeatWitnessesAction.mockResolvedValue({
      ok: true,
      data: { previous: [], previousOn: true, changed: 1 },
    });
    render(<WitnessesSwitch table={{ ...TABLE, seatWitnesses: true }} guests={[W1]} canEdit />);
    await userEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(vi.mocked(toast).mock.calls[0]![0]).toBe("I testimoni sono senza tavolo.");
    cleanup();
    render(<WitnessesSwitch table={TABLE} guests={[]} canEdit={false} />);
    expect(screen.getByRole("switch")).toHaveProperty("disabled", true);
    expect(screen.getByText("Puoi guardare, non modificare.")).toBeTruthy();
  });
});

describe("bulk Segna presenza skips the spouses (AC17)", () => {
  it("says how many, and refuses when everybody is a spouse", () => {
    const { unmount } = render(
      <MarkPresenceDialog
        ids={["a", "b", "s1", "s2"]}
        spouseIds={new Set(["s1", "s2"])}
        responses={[]}
        onOpenChange={vi.fn()}
      />,
    );
    expect(screen.getByText("Segna presenza di 2 persone")).toBeTruthy();
    expect(screen.getByText("2 sposi saltati.")).toBeTruthy();
    unmount();
    render(
      <MarkPresenceDialog
        ids={["s1"]}
        spouseIds={new Set(["s1"])}
        responses={[]}
        onOpenChange={vi.fn()}
      />,
    );
    expect(screen.getByText("Gli sposi non si possono includere: nessuna modifica.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Segna" })).toHaveProperty("disabled", true);
  });
});

describe("outcome and Annulla toasts name the spouses (AC17)", () => {
  it("run: spouses are told apart from the people who were gone", () => {
    const text = markOutcomeText("yes", {
      changed: 5,
      unchanged: 0,
      skipped: 3,
      skippedSpouses: 2,
    });
    expect(text).toContain("5 persone segnate Sì.");
    expect(text).toContain("1 persona non c'era più, non toccata.");
    expect(text).toContain("2 sposi saltati.");
    expect(
      markOutcomeText("yes", { changed: 1, unchanged: 0, skipped: 1, skippedSpouses: 1 }),
    ).toBe("1 persona segnata Sì. 1 sposo saltato.");
  });

  it("Annulla: left_spouses is its own sentence", () => {
    expect(undoneText(4, 3, 2)).toBe(
      "Ripristinate 4 persone. 1 è cambiata nel frattempo e non è stata toccata. 2 sposi saltati.",
    );
    expect(undoneText(4, 0)).toBe("Ripristinate 4 persone.");
  });
});

describe("bulk delete / assign skip the spouses (REV-31)", () => {
  const run = async (data: { changed: number; skipped: number }) => {
    guestActions.bulkGuestsAction.mockResolvedValue({ ok: true, data: { previous: [], ...data } });
    const { result } = renderHook(() => useGuestActions());
    await result.current.bulk("delete", ["a"], (n) => `${n} persone eliminate.`);
    return vi.mocked(toast).mock.calls.at(-1)!;
  };

  it("adds the spouses to the outcome", async () => {
    const [text, options] = await run({ changed: 38, skipped: 2 });
    expect(text).toBe("38 persone eliminate, 2 sposi saltati.");
    expect(options).toHaveProperty("action");
  });

  it("says nothing was done, with no Annulla, when only spouses were selected", async () => {
    const [text, options] = await run({ changed: 0, skipped: 2 });
    expect(text).toBe("Gli sposi non si possono includere: nessuna modifica.");
    expect(options).toBeUndefined();
  });

  it("the Annulla result says the spouses it left too", async () => {
    guestActions.undoBulkAction.mockResolvedValue({ ok: true, data: { restored: 38, skipped: 2 } });
    const [, options] = await run({ changed: 38, skipped: 2 });
    (options as unknown as { action: { onClick: () => void } }).action.onClick();
    await waitFor(() =>
      expect(vi.mocked(toast).mock.calls.at(-1)![0]).toBe(
        "Annullato: 38 persone ripristinate, 2 sposi saltati.",
      ),
    );
  });

  it("the Assegna sheets say how many spouses are left out", async () => {
    render(
      <SelectionBar
        selectedCount={40}
        filteredCount={40}
        groups={[]}
        tables={[TABLE]}
        skippedSpouses={2}
        busy={false}
        onSelectAll={vi.fn()}
        onClear={vi.fn()}
        onDone={vi.fn()}
        onAssignGroup={vi.fn()}
        onAssignTable={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Assegna a tavolo" }));
    expect(screen.getByText(/38 persone andranno al tavolo scelto/)).toBeTruthy();
    expect(screen.getByText(/2 sposi saltati\./)).toBeTruthy();
  });

  it("is unchanged without spouses", async () => {
    expect((await run({ changed: 3, skipped: 0 }))[0]).toBe("3 persone eliminate.");
  });
});

describe("witnesses switch state and copy (DESV-4, REV-35)", () => {
  it("shows the label of AC19 and counts the witnesses without a table", () => {
    const free: GuestView = { ...base, id: "00000000-0000-4000-8000-0000000000d1", witness: true };
    render(<WitnessesSwitch table={TABLE} guests={[free, { ...free, id: "x2" }]} canEdit />);
    expect(screen.getByRole("switch", { name: "Fai sedere i testimoni qui" })).toBeTruthy();
    expect(screen.getByText("2 testimoni, senza tavolo")).toBeTruthy();
  });

  it("the switch follows the last answer even if the table prop is still the old one", async () => {
    seatActions.setSeatWitnessesAction.mockResolvedValue({
      ok: true,
      data: { previous: [], previousOn: true, changed: 0 },
    });
    render(<WitnessesSwitch table={{ ...TABLE, seatWitnesses: true }} guests={[]} canEdit />);
    const toggle = screen.getByRole("switch");
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    await userEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("false"));
  });
});

describe("locked spouse fields look locked (DESV-12)", () => {
  it("both name fields are aria-readonly with the reason under each", () => {
    sheet(SPOUSE);
    expect(screen.getByRole("textbox", { name: "Nome" }).getAttribute("aria-readonly")).toBe(
      "true",
    );
    expect(screen.getByRole("textbox", { name: "Cognome" }).getAttribute("aria-readonly")).toBe(
      "true",
    );
    expect(screen.getAllByText("Il nome degli sposi si cambia in Opzioni.")).toHaveLength(2);
  });
});
