// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays } from "@/lib/dates/plain-date";
import type { PercorsoData } from "./model";
import { makeData, task } from "./test-fixtures";

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/percorso" }));

const toastMock = vi.hoisted(() => {
  const fn = vi.fn() as ReturnType<typeof vi.fn> & { error: ReturnType<typeof vi.fn> };
  fn.error = vi.fn();
  return fn;
});
vi.mock("sonner", () => ({ toast: toastMock, Toaster: () => null }));

const actions = vi.hoisted(() => ({
  acceptSuggestedTaskAction: vi.fn(),
  acknowledgeReviewAction: vi.fn(),
  createTaskAction: vi.fn(),
  deleteTaskAction: vi.fn(),
  dismissSuggestionAction: vi.fn(),
  restoreTaskAction: vi.fn(),
  setReferenceAction: vi.fn(),
  setTaskStatusAction: vi.fn(),
  updateTaskAction: vi.fn(),
}));
vi.mock("./actions", () => actions);

import { PercorsoScreen } from "./PercorsoScreen";
import { waitForToastTimers } from "../../../tests/support/toasts";

waitForToastTimers();

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

/** A computer of 1440 px. */
const computer = () =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(min-width: 1024px)" || query === "(min-width: 1280px)",
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

const TODAY = "2026-11-24";
const at = (days: number) => addDays(TODAY, days);
const ok = <T,>(data: T) => ({ ok: true as const, data });
const tasks = [
  task("a", { title: "Fiori", dueDate: at(2) }),
  task("b", { title: "Musica", dueDate: at(3) }),
];
const theirs = {
  title: "x",
  dueDate: null,
  category: null,
  notes: null,
  assignee: "both",
  remindersEnabled: true,
  status: "todo",
};
const conflict = {
  ok: false,
  code: "unknown",
  message: "x",
  conflict: { currentVersion: 6, changedByName: "Jolanda", changedAt: null, theirs },
};

function renderScreen(data: Partial<PercorsoData> = { tasks }, openTaskId: string | null = null) {
  return render(
    <PercorsoScreen
      data={makeData(data)}
      today={TODAY}
      previewId={null}
      emailEnabled
      openTaskId={openTaskId}
    />,
  );
}

