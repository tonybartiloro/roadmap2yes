// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  segment: "location" as string | null,
  wide: false,
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  actions: {
    addNoteAction: vi.fn(),
    addOptionAction: vi.fn(),
    chooseOptionAction: vi.fn(),
    removeOptionAction: vi.fn(),
    reopenDecisionAction: vi.fn(),
    restoreOptionAction: vi.fn(),
    setReactionAction: vi.fn(),
    setReferenceAction: vi.fn(),
    updateOptionAction: vi.fn(),
    updateScenarioAction: vi.fn(),
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
  usePathname: () => `/scelte/${mocks.segment ?? ""}`,
  useSelectedLayoutSegment: () => mocks.segment,
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("./actions", () => mocks.actions);
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
vi.stubGlobal("matchMedia", () => ({
  get matches() {
    return mocks.wide;
  },
  addEventListener: () => {},
  removeEventListener: () => {},
}));

import { DecisionDetail } from "./DecisionDetail";
import { DecisionsShell } from "./DecisionsShell";
import type { DecisionDetailView, DecisionListItem, OptionView } from "./types";

beforeEach(() => {
  vi.clearAllMocks();
  // `readAgain` asks the app before reading again
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status: 200 })),
  );
  mocks.segment = "location";
  mocks.wide = false;
});
afterEach(() => cleanup());

const option = (id: string, title: string): OptionView => ({
  id,
  title,
  comune: null,
  link: null,
  notes: null,
  pros: [],
  cons: [],
  pricePerPerson: { adultCents: null, childCents: null, infantCents: null },
  costItems: [],
  status: "candidate",
  version: 2,
  scenario: null,
  reactions: [],
});

const view = (key: "date" | "location"): DecisionDetailView => ({
  id: `d-${key}`,
  weddingId: "w",
  key,
  type: key === "date" ? "date" : "location",
  question: key === "date" ? "Quando vi sposate?" : "Dove vi sposate?",
  status: "open",
  state: "open",
  version: 3,
  chosenOptionId: null,
  chosenAt: null,
  chosenByName: null,
  options: key === "date" ? [] : [option("a", "Villa Rosa"), option("b", "Castello Alto")],
  events: [],
  reference: null,
  manualReferenceId: null,
  changedCounts: {},
  locationChoices: [],
  locationCosts: null,
  partnerName: "Jolanda",
  meName: "Tito",
});

const items: DecisionListItem[] = [
  {
    id: "d-date",
    key: "date",
    type: "date",
    question: "Quando vi sposate?",
    state: "open",
    optionCount: 1,
    chosenText: null,
    date: { kind: "fixed", dateFrom: "2027-09-03", dateTo: null },
  },
  {
    id: "d-location",
    key: "location",
    type: "location",
    question: "Dove vi sposate?",
    state: "taken",
    optionCount: 2,
    chosenText: "Villa Rosa",
    comune: "Fiesole",
    chosenByName: "Jolanda",
    chosenAt: "2026-12-02T10:00:00Z",
  },
];

const frame = (key: "date" | "location") => (
  <DecisionsShell items={items} today="2026-12-23" costsReady>
    <DecisionDetail key={key} view={view(key)} />
  </DecisionsShell>
);

/** A call that answers when the test says so. */
function later<T>() {
  let answer!: (value: T) => void;
  let fail!: (error: unknown) => void;
  const promise = new Promise<T>((resolve, reject) => {
    answer = resolve;
    fail = reject;
  });
  return { promise, answer, fail };
}

const lost = (what: string) => `Non so se ${what} è stata salvata. Controlla.`;

