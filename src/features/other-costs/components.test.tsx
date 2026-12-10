// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  restore: vi.fn(),
  bring: vi.fn(),
  updatePlanned: vi.fn(),
  categoryItems: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("./actions", () => ({
  createCostAction: mocks.create,
  updateCostAction: mocks.update,
  deleteCostAction: mocks.remove,
  restoreCostAction: mocks.restore,
  bringCostToBudgetAction: mocks.bring,
  updatePlannedFromCostAction: mocks.updatePlanned,
  categoryItemsAction: mocks.categoryItems,
}));
vi.mock("@/features/location-costs/actions", () => ({ setEstimateAction: vi.fn() }));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
Element.prototype.scrollIntoView = vi.fn();

import { NO_PEOPLE_MESSAGE, estimate, resolvePeople } from "@/domain/location-costs";
import { grandTotal, otherCostsTotal, perCandidate, type Candidate } from "@/domain/other-costs";
import type { EstimateContext } from "@/features/location-costs/types";
import { CandidateTotals } from "./CandidateTotals";
import { GrandTotal } from "./GrandTotal";
import { OtherCostRow } from "./OtherCostRow";
import { OtherCostsPage } from "./OtherCostsPage";
import { OtherCostSheet } from "./OtherCostSheet";
import type { CostBudgetLink, CostRecord, CostsSnapshot } from "./types";

beforeEach(() => {
  vi.clearAllMocks();
  window.location.hash = "";
});
afterEach(() => cleanup());

const CATEGORIES = [
  { id: "cat-foto", name: "Foto e video", defaultKey: null },
  { id: "cat-musica", name: "Musica", defaultKey: null },
];

const cost = (over: Partial<CostRecord> & { id: string }): CostRecord => ({
  version: 3,
  name: "Fotografo",
  categoryId: "cat-foto",
  kind: "one_off",
  amountCents: 250_000,
  childAmountCents: null,
  quantity: null,
  included: true,
  ...over,
});

const CONTEXT: EstimateContext = {
  setting: null,
  counts: {
    guestList: { adult: 80, child: 10, infant: 2 },
    yes: { adult: 40, child: 0, infant: 0 },
  },
  band: null,
  writesReady: true,
};

function snapshot(over: Partial<CostsSnapshot> = {}): CostsSnapshot {
  return {
    costs: [],
    categories: CATEGORIES,
    canReadDecisions: true,
    context: CONTEXT,
    headcount: resolvePeople(CONTEXT.setting, CONTEXT.counts, null).people,
    locations: [],
    costLinkReady: true,
    links: [],
    ...over,
  };
}

const link = (over: Partial<CostBudgetLink> = {}): CostBudgetLink => ({
  id: "item-1",
  version: 4,
  status: "planned",
  description: "Fotografo",
  agreedCents: null,
  plannedCents: 250_000,
  categoryId: "cat-foto",
  otherCostId: "a",
  ...over,
});

const page = (s: CostsSnapshot) => (
  <OtherCostsPage snapshot={s} partnerName="Giulia" writerName={null} />
);

