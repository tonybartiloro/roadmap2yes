// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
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
import { NBSP } from "@/lib/money";
import { BudgetLinkControl } from "./BudgetLinkControl";
import { EstimateChangedHint, type HintItem, type HintOption } from "./EstimateChangedHint";
import type { BudgetLink, EstimateContext, LiveCategory } from "./types";
import type { SupplierLinks } from "@/features/suppliers/types";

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
    partyPrices?: PerPersonPrices;
    operatorPriceCents?: number | null;
    costItems?: CostItem[];
    link?: BudgetLink | null;
    context?: EstimateContext;
    other?: string | null;
    categories?: LiveCategory[];
    suppliers?: SupplierLinks | null;
  } = {},
) {
  return render(
    <BudgetLinkControl
      option={{
        id: OPTION_ID,
        title: "Villa Bella",
        prices: over.prices ?? PRICES,
        ...(over.partyPrices ? { partyPrices: over.partyPrices } : {}),
        ...(over.operatorPriceCents !== undefined
          ? { operatorPriceCents: over.operatorPriceCents }
          : {}),
        costItems: over.costItems ?? [],
      }}
      link={over.link ?? null}
      context={over.context ?? ctx()}
      categories={over.categories ?? CATEGORIES}
      otherItemDescription={over.other ?? null}
      partnerName="Jolanda"
      {...(over.suppliers !== undefined ? { suppliers: over.suppliers } : {})}
    />,
  );
}

const bring = () => screen.getByRole("button", { name: "Porta in Soldi" });
const dialog = () => screen.getByRole("dialog", { name: "Porta in Soldi" });

