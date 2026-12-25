// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
  usePathname: () => "/regali",
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("./actions", () => ({
  addItemAction: vi.fn(),
  updateItemAction: vi.fn(),
  setPromisedAction: vi.fn(),
  removeItemAction: vi.fn(),
  restoreItemAction: vi.fn(),
  addReceivedAction: vi.fn(),
  updateReceivedAction: vi.fn(),
  setThankedAction: vi.fn(),
  removeReceivedAction: vi.fn(),
  restoreReceivedAction: vi.fn(),
  setVisibleAction: vi.fn(),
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
import { setVisibleAction } from "./actions";
import { GiftsLoadFailure, GiftsScreen } from "./GiftsScreen";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const NOW = "2027-03-10T10:00:00Z";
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
  createdAt: "2027-03-01T10:00:00Z",
  ...over,
});

function show(items: GiftItem[], received: GiftReceived[], canWrite = true) {
  return render(
    <GiftsScreen
      items={items}
      received={received}
      canWrite={canWrite}
      suggestions={[]}
      now={NOW}
    />,
  );
}

/** The numbers as read: non-breaking spaces as plain ones. */
const summaryText = () => screen.getByTestId("gifts-summary").textContent?.replace(/\s/g, " ");

describe("GiftsScreen", () => {
  it("AC9: the summary shows list value, missing prices, received, money and to thank", () => {
    show(
      [
        item("a", "Piatti", { amountCents: 100000 }),
        item("b", "Forno", { amountCents: 25000 }),
        item("c", "Tenda"),
      ],
      [
        gift("g1", { itemId: "a", amountCents: 50000, thankedOn: "2027-03-02" }),
        gift("g2", { amountCents: 45000 }),
      ],
    );
    const summary = within(screen.getByTestId("gifts-summary"));
    expect(summaryText()).toContain("3 voci · € 1.250");
    expect(summary.getByText("1 senza prezzo")).toBeTruthy();
    expect(summary.getByText("1 fuori lista")).toBeTruthy();
    expect(summary.getByText("€ 950")).toBeTruthy();
    expect(summary.getByRole("button", { name: /Da ringraziare/ }).textContent).toBe(
      "Da ringraziare1Mostralo",
    );
  });

  it("AC9: no items says 'nessuna voce'; all items without price says 'prezzi non indicati'", () => {
    const { unmount } = show([], [gift("g1")]);
    expect(screen.getByText("nessuna voce")).toBeTruthy();
    unmount();
    show([item("a", "Piatti"), item("b", "Forno")], []);
    expect(summaryText()).toContain("2 voci · prezzi non indicati");
  });

  it("AC2: the empty screen explains and offers both actions to who can write", () => {
    show([], []);
    expect(screen.getByText(/Qui tieni i regali che desiderate/)).toBeTruthy();
    expect(screen.queryByTestId("gifts-summary")).toBeNull();
    expect(screen.getByRole("button", { name: "Aggiungi un regalo" })).toBeTruthy();
  });

  it("AC2: an empty Ricevuti with items and an empty Lista with gifts show their own text", async () => {
    const user = userEvent.setup();
    const { unmount } = show([item("a", "Piatti")], []);
    await user.click(screen.getByRole("tab", { name: "Ricevuti" }));
    expect(screen.getByText("Quando arriva un regalo, segnalo qui.")).toBeTruthy();
    unmount();
    show([], [gift("g1")]);
    expect(screen.getByText(/Non avete ancora scritto una lista/)).toBeTruthy();
  });

  it("AC12: a read-only member sees the note and no command", () => {
    show([item("a", "Piatti")], [gift("g1")], false);
    expect(screen.getByText("Puoi guardare la lista, ma non modificarla.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Aggiungi un regalo" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Segna ricevuto/ })).toBeNull();
  });

  it("AC1: the header has the title and the Aiuto link to the guide page", () => {
    show([], []);
    expect(screen.getByRole("heading", { level: 1, name: "Lista nozze" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Aiuto" }).getAttribute("href")).toBe(
      "/guida/lista-nozze",
    );
  });

  it("AC9: 'Da ringraziare' opens Ricevuti with the filter and moves the focus to its title", async () => {
    const user = userEvent.setup();
    show([item("a", "Piatti")], [gift("g1", { thankedOn: "2027-03-02" }), gift("g2")]);
    expect(screen.getByRole("tab", { name: "Lista", selected: true })).toBeTruthy();
    const tile = within(screen.getByTestId("gifts-summary")).getByRole("button");
    await user.click(tile);
    expect(screen.getByRole("tab", { name: "Ricevuti", selected: true })).toBeTruthy();
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { level: 2, name: "Ricevuti" }),
    );
    expect(screen.getByRole("button", { name: "Da ringraziare (1)", pressed: true })).toBeTruthy();
    expect(screen.getByText("Mostro i regali da ringraziare: 1")).toBeTruthy();
    expect(screen.getByText("Cosa g2")).toBeTruthy();
    expect(screen.queryByText("Cosa g1")).toBeNull();
  });

  it("AC6: 'Segna ricevuto' on a row opens the sheet with that item chosen", async () => {
    const user = userEvent.setup();
    show([item("a", "Piatti")], []);
    await user.click(screen.getByRole("button", { name: "Segna ricevuto: Piatti" }));
    const dialog = await screen.findByRole("dialog");
    const select = within(dialog).getByLabelText("Per quale voce *") as HTMLSelectElement;
    expect(select.value).toBe("a");
  });

  it("AC6: at 1000 live received gifts the row 'Segna ricevuto' is disabled with the reason", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 1000 }, (_, i) => gift(`g${i}`, { thankedOn: "2027-03-02" }));
    show([item("a", "Piatti")], many);
    const button = screen.getByRole("button", { name: "Segna ricevuto: Piatti" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    const reason = document.getElementById(button.getAttribute("aria-describedby") ?? "");
    expect(reason?.textContent).toBe("Hai raggiunto il massimo di 1.000 regali ricevuti.");
    await user.click(button);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("AC3: at 200 live items the '+' stays visible, disabled with the reason, and does not open", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 200 }, (_, i) => item(`i${i}`, `Voce ${i}`));
    show([...many, item("gone", "Via", { deletedAt: "2027-02-01T00:00:00Z" })], []);
    const button = screen.getByRole("button", { name: "Aggiungi un regalo" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    const reason = document.getElementById(button.getAttribute("aria-describedby") ?? "");
    expect(reason?.textContent).toBe("Hai raggiunto il massimo di 200 voci.");
    await user.click(button);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("AC3: deleted items do not count; the '+' opens the new item form", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 199 }, (_, i) => item(`i${i}`, `Voce ${i}`));
    show([...many, item("gone", "Via", { deletedAt: "2027-02-01T00:00:00Z" })], []);
    const button = screen.getByRole("button", { name: "Aggiungi un regalo" });
    expect(button.getAttribute("aria-disabled")).toBeNull();
    await user.click(button);
    expect(await screen.findByRole("dialog", { name: "Nuova voce" })).toBeTruthy();
  });

  it("on the 'Ricevuti' tab the '+' of the header records a received gift", async () => {
    const user = userEvent.setup();
    show([item("a", "Piatti")], []);
    await user.click(screen.getByRole("tab", { name: "Ricevuti" }));
    const [header] = screen.getAllByRole("button", { name: "Segna un regalo ricevuto" });
    await user.click(header as HTMLElement);
    const dialog = await screen.findByRole("dialog");
    const select = within(dialog).getByLabelText("Per quale voce *") as HTMLSelectElement;
    expect(select.value).toBe("");
  });

  it("AC1: a failed load shows the not-migrated message with Riprova", async () => {
    const user = userEvent.setup();
    render(<GiftsLoadFailure notMigrated />);
    expect(
      screen.getByText("La lista nozze non è ancora disponibile. Riprova tra qualche minuto."),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Riprova" }));
    expect(mocks.refresh).toHaveBeenCalled();
  });
});