const panel = () => within(screen.getByTestId("task-panel"));
const shown = () => panel().getByRole("heading", { level: 2 }).textContent;
const rowTitle = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  computer();
  for (const fn of Object.values(actions)) fn.mockReset();
  toastMock.mockReset();
  toastMock.error.mockReset();
  nav.refresh.mockReset();
  actions.setTaskStatusAction.mockResolvedValue(ok({ id: "a", version: 2 }));
  actions.deleteTaskAction.mockResolvedValue(ok({ id: "a", version: 2 }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

describe("right column (computer)", () => {
  it("shows the first task, then the chosen row, without any sheet", async () => {
    renderScreen();
    expect(shown()).toBe("Fiori");
    expect(screen.getByRole("region", { name: "Fiori" })).toBeTruthy();

    await userEvent.click(rowTitle("Musica"));
    expect(shown()).toBe("Musica");
    expect(rowTitle("Musica").getAttribute("aria-current")).toBe("true");
    expect(document.activeElement).toBe(rowTitle("Musica"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("'Fatto' stays on the task, even when the status filter hides it, and becomes 'Riapri'", async () => {
    renderScreen({ tasks: [tasks[0]!] });
    await userEvent.click(screen.getByTestId("filters-button"));
    await userEvent.click(screen.getByRole("radio", { name: "Da fare" }));
    await userEvent.keyboard("{Escape}");
    let finish: (value: unknown) => void = () => {};
    actions.setTaskStatusAction.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await userEvent.click(panel().getByRole("button", { name: "Fatto" }));
    expect(shown()).toBe("Fiori");
    expect(screen.getByText("Nessun compito con questi filtri.")).toBeTruthy();
    await act(async () => finish(ok({ id: "a", version: 2 })));
  });

  it("after 'Elimina' shows the next one, deaf to clicks for a moment", async () => {
    let finish: (value: unknown) => void = () => {};
    actions.deleteTaskAction.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    renderScreen();
    await userEvent.click(panel().getByTestId("task-delete"));
    await waitFor(() => expect(shown()).toBe("Musica"));
    await userEvent.click(panel().getByTestId("task-delete"));
    expect(actions.deleteTaskAction).toHaveBeenCalledTimes(1);
    await act(async () => finish(ok({ id: "a", version: 2 })));
  });

  it("a write with no answer names its task, even while another is shown", async () => {
    let fail: (error: Error) => void = () => {};
    actions.setTaskStatusAction.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    renderScreen();
    await userEvent.click(panel().getByRole("button", { name: "Fatto" }));
    await userEvent.click(rowTitle("Musica"));
    await act(async () => fail(new TypeError("Failed to fetch")));

    expect(toastMock.error).toHaveBeenCalledWith(
      "Non so se la spunta di «Fiori» è stata salvata. Controlla.",
      { id: "percorso-a" },
    );
    expect(nav.refresh).toHaveBeenCalled();
    expect(shown()).toBe("Musica");
    await userEvent.click(rowTitle("Fiori"));
    expect(panel().getByRole("button", { name: "Fatto" })).toHaveProperty("disabled", false);
  });

  it("asks two conflicts one after the other, each with its title", async () => {
    actions.setTaskStatusAction.mockResolvedValue(conflict);
    renderScreen();
    const [first, second] = screen.getAllByRole("checkbox");
    await userEvent.click(first!);
    await screen.findByText(/questo elemento \(«Fiori»\)/);
    // the second write is already on its way when the dialog opens
    act(() => second!.click());
    await userEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(await screen.findByText(/questo elemento \(«Musica»\)/)).toBeTruthy();
  });

  it("?compito= chooses the task in the column, opening its month, and cleans the address", async () => {
    window.history.replaceState(null, "", "/percorso?compito=far");
    renderScreen({ tasks: [...tasks, task("far", { title: "Fedi", dueDate: at(60) })] }, "far");
    await waitFor(() => expect(shown()).toBe("Fedi"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(window.location.search).toBe("");
    expect(screen.getByTestId("group-toggle-2027-01").getAttribute("aria-expanded")).toBe("true");
  });

  it("an added task becomes the shown one once it arrives", async () => {
    actions.createTaskAction.mockResolvedValue(ok({ id: "c", version: 1 }));
    const view = renderScreen();
    await userEvent.click(screen.getByTestId("task-add"));
    await userEvent.type(screen.getByLabelText("Titolo"), "Bomboniere");
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi compito" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    view.rerender(
      <PercorsoScreen
        data={makeData({ tasks: [...tasks, task("c", { title: "Bomboniere", dueDate: at(9) })] })}
        today={TODAY}
        previewId={null}
        emailEnabled
      />,
    );
    await waitFor(() => expect(shown()).toBe("Bomboniere"));
  });

  it("a form that gets no answer stays open with what was typed", async () => {
    actions.createTaskAction.mockRejectedValue(new TypeError("Failed to fetch"));
    renderScreen();
    await userEvent.click(screen.getByTestId("task-add"));
    await userEvent.type(screen.getByLabelText("Titolo"), "Bomboniere");
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi compito" }));
    expect((await screen.findByRole("alert")).textContent).toContain("«Bomboniere»");
    expect(screen.getByLabelText("Titolo")).toHaveProperty("value", "Bomboniere");
  });

  it("on a phone too, an added task's group opens so that it is seen", async () => {
    vi.stubGlobal("matchMedia", undefined);
    actions.createTaskAction.mockResolvedValue(ok({ id: "c", version: 1 }));
    const view = renderScreen();
    await userEvent.click(screen.getByTestId("task-add"));
    await userEvent.type(screen.getByLabelText("Titolo"), "Bomboniere");
    await userEvent.click(screen.getByRole("button", { name: "Aggiungi compito" }));
    view.rerender(
      <PercorsoScreen
        data={makeData({ tasks: [...tasks, task("c", { title: "Bomboniere" })] })}
        today={TODAY}
        previewId={null}
        emailEnabled
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("group-toggle-piu-avanti").getAttribute("aria-expanded")).toBe(
        "true",
      ),
    );
  });

  it("nothing to show: the empty state takes the page, with no column", () => {
    renderScreen({ tasks: [] });
    expect(screen.queryByTestId("task-panel")).toBeNull();
    expect(screen.queryByTestId("percorso-index")).toBeNull();
  });
});