describe("GrandTotal", () => {
  it("shows the total with the parts, the extras and the link to the location", () => {
    const location = {
      kind: "chosen" as const,
      name: "Villa Rosa",
      estimate: estimate(
        { adultCents: 10_000, childCents: null, infantCents: null },
        { adultCents: null, childCents: null, infantCents: null },
        [],
        {
          main: { adults: 10, children: 0, infants: 0 },
          party: { adults: 0, children: 0, infants: 0 },
        },
      ),
    };
    const others = otherCostsTotal(
      [cost({ id: "a" }), cost({ id: "b", included: false, amountCents: 10_000 })],
      ["cat-foto"],
      null,
    );
    render(<GrandTotal gt={grandTotal(location, others)} location={location} />);
    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Totale stimato");
    expect(screen.getByText(/Location Villa Rosa/).textContent).toContain("Altri costi");
    expect(screen.getByText(/Con gli extra a scelta/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Vedi la location" }).getAttribute("href")).toBe(
      "/scelte/location",
    );
  });

  it("never shows a big figure or € 0 without decisions/read, only the labelled fixed part", () => {
    const others = otherCostsTotal([cost({ id: "a" })], ["cat-foto"], null);
    const location = { kind: "denied" as const };
    render(<GrandTotal gt={grandTotal(location, others)} location={location} />);
    expect(screen.getByText("Totale senza la location")).toBeTruthy();
    expect(screen.getByText("Location non disponibile")).toBeTruthy();
    expect(screen.getByText(/Una volta sola e a quantità/)).toBeTruthy();
    expect(screen.queryByText(/Totale stimato €/)).toBeNull();
    expect(document.body.textContent).not.toContain("€ 0");
  });

  it("says Da inserire with nothing typed and no location, never € 0", () => {
    const others = otherCostsTotal([], [], null);
    const location = { kind: "none" as const };
    render(<GrandTotal gt={grandTotal(location, others)} location={location} />);
    expect(screen.getByText("Da inserire")).toBeTruthy();
    expect(document.body.textContent).not.toContain("€ 0");
  });

  it("says Da inserire with only optional costs and no location", () => {
    const others = otherCostsTotal([cost({ id: "a", included: false })], ["cat-foto"], null);
    const location = { kind: "none" as const };
    render(<GrandTotal gt={grandTotal(location, others)} location={location} />);
    expect(screen.getByText("Da inserire")).toBeTruthy();
    expect(document.body.textContent).not.toContain("€ 0");
  });

  it("labels the costs alone when no location is chosen", () => {
    const others = otherCostsTotal([cost({ id: "a" })], ["cat-foto"], null);
    const location = { kind: "none" as const };
    render(<GrandTotal gt={grandTotal(location, others)} location={location} />);
    expect(screen.getByText(/Altri costi .* \(senza la location\)/)).toBeTruthy();
  });

  it("withholds the figure when nobody is counted for a per-person cost", () => {
    const nobody = {
      main: { adults: 0, children: 0, infants: 0 },
      party: { adults: 0, children: 0, infants: 0 },
    };
    const others = otherCostsTotal(
      [cost({ id: "a", kind: "per_person" }), cost({ id: "b", name: "Fiori" })],
      ["cat-foto"],
      nobody,
    );
    const location = { kind: "none" as const };
    render(<GrandTotal gt={grandTotal(location, others)} location={location} />);
    // The sentence is said once, by the page's people line: not inside the total box too.
    expect(screen.queryByText(NO_PEOPLE_MESSAGE)).toBeNull();
    expect(screen.getByText(/Una volta sola e a quantità/)).toBeTruthy();
    expect(screen.queryByText(/Totale stimato €/)).toBeNull();
    expect(document.body.textContent).not.toContain("€ 0");
  });

  it("withholds the figure when the number of people is not readable", () => {
    const others = otherCostsTotal([cost({ id: "a", kind: "per_person" })], ["cat-foto"], null);
    const location = { kind: "none" as const };
    render(<GrandTotal gt={grandTotal(location, others)} location={location} />);
    expect(screen.getByText("Numero non disponibile")).toBeTruthy();
    expect(screen.queryByText(/Totale stimato €/)).toBeNull();
  });
});

describe("CandidateTotals", () => {
  const people = {
    main: { adults: 10, children: 0, infants: 0 },
    party: { adults: 0, children: 0, infants: 0 },
  };
  const none = { adultCents: null, childCents: null, infantCents: null };
  const candidate = (id: string, name: string, adultCents: number | null): Candidate => ({
    id,
    name,
    estimate: estimate({ ...none, adultCents }, none, [], people),
    discarded: false,
    deleted: false,
  });

  it("lists complete first (cheapest first), then Costi da inserire, on two lines", () => {
    const others = otherCostsTotal([cost({ id: "a" })], ["cat-foto"], null);
    const rows = perCandidate(
      [
        candidate("1", "Villa Cara", 20_000),
        candidate("2", "Senza prezzi", null),
        candidate("3", "Villa Cheap", 5_000),
      ],
      others,
    );
    render(<CandidateTotals candidates={rows} />);
    const items = within(screen.getByTestId("candidate-totals")).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringContaining("Villa Cheap"),
      expect.stringContaining("Villa Cara"),
      expect.stringContaining("Senza prezzi"),
    ]);
    expect(items[0]!.textContent).toMatch(/location .* \+ altri costi/);
    expect(items[2]!.textContent).toContain("Costi da inserire");
  });

  it("with no candidate says only the costs count", () => {
    render(<CandidateTotals candidates={[]} />);
    expect(screen.getByText("Nessuna location ancora: conta solo gli altri costi")).toBeTruthy();
  });
});

