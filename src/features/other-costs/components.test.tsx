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
  addOperator: vi.fn(),
  updateOperator: vi.fn(),
  deleteOperator: vi.fn(),
  restoreOperator: vi.fn(),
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
  addOperatorAction: mocks.addOperator,
  updateOperatorAction: mocks.updateOperator,
  deleteOperatorAction: mocks.deleteOperator,
  restoreOperatorAction: mocks.restoreOperator,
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
import type { CostBudgetLink, CostRecord, CostsSnapshot, OperatorItem } from "./types";
import type { SupplierLinks } from "@/features/suppliers/types";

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
    // what it is, the figure and the note are three lines of one sentence
    expect(screen.getByTestId("grand-total").textContent).toMatch(
      /Altri costi .* \(senza la location\)/,
    );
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

  // R-17 (PO-21): a location cost "A persona" that also counts the party-only people changes the
  // total of that candidate: 10 main × € 100 + 4 party × € 0 = € 1.000, plus € 5 × 14 people = € 70.
  it("a candidate with a lit cost counts its party part in the total (R-17)", () => {
    const withParty = {
      main: { adults: 10, children: 0, infants: 0 },
      party: { adults: 4, children: 0, infants: 0 },
    };
    const free = { adultCents: 0, childCents: null, infantCents: null };
    const hundred = { adultCents: 10_000, childCents: null, infantCents: null };
    const perPerson = {
      id: "conf",
      name: "Confettata",
      kind: "per_person" as const,
      amountCents: 500,
      childAmountCents: null,
      included: true,
    };
    const make = (id: string, name: string, alsoParty: boolean): Candidate => ({
      id,
      name,
      estimate: estimate(
        hundred,
        free,
        [alsoParty ? { ...perPerson, alsoParty: true } : perPerson],
        withParty,
      ),
      discarded: false,
      deleted: false,
    });
    const others = otherCostsTotal([cost({ id: "a" })], ["cat-foto"], null);
    const rows = perCandidate(
      [make("1", "Con party", true), make("2", "Senza party", false)],
      others,
    );
    render(<CandidateTotals candidates={rows} />);
    const items = within(screen.getByTestId("candidate-totals")).getAllByRole("listitem");
    const text = items.map((li) => (li.textContent ?? "").replaceAll("\u00a0", " "));
    // cheapest first: 1.000 + 50 + 2.500 = 3.550 (off), 1.000 + 70 + 2.500 = 3.570 (lit)
    expect(text[0]).toContain("Senza party");
    expect(text[0]).toContain("€ 3.550");
    expect(text[1]).toContain("Con party");
    expect(text[1]).toContain("€ 3.570");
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

  it("a save with no answer keeps what was written and names the cost", async () => {
    mocks.create.mockRejectedValue(new Error("offline"));
    render(<OtherCostSheet {...base} cost={null} />);
    await userEvent.type(screen.getByLabelText("Nome"), "DJ");
    await userEvent.selectOptions(screen.getByLabelText("Categoria"), "cat-musica");
    await userEvent.click(screen.getByRole("radio", { name: /Una volta sola/ }));
    await userEvent.type(screen.getByLabelText("Importo"), "1500");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(
      await screen.findByText("Non so se la voce di costo «DJ» è stata salvata. Controlla."),
    ).toBeTruthy();
    expect((screen.getByLabelText("Nome") as HTMLInputElement).value).toBe("DJ");
    expect(screen.getByRole("button", { name: "Salva" })).toHaveProperty("disabled", false);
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
    expect(screen.getByRole("alertdialog").textContent).not.toContain("La voce in Soldi resta");
    unmount();
    render(<OtherCostSheet {...base} cost={withCost} linked />);
    await userEvent.click(screen.getByRole("button", { name: "Elimina" }));
    expect(screen.getByRole("alertdialog").textContent).toContain(
      "La voce in Soldi resta: la togli da lì.",
    );
  });
});