describe("GiftsScreen visibility switch (R-15)", () => {
  const items = [
    item("i1", "Frullatore"),
    item("i2", "Set piatti"),
    item("i3", "Vecchio", { deletedAt: "2027-02-01T00:00:00Z" }),
  ];
  const mockSet = () => vi.mocked(setVisibleAction);

  function showSwitch(visible: boolean, canWrite = true, ready = true, list = items) {
    return render(
      <GiftsScreen
        items={list}
        received={[]}
        canWrite={canWrite}
        suggestions={[]}
        now={NOW}
        reservations={{ ready, visible, rows: [] }}
      />,
    );
  }

  it("AC1: off when turned off, with the state text and no section on the old schema", () => {
    showSwitch(false);
    expect(
      screen
        .getByRole("switch", { name: "Mostra la lista agli invitati" })
        .getAttribute("aria-checked"),
    ).toBe("false");
    expect(screen.getByText(/Spento: la pagina degli invitati non mostra la lista\./)).toBeTruthy();
    expect(screen.getByText(/Le prenotazioni restano salvate anche da spento\./)).toBeTruthy();
    cleanup();
    showSwitch(false, true, false);
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText(/Le prenotazioni restano/)).toBeNull();
  });

  it("AC8: the list shows the choices of live items only (liveReservations wiring)", () => {
    const row = (id: string, itemId: string, label: string) => ({
      id,
      itemId,
      kind: "item" as const,
      groupId: "g1",
      guestId: null,
      createdAt: "2027-02-02T00:00:00Z",
      label,
      active: true,
    });
    render(
      <GiftsScreen
        items={items}
        received={[]}
        canWrite
        suggestions={[]}
        now={NOW}
        reservations={{
          ready: true,
          visible: true,
          rows: [row("r1", "i1", "Famiglia Verdi"), row("r2", "i3", "Famiglia Neri")],
        }}
      />,
    );
    expect(screen.getByText("Prenotato da Famiglia Verdi")).toBeTruthy();
    expect(screen.queryByText(/Famiglia Neri/)).toBeNull();
    expect(screen.getAllByText(/Prenotato da/)).toHaveLength(1);
  });

  it("AC1: a read-only member sees the state, no control", () => {
    showSwitch(true, false);
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByText(/Acceso: gli invitati vedono la lista dal loro link\./)).toBeTruthy();
  });

  it("AC1: turning on asks first with the live count; it changes only after Accendi", async () => {
    const user = userEvent.setup();
    mockSet().mockResolvedValue({ ok: true, data: { visible: true } });
    showSwitch(false);
    const sw = screen.getByRole("switch");
    await user.click(sw);
    const dialog = screen.getByRole("alertdialog");
    expect(
      within(dialog).getByText(
        /2 voci diventano visibili agli invitati\. Note, ricevuti e quote raccolte restano privati\./,
      ),
    ).toBeTruthy();
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Annulla" }));
    expect(sw.getAttribute("aria-checked")).toBe("false");
    expect(mockSet()).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Accendi" }));
    expect(mockSet()).toHaveBeenCalledWith({ visible: true });
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
  });

  it("AC1: Annulla in the dialog leaves it off; zero items say the section will appear later", async () => {
    const user = userEvent.setup();
    showSwitch(false, true, true, []);
    await user.click(screen.getByRole("switch"));
    const dialog = screen.getByRole("alertdialog");
    expect(
      within(dialog).getByText("Non hai ancora voci: la sezione comparirà quando ne aggiungerai."),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Annulla" }));
    expect(mockSet()).not.toHaveBeenCalled();
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
  });

  it("AC1: turning off is immediate and the toast Annulla turns it on again", async () => {
    const user = userEvent.setup();
    mockSet().mockResolvedValue({ ok: true, data: { visible: false } });
    showSwitch(true);
    await user.click(screen.getByRole("switch"));
    expect(mockSet()).toHaveBeenCalledWith({ visible: false });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    const [message, options] = mocks.toast.mock.calls[0] as [
      string,
      { duration: number; action: { label: string; onClick: () => void } },
    ];
    expect(message).toBe("Lista nascosta agli invitati.");
    expect(options.duration).toBeGreaterThanOrEqual(8000);
    expect(options.action.label).toBe("Annulla");
    mockSet().mockResolvedValue({ ok: true, data: { visible: true } });
    await act(async () => options.action.onClick());
    expect(mockSet()).toHaveBeenLastCalledWith({ visible: true });
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
  });

  it("follows the partner's change when the page brings fresh data", () => {
    const view = showSwitch(false);
    view.rerender(
      <GiftsScreen
        items={items}
        received={[]}
        canWrite
        suggestions={[]}
        now={NOW}
        reservations={{ ready: true, visible: true, rows: [] }}
      />,
    );
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
  });

  it("with no answer it names the switch and is usable again", async () => {
    // The screen is read again only once the app answers the probe (REV-1).
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }));
    const user = userEvent.setup();
    mockSet().mockRejectedValue(new TypeError("Failed to fetch"));
    showSwitch(true);
    await user.click(screen.getByRole("switch"));
    expect(mocks.toast.error).toHaveBeenCalledWith(
      "Non so se la scelta di mostrare la lista agli invitati è stata salvata. Controlla.",
    );
    expect(screen.getByRole("switch").getAttribute("aria-disabled")).toBe("false");
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
  });

  it("AC1: a failure shows the error toast and the value stays as it was", async () => {
    const user = userEvent.setup();
    mockSet().mockResolvedValue({ ok: false, code: "unknown", message: "x" });
    showSwitch(true);
    await user.click(screen.getByRole("switch"));
    expect(mocks.toast.error).toHaveBeenCalledWith(
      "Non sono riuscito a cambiare l'interruttore: riprova.",
    );
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
  });
});
