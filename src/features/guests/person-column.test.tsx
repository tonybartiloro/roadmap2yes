// @vitest-environment jsdom
// The right column of Persone on a computer: who is shown, and "Presenza" in one touch.
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast, Toaster } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitForToastTimers } from "../../../tests/support/toasts";

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/invitati",
}));
const actions = vi.hoisted(() => ({ removeEntityAction: vi.fn() }));
vi.mock("./actions", () => actions);
vi.mock("./tables-actions", () => ({}));
const rsvpActions = vi.hoisted(() => ({
  setResponseAction: vi.fn(),
  restoreResponsesAction: vi.fn(),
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
HTMLElement.prototype.setPointerCapture = () => {};
// a computer: every min-width query matches
vi.stubGlobal("matchMedia", (query: string) => ({
  matches: query.includes("min-width"),
  media: query,
  addEventListener() {},
  removeEventListener() {},
}));

import type { RsvpSnapshot } from "@/features/rsvp/view";
import type { GuestView } from "./data";
import { GuestsScreen } from "./GuestsScreen";
import { SelectionBar } from "./SelectionBar";

waitForToastTimers();

const person = (id: string, firstName: string): GuestView => ({
  id,
  firstName,
  lastName: "Prova",
  category: "adult",
  side: null,
  phone: null,
  email: null,
  notes: null,
  groupId: null,
  tableId: null,
  deletedAt: null,
  version: 1,
});
const PEOPLE = [person("g1", "Anna"), person("g2", "Bruno"), person("g3", "Carla")];

function screenOf(guests: GuestView[], snapshot: Partial<RsvpSnapshot> = {}, canWrite = true) {
  return (
    <>
      <GuestsScreen
        snapshot={{ guests, groups: [], tables: [] }}
        partners={{ a: "Tito", b: "Jolanda" }}
        canWrite={canWrite}
        rsvp={{
          snapshot: {
            expiresOn: null,
            links: [],
            responses: [],
            resendGuestIds: [],
            responsesUntil: null,
            writesReady: true,
            ...snapshot,
          },
          now: "2026-12-24T10:00:00Z",
          couple: ["Tito", "Jolanda"],
          canWrite,
        }}
      />
      <Toaster />
    </>
  );
}
const column = (name: string) => screen.getByRole("region", { name: `${name} Prova` });
const choice = (name: string, text: "Viene" | "Non viene" | "In attesa") =>
  within(screen.getByRole("group", { name: `Presenza di ${name} Prova` })).getByRole("button", {
    name: text,
  });
const pressed = (name: string, text: "Viene" | "Non viene" | "In attesa") =>
  choice(name, text).getAttribute("aria-pressed") === "true";
const saved = (status: "yes" | "no", token = "t1") => ({
  ok: true,
  data: { changed: true, previous: null, response: { status, updated_at: token, diet: [] } },
});
const conflict = {
  ok: false,
  code: "conflict",
  message: "La risposta è cambiata nel frattempo.",
  current: {
    status: "no",
    diet: [],
    diet_note: null,
    source: "couple",
    updated_at: "t9",
  },
};
function later<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const row = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name} Prova`) });

beforeEach(() => {
  vi.clearAllMocks();
  // `readAgain` asks the app before reading again
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status: 200 })),
  );
});
afterEach(() => {
  toast.dismiss();
  cleanup();
});

describe("the person in the column (design §3)", () => {
  it("is the first one, then the chosen row, then the next one after a delete", async () => {
    actions.removeEntityAction.mockResolvedValue({ ok: true, data: { version: 2 } });
    const { rerender } = render(screenOf(PEOPLE));
    expect(column("Anna")).toBeTruthy();
    const row = screen.getByRole("button", { name: /^Bruno Prova/ });
    await userEvent.click(row);
    expect(row.getAttribute("aria-current")).toBe("true");
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(within(column("Bruno")).getByRole("button", { name: "Elimina" }));
    rerender(screenOf(PEOPLE.filter((g) => g.id !== "g2")));
    expect(column("Carla")).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Carla Prova/ })),
    );
  });

  it("writes the presence on one touch, and 'Annulla' takes it back", async () => {
    rsvpActions.setResponseAction.mockResolvedValue({
      ok: true,
      data: { changed: true, previous: null, response: { status: "yes", updated_at: "t1" } },
    });
    rsvpActions.restoreResponsesAction.mockResolvedValue({
      ok: true,
      data: { restored: 1, left: 0 },
    });
    render(screenOf(PEOPLE));
    await userEvent.click(choice("Anna", "Viene"));
    expect(rsvpActions.setResponseAction).toHaveBeenCalledWith({
      guestId: "g1",
      status: "yes",
      diet: [],
      dietNote: null,
      expected: null,
    });
    await userEvent.click(await screen.findByRole("button", { name: "Annulla" }));
    expect(rsvpActions.restoreResponsesAction).toHaveBeenCalledWith({
      items: [{ id: "g1", token: "t1", previous: null }],
    });
  });

  it("asks before a change that deletes the preferences", async () => {
    render(
      screenOf(PEOPLE, {
        responses: [
          {
            guestId: "g1",
            status: "yes",
            diet: ["vegan"],
            dietNote: null,
            source: "guest",
            answeredAt: "2026-12-12T10:00:00Z",
            updatedAt: "t0",
          },
        ],
      }),
    );
    await userEvent.click(choice("Anna", "Non viene"));
    const ask = screen.getByRole("alertdialog");
    expect(ask.textContent).toContain("Le preferenze di Anna Prova verranno cancellate.");
    await userEvent.click(within(ask).getByRole("button", { name: "Annulla" }));
    expect(rsvpActions.setResponseAction).not.toHaveBeenCalled();
  });
});

describe("a presence written from the column is never lost in silence (REV3)", () => {
  it("asks about a conflict that arrives after another person is chosen, naming who it was", async () => {
    const slow = later<unknown>();
    rsvpActions.setResponseAction.mockReturnValueOnce(slow.promise);
    rsvpActions.setResponseAction.mockResolvedValueOnce(saved("yes", "t10"));
    render(screenOf(PEOPLE));
    await userEvent.click(choice("Anna", "Viene"));
    await userEvent.click(row("Bruno"));
    expect(column("Bruno")).toBeTruthy();
    slow.resolve(conflict);
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("la presenza di Anna Prova");
    await userEvent.click(within(dialog).getByRole("button", { name: "Salva comunque" }));
    expect(rsvpActions.setResponseAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ guestId: "g1", status: "yes", expected: "t9" }),
    );
    expect(await screen.findByText("Presenza di Anna Prova salvata.")).toBeTruthy();
    expect(column("Bruno")).toBeTruthy();
  });

  it("asks also after the column is gone (another tab), and 'Annulla' there writes nothing more", async () => {
    const slow = later<unknown>();
    rsvpActions.setResponseAction.mockReturnValueOnce(slow.promise);
    render(screenOf(PEOPLE));
    await userEvent.click(choice("Anna", "Viene"));
    await userEvent.click(screen.getByRole("tab", { name: "Tavoli" }));
    slow.resolve(conflict);
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Annulla" }));
    expect(rsvpActions.setResponseAction).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("tab", { name: "Persone" }));
    expect(pressed("Anna", "In attesa")).toBe(true);
  });

  it("saves two people in quick succession: one named toast each, 'Annulla' for that one only", async () => {
    const first = later<unknown>();
    const second = later<unknown>();
    rsvpActions.setResponseAction
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    rsvpActions.restoreResponsesAction.mockResolvedValue({
      ok: true,
      data: { restored: 1, left: 0 },
    });
    render(screenOf(PEOPLE));
    await userEvent.click(choice("Anna", "Viene"));
    await userEvent.click(row("Bruno"));
    await userEvent.click(choice("Bruno", "Non viene"));
    second.resolve(saved("no", "b1"));
    first.resolve(saved("yes", "a1"));
    const annaToast = (await screen.findByText("Presenza di Anna Prova salvata.")).closest("li")!;
    expect(screen.getByText("Presenza di Bruno Prova salvata.")).toBeTruthy();
    await userEvent.click(within(annaToast).getByRole("button", { name: "Annulla" }));
    expect(rsvpActions.restoreResponsesAction).toHaveBeenCalledTimes(1);
    expect(rsvpActions.restoreResponsesAction).toHaveBeenCalledWith({
      items: [{ id: "g1", token: "a1", previous: null }],
    });
    expect(pressed("Bruno", "Non viene")).toBe(true);
  });

  it("without an answer from the server it shows the saved value again and says who was not saved", async () => {
    rsvpActions.setResponseAction.mockRejectedValueOnce(new Error("offline"));
    rsvpActions.setResponseAction.mockResolvedValueOnce(saved("yes"));
    render(screenOf(PEOPLE));
    await userEvent.click(choice("Anna", "Viene"));
    expect(
      await screen.findByText("Non so se la presenza di Anna Prova è stata salvata. Controlla."),
    ).toBeTruthy();
    expect(pressed("Anna", "In attesa")).toBe(true);
    expect(choice("Anna", "Viene").getAttribute("aria-disabled")).toBeNull();
    await userEvent.click(choice("Anna", "Viene"));
    expect(await screen.findByText("Presenza di Anna Prova salvata.")).toBeTruthy();
    expect(pressed("Anna", "Viene")).toBe(true);
  });

  it("names the person when the server refuses, and when 'Annulla' cannot be done", async () => {
    rsvpActions.setResponseAction.mockResolvedValueOnce({
      ok: false,
      code: "not_found",
      message: "Questa persona non c'è più.",
    });
    render(screenOf(PEOPLE));
    await userEvent.click(choice("Anna", "Viene"));
    expect(
      await screen.findByText("Presenza di Anna Prova non salvata. Questa persona non c'è più."),
    ).toBeTruthy();

    rsvpActions.setResponseAction.mockResolvedValue(saved("yes"));
    rsvpActions.restoreResponsesAction.mockRejectedValueOnce(new Error("offline"));
    await userEvent.click(choice("Anna", "Viene"));
    await userEvent.click(await screen.findByRole("button", { name: "Annulla" }));
    expect(
      await screen.findByText(
        "Non so se la presenza di Anna Prova è stata ripristinata. Controlla.",
      ),
    ).toBeTruthy();
    expect(pressed("Anna", "Viene")).toBe(true);
    expect(choice("Anna", "Non viene").getAttribute("aria-disabled")).toBeNull();
  });

  it("does not take back an answer changed since by the partner", async () => {
    rsvpActions.setResponseAction.mockResolvedValue(saved("yes"));
    rsvpActions.restoreResponsesAction.mockResolvedValue({
      ok: true,
      data: { restored: 0, left: 1 },
    });
    render(screenOf(PEOPLE));
    await userEvent.click(choice("Anna", "Viene"));
    await userEvent.click(await screen.findByRole("button", { name: "Annulla" }));
    expect(
      await screen.findByText(
        "La risposta di Anna Prova è cambiata nel frattempo: non l'ho ripristinata.",
      ),
    ).toBeTruthy();
  });

  it("writes with Space, not with the arrows, and the focus stays on the button", async () => {
    const slow = later<unknown>();
    rsvpActions.setResponseAction.mockReturnValueOnce(slow.promise);
    render(screenOf(PEOPLE));
    const yes = choice("Anna", "Viene");
    yes.focus();
    await userEvent.keyboard("{ArrowRight}{ArrowDown}{ArrowLeft}");
    expect(rsvpActions.setResponseAction).not.toHaveBeenCalled();
    await userEvent.keyboard(" ");
    expect(rsvpActions.setResponseAction).toHaveBeenCalledTimes(1);
    expect(yes.getAttribute("aria-disabled")).toBe("true");
    await userEvent.keyboard(" ");
    expect(rsvpActions.setResponseAction).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(yes);
    slow.resolve(saved("yes"));
    await screen.findByText("Presenza di Anna Prova salvata.");
    expect(document.activeElement).toBe(yes);
  });

  it("keeps the saved person out of the filter until another one is chosen (no write on the wrong one)", async () => {
    rsvpActions.setResponseAction.mockResolvedValue(saved("yes"));
    const { rerender } = render(screenOf(PEOPLE));
    await userEvent.click(screen.getByRole("button", { name: "In attesa", pressed: false }));
    await userEvent.click(choice("Anna", "Viene"));
    rerender(
      screenOf(PEOPLE, {
        responses: [
          {
            guestId: "g1",
            status: "yes",
            diet: [],
            dietNote: null,
            source: "couple",
            answeredAt: "2026-12-24T10:00:00Z",
            updatedAt: "t1",
          },
        ],
      }),
    );
    expect(screen.queryByRole("button", { name: /^Anna Prova/ })).toBeNull();
    expect(column("Anna")).toBeTruthy();
    await userEvent.click(row("Carla"));
    expect(column("Carla")).toBeTruthy();
  });

  it("does not change person when the partner adds one that sorts first", () => {
    const { rerender } = render(screenOf(PEOPLE));
    rerender(screenOf([person("g0", "Aaron"), ...PEOPLE]));
    expect(column("Anna")).toBeTruthy();
  });

  it("read only: no control of presence and no write action", async () => {
    render(screenOf(PEOPLE, {}, false));
    const side = column("Anna");
    expect(within(side).queryByRole("group", { name: /^Presenza/ })).toBeNull();
    expect(within(side).queryByRole("button", { name: /^(Modifica|Elimina)/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Altro" }));
    expect(screen.queryByRole("button", { name: "Seleziona" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /^Eliminati di recente/ }));
    expect(screen.queryByRole("button", { name: /^(Ripristina|Svuota)/ })).toBeNull();
  });

  it("has no control for one of the couple", async () => {
    render(screenOf([{ ...person("s1", "Tito"), spouse: "A" }, ...PEOPLE]));
    await userEvent.click(row("Tito"));
    expect(within(column("Tito")).queryByRole("group", { name: /^Presenza/ })).toBeNull();
  });

  it("is named 'Selezione' while selecting, with the bar in it", async () => {
    render(screenOf(PEOPLE));
    await userEvent.click(screen.getByRole("button", { name: "Altro" }));
    await userEvent.click(screen.getByRole("button", { name: "Seleziona" }));
    const side = screen.getByRole("region", { name: "Selezione" });
    expect(within(side).getByTestId("selection-bar")).toBeTruthy();
  });
});

describe("the selection bar across 1024 px", () => {
  it("opens the sheet its caller holds, so a bar mounted again shows it", () => {
    render(
      <SelectionBar
        sheet="assign"
        onSheet={() => {}}
        selectedCount={1}
        filteredCount={3}
        groups={[]}
        busy={false}
        onSelectAll={() => {}}
        onClear={() => {}}
        onDone={() => {}}
        onAssignGroup={async () => true}
        onDelete={() => {}}
      />,
    );
    expect(screen.getByRole("dialog", { name: "Assegna a gruppo" })).toBeTruthy();
  });
});

const answered = (guestId: string, status: "yes" | "no", updatedAt = "t1") => ({
  guestId,
  status,
  diet: [],
  dietNote: null,
  source: "couple" as const,
  answeredAt: "2026-12-24T10:00:00Z",
  updatedAt,
});
const onlyPending = () =>
  userEvent.click(screen.getByRole("button", { name: "In attesa", pressed: false }));
const moment = () => new Promise((resolve) => setTimeout(resolve, 900));

describe("the newer data wins over what was written here (REV3-12)", () => {
  it("an answer removed later shows 'In attesa' again, and 'Viene' writes again", async () => {
    rsvpActions.setResponseAction.mockResolvedValue(saved("yes"));
    const { rerender } = render(screenOf(PEOPLE));
    await userEvent.click(choice("Anna", "Viene"));
    rerender(screenOf(PEOPLE, { responses: [answered("g1", "yes")] }));
    expect(pressed("Anna", "Viene")).toBe(true);
    // removed: by the partner, the sheet, "Segna presenza"
    rerender(screenOf(PEOPLE));
    expect(pressed("Anna", "In attesa")).toBe(true);
    await userEvent.click(choice("Anna", "Viene"));
    expect(rsvpActions.setResponseAction).toHaveBeenCalledTimes(2);
  });

  it("after a lost answer it reads the data again, once the connection is back", async () => {
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    rsvpActions.setResponseAction.mockRejectedValueOnce(new Error("offline"));
    render(screenOf(PEOPLE));
    await userEvent.click(choice("Anna", "Viene"));
    await screen.findByText("Non so se la presenza di Anna Prova è stata salvata. Controlla.");
    expect(router.refresh).not.toHaveBeenCalled();
    onLine.mockReturnValue(true);
    window.dispatchEvent(new Event("online"));
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    onLine.mockRestore();
  });
});

describe("who the column shows (REV3-13)", () => {
  async function savedOutOfFilter() {
    rsvpActions.setResponseAction.mockResolvedValue(saved("yes"));
    const view = render(screenOf(PEOPLE));
    await onlyPending();
    await userEvent.click(choice("Anna", "Viene"));
    view.rerender(screenOf(PEOPLE, { responses: [answered("g1", "yes")] }));
    return view;
  }

  it("'Modifica' and closing the sheet keep the saved person", async () => {
    await savedOutOfFilter();
    await userEvent.click(within(column("Anna")).getByRole("button", { name: "Modifica" }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Annulla" }),
    );
    expect(column("Anna")).toBeTruthy();
  });

  it("a double click on 'Elimina' deletes one person, and the successor ignores it for a moment", async () => {
    actions.removeEntityAction.mockResolvedValue({ ok: true, data: { version: 2 } });
    const view = await savedOutOfFilter();
    await userEvent.dblClick(within(column("Anna")).getByRole("button", { name: "Elimina" }));
    expect(actions.removeEntityAction).toHaveBeenCalledTimes(1);
    expect(column("Anna")).toBeTruthy();
    view.rerender(screenOf(PEOPLE.slice(1)));
    // the second click of a slow pair lands on who came after
    await userEvent.click(within(column("Bruno")).getByRole("button", { name: "Elimina" }));
    await userEvent.click(choice("Bruno", "Viene"));
    expect(actions.removeEntityAction).toHaveBeenCalledTimes(1);
    expect(rsvpActions.setResponseAction).toHaveBeenCalledTimes(1);
    await moment();
    await userEvent.click(choice("Bruno", "Viene"));
    expect(rsvpActions.setResponseAction).toHaveBeenCalledTimes(2);
  });

  it("a partner's answer that takes the shown person out of the filter does not change the column", async () => {
    const { rerender } = render(screenOf(PEOPLE));
    await onlyPending();
    rerender(screenOf(PEOPLE, { responses: [answered("g1", "no")] }));
    expect(screen.queryByRole("button", { name: /^Anna Prova/ })).toBeNull();
    expect(column("Anna")).toBeTruthy();
  });

  it("leaving Persone lets the saved person go", async () => {
    await savedOutOfFilter();
    await userEvent.click(screen.getByRole("tab", { name: "Tavoli" }));
    await userEvent.click(screen.getByRole("tab", { name: "Persone" }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Cerca per nome" }), "Prova");
    expect(column("Bruno")).toBeTruthy();
  });
});

describe("the column follows the search (REV3-14)", () => {
  const search = () => screen.getByRole("searchbox", { name: "Cerca per nome" });
  /** "Viene" on the card writes the person the card is named after. */
  async function writes(name: string, id: string) {
    rsvpActions.setResponseAction.mockResolvedValue(saved("yes"));
    await userEvent.click(choice(name, "Viene"));
    expect(rsvpActions.setResponseAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ guestId: id }),
    );
  }

  it("one letter: the card is of a person in the results", async () => {
    render(screenOf(PEOPLE));
    await userEvent.type(search(), "B");
    expect(column("Bruno")).toBeTruthy();
    await writes("Bruno", "g2");
  });

  it("a pasted name", async () => {
    render(screenOf(PEOPLE));
    await userEvent.click(search());
    await userEvent.paste("Carla");
    expect(column("Carla")).toBeTruthy();
    await writes("Carla", "g3");
  });

  it("a cleared search keeps who is shown, still listed", async () => {
    render(screenOf(PEOPLE));
    await userEvent.type(search(), "Bru");
    await userEvent.clear(search());
    expect(row("Bruno")).toBeTruthy();
    await writes("Bruno", "g2");
  });

  it("the saved person stays through a search, and a write is still theirs", async () => {
    render(screenOf(PEOPLE));
    await writes("Anna", "g1");
    await userEvent.type(search(), "B");
    expect(column("Anna")).toBeTruthy();
    rsvpActions.setResponseAction.mockClear();
    await userEvent.click(choice("Anna", "Non viene"));
    expect(rsvpActions.setResponseAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ guestId: "g1" }),
    );
  });
});
