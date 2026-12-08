// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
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
    expect(summary.getByText("3 voci · € 1.250")).toBeTruthy();
    expect(summary.getByText("1 senza prezzo")).toBeTruthy();
    expect(summary.getByText("1 fuori lista")).toBeTruthy();
    expect(summary.getByText("€ 950")).toBeTruthy();
    expect(summary.getByRole("button", { name: /Da ringraziare/ }).textContent).toBe(
      "Da ringraziare1",
    );
  });

  it("AC9: no items says 'nessuna voce'; all items without price says 'prezzi non indicati'", () => {
    const { unmount } = show([], [gift("g1")]);
    expect(screen.getByText("nessuna voce")).toBeTruthy();
    unmount();
    show([item("a", "Piatti"), item("b", "Forno")], []);
    expect(screen.getByText("2 voci · prezzi non indicati")).toBeTruthy();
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