describe("the frame of Data e location", () => {
  it("a phone has one choice and no list; one h1", () => {
    render(frame("location"));
    expect(screen.queryByTestId("decision-list")).toBeNull();
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([
      "La location",
    ]);
  });

  it("a computer shows the two choices beside: the page title, the question under it", () => {
    mocks.wide = true;
    render(frame("location"));
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([
      "Data e location",
    ]);
    expect(screen.getByRole("heading", { level: 2, name: "Dove vi sposate?" })).toBeTruthy();
    const list = screen.getByTestId("decision-list");
    const current = within(list).getByTestId("decision-link-location");
    expect(current.getAttribute("aria-current")).toBe("page");
    expect(current.textContent).toContain("Scelta da Jolanda, 2 dicembre");
    expect(within(list).getByTestId("decision-link-date").textContent).toContain(
      "3 settembre 2027venerdì · tra 254 giorni1 data, per ora",
    );
    // the "+" of the choice sits in the header of the page
    expect(
      screen
        .getByRole("banner")
        .contains(screen.getByRole("button", { name: "Aggiungi un'opzione" })),
    ).toBe(true);
  });

  it("no network on a reaction: the message names the option and no button stays busy", async () => {
    mocks.actions.setReactionAction.mockRejectedValue(new Error("offline"));
    render(frame("location"));
    const button = screen.getAllByRole("button", { name: "Preferisco" })[0]!;
    await userEvent.click(button);
    await waitFor(() =>
      expect(mocks.toast.error).toHaveBeenCalledWith(lost("la reazione a «Villa Rosa»")),
    );
    expect((button as HTMLButtonElement).disabled).toBe(false);
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
  });

  it("a refusal that comes back after moving to the other choice names what it was about", async () => {
    const call = later<unknown>();
    mocks.actions.removeOptionAction.mockReturnValue(call.promise);
    const { rerender } = render(frame("location"));
    await userEvent.click(screen.getAllByRole("button", { name: "Elimina" })[0]!);
    mocks.segment = "date";
    rerender(frame("date"));
    await act(async () =>
      call.answer({
        ok: false,
        code: "conflict",
        message: "Qualcuno l'ha cambiata.",
        conflict: {},
      }),
    );
    expect(mocks.toast.error).toHaveBeenCalledWith(
      "La rimozione di «Villa Rosa»: Qualcuno l'ha cambiata.",
    );
  });

  it("a choice whose sheet was left behind still says it was lost", async () => {
    const call = later<unknown>();
    mocks.actions.chooseOptionAction.mockReturnValue(call.promise);
    const { rerender } = render(frame("location"));
    await userEvent.click(screen.getAllByRole("button", { name: "Scegli" })[0]!);
    await userEvent.click(screen.getByRole("button", { name: "Conferma la scelta" }));
    mocks.segment = "date";
    rerender(frame("date"));
    await act(async () => call.fail(new Error("offline")));
    expect(mocks.toast.error).toHaveBeenCalledWith(lost("la scelta di «Villa Rosa»"));
  });

  it("with the sheet open a lost choice is read in it, and the button works again", async () => {
    mocks.actions.chooseOptionAction.mockRejectedValue(new Error("offline"));
    render(frame("location"));
    await userEvent.click(screen.getAllByRole("button", { name: "Scegli" })[0]!);
    const sheet = screen.getByRole("dialog");
    const confirm = within(sheet).getByRole("button", { name: "Conferma la scelta" });
    await userEvent.click(confirm);
    await waitFor(() =>
      expect(within(sheet).getByRole("alert").textContent).toBe(lost("la scelta di «Villa Rosa»")),
    );
    expect((confirm as HTMLButtonElement).disabled).toBe(false);
    expect(mocks.toast.error).not.toHaveBeenCalled();
  });

  it("an unsent note stays in the field of its choice, also after looking at the other one", async () => {
    const call = later<unknown>();
    mocks.actions.addNoteAction.mockReturnValue(call.promise);
    const { rerender } = render(frame("location"));
    await userEvent.type(screen.getByLabelText("Aggiungi nota"), "Richiamare lunedì");
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi nota" }));

    mocks.segment = "date";
    rerender(frame("date"));
    expect((screen.getByLabelText("Aggiungi nota") as HTMLTextAreaElement).value).toBe("");
    await act(async () => call.fail(new Error("offline")));
    expect(mocks.toast.error).toHaveBeenCalledWith(lost("la nota sulla location"));

    mocks.segment = "location";
    rerender(frame("location"));
    expect((screen.getByLabelText("Aggiungi nota") as HTMLTextAreaElement).value).toBe(
      "Richiamare lunedì",
    );
  });

  it("a note saved after moving away leaves the field empty", async () => {
    const call = later<unknown>();
    mocks.actions.addNoteAction.mockReturnValue(call.promise);
    const { rerender } = render(frame("location"));
    await userEvent.type(screen.getByLabelText("Aggiungi nota"), "Chiamare");
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi nota" }));
    mocks.segment = "date";
    rerender(frame("date"));
    await act(async () => call.answer({ ok: true, data: undefined }));
    mocks.segment = "location";
    rerender(frame("location"));
    expect((screen.getByLabelText("Aggiungi nota") as HTMLTextAreaElement).value).toBe("");
  });

  it("back before the answer, the note cannot be sent a second time", async () => {
    const call = later<unknown>();
    mocks.actions.addNoteAction.mockReturnValue(call.promise);
    const { rerender } = render(frame("location"));
    await userEvent.type(screen.getByLabelText("Aggiungi nota"), "Chiamare");
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi nota" }));
    mocks.segment = "date";
    rerender(frame("date"));
    mocks.segment = "location";
    rerender(frame("location"));
    const button = screen.getByRole("button", { name: "Aggiungi nota" });
    expect(button).toHaveProperty("disabled", true);
    await act(async () => call.answer({ ok: true, data: undefined }));
    expect(button).toHaveProperty("disabled", false);
    expect(mocks.actions.addNoteAction).toHaveBeenCalledTimes(1);
  });
});