describe("BudgetLinkControl: Porta in Soldi (AC10)", () => {
  it.each([
    ["empty", { prices: NO_PRICES }, "Inserisci i costi per portare la stima in Soldi."],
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
      "Il totale supera il limite del budget (€ 1 miliardo).",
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

  it("an open dialog goes away when the estimate becomes empty meanwhile, never 'Previsto € 0'", async () => {
    const user = userEvent.setup();
    const { rerender } = control();
    await user.click(bring());
    expect(dialog()).toBeTruthy();
    rerender(
      <BudgetLinkControl
        option={{ id: OPTION_ID, title: "Villa Bella", prices: NO_PRICES, costItems: [] }}
        link={null}
        context={ctx()}
        categories={CATEGORIES}
        otherItemDescription={null}
        partnerName="Jolanda"
      />,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.textContent).not.toContain("Previsto € 0");
    expect(bring().getAttribute("aria-disabled")).toBe("true");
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
    expect(d.getByText(/Il budget non cambia da solo/)).toBeTruthy();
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
    expect(d.getByRole("button", { name: "Porta in Soldi" }).hasAttribute("disabled")).toBe(false);
  });

  it("reminds the other location already in the Budget", async () => {
    const user = userEvent.setup();
    control({ other: "Location: Villa Y" });
    await user.click(bring());
    expect(
      within(dialog()).getByText(
        "Hai già «Location: Villa Y» in Soldi: annullala da lì se non serve più.",
      ),
    ).toBeTruthy();
  });

  it("no answer: the dialog stays, names the item and frees its button", async () => {
    const user = userEvent.setup();
    mocks.bringToBudgetAction.mockRejectedValue(new Error("offline"));
    control({ costItems: [FIREWORKS] });
    await user.click(bring());
    await user.selectOptions(within(dialog()).getByLabelText("Categoria"), "cat-a");
    const confirm = within(dialog()).getByRole("button", { name: "Porta in Soldi" });
    await user.click(confirm);
    expect(
      await within(dialog()).findByText(
        "Non so se la spesa «Location: Villa Bella» è stata salvata. Controlla.",
      ),
    ).toBeTruthy();
    expect(confirm).toHaveProperty("disabled", false);
  });

  it("confirms with the amount shown, once even on a double click, then offers 'Vedi in Soldi'", async () => {
    const user = userEvent.setup();
    let resolve!: (v: unknown) => void;
    mocks.bringToBudgetAction.mockReturnValue(new Promise((r) => (resolve = r)));
    control({ costItems: [FIREWORKS] });
    await user.click(bring());
    await user.selectOptions(within(dialog()).getByLabelText("Categoria"), "cat-a");
    const confirm = within(dialog()).getByRole("button", { name: "Porta in Soldi" });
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
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith("Portata in Soldi"));
    expect(mocks.refresh).toHaveBeenCalled();
    const open = screen.getByRole("link", { name: "Vedi in Soldi" });
    expect(open.getAttribute("href")).toBe("/budget/cat-a");
    expect(screen.getByText("È in Soldi: € 9.000 previsti")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Porta in Soldi" })).toBeNull();
  });

  it("'già in Soldi' (the other partner was first): says so and closes", async () => {
    const user = userEvent.setup();
    mocks.bringToBudgetAction.mockResolvedValue({
      ok: false,
      code: "already_linked",
      message: "È già in Soldi.",
    });
    control();
    await user.click(bring());
    await user.click(within(dialog()).getByRole("button", { name: "Porta in Soldi" }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith("È già in Soldi"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it.each([
    ["location_not_chosen", "Solo la location scelta si porta in Soldi.", null],
    ["unknown", "Non è stato possibile portarla in Soldi. Riprova.", null],
    [
      "forbidden",
      "Non puoi modificare il budget.",
      "Non puoi modificare il budget: chiedi a Jolanda.",
    ],
  ])("%s: the message stays in the dialog, the dialog stays open", async (code, message, shown) => {
    const user = userEvent.setup();
    mocks.bringToBudgetAction.mockResolvedValue({ ok: false, code, message });
    control();
    await user.click(bring());
    await user.click(within(dialog()).getByRole("button", { name: "Porta in Soldi" }));
    expect((await within(dialog()).findByRole("alert")).textContent).toBe(shown ?? message);
    expect(screen.queryByRole("link", { name: "Vedi in Soldi" })).toBeNull();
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
    await user.click(within(dialog()).getByRole("button", { name: "Porta in Soldi" }));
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

  it("after 'Porta' the focus goes to 'Vedi in Soldi', not to the page top (REV-34)", async () => {
    const user = userEvent.setup();
    mocks.bringToBudgetAction.mockResolvedValue({
      ok: true,
      data: { itemId: "i", categoryId: "cat-a", version: 1 },
    });
    control();
    await user.click(bring());
    await user.click(within(dialog()).getByRole("button", { name: "Porta in Soldi" }));
    const link = await screen.findByRole("link", { name: "Vedi in Soldi" });
    await waitFor(() => expect(document.activeElement).toBe(link));
  });

  it("an existing link: 'È in Soldi' and 'Vedi in Soldi', no Porta (AC10, AC12)", () => {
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
    expect(screen.getByText("È in Soldi: € 8.000 previsti")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Vedi in Soldi" }).getAttribute("href")).toBe(
      "/budget/cat-loc",
    );
    expect(screen.queryByRole("button", { name: "Porta in Soldi" })).toBeNull();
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
      screen.getByText("La stima della location è cambiata: € 9.000 (in Soldi € 8.000)"),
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

  it("'Sì' answered after the notice is gone: a conflict is still said", async () => {
    const user = userEvent.setup();
    let resolve!: (v: unknown) => void;
    mocks.updatePlannedFromEstimateAction.mockReturnValue(new Promise((r) => (resolve = r)));
    const { unmount } = hint();
    await user.click(screen.getByRole("button", { name: "Aggiorna il previsto" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Sì, aggiorna" }),
    );
    unmount();
    await act(async () =>
      resolve({ ok: false, code: "conflict", message: "Modificata da Jolanda.", conflict: {} }),
    );
    expect(mocks.toast.error).toHaveBeenCalledTimes(1);
    expect(mocks.toast.error).toHaveBeenCalledWith(
      expect.stringMatching(/^La nuova cifra di «.+»: Modificata da Jolanda\.$/),
    );
  });

  it("'Sì' with no answer: the message names the item and the dialog closes", async () => {
    const user = userEvent.setup();
    mocks.updatePlannedFromEstimateAction.mockRejectedValue(new Error("offline"));
    hint();
    await user.click(screen.getByRole("button", { name: "Aggiorna il previsto" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Sì, aggiorna" }),
    );
    await waitFor(() =>
      expect(mocks.toast.error).toHaveBeenCalledWith(
        expect.stringMatching(/^Non so se la nuova cifra di «.+» è stata salvata\. Controlla\.$/),
      ),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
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
        "Non puoi modificare il budget: chiedi a Jolanda.",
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
      screen.getByText("La stima della location è cambiata: € 2.000 (in Soldi € 8.000)"),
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

// FEAT-2026-012 (AC15, BR6): main € 100 × 90 people + party € 40 × 30 people = € 10.200;
// swapped it would be € 6.600, so a swapped caller fails these.
const PARTY_PRICES: PerPersonPrices = { adultCents: 4_000, childCents: null, infantCents: null };
const partyCtx = (over: Partial<EstimateContext> = {}): EstimateContext =>
  ctx({
    partyReady: true,
    counts: {
      guestList: { adult: 100, child: 20, infant: 2 },
      yes: { adult: 40, child: 0, infant: 0 },
      guestListParty: { adult: 30, child: 0, infant: 0 },
      yesParty: { adult: 0, child: 0, infant: 0 },
    },
    ...over,
  });

describe("Porta in Soldi with the party part (AC15)", () => {
  it("proposes the total with the party part and 'per 92 persone + 30 solo al party'", async () => {
    const user = userEvent.setup();
    control({ partyPrices: PARTY_PRICES, context: partyCtx() });
    await user.click(bring());
    expect(within(dialog()).getByTestId("bring-amount").textContent).toBe(
      "Previsto € 10.200 · per 92 persone + 30 solo al party",
    );
    await user.click(within(dialog()).getByRole("button", { name: "Porta in Soldi" }));
    await waitFor(() => expect(mocks.bringToBudgetAction).toHaveBeenCalledTimes(1));
    expect(mocks.bringToBudgetAction.mock.calls[0]![0]).toMatchObject({ plannedCents: 1_020_000 });
  });

  it.each([
    [
      "the party price",
      { partyPrices: undefined, prices: PRICES },
      "Incompleta: manca il prezzo party",
    ],
    [
      "the main price",
      { partyPrices: PARTY_PRICES, prices: NO_PRICES },
      "Incompleta: manca il prezzo a persona",
    ],
    [
      "both",
      { partyPrices: undefined, prices: NO_PRICES },
      "Incompleta: mancano il prezzo a persona e il prezzo party",
    ],
  ])("incomplete, missing %s: one message, the button stays active", async (_n, over, text) => {
    const user = userEvent.setup();
    control({
      ...(over.partyPrices ? { partyPrices: over.partyPrices } : {}),
      prices: over.prices,
      costItems: [cost({ id: "hall", name: "Affitto sala", amountCents: 200_000 })],
      context: partyCtx(),
    });
    await user.click(bring());
    const d = within(dialog());
    expect(d.getAllByText(/Incompleta/)).toHaveLength(1);
    expect(d.getByText(text)).toBeTruthy();
    expect(d.getByRole("button", { name: "Porta in Soldi" }).hasAttribute("disabled")).toBe(false);
  });

  it("with 0 party people the dialog is as before even with a party price", async () => {
    const user = userEvent.setup();
    control({
      partyPrices: PARTY_PRICES,
      context: partyCtx({
        counts: {
          guestList: { adult: 80, child: 10, infant: 2 },
          yes: { adult: 40, child: 0, infant: 0 },
          guestListParty: { adult: 0, child: 0, infant: 0 },
          yesParty: { adult: 0, child: 0, infant: 0 },
        },
      }),
    });
    await user.click(bring());
    expect(within(dialog()).getByTestId("bring-amount").textContent).toBe(
      "Previsto € 9.000 · per 92 persone",
    );
  });
});

describe("EstimateChangedHint with the party part (AC15, BR6)", () => {
  // The Budget holds € 9.000: the estimate before the party price existed.
  const before = { plannedCents: 900_000 };

  it("fires for a party price: the notice shows the new total with its party part", () => {
    hint({
      item: before,
      option: { partyPrices: PARTY_PRICES },
      context: partyCtx(),
    });
    expect(
      screen.getByText("La stima della location è cambiata: € 10.200 (in Soldi € 9.000)"),
    ).toBeTruthy();
  });

  it("fires for party people (signs or numbers): a new total with the same prices", () => {
    // the same € 9.000 item, a party price already there, and 30 people now coming only to the party
    hint({
      item: before,
      option: { partyPrices: PARTY_PRICES },
      context: partyCtx({
        setting: {
          source: "manual",
          manualAdults: 90,
          manualChildren: 0,
          manualInfants: 0,
          manualPartyAdults: 30,
          manualPartyChildren: 0,
          manualPartyInfants: 0,
          updatedBy: null,
        },
      }),
    });
    expect(screen.getByText(/La stima della location è cambiata: € 10\.200/)).toBeTruthy();
  });

  it("never fires with 0 party people, whatever the party price is (BR6)", () => {
    hint({
      item: before,
      option: { partyPrices: PARTY_PRICES },
      context: partyCtx({
        counts: {
          guestList: { adult: 80, child: 10, infant: 2 },
          yes: { adult: 40, child: 0, infant: 0 },
          guestListParty: { adult: 0, child: 0, infant: 0 },
          yesParty: { adult: 0, child: 0, infant: 0 },
        },
      }),
    });
    expect(screen.queryByText(/La stima della location è cambiata/)).toBeNull();
  });

  it("stays quiet when the Budget already holds the total with the party part", () => {
    hint({
      item: { plannedCents: 1_020_000 },
      option: { partyPrices: PARTY_PRICES },
      context: partyCtx(),
    });
    expect(screen.queryByText(/La stima della location è cambiata/)).toBeNull();
  });

  it("below partyReady a party price changes nothing", () => {
    hint({ item: before, option: { partyPrices: PARTY_PRICES }, context: ctx() });
    expect(screen.queryByText(/La stima della location è cambiata/)).toBeNull();
  });
});

// FEAT-2026-017 (R-17, AC6, AC8): a cost "A persona" € 5 that also counts the party-only people.
// Main 90 paying people × € 5 = € 450, party 30 × € 5 = € 150: on top of the € 10.200 above.
const LIT = cost({
  id: "conf",
  name: "Confettata",
  kind: "per_person",
  amountCents: 500,
  alsoParty: true,
});
const OFF = { ...LIT, alsoParty: undefined } as PersonCostItem;
const manualParty = (partyAdults: number): Partial<EstimateContext> => ({
  setting: {
    source: "manual",
    manualAdults: 70,
    manualChildren: 20,
    manualInfants: 2,
    manualPartyAdults: partyAdults,
    manualPartyChildren: 0,
    manualPartyInfants: 0,
    updatedBy: null,
  },
});

describe("Porta in Soldi with a cost that also counts the party (R-17, AC6)", () => {
  it("proposes the total with the party part of the cost, same header", async () => {
    const user = userEvent.setup();
    control({ partyPrices: PARTY_PRICES, costItems: [LIT], context: partyCtx() });
    await user.click(bring());
    expect(amount()).toBe("Previsto € 10.800 · per 92 persone + 30 solo al party");
    await user.click(within(dialog()).getByRole("button", { name: "Porta in Soldi" }));
    await waitFor(() => expect(mocks.bringToBudgetAction).toHaveBeenCalledTimes(1));
    expect(mocks.bringToBudgetAction.mock.calls[0]![0]).toMatchObject({ plannedCents: 1_080_000 });
  });

  it("the same cost switched off proposes today's amount (main people only)", async () => {
    const user = userEvent.setup();
    control({ partyPrices: PARTY_PRICES, costItems: [OFF], context: partyCtx() });
    await user.click(bring());
    expect(amount()).toBe("Previsto € 10.650 · per 92 persone + 30 solo al party");
  });
});

describe("EstimateChangedHint with a cost that also counts the party (R-17, AC8, QA-5)", () => {
  const FREE_PARTY: PerPersonPrices = { adultCents: 0, childCents: null, infantCents: null };

  it("fires when the cost is switched on: the Budget holds the total without it", () => {
    hint({
      item: { plannedCents: 1_065_000 },
      option: { partyPrices: PARTY_PRICES, costItems: [LIT] },
      context: partyCtx(),
    });
    expect(screen.getByText(/La stima della location è cambiata: € 10\.800/)).toBeTruthy();
  });

  it("fires when it is switched off: the Budget holds the total with it", () => {
    hint({
      item: { plannedCents: 1_080_000 },
      option: { partyPrices: PARTY_PRICES, costItems: [OFF] },
      context: partyCtx(),
    });
    expect(screen.getByText(/La stima della location è cambiata: € 10\.650/)).toBeTruthy();
  });

  it("stays quiet when the Budget already holds the total with it", () => {
    hint({
      item: { plannedCents: 1_080_000 },
      option: { partyPrices: PARTY_PRICES, costItems: [LIT] },
      context: partyCtx(),
    });
    expect(screen.queryByText(/La stima della location è cambiata/)).toBeNull();
  });

  it("fires when the party number changes and a cost counts the party", () => {
    // Held: 30 party adults. Now 40: the cost adds 10 × € 5 more (free party price).
    hint({
      item: { plannedCents: 960_000 },
      option: { partyPrices: FREE_PARTY, costItems: [LIT] },
      context: partyCtx(manualParty(40)),
    });
    expect(screen.getByText(/La stima della location è cambiata: € 9\.650/)).toBeTruthy();
  });

  it("stays quiet when the party number changes and everything is off (free party price)", () => {
    // 90 paying × € 100 + 90 × € 5 = € 9.450 whatever the party number is.
    hint({
      item: { plannedCents: 945_000 },
      option: { partyPrices: FREE_PARTY, costItems: [OFF] },
      context: partyCtx(manualParty(40)),
    });
    expect(screen.queryByText(/La stima della location è cambiata/)).toBeNull();
  });
});

// FEAT-2026-015: the operators. 90 paying people × € 100 = € 9.000; each counted operator adds the
// price (€ 35 here), so N = 5 is € 9.175.
const opsCtx = (operators: number): EstimateContext => ctx({ operatorsReady: true, operators });

const amount = () =>
  (within(dialog()).getByTestId("bring-amount").textContent ?? "").replaceAll(NBSP, " ");

describe("Porta in Soldi with operators (AC9)", () => {
  it("proposes the total with the operators and 'per 92 persone · 5 operatori'", async () => {
    const user = userEvent.setup();
    control({ operatorPriceCents: 3_500, context: opsCtx(5) });
    await user.click(bring());
    expect(amount()).toBe("Previsto € 9.175 · per 92 persone · 5 operatori");
    await user.click(within(dialog()).getByRole("button", { name: "Porta in Soldi" }));
    await waitFor(() => expect(mocks.bringToBudgetAction).toHaveBeenCalledTimes(1));
    expect(mocks.bringToBudgetAction.mock.calls[0]![0]).toMatchObject({ plannedCents: 917_500 });
  });

  it("a price of 0 is free: the amount is as without operators but the count is there", async () => {
    const user = userEvent.setup();
    control({ operatorPriceCents: 0, context: opsCtx(5) });
    await user.click(bring());
    expect(amount()).toBe("Previsto € 9.000 · per 92 persone · 5 operatori");
  });

  it("an empty price with operators warns once with the operators message, the button stays active", async () => {
    const user = userEvent.setup();
    control({
      costItems: [cost({ id: "hall", name: "Affitto sala", amountCents: 200_000 })],
      context: opsCtx(5),
    });
    await user.click(bring());
    const d = within(dialog());
    expect(d.getAllByText(/Incompleta/)).toHaveLength(1);
    expect(d.getByText("Incompleta: manca il prezzo operatori")).toBeTruthy();
    expect(d.getByRole("button", { name: "Porta in Soldi" }).hasAttribute("disabled")).toBe(false);
  });

  it("combined with the main price: one message for both", async () => {
    const user = userEvent.setup();
    control({
      prices: NO_PRICES,
      costItems: [cost({ id: "hall", name: "Affitto sala", amountCents: 200_000 })],
      context: opsCtx(5),
    });
    await user.click(bring());
    expect(
      within(dialog()).getByText("Incompleta: mancano il prezzo a persona e il prezzo operatori"),
    ).toBeTruthy();
  });

  it("below operatorsReady the dialog is as before even with a price", async () => {
    const user = userEvent.setup();
    control({ operatorPriceCents: 3_500, context: ctx({ operators: 5 }) });
    await user.click(bring());
    expect(amount()).toBe("Previsto € 9.000 · per 92 persone");
  });
});

describe("EstimateChangedHint: the six causes of a changed estimate (AC9, QA-17)", () => {
  const PRICE = 3_500;
  // [cause, what the Budget holds (€ cents), the operators now, the price now, the text shown]
  it.each([
    ["an operator was added", 914_000, 5, PRICE, "€ 9.175"],
    ["an operator was removed", 917_500, 4, PRICE, "€ 9.140"],
    ["a supplier was deleted", 917_500, 2, PRICE, "€ 9.070"],
    ["a supplier was restored", 907_000, 5, PRICE, "€ 9.175"],
    ["a supplier became optional (not counted)", 917_500, 3, PRICE, "€ 9.105"],
    ["the operator price changed", 917_500, 5, 4_000, "€ 9.200"],
  ])("%s: the notice shows the new total", (_cause, planned, operators, price, total) => {
    hint({
      item: { plannedCents: planned },
      option: { operatorPriceCents: price },
      context: opsCtx(operators),
    });
    expect(
      screen.getByText(new RegExp(`La stima della location è cambiata: ${total} \\(in Soldi`)),
    ).toBeTruthy();
  });

  it("stays quiet when the Budget already holds the total with the operators", () => {
    hint({
      item: { plannedCents: 917_500 },
      option: { operatorPriceCents: PRICE },
      context: opsCtx(5),
    });
    expect(screen.queryByText(/La stima della location è cambiata/)).toBeNull();
  });

  it("never fires without counted operators, whatever the price is", () => {
    hint({
      item: { plannedCents: 900_000 },
      option: { operatorPriceCents: PRICE },
      context: opsCtx(0),
    });
    expect(screen.queryByText(/La stima della location è cambiata/)).toBeNull();
  });

  it("never fires below operatorsReady, with operators counted and a price", () => {
    hint({
      item: { plannedCents: 900_000 },
      option: { operatorPriceCents: PRICE },
      context: ctx({ operators: 5 }),
    });
    expect(screen.queryByText(/La stima della location è cambiata/)).toBeNull();
  });
});

describe("ReopenSheet: the Budget item stays (DES-F8)", () => {
  it("says so only when the chosen location has a Budget item", async () => {
    const { ReopenSheet } = await import("@/features/decisions/ReopenSheet");
    const { rerender } = render(
      <ReopenSheet open onOpenChange={() => {}} onConfirm={vi.fn()} type="location" />,
    );
    expect(screen.queryByText(/La voce in Soldi resta com'è\./)).toBeNull();
    rerender(
      <ReopenSheet
        open
        onOpenChange={() => {}}
        onConfirm={vi.fn()}
        type="location"
        budgetItemStays
      />,
    );
    expect(screen.getByText(/La voce in Soldi resta com'è\./)).toBeTruthy();
  });
});

describe("BudgetLinkControl: the supplier (AC5, BR8)", () => {
  const free: SupplierLinks = { canWrite: true, links: [] };
  const taken: SupplierLinks = {
    canWrite: true,
    links: [
      { itemId: "item-1", supplierId: "sup-1", locationOptionId: OPTION_ID, otherCostId: null },
    ],
  };
  const offer = () => screen.queryByRole("link", { name: /fornitore/ });

  it.each([
    ["a complete estimate", {}],
    ["an incomplete estimate", { prices: NO_PRICES }],
  ])("offers to add it with %s", (_name, over) => {
    control({ ...over, suppliers: free });
    expect(offer()?.textContent).toBe("Aggiungi come fornitore");
    expect(offer()?.getAttribute("href")).toBe(`/budget/fornitori?location=${OPTION_ID}`);
    expect(bring()).toBeTruthy();
  });

  it("leads to the supplier the item already has", () => {
    control({ suppliers: taken });
    expect(offer()?.textContent).toBe("Vedi il fornitore");
    expect(offer()?.getAttribute("href")).toBe("/budget/fornitori/sup-1");
  });

  it.each([
    ["off or not readable", null],
    ["read only", { ...taken, canWrite: false }],
  ])("shows nothing when %s", (_name, suppliers) => {
    control({ suppliers });
    expect(offer()).toBeNull();
    expect(bring()).toBeTruthy();
  });
});