describe("operators of a supplier (R-14: AC2-AC4, AC14)", () => {
  const op = (id: string, role: string, over: Partial<OperatorItem> = {}): OperatorItem => ({
    id,
    otherCostId: "a",
    role,
    deleted: false,
    version: 2,
    ...over,
  });
  const base = {
    open: true,
    onOpenChange: vi.fn(),
    categories: CATEGORIES,
    headcount: null,
    partnerName: "Giulia",
    onStale: vi.fn(),
    onDeleted: vi.fn(),
    onCloseFocus: vi.fn(),
    operatorsReady: true,
  };
  const saved = { ...cost({ id: "a" }), version: 4 };
  const section = () => within(screen.getByRole("region", { name: "Operatori" }));
  const addButton = () => screen.getByRole("button", { name: "Aggiungi un operatore" });
  const reason = (n: number) => `Hai già ${n} operatori: il massimo è 99.`;

  async function addRole(role: string) {
    await userEvent.click(addButton());
    await userEvent.type(screen.getByLabelText("Ruolo"), role);
    await userEvent.click(section().getByRole("button", { name: "Aggiungi" }));
  }

  async function fillNewCost() {
    await userEvent.type(screen.getByLabelText("Nome"), "DJ");
    await userEvent.selectOptions(screen.getByLabelText("Categoria"), "cat-musica");
    await userEvent.click(screen.getByRole("radio", { name: /Una volta sola/ }));
    await userEvent.type(screen.getByLabelText("Importo"), "10");
  }

  describe("the row", () => {
    const row = (c: CostRecord) => otherCostsTotal([c], [c.categoryId], null).groups[0]!.rows[0]!;
    const show = (c: CostRecord, roles?: string[]) =>
      render(
        <ul>
          <OtherCostRow
            row={row(c)}
            onOpen={vi.fn()}
            {...(roles ? { operatorRoles: roles } : {})}
          />
        </ul>,
      );

    it("says what the supplier brings, and marks an optional cost as not counted", () => {
      show(cost({ id: "a" }), ["Fotografo", "DJ"]);
      expect(screen.getByText("Porta 2 operatori: Fotografo, DJ")).toBeTruthy();
      cleanup();
      show(cost({ id: "a", included: false }), ["DJ"]);
      expect(screen.getByText("Porta 1 operatore: DJ · non contati")).toBeTruthy();
    });

    it("has no operators line with none, or when the schema is not ready", () => {
      show(cost({ id: "a" }), []);
      expect(screen.queryByText(/Porta/)).toBeNull();
      cleanup();
      show(cost({ id: "a" }));
      expect(screen.queryByText(/Porta/)).toBeNull();
    });
  });

  describe("the page", () => {
    it("hides everything about operators when the schema is not ready", async () => {
      render(page(snapshot({ costs: [cost({ id: "a" })], operators: [op("o1", "Fotografo")] })));
      expect(screen.queryByText(/Porta 1 operatore/)).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Fotografo" }));
      expect(screen.queryByRole("region", { name: "Operatori" })).toBeNull();
    });

    it("shows the line in the row and the section in the sheet, also for Senza categoria", async () => {
      render(
        page(
          snapshot({
            costs: [cost({ id: "a", categoryId: "gone" })],
            operatorsReady: true,
            operators: [op("o1", "Fotografo")],
          }),
        ),
      );
      expect(screen.getByText("Porta 1 operatore: Fotografo")).toBeTruthy();
      await userEvent.click(screen.getByRole("button", { name: "Fotografo" }));
      expect(section().getByText("Fotografo")).toBeTruthy();
    });

    it("counts the operators of every cost in the limit, in the new-cost sheet too", async () => {
      const others = Array.from({ length: 99 }, (_, i) =>
        op(`x${i}`, `Ruolo ${i}`, { otherCostId: "b" }),
      );
      render(
        page(
          snapshot({
            costs: [cost({ id: "b", name: "Musica" })],
            operatorsReady: true,
            operators: others,
          }),
        ),
      );
      await userEvent.click(screen.getByRole("button", { name: "Aggiungi un costo" }));
      expect(addButton().getAttribute("aria-disabled")).toBe("true");
      expect(screen.getByText(new RegExp(reason(99)))).toBeTruthy();
    });

    it("is read-only with only budget/read: the roles as text, no buttons", async () => {
      render(
        <OtherCostsPage
          snapshot={snapshot({
            costs: [cost({ id: "a" })],
            operatorsReady: true,
            operators: [op("o1", "Fotografo")],
          })}
          partnerName="Giulia"
          writerName={null}
          canWrite={false}
        />,
      );
      await userEvent.click(screen.getByRole("button", { name: "Fotografo" }));
      expect(section().getByText("Fotografo")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Aggiungi un operatore" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Modifica Fotografo" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Elimina Fotografo" })).toBeNull();
      expect(screen.queryByText(/senza «Salva»/)).toBeNull();
    });
  });

  describe("on a new cost (D14)", () => {
    it("starts empty, keeps roles in the sheet and saves nothing before Salva", async () => {
      mocks.create.mockResolvedValue({ ok: true, data: { id: "n", version: 1 } });
      render(<OtherCostSheet {...base} cost={null} operatorsLimit={3} />);
      expect(screen.getByText("Si salvano insieme al costo.")).toBeTruthy();
      expect(screen.getByText("Nessun operatore.")).toBeTruthy();
      await addRole("Fotografo");
      expect(section().getByText("Fotografo")).toBeTruthy();
      expect(document.body.textContent).toContain("Aggiunto: Fotografo.");
      expect(document.activeElement).toBe(addButton());
      expect(mocks.addOperator).not.toHaveBeenCalled();
      expect(mocks.create).not.toHaveBeenCalled();
      await fillNewCost();
      await userEvent.click(screen.getByRole("button", { name: "Salva" }));
      expect(mocks.create).toHaveBeenCalledWith(
        expect.objectContaining({ name: "DJ", roles: ["Fotografo"] }),
      );
      expect(mocks.addOperator).not.toHaveBeenCalled();
    });

    it("announces again when the same role is added twice in a row (REV-4)", async () => {
      render(<OtherCostSheet {...base} cost={null} />);
      const live = () => document.querySelector("p.sr-only")?.textContent;
      await addRole("DJ");
      await waitFor(() => expect(live()).toBe("Aggiunto: DJ."));
      const seen: (string | null | undefined)[] = [];
      const observer = new MutationObserver(() => seen.push(live()));
      observer.observe(document.querySelector("p.sr-only")!, {
        childList: true,
        characterData: true,
        subtree: true,
      });
      await addRole("DJ");
      await waitFor(() => expect(live()).toBe("Aggiunto: DJ."));
      observer.disconnect();
      expect(seen).toContain("");
    });

    it("keeps everything when the save fails and tries again with Salva", async () => {
      mocks.create
        .mockResolvedValueOnce({ ok: false, code: "too_many_operators", message: reason(99) })
        .mockResolvedValueOnce({ ok: true, data: { id: "n", version: 1 } });
      render(<OtherCostSheet {...base} cost={null} />);
      await addRole("Fotografo");
      await fillNewCost();
      await userEvent.click(screen.getByRole("button", { name: "Salva" }));
      expect((await screen.findByRole("alert")).textContent).toBe(reason(99));
      expect((screen.getByLabelText("Nome") as HTMLInputElement).value).toBe("DJ");
      expect(section().getByText("Fotografo")).toBeTruthy();
      await userEvent.click(screen.getByRole("button", { name: "Salva" }));
      expect(mocks.create).toHaveBeenCalledTimes(2);
      expect(mocks.create).toHaveBeenLastCalledWith(
        expect.objectContaining({ roles: ["Fotografo"] }),
      );
      expect(mocks.toast).toHaveBeenCalledWith("Costo salvato");
    });

    it("counts the pending roles in the limit and disables Aggiungi with the reason", async () => {
      render(<OtherCostSheet {...base} cost={null} operatorsLimit={97} />);
      await addRole("Fotografo");
      expect(addButton().getAttribute("aria-disabled")).toBeNull();
      await addRole("DJ");
      expect(addButton().getAttribute("aria-disabled")).toBe("true");
      expect(addButton().hasAttribute("disabled")).toBe(false);
      const why = document.getElementById(addButton().getAttribute("aria-describedby")!);
      expect(why?.textContent).toBe(`${reason(99)} Elimina un operatore per aggiungerne altri.`);
      await userEvent.click(addButton());
      expect(screen.queryByLabelText("Ruolo")).toBeNull();
    });

    it("edits and removes a pending role without toast or restore", async () => {
      render(<OtherCostSheet {...base} cost={null} />);
      await addRole("Fotografo");
      await addRole("DJ");
      await userEvent.click(screen.getByRole("button", { name: "Modifica DJ" }));
      await userEvent.clear(screen.getByLabelText("Ruolo"));
      await userEvent.type(screen.getByLabelText("Ruolo"), "Videomaker");
      await userEvent.click(section().getByRole("button", { name: "Salva" }));
      expect(section().getByText("Videomaker")).toBeTruthy();
      await userEvent.click(screen.getByRole("button", { name: "Elimina Fotografo" }));
      expect(section().queryByText("Fotografo")).toBeNull();
      expect(document.activeElement?.textContent).toContain("Videomaker");
      expect(mocks.toast).not.toHaveBeenCalled();
      expect(mocks.deleteOperator).not.toHaveBeenCalled();
    });

    it("leaves a new cost's sheet without saving the pending roles when Annulla closes it", async () => {
      render(<OtherCostSheet {...base} cost={null} />);
      await addRole("Fotografo");
      await userEvent.click(screen.getByRole("button", { name: "Annulla" }));
      expect(base.onOpenChange).toHaveBeenCalledWith(false);
      expect(mocks.create).not.toHaveBeenCalled();
      expect(mocks.addOperator).not.toHaveBeenCalled();
    });

    it("shows the optional-cost note as soon as the cost is not counted", async () => {
      render(<OtherCostSheet {...base} cost={null} />);
      expect(screen.queryByText(/non vengono contati nelle location/)).toBeNull();
      await userEvent.click(screen.getByRole("switch", { name: /Contalo nel totale/ }));
      expect(
        screen.getByText(
          "Questi operatori non vengono contati nelle location finché il costo è facoltativo.",
        ),
      ).toBeTruthy();
    });
  });

  describe("the role field", () => {
    it("offers the suggestions, takes free text and says what is wrong in an alert", async () => {
      render(<OtherCostSheet {...base} cost={null} />);
      await userEvent.click(addButton());
      const options = [...document.querySelectorAll("datalist option")].map((o) =>
        o.getAttribute("value"),
      );
      expect(options).toEqual(["Fotografo", "Aiuto fotografo", "DJ", "Videomaker"]);
      expect(screen.getByText("Il ruolo, non il nome della persona.")).toBeTruthy();
      await userEvent.click(section().getByRole("button", { name: "Aggiungi" }));
      expect(screen.getByRole("alert").textContent).toBe("Scrivi il ruolo.");
      expect(screen.getByLabelText("Ruolo").getAttribute("aria-invalid")).toBe("true");
      await userEvent.type(screen.getByLabelText("Ruolo"), "x".repeat(61));
      await userEvent.click(section().getByRole("button", { name: "Aggiungi" }));
      expect(screen.getByRole("alert").textContent).toBe(
        "Il ruolo può avere al massimo 60 caratteri.",
      );
      expect(mocks.addOperator).not.toHaveBeenCalled();
    });

    it("commits with Enter without submitting the cost, and Annulla leaves the list alone", async () => {
      render(<OtherCostSheet {...base} cost={null} />);
      await userEvent.click(addButton());
      await userEvent.type(screen.getByLabelText("Ruolo"), "Barman{Enter}");
      expect(section().getByText("Barman")).toBeTruthy();
      expect(mocks.create).not.toHaveBeenCalled();
      await userEvent.click(addButton());
      await userEvent.click(section().getByRole("button", { name: "Annulla" }));
      expect(screen.queryByLabelText("Ruolo")).toBeNull();
      expect(document.activeElement).toBe(addButton());
    });
  });

  describe("on a saved cost", () => {
    const withOps = (extra: Partial<React.ComponentProps<typeof OtherCostSheet>> = {}) => (
      <OtherCostSheet
        {...base}
        cost={saved}
        operators={[op("o1", "Fotografo"), op("o2", "DJ", { version: 5 })]}
        operatorsLimit={2}
        {...extra}
      />
    );

    it("says every action saves at once and lists the roles with named buttons", () => {
      render(withOps());
      expect(screen.getByText("Gli operatori si salvano subito, senza «Salva».")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Modifica Fotografo" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Elimina DJ" })).toBeTruthy();
      expect(screen.queryByText(/non vengono contati nelle location/)).toBeNull();
    });

    it("explains the empty state and the optional note", () => {
      render(withOps({ operators: [], cost: { ...saved, included: false } }));
      expect(screen.getByText("Nessun operatore.")).toBeTruthy();
      expect(screen.getByText(/non vengono contati nelle location/)).toBeTruthy();
    });

    it("adds at once with its own action and announces it", async () => {
      mocks.addOperator.mockResolvedValue({ ok: true, data: { id: "o3", version: 1 } });
      render(withOps());
      await addRole("Videomaker");
      expect(mocks.addOperator).toHaveBeenCalledWith({ costId: "a", role: "Videomaker" });
      await waitFor(() => {
        expect(document.body.textContent).toContain("Aggiunto: Videomaker.");
        expect(document.activeElement).toBe(addButton());
      });
      expect(mocks.create).not.toHaveBeenCalled();
    });

    it("keeps the field open with the database's limit message", async () => {
      mocks.addOperator.mockResolvedValue({
        ok: false,
        code: "too_many_operators",
        message: reason(99),
      });
      render(withOps());
      await addRole("Videomaker");
      expect((await screen.findByRole("alert")).textContent).toBe(reason(99));
      expect((screen.getByLabelText("Ruolo") as HTMLInputElement).value).toBe("Videomaker");
    });

    it("changes only the role, with the operator's own version", async () => {
      mocks.updateOperator.mockResolvedValue({ ok: true, data: { version: 3 } });
      render(withOps());
      await userEvent.click(screen.getByRole("button", { name: "Modifica Fotografo" }));
      expect((screen.getByLabelText("Ruolo") as HTMLInputElement).value).toBe("Fotografo");
      await userEvent.clear(screen.getByLabelText("Ruolo"));
      await userEvent.type(screen.getByLabelText("Ruolo"), "Aiuto fotografo");
      await userEvent.click(section().getByRole("button", { name: "Salva" }));
      expect(mocks.updateOperator).toHaveBeenCalledWith({
        id: "o1",
        version: 2,
        role: "Aiuto fotografo",
      });
      expect(screen.queryByLabelText("Ruolo")).toBeNull();
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Modifica Fotografo" }),
      );
    });

    it("opens the conflict dialog with the role in text and retries with the other version", async () => {
      mocks.updateOperator
        .mockResolvedValueOnce({
          ok: false,
          code: "conflict",
          message: "conflitto",
          conflict: {
            current: { role: "Fotografo capo", version: 9 },
            changedByName: "Giulia",
            changedAt: new Date().toISOString(),
          },
        })
        .mockResolvedValueOnce({ ok: true, data: { version: 10 } });
      render(withOps());
      await userEvent.click(screen.getByRole("button", { name: "Modifica Fotografo" }));
      await userEvent.clear(screen.getByLabelText("Ruolo"));
      await userEvent.type(screen.getByLabelText("Ruolo"), "Aiuto fotografo");
      await userEvent.click(section().getByRole("button", { name: "Salva" }));
      const dialog = await screen.findByRole("alertdialog");
      await userEvent.click(within(dialog).getByRole("button", { name: "Vedi cosa è cambiato" }));
      expect(within(dialog).getByText("Fotografo capo")).toBeTruthy();
      await userEvent.click(within(dialog).getByRole("button", { name: "Salva comunque" }));
      expect(mocks.updateOperator).toHaveBeenLastCalledWith({
        id: "o1",
        version: 9,
        role: "Aiuto fotografo",
      });
    });

    it("deletes at once, toasts with Annulla (restore) and moves the focus to the next row", async () => {
      mocks.deleteOperator.mockResolvedValue({ ok: true, data: { version: 6 } });
      mocks.restoreOperator.mockResolvedValue({ ok: true, data: { version: 7 } });
      render(withOps());
      await userEvent.click(screen.getByRole("button", { name: "Elimina Fotografo" }));
      expect(mocks.deleteOperator).toHaveBeenCalledWith({ id: "o1", version: 2 });
      // The undo is inside the sheet (a toast would sit under the modal, DES-V1).
      expect(mocks.toast).not.toHaveBeenCalled();
      expect(section().getByText("Operatore eliminato: Fotografo.")).toBeTruthy();
      expect(document.activeElement?.tagName).toBe("LI");
      expect(document.activeElement?.textContent).toContain("DJ");
      await userEvent.click(section().getByRole("button", { name: "Annulla" }));
      expect(mocks.restoreOperator).toHaveBeenCalledWith({ id: "o1", version: 6 });
      expect(section().queryByText("Operatore eliminato: Fotografo.")).toBeNull();
    });

    it("drops the undo after a while and on the next action", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        mocks.deleteOperator.mockResolvedValue({ ok: true, data: { version: 6 } });
        render(withOps());
        await userEvent.click(screen.getByRole("button", { name: "Elimina Fotografo" }));
        expect(section().getByText(/Operatore eliminato/)).toBeTruthy();
        await act(async () => {
          vi.advanceTimersByTime(8100);
        });
        expect(section().queryByText(/Operatore eliminato/)).toBeNull();
        await userEvent.click(screen.getByRole("button", { name: "Elimina DJ" }));
        expect(section().getByText("Operatore eliminato: DJ.")).toBeTruthy();
        await userEvent.click(addButton());
        expect(section().queryByText(/Operatore eliminato/)).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it("shows the error when Annulla is refused", async () => {
      mocks.deleteOperator.mockResolvedValue({ ok: true, data: { version: 6 } });
      mocks.restoreOperator.mockResolvedValue({
        ok: false,
        code: "supplier_deleted",
        message: "Questo costo è stato eliminato: gli operatori non si possono cambiare.",
      });
      render(withOps());
      await userEvent.click(screen.getByRole("button", { name: "Elimina DJ" }));
      await userEvent.click(section().getByRole("button", { name: "Annulla" }));
      expect((await screen.findByRole("alert")).textContent).toContain("è stato eliminato");
    });

    it("ignores a second Enter while the add is pending and disables the other buttons (DES-V4)", async () => {
      let resolve: (v: unknown) => void = () => {};
      mocks.addOperator.mockReturnValue(new Promise((r) => (resolve = r)));
      render(withOps());
      await userEvent.click(addButton());
      await userEvent.type(screen.getByLabelText("Ruolo"), "Barman{Enter}{Enter}");
      expect(mocks.addOperator).toHaveBeenCalledTimes(1);
      expect(
        (screen.getByRole("button", { name: "Modifica Fotografo" }) as HTMLButtonElement).disabled,
      ).toBe(true);
      expect(
        (screen.getByRole("button", { name: "Elimina DJ" }) as HTMLButtonElement).disabled,
      ).toBe(true);
      await act(async () => resolve({ ok: true, data: { id: "o3", version: 1 } }));
    });

    it("hides Nessun operatore. while the Ruolo field is open (DES-V5)", async () => {
      render(withOps({ operators: [] }));
      expect(screen.getByText("Nessun operatore.")).toBeTruthy();
      await userEvent.click(addButton());
      expect(screen.queryByText("Nessun operatore.")).toBeNull();
      await userEvent.click(section().getByRole("button", { name: "Annulla" }));
      expect(screen.getByText("Nessun operatore.")).toBeTruthy();
    });

    it("moves the focus to Aggiungi un operatore after deleting the last one", async () => {
      mocks.deleteOperator.mockResolvedValue({ ok: true, data: { version: 6 } });
      render(withOps());
      await userEvent.click(screen.getByRole("button", { name: "Elimina DJ" }));
      expect(document.activeElement).toBe(addButton());
    });

    it("shows the error of a refused delete and the one of a refused Annulla", async () => {
      mocks.deleteOperator.mockResolvedValueOnce({
        ok: false,
        code: "supplier_deleted",
        message: "Questo costo è stato eliminato: gli operatori non si possono cambiare.",
      });
      render(withOps());
      await userEvent.click(screen.getByRole("button", { name: "Elimina DJ" }));
      expect((await screen.findByRole("alert")).textContent).toContain(
        "Questo costo è stato eliminato",
      );
    });

    it("never blocks edit or delete at the limit: only Aggiungi is disabled, with the reason", () => {
      render(withOps({ operatorsLimit: 99 }));
      expect(addButton().getAttribute("aria-disabled")).toBe("true");
      expect(screen.getByText(new RegExp(reason(99)))).toBeTruthy();
      expect(
        screen.getByRole("button", { name: "Modifica Fotografo" }).hasAttribute("disabled"),
      ).toBe(false);
      expect(
        screen.getByRole("button", { name: "Elimina Fotografo" }).hasAttribute("disabled"),
      ).toBe(false);
    });

    it("shows the list as text without buttons when read-only", () => {
      render(withOps({ canWrite: false }));
      expect(section().getByText("Fotografo")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Aggiungi un operatore" })).toBeNull();
      expect(screen.queryByRole("button", { name: /^Modifica / })).toBeNull();
    });
  });
});