describe("OtherCostRow", () => {
  const row = (c: CostRecord) => otherCostsTotal([c], [c.categoryId], null).groups[0]!.rows[0]!;

  it("has the anchor id, the calculation in text and the optional marker", () => {
    render(
      <ul>
        <OtherCostRow row={row(cost({ id: "x1", included: false }))} onOpen={vi.fn()} />
      </ul>,
    );
    expect(document.getElementById("cost-x1")).toBeTruthy();
    expect(screen.getByText(/solo se lo vuoi/i)).toBeTruthy();
  });

  it("puts the focus on the name when the page opens with the hash", () => {
    window.location.hash = "#cost-x2";
    render(
      <ul>
        <OtherCostRow row={row(cost({ id: "x2" }))} onOpen={vi.fn()} />
      </ul>,
    );
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Fotografo" }));
  });

  it("says Numero non disponibile for a per-person cost with no number", () => {
    render(
      <ul>
        <OtherCostRow row={row(cost({ id: "x3", kind: "per_person" }))} onOpen={vi.fn()} />
      </ul>,
    );
    expect(screen.getByText(/Numero non disponibile/)).toBeTruthy();
  });
});

describe("OtherCostsPage", () => {
  it("orders total, people, costs; groups follow the Budget and Senza categoria is last", () => {
    render(
      page(
        snapshot({
          costs: [
            cost({ id: "a", name: "Orfano", categoryId: "gone" }),
            cost({ id: "b", name: "DJ", categoryId: "cat-musica" }),
            cost({ id: "c", name: "Fotografo" }),
          ],
        }),
      ),
    );
    const root = screen.getByTestId("other-costs-page");
    const text = root.textContent ?? "";
    expect(text.indexOf("Totale stimato")).toBeLessThan(text.indexOf("per "));
    const change = screen.getByRole("button", { name: /Cambia/ });
    const costsHeading = screen.getByRole("heading", { level: 2, name: "Costi" });
    expect(
      change.compareDocumentPosition(costsHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const groups = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(groups).toEqual([
      expect.stringContaining("Foto e video"),
      expect.stringContaining("Musica"),
      expect.stringContaining("Senza categoria"),
    ]);
    expect(groups[0]).toContain("€");
  });

  it("shows the extras line with only optional costs, and the no-people sentence once", () => {
    render(page(snapshot({ costs: [cost({ id: "a", included: false })] })));
    expect(screen.getByText("Da inserire")).toBeTruthy();
    expect(screen.getByText(/Con gli extra a scelta: .*2\.500/)).toBeTruthy();
    cleanup();
    const nobody = {
      main: { adults: 0, children: 0, infants: 0 },
      party: { adults: 0, children: 0, infants: 0 },
    };
    render(page(snapshot({ headcount: nobody, costs: [cost({ id: "b", kind: "per_person" })] })));
    expect(screen.getAllByText(NO_PEOPLE_MESSAGE)).toHaveLength(1);
  });

  it("withholds the group subtotal when a counted per-person cost has nobody to count", () => {
    const nobody = {
      main: { adults: 0, children: 0, infants: 0 },
      party: { adults: 0, children: 0, infants: 0 },
    };
    render(
      page(
        snapshot({
          headcount: nobody,
          costs: [cost({ id: "p", kind: "per_person", name: "Menu" })],
        }),
      ),
    );
    const heading = screen.getByRole("heading", { level: 3 });
    expect(heading.textContent).toContain("Persone da indicare");
    expect(heading.textContent).not.toContain("€");
  });

  it("explains the empty state and keeps Aggiungi un costo next to the heading", () => {
    render(page(snapshot()));
    expect(screen.getByText(/Qui scrivi i costi come te li danno i fornitori/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Aggiungi un costo" })).toBeTruthy();
  });

  it("disables Aggiungi un costo at 100 with the reason, still focusable, and does not open", async () => {
    const costs = Array.from({ length: 100 }, (_, i) => cost({ id: `c${i}`, name: `Costo ${i}` }));
    render(page(snapshot({ costs })));
    const add = screen.getByRole("button", { name: "Aggiungi un costo" });
    expect(add.getAttribute("aria-disabled")).toBe("true");
    expect(add.hasAttribute("disabled")).toBe(false);
    const reason = document.getElementById(add.getAttribute("aria-describedby")!);
    expect(reason?.textContent).toBe("Hai raggiunto i 100 costi.");
    await userEvent.click(add);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("without decisions/read shows no people number and no location", () => {
    render(
      page(
        snapshot({
          canReadDecisions: false,
          context: null,
          headcount: null,
          costs: [cost({ id: "a" })],
        }),
      ),
    );
    expect(screen.queryByText("Cambia")).toBeNull();
    expect(screen.getByText("Totale senza la location")).toBeTruthy();
  });

  it("opens the sheet from a row and keeps the commands for read-only users (server error shown)", async () => {
    mocks.update.mockResolvedValue({
      ok: false,
      code: "forbidden",
      message: "Non puoi modificare i costi.",
    });
    render(page(snapshot({ costs: [cost({ id: "a" })] })));
    await userEvent.click(screen.getByRole("button", { name: "Fotografo" }));
    await userEvent.clear(screen.getByLabelText("Nome"));
    await userEvent.type(screen.getByLabelText("Nome"), "Fotografo bis");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ id: "a", version: 3 }));
    expect((await screen.findAllByText("Non puoi modificare i costi."))[0]).toBeTruthy();
  });
});

describe("OtherCostSheet", () => {
  const base = {
    open: true,
    onOpenChange: vi.fn(),
    categories: CATEGORIES,
    headcount: null,
    partnerName: "Giulia",
    onStale: vi.fn(),
    onDeleted: vi.fn(),
    onCloseFocus: vi.fn(),
  };

  it("starts with nothing preselected and shows the fields only after the kind", async () => {
    render(<OtherCostSheet {...base} cost={null} />);
    expect((screen.getByLabelText("Categoria") as HTMLSelectElement).value).toBe("");
    expect(screen.queryByRole("radio", { checked: true })).toBeNull();
    expect(screen.queryByLabelText("Importo")).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: /A quantità/ }));
    expect(screen.getByLabelText("Prezzo unitario")).toBeTruthy();
    expect(screen.getByLabelText("Quantità")).toBeTruthy();
    await userEvent.click(screen.getByRole("radio", { name: /A persona/ }));
    expect(screen.getByLabelText("Bambini")).toBeTruthy();
    expect(screen.queryByLabelText("Quantità")).toBeNull();
  });

  it("shows an error per field and a summary, and saves nothing", async () => {
    render(<OtherCostSheet {...base} cost={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(screen.getByText("Scrivi un nome")).toBeTruthy();
    expect(screen.getByText("Scegli una categoria", { selector: "p" })).toBeTruthy();
    expect(screen.getByText("Scegli come si paga")).toBeTruthy();
    expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
    expect(mocks.create).not.toHaveBeenCalled();
    // Fixing a field drops its own error; the others stay.
    await userEvent.type(screen.getByLabelText("Nome"), "DJ");
    expect(screen.queryByText("Scrivi un nome")).toBeNull();
    expect(screen.getByText("Scegli come si paga")).toBeTruthy();
    await userEvent.click(screen.getByRole("radio", { name: /Una volta sola/ }));
    expect(screen.queryByText("Scegli come si paga")).toBeNull();
  });

  it("creates a cost with the chosen values and toasts", async () => {
    mocks.create.mockResolvedValue({ ok: true, data: { id: "n", version: 1 } });
    render(<OtherCostSheet {...base} cost={null} />);
    await userEvent.type(screen.getByLabelText("Nome"), "  DJ ");
    await userEvent.selectOptions(screen.getByLabelText("Categoria"), "cat-musica");
    await userEvent.click(screen.getByRole("radio", { name: /Una volta sola/ }));
    await userEvent.type(screen.getByLabelText("Importo"), "1500");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(mocks.create).toHaveBeenCalledWith({
      name: "DJ",
      categoryId: "cat-musica",
      kind: "one_off",
      amountCents: 150_000,
      childAmountCents: null,
      quantity: null,
      included: true,
    });
    expect(mocks.toast).toHaveBeenCalledWith("Costo salvato");
    expect(base.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("asks for a new category when the cost's category was deleted", async () => {
    render(
      <OtherCostSheet {...base} cost={{ ...cost({ id: "a", categoryId: "gone" }), version: 2 }} />,
    );
    expect((screen.getByLabelText("Categoria") as HTMLSelectElement).value).toBe("");
    expect(screen.getByText("Scegli una nuova categoria")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(mocks.update).not.toHaveBeenCalled();
    // The hint and the field error both say it; never "Scegli una categoria" as a paragraph.
    expect(screen.getAllByText("Scegli una nuova categoria")).toHaveLength(2);
    expect(screen.queryByText("Scegli una categoria", { selector: "p" })).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText("Categoria"), "cat-musica");
    // After picking one, the hint and the error are gone.
    expect(screen.queryByText("Scegli una nuova categoria")).toBeNull();
  });

  it("shows the server error (limit) inside the sheet", async () => {
    mocks.create.mockResolvedValue({
      ok: false,
      code: "too_many_costs",
      message: "Hai raggiunto i 100 costi.",
    });
    render(<OtherCostSheet {...base} cost={null} />);
    await userEvent.type(screen.getByLabelText("Nome"), "DJ");
    await userEvent.selectOptions(screen.getByLabelText("Categoria"), "cat-musica");
    await userEvent.click(screen.getByRole("radio", { name: /Una volta sola/ }));
    await userEvent.type(screen.getByLabelText("Importo"), "10");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(await screen.findByText("Hai raggiunto i 100 costi.")).toBeTruthy();
  });

  it("deletes after a confirmation inside the sheet and offers Annulla in the toast", async () => {
    mocks.remove.mockResolvedValue({ ok: true, data: { version: 5 } });
    mocks.restore.mockResolvedValue({ ok: true, data: { version: 6 } });
    render(<OtherCostSheet {...base} cost={{ ...cost({ id: "a" }), version: 4 }} />);
    await userEvent.click(screen.getByRole("button", { name: "Elimina" }));
    expect(screen.getByText("Eliminare «Fotografo»?")).toBeTruthy();
    expect(mocks.remove).not.toHaveBeenCalled();
    const dialog = screen.getByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Elimina" }));
    expect(mocks.remove).toHaveBeenCalledWith({ id: "a", version: 4 });
    expect(base.onDeleted).toHaveBeenCalled();
    const [, options] = mocks.toast.mock.calls.at(-1)!;
    expect(options.action.label).toBe("Annulla");
    await act(async () => options.action.onClick());
    expect(mocks.restore).toHaveBeenCalledWith({ id: "a", version: 5 });
  });

  it("shows the error when Annulla hits the limit", async () => {
    mocks.remove.mockResolvedValue({ ok: true, data: { version: 5 } });
    mocks.restore.mockResolvedValue({
      ok: false,
      code: "too_many_costs",
      message: "Hai raggiunto i 100 costi.",
    });
    render(<OtherCostSheet {...base} cost={{ ...cost({ id: "a" }), version: 4 }} />);
    await userEvent.click(screen.getByRole("button", { name: "Elimina" }));
    await userEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Elimina" }),
    );
    const [, options] = mocks.toast.mock.calls.at(-1)!;
    await act(async () => options.action.onClick());
    expect(mocks.toast.error).toHaveBeenCalledWith("Hai raggiunto i 100 costi.");
  });

  it("opens the conflict dialog with the fields in text and retries with the other version", async () => {
    mocks.update
      .mockResolvedValueOnce({
        ok: false,
        code: "conflict",
        message: "conflitto",
        conflict: {
          current: {
            name: "Fotografo",
            categoryId: "cat-foto",
            kind: "one_off",
            amountCents: 300_000,
            childAmountCents: null,
            quantity: null,
            included: false,
            version: 7,
          },
          changedByName: "Giulia",
          changedAt: new Date().toISOString(),
        },
      })
      .mockResolvedValueOnce({ ok: true, data: { version: 8 } });
    render(<OtherCostSheet {...base} cost={{ ...cost({ id: "a" }), version: 4 }} />);
    await userEvent.clear(screen.getByLabelText("Importo"));
    await userEvent.type(screen.getByLabelText("Importo"), "2600");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Vedi cosa è cambiato" }));
    expect(within(dialog).getByText("Solo se lo vuoi")).toBeTruthy();
    expect(within(dialog).getAllByText(/€/).length).toBeGreaterThan(1);
    await userEvent.click(within(dialog).getByRole("button", { name: "Salva comunque" }));
    expect(mocks.update).toHaveBeenLastCalledWith(expect.objectContaining({ id: "a", version: 7 }));
  });

  it("says in the delete confirmation that the linked Budget item stays (DES-13)", async () => {
    const withCost = { ...cost({ id: "a" }), version: 4 };
    const { unmount } = render(<OtherCostSheet {...base} cost={withCost} />);
    await userEvent.click(screen.getByRole("button", { name: "Elimina" }));
    expect(screen.getByRole("alertdialog").textContent).not.toContain("La voce nel Budget resta");
    unmount();
    render(<OtherCostSheet {...base} cost={withCost} linked />);
    await userEvent.click(screen.getByRole("button", { name: "Elimina" }));
    expect(screen.getByRole("alertdialog").textContent).toContain(
      "La voce nel Budget resta: la togli da lì.",
    );
  });
});

describe("the link to the Budget on a cost row (AC11, AC12)", () => {
  const one = (over: Partial<CostRecord> = {}) => [cost({ id: "a", ...over })];

  it("brings the cost: category preselected, amount, live list of the category, focus on Vedi nel Budget", async () => {
    mocks.categoryItems.mockResolvedValue({
      ok: true,
      data: {
        items: [
          {
            id: "i1",
            description: "Musicista",
            status: "planned",
            plannedCents: 80_000,
            agreedCents: null,
          },
        ],
      },
    });
    mocks.bring.mockResolvedValue({
      ok: true,
      // The server stored another figure than the one on screen: that one is published (REV-12).
      data: { itemId: "item-1", categoryId: "cat-musica", version: 1, plannedCents: 260_000 },
    });
    render(page(snapshot({ costs: one() })));
    await userEvent.click(screen.getByRole("button", { name: "Porta nel Budget" }));
    const dialog = screen.getByRole("dialog");
    expect((within(dialog).getByLabelText("Categoria") as HTMLSelectElement).value).toBe(
      "cat-foto",
    );
    expect(within(dialog).getByTestId("bring-description").textContent).toBe("Fotografo");
    expect(within(dialog).getByTestId("bring-amount").textContent).toMatch(/^Previsto €\s2\.500$/);
    await userEvent.selectOptions(within(dialog).getByLabelText("Categoria"), "cat-musica");
    expect(mocks.categoryItems).toHaveBeenLastCalledWith({ categoryId: "cat-musica" });
    expect((await within(dialog).findByTestId("bring-existing")).textContent).toMatch(
      /^In Musica c'è già: Musicista €\s800$/,
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Porta nel Budget" }));
    expect(mocks.bring).toHaveBeenCalledWith({
      costId: "a",
      categoryId: "cat-musica",
      expectedCents: 250_000,
    });
    expect(mocks.toast).toHaveBeenCalledWith("Portata nel Budget");
    const see = await screen.findByRole("link", { name: "Vedi nel Budget" });
    expect(see.getAttribute("href")).toBe("/budget/cat-musica");
    expect(document.activeElement).toBe(see);
    expect(screen.getByTestId("budget-link").textContent).toMatch(
      /È nel Budget: €\s2\.600 previsti/,
    );
  });

  it("writes 'per N persone' with the people a cost counts: adults and children, no infants", async () => {
    const { main } = snapshot().headcount!;
    expect(main.infants).toBeGreaterThan(0); // the case only means something with infants
    render(page(snapshot({ costs: one({ kind: "per_person", amountCents: 5_000 }) })));
    await userEvent.click(screen.getByRole("button", { name: "Porta nel Budget" }));
    expect(screen.getByTestId("bring-amount").textContent).toContain(
      `· per ${main.adults + main.children} persone`,
    );
  });

  it("a per-person cost with nobody to count is blocked with 'Persone da indicare', never € 0", () => {
    const nobody = {
      main: { adults: 0, children: 0, infants: 0 },
      party: { adults: 0, children: 0, infants: 0 },
    };
    render(
      page(snapshot({ costs: one({ kind: "per_person", amountCents: 5_000 }), headcount: nobody })),
    );
    const button = screen.getByRole("button", { name: "Porta nel Budget" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(button.getAttribute("aria-describedby")!)?.textContent).toBe(
      "Persone da indicare",
    );
    expect(screen.getByTestId("cost-a").textContent).not.toMatch(/€\s0(?!\d)/);
    expect(screen.getByTestId("cost-a").textContent).toContain("Persone da indicare");
  });

  it("a cost that stops counting meanwhile: the refusal is read in the open dialog, the page refreshes, the row keeps only the reason", async () => {
    mocks.bring.mockResolvedValue({
      ok: false,
      code: "not_counted",
      message: "Prima contalo nel totale",
    });
    const { rerender } = render(page(snapshot({ costs: one() })));
    await userEvent.click(screen.getByRole("button", { name: "Porta nel Budget" }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Porta nel Budget" }),
    );
    expect((await screen.findByRole("alert")).textContent).toBe("Prima contalo nel totale");
    expect(mocks.refresh).toHaveBeenCalled();
    // the refreshed page arrives with the cost no longer counted
    rerender(page(snapshot({ costs: one({ included: false }) })));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("alert").textContent).toBe("Prima contalo nel totale");
    await userEvent.click(within(dialog).getByRole("button", { name: "Annulla" }));
    expect(screen.queryByRole("button", { name: "Porta nel Budget" })).toBeNull();
    expect(screen.getByTestId("cost-a").textContent).toContain("Prima contalo nel totale");
  });

  it("amount_changed refreshes, and the dialog then shows and sends the new figure", async () => {
    mocks.bring.mockResolvedValueOnce({
      ok: false,
      code: "amount_changed",
      message: "L'importo è cambiato: ora è € 3.000. Ricontrolla e conferma.",
    });
    const { rerender } = render(page(snapshot({ costs: one() })));
    await userEvent.click(screen.getByRole("button", { name: "Porta nel Budget" }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Porta nel Budget" }),
    );
    expect((await screen.findByRole("alert")).textContent).toContain("L'importo è cambiato");
    expect(mocks.refresh).toHaveBeenCalled();
    rerender(page(snapshot({ costs: one({ amountCents: 300_000 }) })));
    expect(screen.getByTestId("bring-amount").textContent).toMatch(/^Previsto €\s3\.000$/);
    mocks.bring.mockResolvedValueOnce({
      ok: true,
      data: { itemId: "i", categoryId: "cat-foto", version: 1, plannedCents: 300_000 },
    });
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Porta nel Budget" }),
    );
    expect(mocks.bring).toHaveBeenLastCalledWith({
      costId: "a",
      categoryId: "cat-foto",
      expectedCents: 300_000,
    });
  });

  it("after category_deleted the deleted category is not resent: the select goes back to 'Scegli una categoria'", async () => {
    mocks.bring.mockResolvedValueOnce({
      ok: false,
      code: "category_deleted",
      message: "Scegli una nuova categoria",
    });
    // the cost sits in Musica; the user picked Foto e video, which then gets deleted
    const costs = one({ categoryId: "cat-musica" });
    const { rerender } = render(page(snapshot({ costs })));
    await userEvent.click(screen.getByRole("button", { name: "Porta nel Budget" }));
    await userEvent.selectOptions(screen.getByLabelText("Categoria"), "cat-foto");
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Porta nel Budget" }),
    );
    await screen.findByRole("alert");
    rerender(page(snapshot({ costs, categories: [CATEGORIES[1]!] })));
    const dialog = screen.getByRole("dialog");
    expect((within(dialog).getByLabelText("Categoria") as HTMLSelectElement).value).toBe("");
    expect(
      within(dialog).getByRole("button", { name: "Porta nel Budget" }).hasAttribute("disabled"),
    ).toBe(true);
  });

  it("with no live category the dialog does not promise to create any, and Porta stays off", async () => {
    render(page(snapshot({ costs: one(), categories: [] })));
    await userEvent.click(screen.getByRole("button", { name: "Porta nel Budget" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).not.toContain("creo quelle predefinite");
    expect(dialog.textContent).toContain("Nel Budget non c'è nessuna categoria");
    expect(
      within(dialog).getByRole("button", { name: "Porta nel Budget" }).hasAttribute("disabled"),
    ).toBe(true);
  });

  it("CostChangedHint: amount_changed from the server refreshes the page and says why", async () => {
    mocks.updatePlanned.mockResolvedValue({
      ok: false,
      code: "amount_changed",
      message: "L'importo è cambiato: ora è € 2.700. Ricontrolla e conferma.",
    });
    render(page(snapshot({ costs: one(), links: [link({ plannedCents: 200_000 })] })));
    await userEvent.click(screen.getByRole("button", { name: "Aggiorna il previsto" }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Sì, aggiorna" }),
    );
    expect(mocks.toast.error).toHaveBeenCalledWith(
      "L'importo è cambiato: ora è € 2.700. Ricontrolla e conferma.",
    );
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("does not preselect a deleted category and keeps Porta off until one is chosen", async () => {
    render(page(snapshot({ costs: one({ categoryId: "gone" }) })));
    await userEvent.click(screen.getByRole("button", { name: "Porta nel Budget" }));
    const dialog = screen.getByRole("dialog");
    expect((within(dialog).getByLabelText("Categoria") as HTMLSelectElement).value).toBe("");
    const confirm = within(dialog).getByRole("button", { name: "Porta nel Budget" });
    expect(confirm.hasAttribute("disabled")).toBe(true);
    await userEvent.selectOptions(within(dialog).getByLabelText("Categoria"), "cat-foto");
    expect(confirm.hasAttribute("disabled")).toBe(false);
  });

  it("shows a server refusal in the dialog and 'È già nel Budget' as a toast", async () => {
    mocks.bring.mockResolvedValueOnce({
      ok: false,
      code: "no_people",
      message: "Persone da indicare",
    });
    render(page(snapshot({ costs: one() })));
    await userEvent.click(screen.getByRole("button", { name: "Porta nel Budget" }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Porta nel Budget" }),
    );
    expect((await screen.findByRole("alert")).textContent).toBe("Persone da indicare");
    mocks.bring.mockResolvedValueOnce({
      ok: false,
      code: "already_linked",
      message: "È già nel Budget.",
    });
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Porta nel Budget" }),
    );
    expect(mocks.toast).toHaveBeenCalledWith("È già nel Budget");
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("disables Porta with the reason, still focusable, when the Budget has no link column", () => {
    render(page(snapshot({ costs: one(), costLinkReady: false })));
    const button = screen.getByRole("button", { name: "Porta nel Budget" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.hasAttribute("disabled")).toBe(false);
    expect(document.getElementById(button.getAttribute("aria-describedby")!)?.textContent).toBe(
      "Per ora non si può portare nel Budget.",
    );
  });

  it("an optional cost has only the status text, never the button", () => {
    render(page(snapshot({ costs: one({ included: false }) })));
    expect(screen.queryByRole("button", { name: "Porta nel Budget" })).toBeNull();
    expect(screen.getByText("Prima contalo nel totale")).toBeTruthy();
  });

  it("an optional cost that is linked says so, with the link to the Budget", () => {
    render(page(snapshot({ costs: one({ included: false }), links: [link()] })));
    expect(screen.getByText("Il costo collegato non è più contato")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Vedi nel Budget" })).toBeTruthy();
    expect(screen.queryByTestId("cost-changed")).toBeNull();
  });

  it("a linked cost shows the status and no hint while the amounts agree", () => {
    render(page(snapshot({ costs: one(), links: [link()] })));
    expect(screen.getByTestId("budget-link").textContent).toMatch(
      /È nel Budget: €\s2\.500 previsti/,
    );
    expect(screen.queryByRole("button", { name: "Porta nel Budget" })).toBeNull();
    expect(screen.queryByTestId("cost-changed")).toBeNull();
  });

  it("an agreed item never shows the changed estimate", () => {
    render(
      page(
        snapshot({
          costs: one(),
          links: [link({ status: "agreed", agreedCents: 200_000, plannedCents: 200_000 })],
        }),
      ),
    );
    expect(screen.queryByTestId("cost-changed")).toBeNull();
  });

  it("CostChangedHint: asks first with both amounts and updates only after the Sì", async () => {
    mocks.updatePlanned.mockResolvedValue({ ok: true, data: { version: 5 } });
    render(page(snapshot({ costs: one(), links: [link({ plannedCents: 200_000 })] })));
    expect(screen.getByTestId("cost-changed").textContent).toMatch(
      /^La stima è cambiata: €\s2\.500 \(nel Budget €\s2\.000\)Aggiorna il previsto$/,
    );
    await userEvent.click(screen.getByRole("button", { name: "Aggiorna il previsto" }));
    expect(mocks.updatePlanned).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toMatch(/Il previsto passa da €\s2\.000 a €\s2\.500\?/);
    await userEvent.click(within(dialog).getByRole("button", { name: "Sì, aggiorna" }));
    expect(mocks.updatePlanned).toHaveBeenCalledWith({
      itemId: "item-1",
      version: 4,
      plannedCents: 250_000,
    });
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.stringMatching(/^Previsto aggiornato a €\s2\.500$/),
    );
    expect(mocks.refresh).toHaveBeenCalled();
    // the notice goes away once the amounts agree: the focus is on "Vedi nel Budget" of the row (DES-V2)
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("link", { name: "Vedi nel Budget" })),
    );
  });

  it("CostChangedHint: a refusal is a toast with the partner's name, not a silent change", async () => {
    mocks.updatePlanned.mockResolvedValue({ ok: false, code: "forbidden", message: "x" });
    render(page(snapshot({ costs: one(), links: [link({ plannedCents: 200_000 })] })));
    await userEvent.click(screen.getByRole("button", { name: "Aggiorna il previsto" }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Sì, aggiorna" }),
    );
    expect(mocks.toast.error).toHaveBeenCalledWith(
      "Non puoi modificare il Budget: chiedi a Giulia.",
    );
  });

  it("CostChangedHint: a Budget conflict opens the Budget's conflict dialog and retries", async () => {
    mocks.updatePlanned
      .mockResolvedValueOnce({
        ok: false,
        code: "conflict",
        message: "conflitto",
        conflict: {
          current: {
            description: "Fotografo",
            status: "planned",
            plannedCents: 220_000,
            version: 9,
          },
          changedByName: "Giulia",
          changedAt: new Date().toISOString(),
        },
      })
      .mockResolvedValueOnce({ ok: true, data: { version: 10 } });
    render(page(snapshot({ costs: one(), links: [link({ plannedCents: 200_000 })] })));
    await userEvent.click(screen.getByRole("button", { name: "Aggiorna il previsto" }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Sì, aggiorna" }),
    );
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Salva comunque" }));
    expect(mocks.updatePlanned).toHaveBeenLastCalledWith({
      itemId: "item-1",
      version: 9,
      plannedCents: 250_000,
    });
  });
});
