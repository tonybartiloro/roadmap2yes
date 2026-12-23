// @vitest-environment jsdom
import { Profiler } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/invitati" }));

const sonner = vi.hoisted(() => {
  const toast = Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() });
  return { toast, Toaster: () => null };
});
vi.mock("sonner", () => sonner);

const tableActions = vi.hoisted(() => ({
  addTableAction: vi.fn(),
  updateTableAction: vi.fn(),
  moveTableAction: vi.fn(),
  undoMoveTableAction: vi.fn(),
  placeTablesAction: vi.fn(),
  restoreTableAction: vi.fn(),
}));
vi.mock("./tables-actions", () => tableActions);
const fns = vi.hoisted(
  () =>
    (...names: string[]) =>
      Object.fromEntries(names.map((name) => [name, vi.fn()])),
);
vi.mock("./actions", () =>
  fns(
    "addGuestAction",
    "updateGuestAction",
    "assignGuestAction",
    "addGroupAction",
    "updateGroupAction",
    "createFamilyAction",
    "removeEntityAction",
    "restoreEntityAction",
    "purgeEntityAction",
    "emptyDeletedAction",
    "bulkGuestsAction",
    "undoBulkAction",
  ),
);
vi.mock("./seats-actions", () =>
  fns("setSeatAction", "restoreSeatsAction", "setSeatWitnessesAction", "undoSeatWitnessesAction"),
);
vi.mock("@/features/rsvp/actions", () =>
  fns(
    "createLinksAction",
    "getLinkUrlAction",
    "rotateLinkAction",
    "revokeLinkAction",
    "markSharedAction",
    "unmarkSharedAction",
    "setGroupModeAction",
  ),
);

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
let wide = true;
vi.stubGlobal("matchMedia", (query: string) => ({
  matches: wide && query.includes("min-width: 768px"),
  media: query,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
  dispatchEvent: () => false,
  onchange: null,
}));

// jsdom has no layout: the map is 960 x 600 px (20 px a cell), the rest has no size.
const realRect = Element.prototype.getBoundingClientRect;
Element.prototype.getBoundingClientRect = function (this: Element) {
  if (this.hasAttribute("data-room-map")) {
    return {
      left: 0,
      top: 0,
      right: 960,
      bottom: 600,
      width: 960,
      height: 600,
      x: 0,
      y: 0,
    } as DOMRect;
  }
  return realRect.call(this);
};

import type { GuestView, GuestsSnapshot, TableView } from "./data";
import { GuestsScreen } from "./GuestsScreen";
import { accessibleName, bodyFit, shortMark } from "./MapTable";
import { buildItems, createTouchTracker, RoomView, VistaSwitch } from "./RoomView";
import { waitForToastTimers } from "../../../tests/support/toasts";

waitForToastTimers();

