import { describe, expect, it } from "vitest";
import type { GiftItem, GiftReceived, GiftReservation } from "@/domain/gifts";
import { guestView } from "./guest-preview";

const item = (id: string, extra: Partial<GiftItem> = {}): GiftItem => ({
  id, kind: "item", name: `Voce ${id}`, url: null, amountCents: null, notes: "nota privata", promised: false,
  promisedBy: null, deletedAt: null, version: 1, createdAt: "2026-12-01T10:00:00Z", ...extra,
}); // prettier-ignore
const got = (itemId: string | null, deletedAt: string | null = null) =>
  ({ id: `r-${itemId}`, itemId, giver: "Zia Finta", deletedAt }) as GiftReceived;
const booked = (itemId: string) =>
  ({ id: `b-${itemId}`, itemId, label: "Anna" }) as GiftReservation;
const states = (view: ReturnType<typeof guestView>) =>
  Object.fromEntries(view!.items.map((i) => [i.id, i.state]));

describe("guestView", () => {
  it("a Regalo is taken when promised, received or reserved; a deleted received gift frees it", () => {
    const items = ["free", "promised", "received", "undone", "booked"].map((id) =>
      item(id, { promised: id === "promised" }),
    );
    const view = guestView(
      items,
      [got("received"), got("undone", "2026-12-02T00:00:00Z"), got(null)],
      [booked("booked")],
    );
    expect(states(view)).toEqual({
      free: "available",
      promised: "taken",
      received: "taken",
      undone: "available",
      booked: "taken",
    });
  });

  it("a Quota stays open and never shows its goal; a price shows", () => {
    const view = guestView(
      [item("q", { kind: "fund", amountCents: 300_000 }), item("p", { amountCents: 5_000 })],
      [got("q")],
      [booked("q")],
    );
    expect(states(view)).toEqual({ q: "open", p: "available" });
    expect(view!.items.map((i) => [i.id, i.price_cents])).toEqual([
      ["p", 5_000],
      ["q", null],
    ]);
  });

  it("order is creation date then id; deleted items are out; nothing private gets through", () => {
    const view = guestView(
      [
        item("c", { createdAt: "2026-12-03T10:00:00Z", promisedBy: "Zia Segreta", promised: true }),
        item("x", { deletedAt: "2026-12-04T00:00:00Z" }),
        item("b"),
        item("a"),
      ],
      [],
      [booked("a")],
    );
    expect(view!.items.map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect(JSON.stringify(view)).not.toMatch(/Segreta|nota privata|Anna/);
  });

  it("two items of the same millisecond keep the database order", () => {
    const view = guestView(
      [
        item("a", { createdAt: "2026-12-01T10:00:00.123456+00:00" }),
        item("b", { createdAt: "2026-12-01T10:00:00.1234+00:00" }),
      ],
      [],
      [],
    );
    expect(view!.items.map((i) => i.id)).toEqual(["b", "a"]);
  });

  it("no live item: no section", () => {
    expect(guestView([], [], [])).toBeNull();
    expect(guestView([item("x", { deletedAt: "2026-12-04T00:00:00Z" })], [], [])).toBeNull();
  });
});
