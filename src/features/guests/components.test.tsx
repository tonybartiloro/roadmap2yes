// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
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
const rsvpActions = vi.hoisted(() => ({
  createLinksAction: vi.fn(),
  getLinkUrlAction: vi.fn(),
  rotateLinkAction: vi.fn(),
  revokeLinkAction: vi.fn(),
  markSharedAction: vi.fn(),
  unmarkSharedAction: vi.fn(),
  setGroupModeAction: vi.fn(),
  setSplitAction: vi.fn(),
  setNameOrderAction: vi.fn(),
}));
vi.mock("@/features/rsvp/actions", () => rsvpActions);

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
import { LoadError } from "@/app/(app)/invitati/LoadError";
import { groupAccessibleName, type RsvpLink, type RsvpSnapshot } from "@/features/rsvp/view";
import type { GroupView, GuestView, GuestsSnapshot, TableView } from "./data";
import { GroupHeader } from "./GroupHeader";
import { GuestsScreen, type RsvpProps } from "./GuestsScreen";
import { SelectionBar } from "./SelectionBar";
import { SELECTION_TOO_LARGE } from "./schemas";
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

const people = () => [
  guest({ firstName: "Mario", side: "A" }),
  guest({ firstName: "Luca", side: "A", category: "child" }),
  guest({ firstName: "Sara", lastName: "Bianchi", side: "B", category: "infant" }),
  guest({ firstName: "Anna", lastName: "Verdi", side: "both" }),
  guest({ firstName: "Paolo", lastName: "Neri" }),
  guest({ firstName: "Gone", deletedAt: "2026-11-01T10:00:00Z" }),
];

