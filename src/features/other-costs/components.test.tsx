// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  restore: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("./actions", () => ({
  createCostAction: mocks.create,
  updateCostAction: mocks.update,
  deleteCostAction: mocks.remove,
  restoreCostAction: mocks.restore,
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
import type { CostRecord, CostsSnapshot } from "./types";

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
    ...over,
  };
}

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
    expect(screen.getByText(NO_PEOPLE_MESSAGE)).toBeTruthy();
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
});
