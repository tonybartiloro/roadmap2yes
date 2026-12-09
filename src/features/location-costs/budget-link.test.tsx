// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  setEstimateAction: vi.fn(),
  bringToBudgetAction: vi.fn(),
  updatePlannedFromEstimateAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("./actions", () => ({
  setEstimateAction: mocks.setEstimateAction,
  bringToBudgetAction: mocks.bringToBudgetAction,
  updatePlannedFromEstimateAction: mocks.updatePlannedFromEstimateAction,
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

import type { CostItem, PersonCostItem, PerPersonPrices } from "@/domain/location-costs";
import { BudgetLinkControl } from "./BudgetLinkControl";
import { EstimateChangedHint, type HintItem, type HintOption } from "./EstimateChangedHint";
import type { BudgetLink, EstimateContext, LiveCategory } from "./types";

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

const OPTION_ID = "6f0c0000-0000-4000-8000-000000000001";
const NO_PRICES: PerPersonPrices = { adultCents: null, childCents: null, infantCents: null };
// 80 adults + 10 children (empty = as adults) at 100 euro = 9.000 euro, 92 people.
const PRICES: PerPersonPrices = { adultCents: 10_000, childCents: null, infantCents: null };

function ctx(over: Partial<EstimateContext> = {}): EstimateContext {
  return {
    setting: null,
    counts: {
      guestList: { adult: 80, child: 10, infant: 2 },
      yes: { adult: 40, child: 0, infant: 0 },
    },
    band: null,
    writesReady: true,
    ...over,
  };
}

const cost = (
  over: Partial<PersonCostItem> & Pick<PersonCostItem, "id" | "name">,
): PersonCostItem => ({
  kind: "one_off",
  amountCents: 0,
  childAmountCents: null,
  included: true,
  ...over,
});
const FIREWORKS = cost({ id: "fx", name: "Fuochi", amountCents: 150_000, included: false });

const CATEGORIES: LiveCategory[] = [
  { id: "cat-a", name: "Catering", defaultKey: "catering" },
  { id: "cat-loc", name: "Location", defaultKey: "location" },
];

function control(
  over: {
    prices?: PerPersonPrices;
    costItems?: CostItem[];
    link?: BudgetLink | null;
    context?: EstimateContext;
    other?: string | null;
    categories?: LiveCategory[];
  } = {},
) {
  return render(
    <BudgetLinkControl
      option={{
        id: OPTION_ID,
        title: "Villa Bella",
        prices: over.prices ?? PRICES,
        costItems: over.costItems ?? [],
      }}
      link={over.link ?? null}
      context={over.context ?? ctx()}
      categories={over.categories ?? CATEGORIES}
      otherItemDescription={over.other ?? null}
      partnerName="Jolanda"
    />,
  );
}

const bring = () => screen.getByRole("button", { name: "Porta nel Budget" });
const dialog = () => screen.getByRole("dialog", { name: "Porta nel Budget" });

describe("BudgetLinkControl: Porta nel Budget (AC10)", () => {
  it.each([
    ["empty", { prices: NO_PRICES }, "Inserisci i costi per portare la stima nel Budget."],
    [
      "unavailable",
      { context: ctx({ counts: null }) },
      "Numero non disponibile: non si può calcolare la stima.",
    ],
    [
      "old schema",
      { context: ctx({ writesReady: false }) },
      "Per ora i costi si possono solo leggere.",
    ],
    [
      "above 1e11 cents",
      {
        prices: NO_PRICES,
        costItems: [
          cost({ id: "a", name: "A", amountCents: 100_000_000_000 }),
          cost({ id: "b", name: "B", amountCents: 1 }),
        ],
      },
      "Il totale supera il limite del Budget (€ 1 miliardo).",
    ],
  ])("%s: aria-disabled, focusable, reason read, no dialog", async (_name, over, reason) => {
    const user = userEvent.setup();
    control(over);
    const button = bring();
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.hasAttribute("disabled")).toBe(false);
    const reasonEl = screen.getByText(reason);
    expect(button.getAttribute("aria-describedby")).toBe(reasonEl.id);
    button.focus();
    expect(document.activeElement).toBe(button);
    await user.click(button);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.bringToBudgetAction).not.toHaveBeenCalled();
  });

  it("exactly 1e11 cents is still allowed", () => {
    control({
      prices: NO_PRICES,
      costItems: [cost({ id: "a", name: "A", amountCents: 100_000_000_000 })],
    });
    expect(bring().getAttribute("aria-disabled")).toBeNull();
  });

  it("the confirmation shows category, description, amount 'per N persone' and the extras left out (PO-4)", async () => {
    const user = userEvent.setup();
    control({ costItems: [FIREWORKS] });
    await user.click(bring());
    const d = within(dialog());
    expect((d.getByLabelText("Categoria") as HTMLSelectElement).value).toBe("cat-loc");
    expect(d.getByTestId("bring-description").textContent).toBe("Location: Villa Bella");
    expect(d.getByTestId("bring-amount").textContent).toBe(
      "Previsto €\u00a09.000 · per 92 persone",
    );
    expect(d.getByText("Gli extra a scelta (€ 1.500) non sono contati")).toBeTruthy();
    expect(d.getByText(/Il Budget non cambia da solo/)).toBeTruthy();
    expect(d.queryByText(/Incompleta/)).toBeNull();
    // opening the dialog writes nothing
    expect(mocks.bringToBudgetAction).not.toHaveBeenCalled();
  });

  it("incomplete: warns with 'Incompleta' and the button stays active (PO-4)", async () => {
    const user = userEvent.setup();
    control({
      prices: NO_PRICES,
      costItems: [cost({ id: "hall", name: "Affitto sala", amountCents: 200_000 })],
    });
    await user.click(bring());
    const d = within(dialog());
    expect(d.getByText("Incompleta: manca il prezzo a persona")).toBeTruthy();
    expect(d.getByTestId("bring-amount").textContent).toContain("Previsto €\u00a02.000");
    expect(d.getByRole("button", { name: "Porta nel Budget" }).hasAttribute("disabled")).toBe(
      false,
    );
  });

  it("reminds the other location already in the Budget", async () => {
    const user = userEvent.setup();
    control({ other: "Location: Villa Y" });
    await user.click(bring());
    expect(
      within(dialog()).getByText(
        "Hai già «Location: Villa Y» nel Budget: annullala dal Budget se non serve più.",
      ),
    ).toBeTruthy();
  });

  it("confirms with the amount shown, once even on a double click, then offers 'Vedi nel Budget'", async () => {
    const user = userEvent.setup();
    let resolve!: (v: unknown) => void;
    mocks.bringToBudgetAction.mockReturnValue(new Promise((r) => (resolve = r)));
    control({ costItems: [FIREWORKS] });
    await user.click(bring());
    await user.selectOptions(within(dialog()).getByLabelText("Categoria"), "cat-a");
    const confirm = within(dialog()).getByRole("button", { name: "Porta nel Budget" });
    await user.dblClick(confirm);
    expect(mocks.bringToBudgetAction).toHaveBeenCalledTimes(1);
    expect(mocks.bringToBudgetAction).toHaveBeenCalledWith({
      optionId: OPTION_ID,
      categoryId: "cat-a",
      description: "Location: Villa Bella",
      plannedCents: 900_000,
    });
    expect(within(dialog()).getByRole("button", { name: "Un attimo…" })).toBeTruthy();
    resolve({ ok: true, data: { itemId: "i", categoryId: "cat-a", version: 1 } });
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith("Portata nel Budget"));
    expect(mocks.refresh).toHaveBeenCalled();
    const open = screen.getByRole("link", { name: "Vedi nel Budget" });
    expect(open.getAttribute("href")).toBe("/budget/cat-a");
    expect(screen.getByText("È nel Budget: € 9.000 previsti")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Porta nel Budget" })).toBeNull();
  });

  it("'già nel Budget' (the other partner was first): says so and closes", async () => {
    const user = userEvent.setup();
    mocks.bringToBudgetAction.mockResolvedValue({
      ok: false,
      code: "already_linked",
      message: "È già nel Budget.",
    });
    control();
    await user.click(bring());
    await user.click(within(dialog()).getByRole("button", { name: "Porta nel Budget" }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith("È già nel Budget"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it.each([
    ["location_not_chosen", "Solo la location scelta si porta nel Budget.", null],
    ["unknown", "Non è stato possibile portarla nel Budget. Riprova.", null],
    [
      "forbidden",
      "Non puoi modificare il Budget.",
      "Non puoi modificare il Budget: chiedi a Jolanda.",
    ],
  ])("%s: the message stays in the dialog, the dialog stays open", async (code, message, shown) => {
    const user = userEvent.setup();
    mocks.bringToBudgetAction.mockResolvedValue({ ok: false, code, message });
    control();
    await user.click(bring());
    await user.click(within(dialog()).getByRole("button", { name: "Porta nel Budget" }));
    expect((await within(dialog()).findByRole("alert")).textContent).toBe(shown ?? message);
    expect(screen.queryByRole("link", { name: "Vedi nel Budget" })).toBeNull();
  });

  it("without any category the server creates the defaults (no select, categoryId null)", async () => {
    const user = userEvent.setup();
    mocks.bringToBudgetAction.mockResolvedValue({
      ok: true,
      data: { itemId: "i", categoryId: "new", version: 1 },
    });
    control({ categories: [] });
    await user.click(bring());
    expect(within(dialog()).queryByLabelText("Categoria")).toBeNull();
    await user.click(within(dialog()).getByRole("button", { name: "Porta nel Budget" }));
    await waitFor(() =>
      expect(mocks.bringToBudgetAction).toHaveBeenCalledWith(
        expect.objectContaining({ categoryId: null }),
      ),
    );
  });

  it("Annulla closes without writing", async () => {
    const user = userEvent.setup();
    control();
    await user.click(bring());
    await user.click(within(dialog()).getByRole("button", { name: "Annulla" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.bringToBudgetAction).not.toHaveBeenCalled();
  });

  it("after 'Porta' the focus goes to 'Vedi nel Budget', not to the page top (REV-34)", async () => {
    const user = userEvent.setup();
    mocks.bringToBudgetAction.mockResolvedValue({
      ok: true,
      data: { itemId: "i", categoryId: "cat-a", version: 1 },
    });
    control();
    await user.click(bring());
    await user.click(within(dialog()).getByRole("button", { name: "Porta nel Budget" }));
    const link = await screen.findByRole("link", { name: "Vedi nel Budget" });
    await waitFor(() => expect(document.activeElement).toBe(link));
  });

  it("an existing link: 'È nel Budget' and 'Vedi nel Budget', no Porta (AC10, AC12)", () => {
    control({
      link: {
        id: "item",
        version: 2,
        status: "planned",
        description: "Location: Villa Bella",
        agreedCents: null,
        plannedCents: 800_000,
        categoryId: "cat-loc",
        locationOptionId: OPTION_ID,
      },
    });
    expect(screen.getByText("È nel Budget: € 8.000 previsti")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Vedi nel Budget" }).getAttribute("href")).toBe(
      "/budget/cat-loc",
    );
    expect(screen.queryByRole("button", { name: "Porta nel Budget" })).toBeNull();
  });
});

const ITEM: HintItem = {
  id: "item-1",
  version: 4,
  status: "planned",
  plannedCents: 800_000,
  description: "Location: Villa Bella",
  agreedCents: null,
};
const OPTION: HintOption = {
  status: "chosen",
  deletedAt: null,
  prices: PRICES,
  costItems: [],
};

function hint(
  over: {
    place?: "card" | "budget";
    item?: Partial<HintItem>;
    option?: Partial<HintOption> | null;
    context?: EstimateContext;
  } = {},
) {
  return render(
    <EstimateChangedHint
      place={over.place ?? "card"}
      item={{ ...ITEM, ...over.item }}
      option={over.option === null ? null : { ...OPTION, ...over.option }}
      context={over.context ?? ctx()}
      partnerName="Jolanda"
    />,
  );
}

describe("EstimateChangedHint: la stima è cambiata (AC11, AC12)", () => {
  it.each(["card", "budget"] as const)("%s: the notice shows both amounts", (place) => {
    hint({ place });
    expect(
      screen.getByText("La stima della location è cambiata: € 9.000 (nel Budget € 8.000)"),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Aggiorna il previsto" })).toBeTruthy();
  });

  it("asks first with both amounts and writes nothing before 'Sì'", async () => {
    const user = userEvent.setup();
    hint();
    await user.click(screen.getByRole("button", { name: "Aggiorna il previsto" }));
    const d = within(screen.getByRole("dialog"));
    expect(d.getByText("Il previsto passa da € 8.000 a € 9.000?")).toBeTruthy();
    expect(mocks.updatePlannedFromEstimateAction).not.toHaveBeenCalled();
    await user.click(d.getByRole("button", { name: "No" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.updatePlannedFromEstimateAction).not.toHaveBeenCalled();
  });

  it("'Sì' writes the confirmed amount with the version seen, once, then toasts", async () => {
    const user = userEvent.setup();
    let resolve!: (v: unknown) => void;
    mocks.updatePlannedFromEstimateAction.mockReturnValue(new Promise((r) => (resolve = r)));
    hint();
    await user.click(screen.getByRole("button", { name: "Aggiorna il previsto" }));
    await user.dblClick(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Sì, aggiorna" }),
    );
    expect(mocks.updatePlannedFromEstimateAction).toHaveBeenCalledTimes(1);
    expect(mocks.updatePlannedFromEstimateAction).toHaveBeenCalledWith({
      itemId: "item-1",
      version: 4,
      plannedCents: 900_000,
    });
    expect(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Un attimo…" }),
    ).toBeTruthy();
    resolve({ ok: true, data: { version: 5 } });
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith("Previsto aggiornato a €\u00a09.000"),
    );
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("a conflict opens the Budget's dialog; 'Salva comunque' retries with the other version", async () => {
    const user = userEvent.setup();
    mocks.updatePlannedFromEstimateAction
      .mockResolvedValueOnce({
        ok: false,
        code: "conflict",
        message: "Qualcuno ha modificato questo elemento mentre lo guardavi.",
        conflict: {
          current: {
            description: "Location: Villa Bella",
            status: "planned",
            plannedCents: 1_000_000,
            agreedCents: null,
            version: 5,
          },
          changedByName: "Jolanda",
          changedAt: new Date().toISOString(),
        },
      })
      .mockResolvedValueOnce({ ok: true, data: { version: 6 } });
    hint({ place: "budget" });
    await user.click(screen.getByRole("button", { name: "Aggiorna il previsto" }));
    await user.click(screen.getByRole("button", { name: "Sì, aggiorna" }));
    const conflict = await screen.findByRole("alertdialog");
    expect(within(conflict).getByText(/Jolanda ha modificato questo elemento/)).toBeTruthy();
    expect(mocks.toast.error).not.toHaveBeenCalled();
    // only the planned amount differs: no invented row about the description (REV-31)
    await user.click(within(conflict).getByRole("button", { name: "Vedi cosa è cambiato" }));
    expect(within(conflict).getByText("Importo previsto")).toBeTruthy();
    expect(within(conflict).queryByText("Descrizione")).toBeNull();
    await user.click(within(conflict).getByRole("button", { name: "Salva comunque" }));
    await waitFor(() =>
      expect(mocks.updatePlannedFromEstimateAction).toHaveBeenLastCalledWith({
        itemId: "item-1",
        version: 5,
        plannedCents: 900_000,
      }),
    );
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith("Previsto aggiornato a €\u00a09.000"),
    );
  });

  it("a refusal says who to ask; a vanished or no longer planned item reloads", async () => {
    const user = userEvent.setup();
    mocks.updatePlannedFromEstimateAction.mockResolvedValueOnce({
      ok: false,
      code: "forbidden",
      message: "Non hai il permesso di farlo.",
    });
    hint();
    await user.click(screen.getByRole("button", { name: "Aggiorna il previsto" }));
    await user.click(screen.getByRole("button", { name: "Sì, aggiorna" }));
    await waitFor(() =>
      expect(mocks.toast.error).toHaveBeenCalledWith(
        "Non puoi modificare il Budget: chiedi a Jolanda.",
      ),
    );
    mocks.updatePlannedFromEstimateAction.mockResolvedValueOnce({
      ok: false,
      code: "not_planned",
      message: "Questa voce non è più «Previsto»: il previsto non si aggiorna dalla stima.",
    });
    await user.click(screen.getByRole("button", { name: "Aggiorna il previsto" }));
    await user.click(screen.getByRole("button", { name: "Sì, aggiorna" }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
  });

  it.each([
    ["same amount (linked)", { item: { plannedCents: 900_000 } }],
    ["agreed", { item: { status: "agreed" as const } }],
    ["cancelled", { item: { status: "cancelled" as const } }],
    ["empty estimate", { option: { prices: NO_PRICES } }],
    ["numbers unavailable", { context: ctx({ counts: null }) }],
    [
      "total above the cap",
      {
        option: {
          prices: NO_PRICES,
          costItems: [
            cost({ id: "a", name: "A", amountCents: 100_000_000_000 }),
            cost({ id: "b", name: "B", amountCents: 1 }),
          ],
        },
      },
    ],
    ["location not readable", { option: null }],
  ])("no notice: %s", (_name, over) => {
    hint(over);
    expect(screen.queryByTestId("estimate-changed")).toBeNull();
    expect(screen.queryByRole("button", { name: "Aggiorna il previsto" })).toBeNull();
  });

  it("an incomplete estimate that differs still warns", () => {
    hint({
      option: {
        prices: NO_PRICES,
        costItems: [cost({ id: "hall", name: "Affitto sala", amountCents: 200_000 })],
      },
    });
    expect(
      screen.getByText("La stima della location è cambiata: € 2.000 (nel Budget € 8.000)"),
    ).toBeTruthy();
  });

  it.each([
    ["discarded", { status: "discarded" as const }, "La location collegata non è più scelta"],
    ["candidate", { status: "candidate" as const }, "La location collegata non è più scelta"],
    ["deleted", { deletedAt: "2026-11-29T10:00:00Z" }, "La location collegata è stata eliminata"],
  ])("Budget, location %s: the state text and no 'Aggiorna'", (_n, option, text) => {
    hint({ place: "budget", option });
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Aggiorna il previsto" })).toBeNull();
  });

  it("on the card the state texts do not show (the card of a chosen location only)", () => {
    hint({ place: "card", option: { status: "candidate" } });
    expect(screen.queryByText(/La location collegata/)).toBeNull();
  });
});

describe("ReopenSheet: the Budget item stays (DES-F8)", () => {
  it("says so only when the chosen location has a Budget item", async () => {
    const { ReopenSheet } = await import("@/features/decisions/ReopenSheet");
    const { rerender } = render(
      <ReopenSheet open onOpenChange={() => {}} onConfirm={vi.fn()} type="location" />,
    );
    expect(screen.queryByText(/La voce nel Budget resta com'è\./)).toBeNull();
    rerender(
      <ReopenSheet
        open
        onOpenChange={() => {}}
        onConfirm={vi.fn()}
        type="location"
        budgetItemStays
      />,
    );
    expect(screen.getByText(/La voce nel Budget resta com'è\./)).toBeTruthy();
  });
});
