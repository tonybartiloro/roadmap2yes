// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ROOM, footprint, type Rect } from "@/domain/guests";
import { insideFit, outsidePlace, placeLabels } from "./map-labels";
import { MapTable, namesInside, type RoomItem } from "./MapTable";
import { seatPoints } from "./SeatMarks";

afterEach(cleanup);

function item(
  id: string,
  label: string,
  x: number,
  y: number,
  extra: Partial<RoomItem> = {},
): RoomItem {
  const seats = extra.seats ?? 8;
  const fp = footprint("round", seats);
  return {
    table: { id, name: label, capacity: seats, shape: "round", deletedAt: null, version: 1 },
    label,
    fp,
    rect: { ...fp, x, y },
    seats,
    seated: 0,
    capacity: seats,
    over: 0,
    noSeat: 0,
    spouses: false,
    people: [],
    takenSeats: new Set(),
    shortNames: new Map(),
    touching: [],
    ...extra,
  };
}

const placed = (items: RoomItem[]) => items.map((i) => ({ item: i, at: i.rect! }));
const meet = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** No name over a table or another name, all inside the room. */
function expectClear(items: RoomItem[], cellPx: number) {
  const labels = placeLabels(placed(items), cellPx);
  const boxes = [...labels.values()].flatMap((l) => (l.kind === "outside" ? [l.box] : []));
  boxes.forEach((box, i) => {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.w).toBeLessThanOrEqual(ROOM.cols);
    expect(box.y + box.h).toBeLessThanOrEqual(ROOM.rows);
    for (const other of [...items.map((t) => t.rect!), ...boxes.slice(i + 1)])
      expect(meet(box, other)).toBe(false);
  });
  return labels;
}

describe("placeLabels (REV2-1)", () => {
  it("never writes two long names of adjacent tables one over the other", () => {
    const items = [
      item("a", "Tavolo degli amici", 0, 0),
      item("b", "Tavolo dei colleghi", 5, 0),
    ];
    const labels = expectClear(items, 15);
    expect([...labels.values()].map((l) => l.kind)).toEqual(["outside", "outside"]);
  });

  it("gives the sign to the tables of a packed room that have no free place", () => {
    const items = Array.from({ length: 54 }, (_, i) =>
      item(String(i), `Tavolo dei parenti di campagna ${i}`, (i % 9) * 5, Math.floor(i / 9) * 5),
    );
    const kinds = [...expectClear(items, 15).values()].map((l) => l.kind);
    expect(kinds).toContain("sign");
  });

  it("keeps a short name inside only with air from the chairs", () => {
    expect(insideFit(item("a", "Tavolo 5", 0, 0), 13.1).name).toBe(false);
    expect(insideFit(item("a", "Tavolo 5", 0, 0), 16.5).name).toBe(true);
  });

  it("outsidePlace says when no side is free", () => {
    const at = { x: 0, y: 0, w: 5, h: 5 };
    expect(outsidePlace(at, { w: 4, h: 1 }, [])).toEqual({ x: 0.5, y: 5, w: 4, h: 1 });
    const all = { x: 0, y: 0, w: ROOM.cols, h: ROOM.rows };
    expect(outsidePlace(at, { w: 4, h: 1 }, [all])).toBeNull();
  });
});

describe("the map below 1024 px and the chairs", () => {
  it("namesInside: names only when every table has room for its own", () => {
    const big = item("a", "Tavolo 1", 0, 0, { seats: 20 });
    expect(namesInside([big], 20)).toBe(true);
    expect(namesInside([big, item("b", "Tavolo 2", 20, 0, { seats: 2 })], 20)).toBe(false);
  });

  it("seatPoints with a pair: side by side on the top side", () => {
    const [a, b] = seatPoints("rect", 2, footprint("rect", 2), 0.55, true);
    expect(a!.top).toBe(b!.top);
    expect(a!.left).toBeLessThan(b!.left);
  });

  it("REV2-4: a two-digit sign shows on a small table at 320 px", () => {
    const table = item("a", "Tavolo 10", 0, 0, { seats: 4 });
    const noop = vi.fn();
    const { container } = render(
      <MapTable
        item={table}
        at={table.rect!}
        cellPx={6}
        showNames={false}
        moving={null}
        blocked={false}
        tabIndex={0}
        canDrag={false}
        others={[]}
        onOpen={noop}
        onKeyDown={noop}
        onKeyUp={noop}
        onFocus={noop}
        onBlur={noop}
        onDrop={noop}
        onRefuse={noop}
      />,
    );
    expect(container.querySelector("[data-table-mark]")?.textContent).toBe("10");
  });
});