describe("the link to the Budget on a cost row (AC11, AC12)", () => {
  const one = (over: Partial<CostRecord> = {}) => [cost({ id: "a", ...over })];

  it("brings the cost: category preselected, amount, live list of the category, focus on Vedi in Soldi", async () => {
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
    await userEvent.click(screen.getByRole("button", { name: "Porta in Soldi" }));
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
    await userEvent.click(within(dialog).getByRole("button", { name: "Porta in Soldi" }));
    expect(mocks.bring).toHaveBeenCalledWith({
      costId: "a",
      categoryId: "cat-musica",
      expectedCents: 250_000,
    });
    expect(mocks.toast).toHaveBeenCalledWith("Portata in Soldi");
    const see = await screen.findByRole("link", { name: "Vedi in Soldi" });
    expect(see.getAttribute("href")).toBe("/budget/cat-musica");
    expect(document.activeElement).toBe(see);
    expect(screen.getByTestId("budget-link").textContent).toMatch(/È in Soldi: €\s2\.600 previsti/);
  });

  it("writes 'per N persone' with the people a cost counts: adults and children, no infants", async () => {
    const { main } = snapshot().headcount!;
    expect(main.infants).toBeGreaterThan(0); // the case only means something with infants
    render(page(snapshot({ costs: one({ kind: "per_person", amountCents: 5_000 }) })));
    await userEvent.click(screen.getByRole("button", { name: "Porta in Soldi" }));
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
    const button = screen.getByRole("button", { name: "Porta in Soldi" });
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
    await userEvent.click(screen.getByRole("button", { name: "Porta in Soldi" }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Porta in Soldi" }),
    );
    expect((await screen.findByRole("alert")).textContent).toBe("Prima contalo nel totale");
    expect(mocks.refresh).toHaveBeenCalled();
    // the refreshed page arrives with the cost no longer counted
    rerender(page(snapshot({ costs: one({ included: false }) })));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("alert").textContent).toBe("Prima contalo nel totale");
    await userEvent.click(within(dialog).getByRole("button", { name: "Annulla" }));
    expect(screen.queryByRole("button", { name: "Porta in Soldi" })).toBeNull();
    expect(screen.getByTestId("cost-a").textContent).toContain("Prima contalo nel totale");
  });

  it("amount_changed refreshes, and the dialog then shows and sends the new figure", async () => {
    mocks.bring.mockResolvedValueOnce({
      ok: false,
      code: "amount_changed",
      message: "L'importo è cambiato: ora è € 3.000. Ricontrolla e conferma.",
    });
    const { rerender } = render(page(snapshot({ costs: one() })));
    await userEvent.click(screen.getByRole("button", { name: "Porta in Soldi" }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Porta in Soldi" }),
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
      within(screen.getByRole("dialog")).getByRole("button", { name: "Porta in Soldi" }),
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
    await userEvent.click(screen.getByRole("button", { name: "Porta in Soldi" }));
    await userEvent.selectOptions(screen.getByLabelText("Categoria"), "cat-foto");
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Porta in Soldi" }),
    );
    await screen.findByRole("alert");
    rerender(page(snapshot({ costs, categories: [CATEGORIES[1]!] })));
    const dialog = screen.getByRole("dialog");
    expect((within(dialog).getByLabelText("Categoria") as HTMLSelectElement).value).toBe("");
    expect(
      within(dialog).getByRole("button", { name: "Porta in Soldi" }).hasAttribute("disabled"),
    ).toBe(true);
  });

  it("with no live category the dialog does not promise to create any, and Porta stays off", async () => {
    render(page(snapshot({ costs: one(), categories: [] })));
    await userEvent.click(screen.getByRole("button", { name: "Porta in Soldi" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).not.toContain("creo quelle predefinite");
    expect(dialog.textContent).toContain("In Soldi non c'è nessuna categoria");
    expect(
      within(dialog).getByRole("button", { name: "Porta in Soldi" }).hasAttribute("disabled"),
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
    await userEvent.click(screen.getByRole("button", { name: "Porta in Soldi" }));
    const dialog = screen.getByRole("dialog");
    expect((within(dialog).getByLabelText("Categoria") as HTMLSelectElement).value).toBe("");
    const confirm = within(dialog).getByRole("button", { name: "Porta in Soldi" });
    expect(confirm.hasAttribute("disabled")).toBe(true);
    await userEvent.selectOptions(within(dialog).getByLabelText("Categoria"), "cat-foto");
    expect(confirm.hasAttribute("disabled")).toBe(false);
  });

  it("shows a server refusal in the dialog and 'È già in Soldi' as a toast", async () => {
    mocks.bring.mockResolvedValueOnce({
      ok: false,
      code: "no_people",
      message: "Persone da indicare",
    });
    render(page(snapshot({ costs: one() })));
    await userEvent.click(screen.getByRole("button", { name: "Porta in Soldi" }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Porta in Soldi" }),
    );
    expect((await screen.findByRole("alert")).textContent).toBe("Persone da indicare");
    mocks.bring.mockResolvedValueOnce({
      ok: false,
      code: "already_linked",
      message: "È già in Soldi.",
    });
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Porta in Soldi" }),
    );
    expect(mocks.toast).toHaveBeenCalledWith("È già in Soldi");
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("disables Porta with the reason, still focusable, when the Budget has no link column", () => {
    render(page(snapshot({ costs: one(), costLinkReady: false })));
    const button = screen.getByRole("button", { name: "Porta in Soldi" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.hasAttribute("disabled")).toBe(false);
    expect(document.getElementById(button.getAttribute("aria-describedby")!)?.textContent).toBe(
      "Per ora non si può portare in Soldi.",
    );
  });

  it("an optional cost has only the status text, never the button", () => {
    render(page(snapshot({ costs: one({ included: false }) })));
    expect(screen.queryByRole("button", { name: "Porta in Soldi" })).toBeNull();
    expect(screen.getByText("Prima contalo nel totale")).toBeTruthy();
  });

  it("an optional cost that is linked says so, with the link to the Budget", () => {
    render(page(snapshot({ costs: one({ included: false }), links: [link()] })));
    expect(screen.getByText("Il costo collegato non è più contato")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Vedi in Soldi" })).toBeTruthy();
    expect(screen.queryByTestId("cost-changed")).toBeNull();
  });

  it("a linked cost shows the status and no hint while the amounts agree", () => {
    render(page(snapshot({ costs: one(), links: [link()] })));
    expect(screen.getByTestId("budget-link").textContent).toMatch(/È in Soldi: €\s2\.500 previsti/);
    expect(screen.queryByRole("button", { name: "Porta in Soldi" })).toBeNull();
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
      /^La stima è cambiata: €\s2\.500 \(in Soldi €\s2\.000\)Aggiorna il previsto$/,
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
    // the notice goes away once the amounts agree: the focus is on "Vedi in Soldi" of the row (DES-V2)
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("link", { name: "Vedi in Soldi" })),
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
      "Non puoi modificare il budget: chiedi a Giulia.",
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

describe("OtherCostsPage: the supplier (AC5, BR8)", () => {
  const show = (included: boolean, supplierLinks: SupplierLinks | null) =>
    render(
      <OtherCostsPage
        snapshot={snapshot({ costs: [cost({ id: "a", included })] })}
        partnerName="Giulia"
        writerName={null}
        supplierLinks={supplierLinks}
      />,
    );
  const offer = () => screen.queryByRole("link", { name: /fornitore/ });
  const free: SupplierLinks = { canWrite: true, links: [] };
  const taken: SupplierLinks = {
    canWrite: true,
    links: [{ itemId: "item-1", supplierId: "sup-1", locationOptionId: null, otherCostId: "a" }],
  };

  it("offers to add a counted cost, not an optional one", () => {
    show(true, free);
    expect(offer()?.getAttribute("href")).toBe("/budget/fornitori?costo=a");
    cleanup();
    show(false, free);
    expect(offer()).toBeNull();
  });

  it("leads to the supplier the cost already has", () => {
    show(true, taken);
    expect(offer()?.textContent).toBe("Vedi il fornitore");
    expect(offer()?.getAttribute("href")).toBe("/budget/fornitori/sup-1");
  });

  it.each([
    ["off or not readable", null],
    ["read only", { canWrite: false, links: [] }],
  ])("shows nothing when %s", (_name, supplierLinks) => {
    show(true, supplierLinks);
    expect(offer()).toBeNull();
  });
});