const ok = <T,>(data: T) => ({ ok: true as const, data });
const table = (id: string, name: string, extra: Partial<TableView> = {}): TableView => ({
  id: `00000000-0000-4000-8000-00000000000${id}`,
  name,
  capacity: 8,
  deletedAt: null,
  version: 1,
  shape: "round",
  posX: null,
  posY: null,
  ...extra,
});
let n = 0;
const person = (tableId: string | null, seat: number | null, first = "Mario"): GuestView => {
  n += 1;
  return {
    id: `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    firstName: first,
    lastName: "Rossi",
    category: "adult",
    side: null,
    phone: null,
    email: null,
    notes: null,
    groupId: null,
    tableId,
    deletedAt: null,
    version: 1,
    seat,
  };
};

const ALFA = () => table("1", "Alfa", { posX: 0, posY: 0 });
const BETA = () => table("2", "Beta", { posX: 10, posY: 0 });

function renderRoom(
  props: Partial<Parameters<typeof RoomView>[0]> = {},
  onRender: () => void = () => {},
) {
  const view = (
    <Profiler id="room" onRender={onRender}>
      <RoomView
        tables={[ALFA(), BETA()]}
        guests={[person(ALFA().id, 1), person(ALFA().id, 2, "Anna")]}
        canWrite
        ready
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        moveRequest={null}
        onMoveHandled={vi.fn()}
        {...props}
      />
    </Profiler>
  );
  return render(view);
}
const alfa = () => screen.getByRole("button", { name: /^Tavolo Alfa/ });

beforeEach(() => {
  vi.clearAllMocks();
  n = 0;
  wide = true;
  window.localStorage.clear();
  window.history.replaceState(null, "", "/invitati");
  tableActions.moveTableAction.mockResolvedValue(
    ok({ previous: { x: 0, y: 0 }, position: { x: 1, y: 0 } }),
  );
});
afterEach(() => cleanup());

describe("what the map shows", () => {
  it("names the table whole, with the count, the excess and who it touches (AC2)", () => {
    const [item] = buildItems(
      [
        table("1", "Alfa", { posX: 0, posY: 0, capacity: 1 }),
        table("2", "Beta", { posX: 2, posY: 2 }),
      ],
      [person(ALFA().id, 1), person(ALFA().id, 2, "Anna")],
    );
    expect(accessibleName(item!)).toBe(
      "Tavolo Alfa, 2/1 posti, 1 senza posto, Oltre la capienza, tocca il Tavolo Beta",
    );
  });

  it("is one tab stop, and the arrows move the focus in room order (AC6)", async () => {
    renderRoom();
    const buttons = screen.getAllByRole("button", { name: /^Tavolo / });
    expect(buttons.map((b) => b.getAttribute("tabindex"))).toEqual(["0", "-1"]);
    act(() => alfa().focus());
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(buttons[1]);
    await userEvent.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(buttons[0]);
  });

  it("DESV-13: a count too long for the ring is not drawn, never clipped", () => {
    const fp = { w: 6, h: 6 };
    expect(bodyFit(fp, 6, false, "7/8".length).count).toBe(true);
    expect(bodyFit(fp, 6, false, "10/10".length).count).toBe(false);
    expect(bodyFit(fp, 10, false, "10/10".length).count).toBe(true);
  });

  it("the name contains the visible text, in order (2.5.3, DESV-2)", () => {
    renderRoom();
    const name = alfa().getAttribute("aria-label")!;
    // the lines carry the space between them, so the text axe reads is the start of the name (QA-F5)
    // (100 px of table: the 11-character long form does not fit its ring, so the short one is drawn)
    expect(alfa().textContent).toBe("Tavolo Alfa 2/8");
    expect(name.startsWith(alfa().textContent!)).toBe(true);
    expect(name.startsWith("Tavolo Alfa 2/8")).toBe(true);
    // what axe compares: the drawn lines, one space between them, against the start of the name
    const lines = [...alfa().querySelectorAll("span.truncate")].map((l) => l.textContent?.trim());
    expect(name.startsWith(lines.join(" "))).toBe(true);
  });

  it("over capacity and touching have their own marks, outside the button (DESV-6)", () => {
    const { container } = renderRoom({
      tables: [
        table("1", "Alfa", { posX: 0, posY: 0, capacity: 1 }),
        table("2", "Beta", { posX: 2, posY: 2 }),
      ],
    });
    expect(container.querySelector("[data-badge=over]")?.textContent).toBe("!");
    expect(container.querySelectorAll("[data-badge=touch]")).toHaveLength(2);
    expect(alfa().textContent).not.toContain("!");
    expect(screen.getByText(/Tocca un altro tavolo \(contorno tratteggiato\)/)).toBeTruthy();
  });

  it("has a single live region", () => {
    const { container } = renderRoom();
    expect(container.querySelectorAll("[aria-live]")).toHaveLength(1);
  });

  it("keeps the unplaced tables out of the map and lists them (AC4)", () => {
    renderRoom({ tables: [ALFA(), table("2", "Beta"), table("3", "Gamma")] });
    expect(screen.getAllByRole("button", { name: /^Tavolo / })).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Da posizionare (2)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Posiziona tutti" })).toBeTruthy();
  });

  it("warns about tables that touch, with one Sposta for each (AC11)", () => {
    renderRoom({ tables: [ALFA(), table("2", "Beta", { posX: 2, posY: 2 })] });
    expect(screen.getByRole("alert").textContent).toContain(
      "Il Tavolo Alfa tocca il Tavolo Beta: spostane uno.",
    );
    expect(screen.getByRole("button", { name: "Sposta il Tavolo Alfa" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sposta il Tavolo Beta" })).toBeTruthy();
  });
});

describe("keyboard move (AC6)", () => {
  it("Space takes, an arrow moves one cell, Space drops: one save", async () => {
    renderRoom();
    act(() => alfa().focus());
    await userEvent.keyboard(" ");
    expect(screen.getByTestId("room-live").textContent).toBe(
      "Tavolo Alfa preso: colonna 1, riga 1",
    );
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByTestId("room-live").textContent).toBe("Tavolo Alfa: colonna 2, riga 1");
    expect(tableActions.moveTableAction).not.toHaveBeenCalled();
    await userEvent.keyboard(" ");
    expect(tableActions.moveTableAction).toHaveBeenCalledTimes(1);
    expect(tableActions.moveTableAction).toHaveBeenCalledWith({ tableId: ALFA().id, x: 1, y: 0 });
    const [message, options] = sonner.toast.mock.calls.at(-1)!;
    expect(message).toBe("Tavolo Alfa spostato");
    expect(options.duration).toBeGreaterThanOrEqual(8000);
    expect(options.action.label).toBe("Annulla");
  });

  it("Shift moves five cells and the table stops at the edge", async () => {
    renderRoom();
    act(() => alfa().focus());
    await userEvent.keyboard(" {Shift>}{ArrowLeft}{/Shift}{ArrowUp}");
    // the same text twice gets a trailing no-break space so a screen reader says it again
    expect(screen.getByTestId("room-live").textContent?.trim()).toBe(
      "Tavolo Alfa: colonna 1, riga 1",
    );
    await userEvent.keyboard("{Shift>}{ArrowDown}{/Shift}");
    expect(screen.getByTestId("room-live").textContent).toBe("Tavolo Alfa: colonna 1, riga 6");
  });

  it("refuses a spot taken by another table and keeps the table in hand", async () => {
    renderRoom({ tables: [ALFA(), table("2", "Beta", { posX: 1, posY: 0 })] });
    act(() => alfa().focus());
    await userEvent.keyboard(" {ArrowRight} ");
    expect(tableActions.moveTableAction).not.toHaveBeenCalled();
    expect(screen.getByTestId("room-live").textContent).toContain("Qui c'è già un altro tavolo");
    expect(screen.getByText("Qui c'è già un altro tavolo.", { selector: "span" })).toBeTruthy();
  });

  it("Escape puts it back without saving", async () => {
    renderRoom();
    act(() => alfa().focus());
    await userEvent.keyboard(" {ArrowDown}{Escape}");
    expect(tableActions.moveTableAction).not.toHaveBeenCalled();
    expect(screen.getByTestId("room-live").textContent).toBe("Spostamento annullato");
  });

  it("leaving the taken table ends the move: the room is not frozen (REV-33)", async () => {
    renderRoom();
    act(() => alfa().focus());
    await userEvent.keyboard(" {ArrowDown}");
    const beta = screen.getByRole("button", { name: /^Tavolo Beta/ });
    act(() => beta.focus());
    expect(screen.getByTestId("room-live").textContent).toBe("Spostamento annullato");
    expect(tableActions.moveTableAction).not.toHaveBeenCalled();
    await userEvent.keyboard(" ");
    expect(screen.getByTestId("room-live").textContent).toContain("Tavolo Beta preso");
  });

  it("Escape anywhere ends a keyboard move (REV-33)", async () => {
    renderRoom();
    act(() => alfa().focus());
    await userEvent.keyboard(" {ArrowDown}");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.getByTestId("room-live").textContent).toBe("Spostamento annullato");
  });

  it("Annulla puts it back where it was, and says why when that spot is taken (P10)", async () => {
    renderRoom();
    act(() => alfa().focus());
    await userEvent.keyboard(" {ArrowRight} ");
    const options = sonner.toast.mock.calls.at(-1)![1];
    tableActions.undoMoveTableAction.mockResolvedValue({
      ok: false,
      code: "spot_taken",
      message: "Non posso rimetterlo lì: c'è già un altro tavolo.",
    });
    await act(async () => options.action.onClick());
    expect(tableActions.undoMoveTableAction).toHaveBeenCalledWith({
      tableId: ALFA().id,
      position: { x: 0, y: 0 },
    });
    expect(sonner.toast.error).toHaveBeenCalledWith(
      "Non posso rimetterlo lì: c'è già un altro tavolo.",
    );
  });

  it("a failed save puts the table back and says so", async () => {
    tableActions.moveTableAction.mockResolvedValue({
      ok: false,
      code: "invalid",
      message: "Non sono riuscito a spostare il tavolo.",
    });
    renderRoom();
    act(() => alfa().focus());
    await userEvent.keyboard(" {ArrowRight} ");
    expect(sonner.toast.error).toHaveBeenCalledWith("Non sono riuscito a spostare il tavolo.");
  });
});

describe("the Sposta bar (AC8)", () => {
  it("opens on the requested table, steps, and saves once with Fatto", async () => {
    const handled = vi.fn();
    renderRoom({ moveRequest: { id: ALFA().id, n: 1 }, onMoveHandled: handled });
    expect(handled).toHaveBeenCalled();
    const bar = screen.getByTestId("move-bar");
    expect(bar.textContent).toContain("Sposta Tavolo Alfa");
    await userEvent.click(screen.getByRole("button", { name: "Destra" }));
    await userEvent.click(screen.getByRole("button", { name: "Giù" }));
    expect(tableActions.moveTableAction).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Fatto" }));
    expect(tableActions.moveTableAction).toHaveBeenCalledTimes(1);
    expect(tableActions.moveTableAction).toHaveBeenCalledWith({ tableId: ALFA().id, x: 1, y: 1 });
    expect(screen.queryByTestId("move-bar")).toBeNull();
    expect(document.activeElement).toBe(alfa());
  });

  it("Escape ends the series with nothing saved", async () => {
    renderRoom({ moveRequest: { id: ALFA().id, n: 1 } });
    await userEvent.click(screen.getByRole("button", { name: "Destra" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByTestId("move-bar")).toBeNull();
    expect(tableActions.moveTableAction).not.toHaveBeenCalled();
  });

  it("Fatto on a taken spot keeps the bar and says why", async () => {
    renderRoom({
      tables: [ALFA(), table("2", "Beta", { posX: 1, posY: 0 })],
      moveRequest: { id: ALFA().id, n: 1 },
    });
    await userEvent.click(screen.getByRole("button", { name: "Destra" }));
    await userEvent.click(screen.getByRole("button", { name: "Fatto" }));
    expect(screen.getByTestId("move-bar").textContent).toContain("Qui c'è già un altro tavolo");
    expect(tableActions.moveTableAction).not.toHaveBeenCalled();
  });
});

describe("drag (AC5)", () => {
  const down = (el: Element, x = 100, y = 100) =>
    fireEvent.pointerDown(el, {
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      clientX: x,
      clientY: y,
    });
  const move = (el: Element, x: number, y: number) =>
    fireEvent.pointerMove(el, { pointerId: 1, pointerType: "mouse", clientX: x, clientY: y });
  const up = (el: Element, x: number, y: number) =>
    fireEvent.pointerUp(el, { pointerId: 1, pointerType: "mouse", clientX: x, clientY: y });

  it("snaps to the grid and saves on release", () => {
    renderRoom();
    down(alfa());
    move(alfa(), 145, 100);
    expect(alfa().parentElement!.style.transform).toContain("%");
    up(alfa(), 145, 100);
    expect(tableActions.moveTableAction).toHaveBeenCalledWith({ tableId: ALFA().id, x: 2, y: 0 });
    expect(alfa().parentElement!.style.transform).toBe("");
  });

  it("under 4 px it is a click, not a drag", () => {
    const onOpen = vi.fn();
    renderRoom({ onOpen });
    down(alfa());
    move(alfa(), 102, 101);
    up(alfa(), 102, 101);
    fireEvent.click(alfa());
    expect(tableActions.moveTableAction).not.toHaveBeenCalled();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("does not open the panel after a drag", () => {
    const onOpen = vi.fn();
    renderRoom({ onOpen });
    down(alfa());
    move(alfa(), 145, 100);
    up(alfa(), 145, 100);
    fireEvent.click(alfa());
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("a drop outside the map cancels", () => {
    renderRoom();
    down(alfa());
    move(alfa(), 145, 100);
    up(alfa(), 2000, 100);
    expect(tableActions.moveTableAction).not.toHaveBeenCalled();
    expect(alfa().parentElement!.style.transform).toBe("");
  });

  it("Escape and pointercancel cancel", () => {
    renderRoom();
    down(alfa());
    move(alfa(), 145, 100);
    fireEvent.keyDown(window, { key: "Escape" });
    up(alfa(), 145, 100);
    expect(tableActions.moveTableAction).not.toHaveBeenCalled();
    down(alfa());
    move(alfa(), 145, 100);
    fireEvent.pointerCancel(alfa(), { pointerId: 1 });
    expect(alfa().parentElement!.style.transform).toBe("");
    expect(tableActions.moveTableAction).not.toHaveBeenCalled();
  });

  it("a drop on another table goes back with the message", () => {
    renderRoom({ tables: [ALFA(), table("2", "Beta", { posX: 2, posY: 0 })] });
    down(alfa());
    move(alfa(), 145, 100);
    expect(screen.getByText("Occupato")).toBeTruthy();
    up(alfa(), 145, 100);
    expect(tableActions.moveTableAction).not.toHaveBeenCalled();
    expect(sonner.toast).toHaveBeenCalledWith("Qui c'è già un altro tavolo.");
  });

  it("is off below 768 px and for read-only users", () => {
    wide = false;
    renderRoom();
    down(alfa());
    move(alfa(), 145, 100);
    up(alfa(), 145, 100);
    expect(tableActions.moveTableAction).not.toHaveBeenCalled();
    expect(screen.getByText("Per spostare un tavolo aprilo e scegli Sposta.")).toBeTruthy();
  });

  it("pointermove does not render, and only the dragged node changes (QA-9, BR8)", () => {
    let commits = 0;
    const { container } = renderRoom({}, () => (commits += 1));
    const map = container.querySelector("[data-room-map]")!;
    down(alfa());
    move(alfa(), 100, 120); // 4 px threshold passed: one render for "dragging"
    // the table's box (button, marks, badges) moves as one
    const dragged = alfa().parentElement!;
    const before = commits;
    const observer = new MutationObserver(() => {});
    observer.observe(map, {
      subtree: true,
      attributes: true,
      childList: true,
      characterData: true,
    });
    for (let y = 140; y <= 300; y += 20) move(alfa(), 100, y);
    const records = observer.takeRecords();
    observer.disconnect();
    expect(commits).toBe(before);
    expect(records.length).toBeGreaterThan(0);
    for (const r of records) {
      expect(r.target).toBe(dragged);
      expect(r.attributeName).toBe("style");
    }
  });
});

describe("empty and read-only states", () => {
  it("starts with the wedding-party table to place (AC1), never placed by itself", async () => {
    tableActions.placeTablesAction.mockResolvedValue(
      ok({ placed: [{ id: "x", position: { x: 0, y: 0 } }], unplaced: [] }),
    );
    const sposi = table("1", "Tavolo degli sposi", { spouses: true });
    renderRoom({ tables: [sposi], guests: [] });
    expect(screen.getByText("Metti il Tavolo degli sposi per cominciare")).toBeTruthy();
    expect(tableActions.placeTablesAction).not.toHaveBeenCalled();
    await userEvent.click(screen.getAllByRole("button", { name: "Posiziona" })[0]!);
    expect(tableActions.placeTablesAction).toHaveBeenCalledWith({ ids: [sposi.id] });
  });

  it("read-only: no write control, no Space, and the phrases", async () => {
    renderRoom({
      canWrite: false,
      tables: [ALFA(), table("2", "Beta"), table("3", "Gamma", { spouses: true })],
    });
    expect(screen.queryByRole("button", { name: /Posiziona/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Crea tavolo" })).toBeNull();
    expect(screen.getByText("Puoi guardare, non modificare.")).toBeTruthy();
    act(() => alfa().focus());
    await userEvent.keyboard(" {ArrowRight}");
    expect(screen.getByTestId("room-live").textContent).toBe("");
  });

  it("read-only with nothing placed", () => {
    renderRoom({ canWrite: false, tables: [table("1", "Alfa")] });
    expect(screen.getByText("Nessun tavolo è ancora posizionato.")).toBeTruthy();
  });

  it("is not ready below the schema level that has the room", () => {
    renderRoom({ ready: false });
    expect(screen.getByText("Sala non ancora pronta")).toBeTruthy();
    expect(screen.queryByTestId("room-map")).toBeNull();
  });

  it("reports how many tables fit when placing all", async () => {
    tableActions.placeTablesAction.mockResolvedValue(
      ok({
        placed: [
          { id: "a", position: { x: 0, y: 0 } },
          { id: "b", position: { x: 5, y: 0 } },
        ],
        unplaced: ["c"],
      }),
    );
    renderRoom({ tables: [ALFA(), table("2", "Beta"), table("3", "Gamma"), table("4", "Delta")] });
    await userEvent.click(screen.getByRole("button", { name: "Posiziona tutti" }));
    expect(sonner.toast).toHaveBeenCalledWith("2 tavoli posizionati, 1 non entra nella sala.");
  });
});

describe("show names (AC3, DES-28)", () => {
  const big = () => table("1", "Alfa", { posX: 0, posY: 0, capacity: 10 });
  it("is offered only where a table can show names, and is remembered", async () => {
    renderRoom({ tables: [big()], guests: [person(big().id, 1)] });
    const toggle = screen.getByRole("switch", { name: "Mostra nomi" });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    await userEvent.click(toggle);
    expect(window.localStorage.getItem("sala-mostra-nomi")).toBe("1");
    expect(screen.getByText("Mario R.")).toBeTruthy();
  });

  it("DESV-14: names that would collide are not drawn, the seats stay marks", async () => {
    const t = big();
    renderRoom({
      tables: [t],
      guests: [person(t.id, 1), person(t.id, 2)],
    });
    await userEvent.click(screen.getByRole("switch", { name: "Mostra nomi" }));
    // seats 1 and 2 are 36 degrees apart on a 120 px table: only one chip fits
    expect(screen.getAllByText("Mario R.")).toHaveLength(1);
  });

  it("is absent on a phone and when no table is big enough", () => {
    wide = false;
    renderRoom({ tables: [big()] });
    expect(screen.queryByRole("switch", { name: "Mostra nomi" })).toBeNull();
    cleanup();
    wide = true;
    renderRoom({ tables: [table("1", "Alfa", { posX: 0, posY: 0, capacity: 4 })] });
    expect(screen.queryByRole("switch", { name: "Mostra nomi" })).toBeNull();
  });
});

describe("print (AC13, DES-32)", () => {
  it("lists every table, the unplaced ones too", () => {
    renderRoom({ tables: [ALFA(), table("2", "Beta")] });
    const print = screen.getByTestId("room-print");
    expect(print.textContent).toContain("Tavolo Alfa · 2 / 8 posti");
    expect(print.textContent).toContain("1 · Mario Rossi");
    expect(print.textContent).toContain("Tavolo Beta · 0 / 8 posti · non posizionato");
  });
});

describe("the page and its URL (AC1)", () => {
  const snapshot = (extra: Partial<GuestsSnapshot> = {}): GuestsSnapshot => ({
    guests: [],
    groups: [],
    tables: [ALFA(), BETA()],
    schemaLevel: "m2",
    ...extra,
  });
  const screenWith = (s: GuestsSnapshot) =>
    render(<GuestsScreen snapshot={s} partners={{ a: "Tito", b: "Jolanda" }} canWrite />);

  it("?vista=sala opens Tavoli with the room", () => {
    window.history.replaceState(null, "", "/invitati?vista=sala");
    screenWith(snapshot());
    expect(screen.getByTestId("room-map")).toBeTruthy();
    expect((screen.getByRole("radio", { name: "Sala" }) as HTMLInputElement).checked).toBe(true);
  });

  it("another value shows the list", () => {
    window.history.replaceState(null, "", "/invitati?vista=boh");
    screenWith(snapshot());
    expect(screen.queryByTestId("room-map")).toBeNull();
    expect(screen.getByRole("heading", { name: "Ancora nessun invitato" })).toBeTruthy();
  });

  it("choosing Sala pushes the URL, and Elenco takes it away", async () => {
    screenWith(snapshot());
    await userEvent.click(screen.getByRole("tab", { name: "Tavoli" }));
    await userEvent.click(screen.getByRole("radio", { name: "Sala" }));
    expect(window.location.search).toBe("?vista=sala");
    expect(screen.getByTestId("room-map")).toBeTruthy();
    await userEvent.click(screen.getByRole("radio", { name: "Elenco" }));
    expect(window.location.search).toBe("");
  });

  it("an older schema says the room is not ready", () => {
    window.history.replaceState(null, "", "/invitati?vista=sala");
    screenWith(snapshot({ schemaLevel: "m1" }));
    expect(screen.getByText("Sala non ancora pronta")).toBeTruthy();
  });

  it("a list with only the spouses is an empty list (BR13)", () => {
    const spouse = { ...person(null, null, "Partner 1"), spouse: "A" as const };
    screenWith(snapshot({ guests: [spouse] }));
    expect(screen.getByRole("heading", { name: "Ancora nessun invitato" })).toBeTruthy();
  });
});

describe("D26: 'ora tocca' after a save (REV-39)", () => {
  const pair = (a: string, b: string) => ({
    a: { id: a, label: `Tavolo ${a}` },
    b: { id: b, label: `Tavolo ${b}` },
  });
  const setup = () => {
    let now = 0;
    const tracker = createTouchTracker(() => now);
    tracker.snapshot([]);
    return { tracker, advance: (ms: number) => (now += ms) };
  };

  it("data before the callback: the snapshot of the save answers", () => {
    const { tracker, advance } = setup();
    advance(10_000);
    expect(tracker.snapshot([pair("1", "2")])).toBeNull(); // nobody saved yet
    advance(100);
    expect(tracker.saved("1")).toEqual({
      mine: { id: "1", label: "Tavolo 1" },
      other: { id: "2", label: "Tavolo 2" },
    });
  });

  it("callback before the data: the next snapshot answers", () => {
    const { tracker, advance } = setup();
    advance(10_000);
    expect(tracker.saved("2")).toBeNull();
    advance(200);
    expect(tracker.snapshot([pair("1", "2")])?.mine.id).toBe("2");
  });

  it("a pair a partner made earlier does not toast on a plain save", () => {
    const { tracker, advance } = setup();
    advance(10_000);
    tracker.snapshot([pair("1", "2")]);
    advance(20_000); // the user edits the name and saves much later
    expect(tracker.saved("1")).toBeNull();
    advance(100);
    expect(tracker.snapshot([pair("1", "2")])).toBeNull(); // same pair: not new
  });

  it("counts only the pairs of the saved table", () => {
    const { tracker, advance } = setup();
    advance(10_000);
    tracker.saved("1");
    expect(tracker.snapshot([pair("3", "4")])).toBeNull();
  });

  it("gives up when the data never comes", () => {
    const { tracker, advance } = setup();
    advance(10_000);
    tracker.saved("1");
    advance(6_000);
    expect(tracker.snapshot([pair("1", "2")])).toBeNull();
  });
});

describe("shortMark: what a small table shows instead of its name (FEAT-2026-027)", () => {
  it.each([
    ["Tavolo 3", "3"],
    ["Tavolo 12", "12"],
    ["Tavolo degli amici del mare", "am"],
    ["Tavolo Zii di Verona", "Zi"],
    ["Imperiale", "Im"],
    ["Tavolo dell'amicizia", "am"],
    ["Tavolo dell’ufficio", "uf"],
  ])("%s → %s", (label, mark) => {
    expect(shortMark(label)).toBe(mark);
    expect(label).toContain(mark); // seen text is part of the accessible name
  });
});

describe("VistaSwitch: the tick the browser dropped before React arrived (FEAT-2026-027)", () => {
  it("is put back while hydrating", async () => {
    const view = <VistaSwitch vista="sala" onChange={() => {}} />;
    const host = document.createElement("div");
    host.innerHTML = renderToString(view);
    document.body.append(host);
    const sala = host.querySelector<HTMLInputElement>("input[value=sala]")!;
    expect(sala.checked).toBe(true);
    sala.checked = false; // what was seen on a page that arrives in pieces
    const root = await act(async () => hydrateRoot(host, view));
    expect(sala.checked).toBe(true);
    await act(async () => root.unmount());
    host.remove();
  });
});