describe("summary and empty state (AC1, AC8)", () => {
  it("shows the empty state with the add action", () => {
    renderScreen();
    expect(screen.getByRole("heading", { name: "Ancora nessun invitato" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Aggiungi invitato" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Aiuto" })).toBeTruthy();
  });

  it("the empty state says 'Aggiungili uno alla volta.' with one single button (AC5)", () => {
    renderScreen();
    expect(screen.getByText("Aggiungili uno alla volta.")).toBeTruthy();
    const region = screen.getByRole("heading", { name: "Ancora nessun invitato" }).parentElement!;
    expect(within(region).getAllByRole("button").length).toBe(1);
    expect(screen.queryByRole("button", { name: /import/i })).toBeNull();
  });

  it("the empty state is the same with only the two spouses (AC5)", () => {
    renderScreen({
      guests: [
        guest({ firstName: "Tito", spouse: "A" }),
        guest({ firstName: "Jolanda", spouse: "B" }),
      ],
    });
    expect(screen.getByRole("heading", { name: "Ancora nessun invitato" })).toBeTruthy();
    expect(screen.getByText("Aggiungili uno alla volta.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /import/i })).toBeNull();
  });

  it("counts infants in the total, never counts deleted, and splits by side", async () => {
    renderScreen({ guests: people() });
    expect(screen.getByTestId("guests-summary").textContent).toContain(
      "5 persone · 3 adulti · 1 bambino · 1 neonato",
    );
    await userEvent.click(screen.getByRole("button", { name: "Per lato" }));
    expect(screen.getByTestId("side-A").textContent).toContain("Tito: 2 persone");
    expect(screen.getByTestId("side-none").textContent).toContain("Non indicato: 1 persona");
  });
});

describe("row accessible name (WCAG 2.5.3)", () => {
  it("is the visible text in order (name, type, group, side), with no aria-label", () => {
    renderScreen({
      guests: [guest({ firstName: "Luca", category: "child", side: "A", groupId: "g1" })],
      groups: [group("g1", "Famiglia Rossi")],
    });
    const row = screen.getByRole("button", { name: /^Luca Rossi/ });
    expect(row.hasAttribute("aria-label")).toBe(false);
    expect(row.textContent).toBe("Luca Rossi Bambino · Tito");
  });
});

describe("desktop columns (design 7, DES-03)", () => {
  const headers = (container: HTMLElement) =>
    [...container.querySelectorAll("[aria-hidden=true].md\\:grid > span")].map(
      (s) => s.textContent,
    );
  it("shows the column header once for the whole grouped list, and keeps the separators in the DOM (REV-60, REV-62)", () => {
    const { container } = renderScreen({
      guests: [
        guest({ firstName: "Luca", category: "child", side: "A", groupId: "g1" }),
        guest({ firstName: "Anna", side: "B", groupId: "g2" }),
      ],
      groups: [group("g1", "Famiglia Rossi"), group("g2", "Famiglia Verdi")],
    });
    expect(container.querySelectorAll("[aria-hidden=true].md\\:grid")).toHaveLength(1);
    const sep = screen.getByRole("button", { name: /^Luca Rossi/ }).querySelector(".md\\:sr-only");
    expect(sep?.textContent).toBe("·");
  });

  it("grouped list: Nome, Tipo, Lato columns (no group column: the heading is the group)", () => {
    const { container } = renderScreen({
      guests: [guest({ firstName: "Luca", category: "child", side: "A", groupId: "g1" })],
      groups: [group("g1", "Famiglia Rossi")],
    });
    expect(headers(container)).toEqual(["Nome", "Tipo", "Lato"]);
    const row = screen.getByTestId("guest-row");
    expect(row.innerHTML).toContain("md:grid-cols-[minmax(8rem,1fr)_5rem_minmax(0,6.5rem)]");
    // an adult reads "Adulto" (visible from 768 px, screen reader below)
    expect(row.textContent).toContain("Bambino");
  });

  it("flat list adds the Gruppo column and shows the group in it", async () => {
    const { container } = renderScreen({
      guests: [guest({ firstName: "Luca", category: "child", side: "A", groupId: "g1" })],
      groups: [group("g1", "Famiglia Rossi")],
    });
    await userEvent.type(screen.getByRole("searchbox"), "Luca");
    expect(headers(container)).toEqual(["Nome", "Tipo", "Lato", "Gruppo"]);
    expect(screen.getByTestId("guest-row").textContent).toBe(
      "Luca Rossi Bambino · Tito · Famiglia Rossi",
    );
    expect(
      screen.getByRole("button", { name: /^Luca Rossi Bambino · Tito · Famiglia Rossi$/ }),
    ).toBeTruthy();
  });

  it("adds the Tavolo column only when a table exists, and keeps selection working", async () => {
    const { container } = renderScreen({
      guests: [guest({ firstName: "Luca", tableId: "t1" })],
      tables: [{ id: "t1", name: "Rossi", capacity: 8, deletedAt: null, version: 1 }],
    });
    expect(headers(container)).toEqual(["Nome", "Tipo", "Lato", "Tavolo"]);
    expect(screen.getByTestId("guest-row").textContent).toContain("Adulto");
    await userEvent.click(screen.getByRole("button", { name: "Altro" }));
    await userEvent.click(screen.getByRole("button", { name: "Seleziona" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Seleziona Luca Rossi" }));
    expect(screen.getByText("1 selezionato")).toBeTruthy();
    const header = container.querySelector("[aria-hidden=true].md\\:grid");
    expect(header?.className).toContain("md:pl-12");
  });
});

describe("filters (AC9)", () => {
  it("shows '2 di 5 persone' with a chip, keeps the side numbers on the total, and clears", async () => {
    renderScreen({ guests: people() });
    await userEvent.click(screen.getByRole("button", { name: /Filtri/ }));
    await userEvent.click(screen.getByRole("radio", { name: "Tito" }));
    const panel = screen.getByRole("dialog");
    await userEvent.click(within(panel).getByRole("button", { name: /Mostra 2 persone/ }));
    expect(screen.getByTestId("guests-count").textContent).toBe("2 di 5 persone");
    await userEvent.click(screen.getByRole("button", { name: "Per lato" }));
    expect(screen.getByTestId("side-A").textContent).toContain("Tito: 2 persone");
    await userEvent.click(screen.getByRole("button", { name: "Rimuovi filtro Lato: Tito" }));
    expect(screen.getByTestId("guests-count").textContent).toBe("5 persone");
  });

  it("searches by name ignoring accents and offers 'Azzera filtri' when nothing matches", async () => {
    renderScreen({ guests: [...people(), guest({ firstName: "Niccolò" })] });
    await userEvent.type(screen.getByRole("searchbox", { name: "Cerca per nome" }), "niccolo");
    expect(screen.getByTestId("guests-count").textContent).toBe("1 di 6 persone");
    await userEvent.clear(screen.getByRole("searchbox"));
    await userEvent.type(screen.getByRole("searchbox"), "zzz");
    expect(screen.getByText("Nessun invitato con questi filtri")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Azzera filtri" }));
    expect(screen.getByTestId("guests-count").textContent).toBe("6 persone");
  });
});

describe("long lists (AC5, AC12)", () => {
  it("closes groups above 100 people and shows 100 rows at a time with 'Mostra altre'", async () => {
    const many = Array.from({ length: 250 }, () => guest());
    renderScreen({ guests: many });
    expect(screen.queryAllByTestId("guest-row")).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: /Senza gruppo/ }));
    expect(screen.getAllByTestId("guest-row")).toHaveLength(100);
    await userEvent.click(
      screen.getByRole("button", { name: "Mostra altre 100 (ne restano 150)" }),
    );
    expect(screen.getAllByTestId("guest-row")).toHaveLength(200);
    await userEvent.click(screen.getByRole("button", { name: "Mostra altre 50 (ne restano 50)" }));
    expect(screen.getAllByTestId("guest-row")).toHaveLength(250);
    expect(screen.queryByRole("button", { name: /Mostra altre/ })).toBeNull();
    // counts are on the whole list, not on what is rendered
    expect(screen.getByTestId("guests-count").textContent).toBe("250 persone");
  });
});

describe("guest sheet (AC2, AC3, BR4)", () => {
  it("'Salva e aggiungi un altro' keeps type and side, clears the name and refocuses it", async () => {
    actions.addGuestAction.mockResolvedValue(ok({ guestId: "x" }));
    renderScreen();
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi invitato" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Nome" }), "Mario");
    await userEvent.type(screen.getByRole("textbox", { name: "Cognome" }), "Rossi");
    await userEvent.click(screen.getByRole("radio", { name: "Bambino" }));
    await userEvent.selectOptions(screen.getByLabelText("Lato"), "A");
    await userEvent.click(screen.getByRole("button", { name: "Salva e aggiungi un altro" }));

    await waitFor(() => expect(actions.addGuestAction).toHaveBeenCalledTimes(1));
    expect(actions.addGuestAction).toHaveBeenCalledWith({
      guest: expect.objectContaining({
        firstName: "Mario",
        lastName: "Rossi",
        category: "child",
        side: "A",
      }),
      groupId: null,
    });
    await waitFor(() =>
      expect((screen.getByRole("textbox", { name: "Nome" }) as HTMLInputElement).value).toBe(""),
    );
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Nome" }));
    expect((screen.getByRole("radio", { name: "Bambino" }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Lato") as HTMLSelectElement).value).toBe("A");
    expect(screen.getByText("Mario Rossi aggiunto")).toBeTruthy();
  });

  it("refuses an empty name with a message in Italian", async () => {
    renderScreen();
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi invitato" }));
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(screen.getByText("Scrivi il nome.")).toBeTruthy();
    expect(actions.addGuestAction).not.toHaveBeenCalled();
  });

  it("warns about a duplicate (accents ignored) without blocking the save", async () => {
    actions.addGuestAction.mockResolvedValue(ok({ guestId: "x" }));
    renderScreen({ guests: [guest({ firstName: "Niccolò", lastName: "Rossi" })] });
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi" }));
    await userEvent.click(screen.getByRole("button", { name: "Una persona" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Nome" }), "Niccolo");
    await userEvent.type(screen.getByRole("textbox", { name: "Cognome" }), "Rossi");
    expect(screen.getByText(/Hai già un Niccolò Rossi/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(actions.addGuestAction).toHaveBeenCalled());
  });

  it("shows the conflict dialog when the other partner changed the guest (AC6)", async () => {
    const mario = guest({ firstName: "Mario" });
    actions.updateGuestAction.mockResolvedValue({
      ok: false,
      code: "conflict",
      message: "x",
      conflict: {
        current: { firstName: "Marco", version: 4 },
        changedByName: "Jolanda",
        changedAt: new Date().toISOString(),
      },
    });
    renderScreen({ guests: [mario] });
    await userEvent.click(screen.getByRole("button", { name: /^Mario Rossi/ }));
    await userEvent.type(screen.getByRole("textbox", { name: "Nome" }), "o");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(await screen.findByText(/Jolanda ha modificato questo elemento/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Salva comunque" })).toBeTruthy();
  });
});

describe("delete and Annulla (AC10)", () => {
  it("keeps the Annulla button on screen at 7.9 s and restores on click", async () => {
    const mario = guest({ firstName: "Mario" });
    actions.removeEntityAction.mockResolvedValue(ok({ version: 2 }));
    actions.restoreEntityAction.mockResolvedValue(ok({ version: 3 }));
    renderScreen({ guests: [mario] });
    await userEvent.click(screen.getByRole("button", { name: /^Mario Rossi/ }));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(screen.getByRole("button", { name: "Elimina" }));

    const toastButton = await screen.findByRole("button", { name: "Annulla" });
    expect(toastButton).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(7_900);
    });
    const still = screen
      .getAllByRole("button", { name: "Annulla" })
      .find((b) => b.closest("[data-sonner-toast]"));
    expect(still).toBeTruthy();
    await user.click(still as HTMLElement);
    expect(actions.restoreEntityAction).toHaveBeenCalledWith({
      kind: "guest",
      id: mario.id,
      version: 2,
    });
  });

  it("asks before deleting a group and says what happens to the members", async () => {
    actions.removeEntityAction.mockResolvedValue(ok({ version: 2 }));
    const g = group("g1", "Famiglia Rossi");
    renderScreen({
      guests: [guest({ groupId: "g1" }), guest({ groupId: "g1" })],
      groups: [g],
    });
    await userEvent.click(screen.getByRole("button", { name: "Azioni del gruppo Famiglia Rossi" }));
    await userEvent.click(screen.getByRole("button", { name: "Elimina gruppo" }));
    expect(screen.getByText(/Le 2 persone restano, senza gruppo/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Elimina gruppo" }));
    await waitFor(() =>
      expect(actions.removeEntityAction).toHaveBeenCalledWith({
        kind: "group",
        id: "g1",
        version: 1,
      }),
    );
  });

  it("gives the focus back to the group menu button when the confirmation is cancelled", async () => {
    renderScreen({ guests: [guest({ groupId: "g1" })], groups: [group("g1", "Famiglia Rossi")] });
    const menu = screen.getByRole("button", { name: "Azioni del gruppo Famiglia Rossi" });
    await userEvent.click(menu);
    // The menu sheet closes as the confirmation opens: the button that opened it is gone.
    await userEvent.click(screen.getByRole("button", { name: "Elimina gruppo" }));
    await userEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Annulla" }),
    );
    await waitFor(() => expect(document.activeElement).toBe(menu));
  });

  it("members of a deleted group are listed under Senza gruppo", () => {
    renderScreen({
      guests: [guest({ groupId: "g1" })],
      groups: [group("g1", "Famiglia Rossi", "2026-11-01T10:00:00Z")],
    });
    expect(screen.getByRole("button", { name: /Senza gruppo/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Famiglia Rossi/ })).toBeNull();
  });
});

describe("multiple selection (AC7)", () => {
  async function startSelecting() {
    await userEvent.click(screen.getByRole("button", { name: "Altro" }));
    await userEvent.click(screen.getByRole("button", { name: "Seleziona" }));
  }

  it("selects all the filtered people and deletes them with an Annulla toast of at least 8 s", async () => {
    const all = people().filter((g) => !g.deletedAt);
    const previous = [
      { id: all[0]!.id, op: "delete", group_id: null, table_id: null, deleted: false },
    ];
    actions.bulkGuestsAction.mockResolvedValue(ok({ previous, changed: 5 }));
    actions.undoBulkAction.mockResolvedValue(ok({ restored: 5 }));
    renderScreen({ guests: [...all, guest({ deletedAt: "2026-11-01T10:00:00Z" })] });
    await startSelecting();
    expect(screen.getByRole("button", { name: "Elimina" }).hasAttribute("disabled")).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Seleziona tutti i 5" }));
    expect(screen.getByText("5 selezionati")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Elimina" }));

    await waitFor(() => expect(actions.bulkGuestsAction).toHaveBeenCalled());
    expect(actions.bulkGuestsAction).toHaveBeenCalledWith({
      ids: all.map((g) => g.id),
      op: "delete",
    });
    const [, options] = vi.mocked(toast).mock.calls.at(-1) as [
      string,
      { duration: number; action: { label: string; onClick: () => void } },
    ];
    expect(options.duration).toBeGreaterThanOrEqual(8_000);
    expect(options.action.label).toBe("Annulla");
    options.action.onClick();
    await waitFor(() => expect(actions.undoBulkAction).toHaveBeenCalledWith({ previous }));
  });

  it("explains and disables the actions above 5,000 people", () => {
    render(
      <SelectionBar
        selectedCount={5_001}
        filteredCount={6_000}
        groups={[]}
        busy={false}
        onSelectAll={() => {}}
        onClear={() => {}}
        onDone={() => {}}
        onAssignGroup={async () => true}
        onDelete={() => {}}
      />,
    );
    expect(screen.getByText(SELECTION_TOO_LARGE)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Elimina" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Assegna a gruppo" }).hasAttribute("disabled")).toBe(
      true,
    );
  });

  it("shows the server message and reloads after a partial bulk failure", async () => {
    actions.bulkGuestsAction.mockResolvedValue({
      ok: false,
      code: "partial",
      message: "Ne ho cambiati solo alcuni.",
    });
    renderScreen({ guests: [guest(), guest()] });
    await startSelecting();
    await userEvent.click(screen.getByRole("button", { name: "Seleziona tutti i 2" }));
    await userEvent.click(screen.getByRole("button", { name: "Elimina" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Ne ho cambiati solo alcuni."));
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("shows the message of a denied bulk action and does not reload", async () => {
    actions.bulkGuestsAction.mockResolvedValue({
      ok: false,
      code: "forbidden",
      message: "Non hai il permesso di farlo.",
    });
    renderScreen({ guests: [guest(), guest()] });
    await startSelecting();
    await userEvent.click(screen.getByRole("button", { name: "Seleziona tutti i 2" }));
    await userEvent.click(screen.getByRole("button", { name: "Elimina" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Non hai il permesso di farlo."));
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it("drops the selection when the filters change, so Elimina only acts on what is in view", async () => {
    renderScreen({
      guests: [
        guest({ firstName: "Mario" }),
        guest({ firstName: "Luca" }),
        guest({ firstName: "Sara" }),
      ],
    });
    await startSelecting();
    await userEvent.click(screen.getByRole("button", { name: "Seleziona tutti i 3" }));
    expect(screen.getByText("3 selezionati")).toBeTruthy();
    await userEvent.type(screen.getByRole("searchbox"), "Mario");
    await waitFor(() => expect(screen.getByText("0 selezionati")).toBeTruthy());
    expect(screen.getByRole("button", { name: "Elimina" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Seleziona tutti i 1 filtrati" })).toBeTruthy();
  });

  it("assigns the selected people to a group from the bar, with Annulla", async () => {
    actions.bulkGuestsAction.mockResolvedValue(ok({ previous: [], changed: 2 }));
    const guests = [guest(), guest()];
    renderScreen({ guests, groups: [group("g1", "Famiglia Rossi")] });
    await startSelecting();
    await userEvent.click(screen.getByRole("button", { name: "Seleziona tutti i 2" }));
    await userEvent.click(screen.getByRole("button", { name: "Assegna a gruppo" }));
    await userEvent.selectOptions(screen.getByLabelText("Gruppo"), "g1");
    await userEvent.click(screen.getByRole("button", { name: "Assegna" }));
    await waitFor(() =>
      expect(actions.bulkGuestsAction).toHaveBeenCalledWith({
        ids: guests.map((g) => g.id),
        op: "assign_group",
        target: "g1",
      }),
    );
  });

  it("does not create a second group when 'Assegna' is retried after a failure", async () => {
    actions.addGroupAction.mockResolvedValue(ok({ groupId: "g-new" }));
    actions.bulkGuestsAction
      .mockResolvedValueOnce({
        ok: false,
        code: "unknown",
        message: "Non sono riuscito a cambiarli tutti. Riprova.",
      })
      .mockResolvedValueOnce(ok({ previous: [], changed: 1 }));
    renderScreen({ guests: [guest()] });
    await startSelecting();
    await userEvent.click(screen.getByRole("button", { name: "Seleziona tutti i 1" }));
    await userEvent.click(screen.getByRole("button", { name: "Assegna a gruppo" }));
    await userEvent.selectOptions(screen.getByLabelText("Gruppo"), "Nuovo gruppo…");
    await userEvent.type(
      screen.getByRole("textbox", { name: "Nome del nuovo gruppo" }),
      "Famiglia Verdi",
    );
    await userEvent.click(screen.getByRole("button", { name: "Assegna" }));
    await waitFor(() => expect(actions.bulkGuestsAction).toHaveBeenCalledTimes(1));
    await userEvent.click(screen.getByRole("button", { name: "Assegna" }));
    await waitFor(() => expect(actions.bulkGuestsAction).toHaveBeenCalledTimes(2));
    expect(actions.addGroupAction).toHaveBeenCalledTimes(1);
    expect(actions.bulkGuestsAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ op: "assign_group", target: "g-new" }),
    );
  });
});

describe("Eliminati di recente (AC10, AC11)", () => {
  const deleted = "2026-11-01T10:00:00Z";
  async function openDeleted(snapshot: Partial<GuestsSnapshot>) {
    renderScreen(snapshot);
    await userEvent.click(screen.getByRole("button", { name: "Altro" }));
    await userEvent.click(screen.getByRole("button", { name: /Eliminati di recente/ }));
  }

  it("shows people, groups and tables in their own sections, with the member count of a group", async () => {
    const tables: TableView[] = [
      { id: "t1", name: "Tavolo 1", capacity: 8, deletedAt: deleted, version: 1 },
    ];
    await openDeleted({
      guests: [
        guest({ groupId: "g1" }),
        guest({ groupId: "g1" }),
        guest({ firstName: "Gone", deletedAt: deleted }),
      ],
      groups: [group("g1", "Famiglia Rossi", deleted)],
      tables,
    });
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Persone (1)" })).toBeTruthy();
    expect(within(dialog).getByRole("heading", { name: "Gruppi (1)" })).toBeTruthy();
    expect(within(dialog).getByRole("heading", { name: "Tavoli (1)" })).toBeTruthy();
    expect(within(dialog).getByText("2 persone, rientrano se lo ripristini")).toBeTruthy();
    expect(
      within(dialog).getByText(/Restano qui finché non li elimini definitivamente/),
    ).toBeTruthy();
  });

  it("restores a person", async () => {
    actions.restoreEntityAction.mockResolvedValue(ok({ version: 3 }));
    const gone = guest({ firstName: "Gone", deletedAt: deleted, version: 2 });
    await openDeleted({ guests: [guest(), gone] });
    await userEvent.click(screen.getByRole("button", { name: "Ripristina Gone Rossi" }));
    expect(actions.restoreEntityAction).toHaveBeenCalledWith({
      kind: "guest",
      id: gone.id,
      version: 2,
    });
  });

  it("confirms with the number before 'Svuota' and only then deletes for good", async () => {
    actions.emptyDeletedAction.mockResolvedValue(ok({ guests: 2, groups: 0, tables: 0 }));
    await openDeleted({
      guests: [guest(), guest({ deletedAt: deleted }), guest({ deletedAt: deleted })],
    });
    await userEvent.click(screen.getByRole("button", { name: "Svuota persone" }));
    const confirm = screen.getByRole("alertdialog");
    expect(within(confirm).getByText("Elimini definitivamente 2 persone?")).toBeTruthy();
    expect(within(confirm).getByText("Non si può annullare.")).toBeTruthy();
    expect(actions.emptyDeletedAction).not.toHaveBeenCalled();
    await userEvent.click(within(confirm).getByRole("button", { name: "Elimina definitivamente" }));
    expect(actions.emptyDeletedAction).toHaveBeenCalledWith({ scope: "guests" });
  });

  it("a person has no note and the confirmation is exact; groups and tables keep theirs (AC6)", async () => {
    const tables: TableView[] = [
      { id: "t1", name: "Tavolo 1", capacity: 8, deletedAt: deleted, version: 1 },
    ];
    await openDeleted({
      guests: [guest({ groupId: "g1" }), guest({ firstName: "Gone", deletedAt: deleted })],
      groups: [group("g1", "Famiglia Rossi", deleted)],
      tables,
    });
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByText(/esport/i)).toBeNull();
    await userEvent.click(within(dialog).getByRole("button", { name: "Svuota persone" }));
    expect(screen.getByRole("alertdialog").textContent).toContain("Non si può annullare.");
    expect(screen.getByRole("alertdialog").textContent).not.toMatch(/Non si può annullare\. /);
    await userEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Annulla" }),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Svuota gruppi" }));
    expect(
      screen.getByText("Non si può annullare. Le persone del gruppo restano, senza gruppo."),
    ).toBeTruthy();
    await userEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Annulla" }),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Svuota tavoli" }));
    expect(
      screen.getByText("Non si può annullare. Le persone del tavolo restano, senza tavolo."),
    ).toBeTruthy();
  });

  it("deletes one person for good after the confirmation", async () => {
    actions.purgeEntityAction.mockResolvedValue({ ok: true, data: undefined });
    const gone = guest({ firstName: "Gone", deletedAt: deleted });
    await openDeleted({ guests: [guest(), gone] });
    await userEvent.click(
      screen.getByRole("button", { name: "Elimina definitivamente Gone Rossi" }),
    );
    expect(screen.getByText("Non si può annullare.")).toBeTruthy();
    await userEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Elimina definitivamente",
      }),
    );
    expect(actions.purgeEntityAction).toHaveBeenCalledWith({ kind: "guest", id: gone.id });
  });

  it("gives the focus back to the button that opened the confirmation (no Radix Trigger)", async () => {
    await openDeleted({ guests: [guest(), guest({ firstName: "Gone", deletedAt: deleted })] });
    const purge = screen.getByRole("button", { name: "Elimina definitivamente Gone Rossi" });
    await userEvent.click(purge);
    await userEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Annulla" }),
    );
    await waitFor(() => expect(document.activeElement).toBe(purge));
  });

  it("says so when nothing was deleted", async () => {
    await openDeleted({ guests: [guest()] });
    expect(screen.getByText("Niente di eliminato di recente.")).toBeTruthy();
  });
});

describe("family (AC5)", () => {
  it("saves the group and all the people in one request, proposing the surname", async () => {
    actions.createFamilyAction.mockResolvedValue(ok({ groupId: "g", guestIds: ["a", "b"] }));
    renderScreen();
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi" }));
    await userEvent.click(screen.getByRole("button", { name: "Un gruppo" }));
    await userEvent.type(
      screen.getByRole("textbox", { name: "Nome del gruppo" }),
      "Famiglia Rossi",
    );
    expect(
      (screen.getByRole("textbox", { name: "Cognome (persona 1)" }) as HTMLInputElement).value,
    ).toBe("Rossi");
    await userEvent.type(screen.getByRole("textbox", { name: "Nome (persona 1)" }), "Mario");
    await userEvent.type(screen.getByRole("textbox", { name: "Nome (persona 2)" }), "Luca");
    await userEvent.selectOptions(screen.getByLabelText("Tipo (persona 2)"), "child");
    await userEvent.click(screen.getByRole("button", { name: "Salva il gruppo" }));
    await waitFor(() => expect(actions.createFamilyAction).toHaveBeenCalled());
    expect(actions.createFamilyAction).toHaveBeenCalledWith({
      name: "Famiglia Rossi",
      side: null,
      guests: [
        { firstName: "Mario", lastName: "Rossi", category: "adult" },
        { firstName: "Luca", lastName: "Rossi", category: "child" },
      ],
    });
  });
});

describe("load error", () => {
  it("shows an ErrorState with Riprova that reloads, and the not-migrated wording", async () => {
    render(<LoadError notMigrated />);
    expect(screen.getByText("Non riesco a caricare gli invitati")).toBeTruthy();
    expect(screen.getByText(/non sono ancora pronti/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Riprova" }));
    expect(nav.refresh).toHaveBeenCalled();
  });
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
      expect(screen.getByText("1 di loro sono già al tavolo Due: li sposto qui?")).toBeTruthy();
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

describe("RSVP in the list (AC1, AC8, AC9)", () => {
  const NOW = "2027-01-10T10:00:00Z";
  const link = (extra: Partial<RsvpLink>): RsvpLink => ({
    id: "l1",
    groupId: null,
    guestId: null,
    working: true,
    revokedAt: null,
    sharedAt: null,
    createdAt: "2027-01-01T00:00:00Z",
    ...extra,
  });
  const snap = (extra: Partial<RsvpSnapshot> = {}): RsvpSnapshot => ({
    expiresOn: "2027-10-03",
    links: [],
    resendGuestIds: [],
    responses: [],
    // a database with the divisions (M1)
    splits: [],
    peopleOrder: [],
    ...extra,
  });
  // `rsvp_status` of before M1: no `splits`, no `people_order` (the keys are absent)
  const oldSchema = (): RsvpSnapshot => ({
    expiresOn: "2027-10-03",
    links: [link({ groupId: "g1" })],
    resendGuestIds: [],
    responses: [],
  });
  const answer = (guestId: string, status: "yes" | "no") => ({
    guestId,
    status,
    diet: status === "yes" ? ["vegan"] : [],
    dietNote: null,
    answeredAt: "2027-01-05T10:00:00Z",
  });
  /** Famiglia Rossi (together: Mario, Luca), Amici (separate: Anna, Paolo), Sara alone. */
  function fixture() {
    const mario = guest({ firstName: "Mario", groupId: "g1" });
    const luca = guest({ firstName: "Luca", groupId: "g1" });
    const anna = guest({ firstName: "Anna", groupId: "g2" });
    const paolo = guest({ firstName: "Paolo", groupId: "g2" });
    const sara = guest({ firstName: "Sara", lastName: "Bianchi" });
    return {
      mario,
      luca,
      anna,
      paolo,
      sara,
      guests: [mario, luca, anna, paolo, sara],
      groups: [
        group("g1", "Famiglia Rossi"),
        { ...group("g2", "Amici"), rsvpMode: "separate" as const },
      ],
    };
  }
  function renderRsvp(f: ReturnType<typeof fixture>, rsvp?: Partial<RsvpProps>) {
    return render(
      <>
        <GuestsScreen
          snapshot={{ guests: f.guests, groups: f.groups, tables: [] }}
          canWrite={rsvp?.canWrite ?? true}
          partners={PARTNERS}
          {...(rsvp === undefined
            ? {}
            : {
                rsvp: {
                  snapshot: snap(),
                  now: NOW,
                  couple: ["Tito", "Jolanda"],
                  canWrite: true,
                  ...rsvp,
                },
              })}
        />
        <Toaster />
      </>,
    );
  }

  it("shows the group summary, its link state and 'Invia'; opens the link sheet", async () => {
    const f = fixture();
    rsvpActions.getLinkUrlAction.mockResolvedValue(ok({ url: "https://example.test/rsvp/x" }));
    renderRsvp(f, {
      snapshot: snap({
        links: [link({ groupId: "g1", sharedAt: "2027-01-08T10:00:00Z" })],
        responses: [answer(f.mario.id, "yes")],
      }),
    });
    const toggle = screen.getByRole("button", { name: /^Famiglia Rossi, / });
    expect(toggle.textContent).toContain("1 sì · 1 in attesa");
    expect(toggle.getAttribute("aria-label")).toBe(
      "Famiglia Rossi, 2 adulti, 1 sì, 1 in attesa, link condiviso il 8 gennaio",
    );
    expect(screen.getByText("Condiviso il 8 gennaio")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Invia il link di Famiglia Rossi" }));
    expect(await screen.findByText("Link di Famiglia Rossi")).toBeTruthy();
    expect(rsvpActions.getLinkUrlAction).toHaveBeenCalledWith({ linkId: "l1" });
  });

  it("shows presence as text on every person and the link line of a person on their own (DES-27)", async () => {
    const f = fixture();
    renderRsvp(f, { snapshot: snap({ responses: [answer(f.anna.id, "yes")] }) });
    expect(
      within(screen.getByRole("button", { name: /^Anna Rossi/ })).getByText("Sì"),
    ).toBeTruthy();
    expect(
      within(screen.getByRole("button", { name: /^Paolo Rossi/ })).getByText("In attesa"),
    ).toBeTruthy();
    const sara = screen.getByRole("button", { name: /^Sara Bianchi/ });
    expect(within(sara).getByText("Nessun link")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Invia il link di Sara Bianchi" }));
    expect(await screen.findByText("Link di Sara Bianchi")).toBeTruthy();
  });

  it("a 'ognuno per sé' group has no link on its title, and 'Come rispondono' opens its dialog", async () => {
    const f = fixture();
    renderRsvp(f, { snapshot: snap({ links: [link({ groupId: "g1" })] }) });
    expect(screen.getByText("Risponde ognuno per sé")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Invia il link di Amici" })).toBeNull();
    expect(screen.getByRole("button", { name: "Invia il link di Anna Rossi" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Azioni del gruppo Famiglia Rossi" }));
    await userEvent.click(screen.getByRole("button", { name: "Come rispondono" }));
    // the three choices, the group's own mode checked (AC17)
    expect(await screen.findByRole("radio", { name: "Insieme" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Insieme" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(screen.getByRole("radio", { name: "Scegli tu" })).toBeTruthy();
    // Closing it puts the focus back on the group menu button (DES-51).
    await userEvent.click(screen.getByRole("button", { name: "Annulla" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Azioni del gruppo Famiglia Rossi" }),
      ),
    );
  });

  it("a group that answers together can move its names, from the group menu and from the link sheet", async () => {
    const f = fixture();
    rsvpActions.setNameOrderAction.mockResolvedValue(ok({ order: [f.luca.id, f.mario.id] }));
    renderRsvp(f, { snapshot: snap({ links: [link({ groupId: "g1" })] }) });
    await userEvent.click(screen.getByRole("button", { name: "Azioni del gruppo Famiglia Rossi" }));
    await userEvent.click(screen.getByRole("button", { name: "Sposta i nomi" }));
    await userEvent.click(await screen.findByRole("button", { name: "Sposta giù: Mario" }));
    expect(rsvpActions.setNameOrderAction).toHaveBeenCalledWith({
      expected: [f.mario.id, f.luca.id],
      order: [f.luca.id, f.mario.id],
    });
    // a group of "ognuno per sé" has no invitation with several names: no such command
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Azioni del gruppo Amici" }));
    expect(screen.queryByRole("button", { name: "Sposta i nomi" })).toBeNull();
  });

  it("QA2-2: on the old schema only the two ways of before exist: no Scegli tu, no Sposta i nomi", async () => {
    const f = fixture();
    renderRsvp(f, { snapshot: oldSchema() });
    await userEvent.click(screen.getByRole("button", { name: "Azioni del gruppo Famiglia Rossi" }));
    expect(screen.queryByRole("button", { name: "Sposta i nomi" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Come rispondono" }));
    expect(await screen.findByRole("radio", { name: "Insieme" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Ognuno per sé" })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Scegli tu" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Dividi il gruppo" })).toBeNull();
  });

  it("'Scegli tu' opens 'Dividi il gruppo' with every person once; saving sends the division (AC17)", async () => {
    const f = fixture();
    rsvpActions.setSplitAction.mockResolvedValue(ok({ version: 2, splits: [] }));
    renderRsvp(f, { snapshot: snap({ links: [link({ groupId: "g1" })] }) });
    await userEvent.click(screen.getByRole("button", { name: "Azioni del gruppo Famiglia Rossi" }));
    await userEvent.click(screen.getByRole("button", { name: "Come rispondono" }));
    await userEvent.click(await screen.findByRole("radio", { name: "Scegli tu" }));
    await userEvent.click(screen.getByRole("button", { name: "Dividi il gruppo" }));
    expect(await screen.findByRole("heading", { name: "Invito 1 (2)" })).toBeTruthy();
    expect(screen.getAllByLabelText(/^Sposta in: /)).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: "Salva la divisione" }));
    await waitFor(() => expect(rsvpActions.setSplitAction).toHaveBeenCalledTimes(1));
    expect(rsvpActions.setSplitAction.mock.calls[0]![0]).toMatchObject({
      groupId: "g1",
      mode: "custom",
      splits: [{ id: null, guestIds: [f.mario.id, f.luca.id] }],
    });
  });

  it("'Crea link per tutti (N)' counts the recipients without a link, confirms and says so", async () => {
    const f = fixture();
    rsvpActions.createLinksAction.mockResolvedValue(ok({ created: 4 }));
    renderRsvp(f, { snapshot: snap({ expiresOn: null }) });
    await userEvent.click(screen.getByRole("button", { name: "Altro" }));
    // Famiglia Rossi + Anna + Paolo + Sara
    await userEvent.click(screen.getByRole("button", { name: "Crea link per tutti (4)" }));
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText(/Creo 4 link nuovi\?/)).toBeTruthy();
    expect(within(dialog).getByText(/Data da confermare/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Crea link" }));
    expect(rsvpActions.createLinksAction).toHaveBeenCalledWith({
      targets: [
        { groupId: "g1" },
        { guestId: f.anna.id },
        { guestId: f.paolo.id },
        { guestId: f.sara.id },
      ],
    });
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Ho creato 4 link."));
    const last = vi.mocked(toast).mock.calls.at(-1)!;
    expect(last[1]).toBeUndefined(); // no Annulla
  });

  it("'Crea link per tutti' is off after the expiry, with the reason", async () => {
    renderRsvp(fixture(), { snapshot: snap({ expiresOn: "2026-12-31" }) });
    await userEvent.click(screen.getByRole("button", { name: "Altro" }));
    const button = screen.getByRole("button", { name: /^Crea link per tutti/ });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    // "Invia i link" gives the same reason.
    expect(screen.getAllByText(/I link sono scaduti/).length).toBe(2);
  });

  it("without permission the states stay and the actions are hidden", async () => {
    renderRsvp(fixture(), { canWrite: false });
    expect(screen.getByText("Serve il permesso di modifica.")).toBeTruthy();
    expect(screen.getByText("Risponde ognuno per sé")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Invia il link/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Azioni del gruppo Famiglia Rossi" }));
    expect(screen.queryByRole("button", { name: "Come rispondono" })).toBeNull();
  });

  it("without the RSVP data the list is the old one (schema not migrated)", () => {
    renderRsvp(fixture());
    expect(screen.queryByText("In attesa")).toBeNull();
    expect(screen.queryByText("Risponde ognuno per sé")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Invia il link/ })).toBeNull();
  });

  it("the person sheet shows the presence read only, with preferences only for a yes", async () => {
    const f = fixture();
    renderRsvp(f, { snapshot: snap({ responses: [answer(f.mario.id, "yes")] }) });
    await userEvent.click(screen.getByRole("button", { name: /^Mario Rossi/ }));
    const section = screen.getByRole("region", { name: "Presenza" });
    expect(within(section).getByText("Preferenze: Vegano")).toBeTruthy();
    expect(within(section).getByText(/Ultima risposta: 5 gennaio, dall'invitato/)).toBeTruthy();
    expect(within(section).getByText("Invito: risponde con il gruppo Famiglia Rossi")).toBeTruthy();
    expect(within(section).getByRole("button", { name: "Apri link" })).toBeTruthy();
  });

  describe("R-07 couple tools (AC1-AC3, AC8, AC12, AC13)", () => {
    it("the Presenze card counts the whole list and each number filters it", async () => {
      const f = fixture();
      renderRsvp(f, {
        snapshot: snap({
          links: [link({ groupId: "g1" })],
          responses: [answer(f.mario.id, "yes"), answer(f.anna.id, "no")],
        }),
      });
      const card = screen.getByRole("region", { name: "Presenze" });
      expect(within(card).getByRole("button", { name: "Sì 1, mostra solo loro" })).toBeTruthy();
      expect(
        within(card).getByRole("button", { name: "In attesa 3, mostra solo loro" }),
      ).toBeTruthy();
      expect(within(card).queryByText("Non hai ancora mandato nessun link")).toBeNull();
      await userEvent.click(within(card).getByRole("button", { name: "Sì 1, mostra solo loro" }));
      expect(screen.getByTestId("guests-count").textContent).toBe("1 di 5 persone");
      expect(screen.getByRole("button", { name: "Rimuovi filtro Presenza: Sì" })).toBeTruthy();
      // The numbers do not follow the filter (D3).
      expect(
        within(card).getByRole("button", { name: "In attesa 3, mostra solo loro" }),
      ).toBeTruthy();
      await userEvent.click(within(card).getByRole("button", { name: "Sì 1, mostra solo loro" }));
      expect(screen.getByTestId("guests-count").textContent).toBe("5 persone");
    });

    it("the queue follows the list: groups by name, then loose people, 'separate' one by one", async () => {
      const f = fixture();
      rsvpActions.getLinkUrlAction.mockResolvedValue(ok({ url: "https://example.test/rsvp/x" }));
      renderRsvp(f, {
        snapshot: snap({
          links: [
            link({ id: "l1", groupId: "g1" }),
            link({ id: "l2", guestId: f.anna.id }),
            link({ id: "l3", guestId: f.paolo.id }),
            link({ id: "l4", guestId: f.sara.id }),
          ],
        }),
      });
      await userEvent.click(screen.getByRole("button", { name: "Altro" }));
      await userEvent.click(screen.getByRole("button", { name: "Invia i link" }));
      const titles: string[] = [];
      for (let i = 0; i < 4; i++) {
        const dialog = await screen.findByRole("dialog", { name: "Invia i link" });
        titles.push(within(dialog).getByRole("heading", { level: 3 }).textContent ?? "");
        await userEvent.click(within(dialog).getByRole("button", { name: "Salta" }));
      }
      expect(titles).toEqual(["Anna Rossi", "Paolo Rossi", "Famiglia Rossi", "Sara Bianchi"]);
    });

    describe("PR2: deadline, notice, Segna presenza (AC7, AC9, AC14, P12)", () => {
      const ready = (extra: Partial<RsvpSnapshot> = {}) =>
        snap({ writesReady: true, deadlineVersion: 0, ...extra });

      it("a writer sees the deadline row as a button and 'Scadenza delle risposte' in Altro; both open the sheet", async () => {
        renderRsvp(fixture(), { snapshot: ready() });
        const card = screen.getByRole("region", { name: "Presenze" });
        await userEvent.click(
          within(card).getByRole("button", { name: /Nessuna scadenza delle risposte · Imposta/ }),
        );
        expect(await screen.findByRole("dialog", { name: "Scadenza delle risposte" })).toBeTruthy();
        await userEvent.keyboard("{Escape}");
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        await userEvent.click(screen.getByRole("button", { name: "Altro" }));
        await userEvent.click(screen.getByRole("button", { name: "Scadenza delle risposte" }));
        expect(await screen.findByRole("dialog", { name: "Scadenza delle risposte" })).toBeTruthy();
      });

      it("closing the deadline sheet puts the focus back on the card row that opened it", async () => {
        renderRsvp(fixture(), { snapshot: ready({ responsesUntil: "2027-06-12" }) });
        const row = screen.getByRole("button", { name: "Risposte aperte fino al 12 giu" });
        await userEvent.click(row);
        await screen.findByRole("dialog", { name: "Scadenza delle risposte" });
        await userEvent.keyboard("{Escape}");
        await waitFor(() => expect(document.activeElement).toBe(row));
        expect(screen.getByRole("heading", { name: "Presenze" }).tabIndex).toBe(-1);
      });

      it("the row says open until, today, or closed", () => {
        renderRsvp(fixture(), { snapshot: ready({ responsesUntil: "2027-06-12" }) });
        expect(screen.getByText(/Risposte aperte fino al 12 giu/)).toBeTruthy();
        cleanup();
        renderRsvp(fixture(), { snapshot: ready({ responsesUntil: "2027-01-10" }) });
        expect(screen.getByText(/Le risposte si chiudono stasera alle 23:59/)).toBeTruthy();
        cleanup();
        renderRsvp(fixture(), {
          snapshot: ready({ responsesUntil: "2027-01-05", deadlineClosed: true }),
        });
        expect(screen.getByText("Risposte chiuse il 5 gen")).toBeTruthy();
      });

      it("read only: the row is text (none without a deadline), no entry, no 'Segna presenza'", async () => {
        renderRsvp(fixture(), { canWrite: false, snapshot: ready() });
        expect(screen.queryByText(/Nessuna scadenza/)).toBeNull();
        cleanup();
        renderRsvp(fixture(), {
          canWrite: false,
          snapshot: ready({ responsesUntil: "2027-06-12" }),
        });
        const card = screen.getByRole("region", { name: "Presenze" });
        expect(within(card).getByText("Risposte aperte fino al 12 giu")).toBeTruthy();
        expect(within(card).queryByRole("button", { name: /Risposte aperte/ })).toBeNull();
        await userEvent.click(screen.getByRole("button", { name: "Altro" }));
        expect(screen.queryByRole("button", { name: "Scadenza delle risposte" })).toBeNull();
        await userEvent.click(screen.getByRole("button", { name: "Seleziona" }));
        await userEvent.click(screen.getByRole("button", { name: "Seleziona tutti i 5" }));
        expect(screen.queryByRole("button", { name: "Segna presenza" })).toBeNull();
        expect(screen.getByRole("button", { name: "Assegna a gruppo" })).toBeTruthy();
      });

      it("old schema: no row, no entry, the bar of R-03, no error", async () => {
        renderRsvp(fixture(), { snapshot: snap() });
        expect(screen.queryByText(/scadenza delle risposte/i)).toBeNull();
        await userEvent.click(screen.getByRole("button", { name: "Altro" }));
        expect(screen.queryByRole("button", { name: "Scadenza delle risposte" })).toBeNull();
        await userEvent.click(screen.getByRole("button", { name: "Seleziona" }));
        await userEvent.click(screen.getByRole("button", { name: "Seleziona tutti i 5" }));
        expect(screen.queryByRole("button", { name: "Segna presenza" })).toBeNull();
        expect(screen.getByRole("button", { name: "Assegna a gruppo" })).toBeTruthy();
      });

      it("a writer's selection bar reads Segna presenza / Assegna…, and it opens the dialog", async () => {
        renderRsvp(fixture(), { snapshot: ready() });
        await userEvent.click(screen.getByRole("button", { name: "Altro" }));
        await userEvent.click(screen.getByRole("button", { name: "Seleziona" }));
        await userEvent.click(screen.getByRole("button", { name: "Seleziona tutti i 5" }));
        expect(screen.getByRole("button", { name: "Assegna…" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Assegna a gruppo" })).toBeNull();
        await userEvent.click(screen.getByRole("button", { name: "Segna presenza" }));
        expect(await screen.findByRole("alertdialog")).toBeTruthy();
      });

      it("the date notice counts who answered before the date, stays mounted and has 'Ho capito' only for a writer", () => {
        const f = fixture();
        const snapshot = ready({
          dateChosenAt: "2027-01-06T10:00:00Z",
          responses: [answer(f.mario.id, "yes")],
        });
        renderRsvp(f, { snapshot });
        const notice = screen.getByRole("region", { name: "Avviso sulla data" });
        expect(within(notice).getByText(/^1 persona ha risposto prima/)).toBeTruthy();
        expect(within(notice).getByRole("button", { name: "Ho capito" })).toBeTruthy();
        cleanup();
        renderRsvp(f, { snapshot, canWrite: false });
        expect(screen.getByText(/^1 persona ha risposto prima/)).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Ho capito" })).toBeNull();
      });

      it("the link message carries the deadline", async () => {
        const f = fixture();
        rsvpActions.getLinkUrlAction.mockResolvedValue(ok({ url: "https://example.test/rsvp/x" }));
        renderRsvp(f, {
          snapshot: ready({
            responsesUntil: "2099-06-12",
            expiresOn: "2099-10-03",
            links: [link({ groupId: "g1" })],
          }),
        });
        await userEvent.click(
          screen.getByRole("button", { name: "Invia il link di Famiglia Rossi" }),
        );
        const box = (await screen.findByRole("textbox", {
          name: "Messaggio",
        })) as HTMLTextAreaElement;
        expect(box.value).toContain("Rispondi da qui entro il 12 giugno, ci vuole un minuto");
      });
    });

    it("an RSVP filter counts in the Filtri badge", async () => {
      const f = fixture();
      renderRsvp(f, { snapshot: snap({ responses: [answer(f.mario.id, "yes")] }) });
      expect(screen.getByTestId("filters-button").textContent).not.toMatch(/\(\d\)/);
      await userEvent.click(screen.getByRole("button", { name: "In attesa 4, mostra solo loro" }));
      expect(screen.getByTestId("filters-button").textContent).toContain("(1)");
    });

    it("'Mostra nell'elenco' of the dietary summary sets the preferences filter", async () => {
      const f = fixture();
      renderRsvp(f, { snapshot: snap({ responses: [answer(f.mario.id, "yes")] }) });
      await userEvent.click(screen.getByRole("button", { name: "Riepilogo alimentare" }));
      expect(screen.getByText("1 persona su 1 con preferenze")).toBeTruthy();
      await userEvent.click(screen.getByRole("button", { name: "Mostra nell'elenco" }));
      expect(
        screen.getByRole("button", { name: "Rimuovi filtro Con preferenze alimentari" }),
      ).toBeTruthy();
      expect(screen.getByTestId("guests-count").textContent).toBe("1 di 5 persone");
      expect(screen.getByTestId("diet-summary")).toBeTruthy();
    });

    it("with no link the card offers 'Invia i link', which opens the queue at step 1", async () => {
      renderRsvp(fixture());
      expect(screen.queryByRole("region", { name: "Presenze" })).toBeNull();
      cleanup();
      renderRsvp(fixture(), {});
      expect(screen.getByText("Non hai ancora mandato nessun link")).toBeTruthy();
      await userEvent.click(screen.getByRole("button", { name: "Invia i link" }));
      const dialog = await screen.findByRole("dialog", { name: "Invia i link" });
      expect(
        within(dialog).getByRole("button", { name: /^Crea i link mancanti \(4\)/ }),
      ).toBeTruthy();
    });

    it("'Invia i link' is in Altro after 'Crea link per tutti', and off after the expiry", async () => {
      renderRsvp(fixture(), { snapshot: snap({ expiresOn: "2026-12-31" }) });
      await userEvent.click(screen.getByRole("button", { name: "Altro" }));
      const send = screen.getByRole("button", { name: /^Invia i link/ }) as HTMLButtonElement;
      expect(send.disabled).toBe(true);
      expect(screen.getAllByText(/I link sono scaduti/).length).toBe(2);
    });

    it("read only: the card and the summary show, with no way to send", async () => {
      renderRsvp(fixture(), { canWrite: false });
      expect(screen.getByRole("region", { name: "Presenze" })).toBeTruthy();
      expect(screen.getByText("Non hai ancora mandato nessun link")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Riepilogo alimentare" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Invia i link" })).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Altro" }));
      expect(screen.queryByRole("button", { name: /^Invia i link/ })).toBeNull();
    });

    async function menuLabels() {
      await userEvent.click(screen.getByRole("button", { name: "Altro" }));
      const dialog = screen.getByRole("dialog", { name: "Altro" });
      return within(dialog)
        .getAllByRole("button")
        .map((b) => b.textContent ?? "")
        .filter((label) => !/chiudi|close/i.test(label));
    }

    it("the Altro menu has no import or export, in order, for a writer with answers (AC4)", async () => {
      renderRsvp(fixture(), {});
      const labels = await menuLabels();
      expect(labels.map((l) => l.replace(/ \(\d+\)$/, ""))).toEqual([
        "Seleziona",
        "Eliminati di recente",
        "Crea link per tutti",
        "Invia i link",
      ]);
    });

    it("the Altro menu has two entries without answers and read only (AC4)", async () => {
      renderRsvp(fixture());
      expect(await menuLabels()).toEqual(["Seleziona", "Eliminati di recente"]);
      cleanup();
      renderRsvp(fixture(), { canWrite: false });
      expect(await menuLabels()).toEqual(["Seleziona", "Eliminati di recente"]);
    });
  });
});

describe('"Viene a" (FEAT-2026-012, AC1-AC4, AC6)', () => {
  const HINT = "Chi viene solo al party non ha posto a tavola.";
  const table3 = tbl("t1", "Tavolo 3", 8);
  const screen3 = (snapshot: Partial<GuestsSnapshot> = {}) =>
    renderScreen({ schemaLevel: "m3", ...snapshot });
  const lastToast = () =>
    vi.mocked(toast).mock.calls.at(-1) as unknown as [
      string,
      { duration: number; action: { label: string; onClick: () => void } },
    ];
  async function selectAll(count: number) {
    await userEvent.click(screen.getByRole("button", { name: "Altro" }));
    await userEvent.click(screen.getByRole("button", { name: "Seleziona" }));
    await userEvent.click(screen.getByRole("button", { name: `Seleziona tutti i ${count}` }));
  }

  it("the bulk sheet shows the outcome beforehand, names who leaves a table (max 5), then marks with Annulla >= 8 s", async () => {
    const seated = ["Mario", "Luca", "Sara", "Anna", "Paolo", "Elena", "Marco"].map((firstName) =>
      guest({ firstName, tableId: "t1" }),
    );
    const already = guest({ firstName: "Gino", partyOnly: true });
    const spouse = guest({ firstName: "Tito", spouse: "A" });
    const everyone = [...seated, already, spouse];
    const previous = [
      { id: seated[0]!.id, op: "party", group_id: null, table_id: "t1", deleted: false },
    ];
    actions.setPartyOnlyAction.mockResolvedValue(ok({ previous, changed: 7, skipped: 1 }));
    actions.undoPartyAction.mockResolvedValue(
      ok({
        restored: 7,
        skipped: 0,
        seatMoved: 1,
        message: "Ho rimesso 7 persone; 1 posto era già occupato.",
      }),
    );
    screen3({ guests: everyone, tables: [table3] });
    await selectAll(9);
    await userEvent.click(screen.getByRole("button", { name: "Viene a" }));

    expect(screen.getByText("7 cambiano, 1 ha già questo valore, 1 sposo saltato.")).toBeTruthy();
    expect(
      screen.getByText(
        "Lasciano il tavolo: Mario Rossi, Luca Rossi, Sara Rossi, Anna Rossi, Paolo Rossi e altri 2.",
      ),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Segna" }));

    await waitFor(() => expect(actions.setPartyOnlyAction).toHaveBeenCalled());
    const sent = actions.setPartyOnlyAction.mock.calls[0]![0] as { ids: string[]; value: boolean };
    expect(sent.value).toBe(true);
    expect(sent.ids).toHaveLength(9);
    const [text, options] = lastToast();
    expect(text).toBe("7 persone ora vengono solo al party, 1 sposo saltato");
    expect(options.duration).toBeGreaterThanOrEqual(8_000);
    expect(options.action.label).toBe("Annulla");
    options.action.onClick();
    await waitFor(() => expect(actions.undoPartyAction).toHaveBeenCalledWith({ previous }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith("Ho rimesso 7 persone; 1 posto era già occupato."),
    );
  });

  it("says 'Nessuno cambia.' and disables 'Segna' when everybody already has that value", async () => {
    screen3({ guests: [guest({ firstName: "Gino", partyOnly: true }), guest()] });
    await userEvent.click(screen.getByRole("button", { name: "Altro" }));
    await userEvent.click(screen.getByRole("button", { name: "Seleziona" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Seleziona Gino Rossi" }));
    await userEvent.click(screen.getByRole("button", { name: "Viene a" }));
    // the visible line and the live region that announces it
    expect(screen.getAllByText("Nessuno cambia. 1 ha già questo valore.")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Segna" }).hasAttribute("disabled")).toBe(true);
    await userEvent.click(screen.getByRole("radio", { name: "Tutto" }));
    expect(screen.getAllByText("1 cambia.")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Segna" }).hasAttribute("disabled")).toBe(false);
  });

  it("the outcome of 'Assegna a tavolo' adds how many 'solo al party' were left out", async () => {
    actions.bulkGuestsAction.mockResolvedValue(
      ok({ previous: [], changed: 2, skipped: 0, skippedParty: 3 }),
    );
    screen3({
      guests: [guest(), guest(), guest({ partyOnly: true })],
      tables: [table3],
    });
    await selectAll(3);
    await userEvent.click(screen.getByRole("button", { name: "Assegna a tavolo" }));
    expect(screen.getByText(/1 solo al party saltato\./)).toBeTruthy();
    await userEvent.selectOptions(screen.getByLabelText("Tavolo"), "t1");
    await userEvent.click(screen.getByRole("button", { name: "Assegna" }));
    await waitFor(() =>
      expect(lastToast()[0]).toBe("2 persone al tavolo «Tavolo 3», 3 solo al party saltati."),
    );
  });

  it("shows the sign in the row, the count in the summary, and filters with chip and empty state", async () => {
    screen3({
      guests: [guest({ firstName: "Mario" }), guest({ firstName: "Gino", partyOnly: true })],
    });
    expect(screen.getByTestId("guests-count").textContent).toBe(
      "2 persone, di cui 1 solo al party",
    );
    const rowOf = (name: string) =>
      screen.getAllByTestId("guest-row").find((row) => row.textContent?.includes(name))!;
    expect(within(rowOf("Gino")).getByText("Solo al party")).toBeTruthy();
    expect(within(rowOf("Mario")).queryByText("Solo al party")).toBeNull();

    await userEvent.click(screen.getByTestId("filters-button"));
    await userEvent.click(screen.getByRole("radio", { name: "Solo al party" }));
    await userEvent.click(screen.getByRole("button", { name: /Mostra 1 persona/ }));
    expect(
      screen.getByRole("button", { name: "Rimuovi filtro Viene a: solo al party" }),
    ).toBeTruthy();
    expect(screen.getByTestId("guests-count").textContent).toBe(
      "1 di 2 persone, di cui 1 solo al party",
    );
  });

  it("an empty 'Solo al party' filter says nobody is and offers 'Togli il filtro'", async () => {
    screen3({ guests: [guest({ firstName: "Mario" })] });
    await userEvent.click(screen.getByTestId("filters-button"));
    await userEvent.click(screen.getByRole("radio", { name: "Solo al party" }));
    await userEvent.click(screen.getByRole("button", { name: /Mostra 0 persone/ }));
    expect(screen.getByText("Nessuno viene solo al party.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Togli il filtro" }));
    expect(screen.getByText(/Mario Rossi/)).toBeTruthy();
    expect(screen.queryByText("Nessuno viene solo al party.")).toBeNull();
  });

  it("below m3 there is no field, no filter and no bulk action, and no sign in the summary", async () => {
    renderScreen({ schemaLevel: "m2", guests: [guest({ firstName: "Mario" })] });
    expect(screen.getByTestId("guests-count").textContent).toBe("1 persona");
    await userEvent.click(screen.getByTestId("filters-button"));
    expect(screen.queryByRole("radio", { name: "Solo al party" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Mostra 1 persona/ }));
    await userEvent.click(screen.getByRole("button", { name: /^Mario Rossi/ }));
    expect(screen.queryByText("Viene a")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Annulla" }));
    await userEvent.click(screen.getByRole("button", { name: "Altro" }));
    await userEvent.click(screen.getByRole("button", { name: "Seleziona" }));
    expect(screen.queryByRole("button", { name: "Viene a" })).toBeNull();
  });

  it("the person form saves 'Solo al party' only after naming the table the person leaves, with Annulla", async () => {
    const mario = guest({ firstName: "Mario", tableId: "t1" });
    actions.updateGuestAction.mockResolvedValue(ok({ version: 2 }));
    actions.undoPartyAction.mockResolvedValue(
      ok({ restored: 1, skipped: 0, seatMoved: 0, message: "Rimesse a posto." }),
    );
    screen3({ guests: [mario], tables: [table3] });
    await userEvent.click(screen.getByRole("button", { name: /^Mario Rossi/ }));
    expect(screen.getByLabelText("Tavolo")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cambia posto" })).toBeTruthy();
    await userEvent.click(screen.getByRole("radio", { name: "Solo al party" }));
    // "Tavolo" and "Cambia posto" give way to the help text (DES-19)
    expect(screen.queryByLabelText("Tavolo")).toBeNull();
    expect(screen.queryByRole("button", { name: "Cambia posto" })).toBeNull();
    expect(screen.getAllByText(HINT)).toHaveLength(1);

    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(await screen.findByText("Mario Rossi lascia il tavolo «Tavolo 3».")).toBeTruthy();
    expect(actions.updateGuestAction).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Segna comunque" }));

    await waitFor(() => expect(actions.updateGuestAction).toHaveBeenCalled());
    expect(actions.updateGuestAction).toHaveBeenCalledWith(
      expect.objectContaining({ guestId: mario.id, partyOnly: true }),
    );
    const [text, options] = lastToast();
    expect(text).toBe("Segnato solo al party.");
    expect(options.duration).toBeGreaterThanOrEqual(8_000);
    options.action.onClick();
    await waitFor(() =>
      expect(actions.undoPartyAction).toHaveBeenCalledWith({
        previous: [
          {
            id: mario.id,
            op: "party",
            group_id: null,
            table_id: "t1",
            deleted: false,
            seat: null,
            party_only: false,
          },
        ],
      }),
    );
  });

  it("'Salva e aggiungi un altro' keeps 'Solo al party' and sends it with the new person", async () => {
    actions.addGuestAction.mockResolvedValue(ok({ guestId: "x" }));
    screen3({ guests: [guest()] });
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi" }));
    await userEvent.click(screen.getByRole("button", { name: "Una persona" }));
    expect(screen.getByText(HINT)).toBeTruthy();
    await userEvent.type(screen.getByRole("textbox", { name: "Nome" }), "Gino");
    await userEvent.click(screen.getByRole("radio", { name: "Solo al party" }));
    await userEvent.click(screen.getByRole("button", { name: "Salva e aggiungi un altro" }));
    await waitFor(() => expect(actions.addGuestAction).toHaveBeenCalled());
    expect(actions.addGuestAction).toHaveBeenCalledWith({
      guest: expect.objectContaining({ firstName: "Gino", partyOnly: true }),
      groupId: null,
    });
    await waitFor(() =>
      expect(
        (screen.getByRole("radio", { name: "Solo al party" }) as HTMLInputElement).checked,
      ).toBe(true),
    );
  });

  it("a spouse has no 'Viene a' field", async () => {
    screen3({ guests: [guest({ firstName: "Tito", spouse: "A" }), guest()] });
    await userEvent.click(screen.getByRole("button", { name: /^Tito Rossi/ }));
    expect(screen.queryByRole("radio", { name: "Solo al party" })).toBeNull();
  });

  it("the edit conflict dialog has a 'Viene a' row in words (DES-20)", async () => {
    const mario = guest({ firstName: "Mario" });
    actions.updateGuestAction.mockResolvedValue({
      ok: false,
      code: "conflict",
      message: "x",
      conflict: {
        current: { firstName: "Mario", lastName: "Rossi", partyOnly: true, version: 4 },
        changedByName: "Jolanda",
        changedAt: new Date().toISOString(),
      },
    });
    screen3({ guests: [mario] });
    await userEvent.click(screen.getByRole("button", { name: /^Mario Rossi/ }));
    await userEvent.type(screen.getByRole("textbox", { name: "Cognome" }), "i");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Vedi cosa è cambiato" }));
    expect(within(dialog).getByText("Viene a")).toBeTruthy();
    expect(within(dialog).getByText("Solo al party")).toBeTruthy();
    expect(within(dialog).getByText("Tutto")).toBeTruthy();
  });

  it("'Nuovo gruppo' has a segment on top and a switch per row (a mixed group is allowed)", async () => {
    actions.createFamilyAction.mockResolvedValue(ok({ groupId: "g", guestIds: ["a", "b"] }));
    screen3();
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi" }));
    await userEvent.click(screen.getByRole("button", { name: "Un gruppo" }));
    await userEvent.type(
      screen.getByRole("textbox", { name: "Nome del gruppo" }),
      "Famiglia Rossi",
    );
    await userEvent.type(screen.getByRole("textbox", { name: "Nome (persona 1)" }), "Mario");
    await userEvent.type(screen.getByRole("textbox", { name: "Nome (persona 2)" }), "Luca");
    await userEvent.click(screen.getByRole("radio", { name: "Solo al party" }));
    const switches = screen.getAllByRole("switch");
    expect(switches.map((s) => s.getAttribute("aria-checked"))).toEqual(["true", "true"]);
    await userEvent.click(switches[1]!);
    await userEvent.click(screen.getByRole("button", { name: "Salva il gruppo" }));
    await waitFor(() => expect(actions.createFamilyAction).toHaveBeenCalled());
    expect(actions.createFamilyAction).toHaveBeenCalledWith({
      name: "Famiglia Rossi",
      side: null,
      guests: [
        { firstName: "Mario", lastName: "Rossi", category: "adult", partyOnly: true },
        { firstName: "Luca", lastName: "Rossi", category: "adult" },
      ],
    });
  });

  it("'Senza tavolo' leaves out who is 'solo al party' and says how many", async () => {
    screen3({
      guests: [guest({ firstName: "Mario" }), guest({ firstName: "Gino", partyOnly: true })],
      tables: [table3],
    });
    await userEvent.click(screen.getByTestId("filters-button"));
    await userEvent.selectOptions(screen.getByLabelText("Tavolo"), "none");
    await userEvent.click(screen.getByRole("button", { name: /Mostra 1 persona/ }));
    expect(screen.getByText("1 persona solo al party non ha tavolo.")).toBeTruthy();
    expect(screen.queryByText(/Gino Rossi/)).toBeNull();
    expect(screen.getByText(/Mario Rossi/)).toBeTruthy();
  });

  it("'Assegna a tavolo' with only party people selected says why and cannot be confirmed", async () => {
    screen3({ guests: [guest({ firstName: "Gino", partyOnly: true })], tables: [table3] });
    await userEvent.click(screen.getByRole("button", { name: "Altro" }));
    await userEvent.click(screen.getByRole("button", { name: "Seleziona" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Seleziona Gino Rossi" }));
    await userEvent.click(screen.getByRole("button", { name: "Assegna a tavolo" }));
    expect(screen.getByText(/nessuno da far sedere/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Assegna" }).hasAttribute("disabled")).toBe(true);
  });

  it("the accessible name of a group carries the party count only when above 0", () => {
    expect(groupAccessibleName("Famiglia Rossi", "5 persone", null)).toBe(
      "Famiglia Rossi, 5 persone",
    );
    expect(groupAccessibleName("Famiglia Rossi", "5 persone", null, 3)).toBe(
      "Famiglia Rossi, 5 persone, 3 solo al party",
    );
  });

  it("the group title says how many members are 'solo al party'", () => {
    render(
      <GroupHeader
        name="Famiglia Rossi"
        summary="5 persone"
        partyOnly={3}
        open
        onToggle={() => {}}
        controlsId="list-x"
        actions={[]}
      />,
    );
    expect(screen.getByRole("heading").textContent).toContain(
      "Famiglia Rossi · 5 persone · 3 solo al party",
    );
  });
});
