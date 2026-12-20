import { describe, expect, it } from "vitest";
import { todayInRome } from "@/lib/dates/plain-date";
import { NBSP } from "@/lib/money";
import {
  currentItemOf,
  displayState,
  eligibleItems,
  liveReservations,
  reservationsFor,
  sortByDisplayState,
  type GiftReservation,
  receivedFor,
  fundProgress,
  fundText,
  giftsSummary,
  isHttpUrl,
  itemState,
  notInFuture,
  parseItemAmount,
  parseReceivedAmount,
  receivedView,
  thankedValid,
  toThankOnly,
  type GiftItem,
  type GiftReceived,
} from "./index";

let seq = 0;
function item(o: Partial<GiftItem> = {}): GiftItem {
  seq += 1;
  return {
    id: `i${seq}`, kind: "item", name: `Voce ${seq}`, url: null, amountCents: null, notes: null,
    promised: false, promisedBy: null, deletedAt: null, version: 1, createdAt: "2026-01-01T00:00:00Z",
    ...o,
  };
}
function rec(o: Partial<GiftReceived> = {}): GiftReceived {
  seq += 1;
  return {
    id: `r${seq}`, itemId: null, giver: "Anna", what: "Busta", amountCents: null,
    receivedOn: "2026-06-01", thankedOn: null, notes: null, deletedAt: null,
    version: 1, createdAt: "2026-06-01T10:00:00Z", ...o,
  };
}
const DEL = "2026-07-01T00:00:00Z";

describe("itemState (AC4, BR4)", () => {
  it("AC4: received > promised > to give, promise kept", () => {
    const i = item({ promised: true, promisedBy: "Anna" });
    expect(itemState(i, [])).toBe("promised");
    expect(itemState(item(), [])).toBe("to_give");
    const r = rec({ itemId: i.id, what: null });
    expect(itemState(i, [r])).toBe("received");
    expect(itemState(i, [{ ...r, deletedAt: DEL }])).toBe("promised");
  });
});

function resv(o: Partial<GiftReservation> = {}): GiftReservation {
  seq += 1;
  return {
    id: `s${seq}`, itemId: "x", kind: "item", groupId: "g1", guestId: null,
    createdAt: "2026-06-01T10:00:00Z", label: "Famiglia Prova", active: true, ...o,
  };
}

describe("displayState and order (AC8)", () => {
  it("AC8: received > reserved > promised > to give; received keeps priority over a reservation (BR3)", () => {
    const i = item();
    const s = resv({ itemId: i.id });
    expect(displayState(i, [], [])).toBe("to_give");
    expect(displayState(i, [], [s])).toBe("reserved");
    expect(displayState(item({ promised: true, promisedBy: "A" }), [], [])).toBe("promised");
    expect(displayState(i, [rec({ itemId: i.id, what: null })], [s])).toBe("received");
    expect(displayState(i, [rec({ itemId: i.id, what: null, deletedAt: DEL })], [s])).toBe("reserved");
  });

  it("AC8: a choice of another item or on a Quota never makes a row reserved; itemState is unchanged", () => {
    const i = item();
    const f = item({ kind: "fund", amountCents: 1000 });
    expect(displayState(i, [], [resv({ itemId: "other" })])).toBe("to_give");
    expect(displayState(f, [], [resv({ itemId: f.id, kind: "fund" })])).toBe("to_give");
    expect(itemState(i, [])).toBe("to_give");
  });

  it("AC8: sorts Ricevuto, Prenotato, Promesso, Da regalare, ties keep the incoming order", () => {
    const [a, b, c, d, e] = [
      item(), item({ promised: true, promisedBy: "A" }), item(), item(), item(),
    ];
    const sorted = sortByDisplayState(
      [a, b, c, d, e],
      [rec({ itemId: d.id, what: null })],
      [resv({ itemId: c.id }), resv({ itemId: e.id })],
    );
    expect(sorted.map((x) => x.id)).toEqual([d.id, c.id, e.id, b.id, a.id]);
  });

  it("AC11: choices of deleted items are not counted; reservationsFor picks one item", () => {
    const live = item();
    const gone = item({ deletedAt: DEL });
    const rs = [resv({ itemId: live.id }), resv({ itemId: gone.id }), resv({ itemId: live.id })];
    expect(liveReservations([live, gone], rs)).toHaveLength(2);
    expect(reservationsFor(gone, rs)).toHaveLength(1);
  });
});

describe("fundProgress (AC5, P8)", () => {
  const fund = (goal: number | null) => item({ kind: "fund", amountCents: goal });
  const gifts = (f: GiftItem, ...c: number[]) => c.map((a) => rec({ itemId: f.id, what: null, amountCents: a }));

  it("AC5: under the goal", () => {
    const f = fund(300_000);
    const p = fundProgress(f, gifts(f, 120_000));
    expect(p).toEqual({ raisedCents: 120_000, goalCents: 300_000, percent: 40, reached: false });
    expect(fundText(p)).toBe(`€${NBSP}1.200 raccolti di €${NBSP}3.000`);
  });
  it("AC5: at and over the goal", () => {
    const f = fund(300_000);
    expect(fundProgress(f, gifts(f, 300_000)).reached).toBe(true);
    const over = fundProgress(f, gifts(f, 340_000));
    expect(over.reached).toBe(true);
    expect(fundText(over)).toBe(`Obiettivo raggiunto · €${NBSP}3.400 di €${NBSP}3.000`);
  });
  it("AC5: without goal and with zero raised", () => {
    const f = fund(null);
    const p = fundProgress(f, gifts(f, 120_000));
    expect(p).toMatchObject({ goalCents: null, percent: null, reached: false });
    expect(fundText(p)).toBe(`€${NBSP}1.200 raccolti`);
    expect(fundText(fundProgress(f, []))).toBe("Nessun contributo ancora");
    expect(fundText(fundProgress(fund(300_000), []))).toBe("Nessun contributo ancora");
  });
  it("P8/AC5: goal 0 behaves as no goal", () => {
    const f = fund(0);
    const p = fundProgress(f, gifts(f, 5_000));
    expect(p).toMatchObject({ goalCents: null, percent: null, reached: false });
    expect(fundText(p)).toBe(`€${NBSP}50 raccolti`);
  });
  it("AC5: percent rounds down, 99.6% is 99%", () => {
    const f = fund(100_000);
    expect(fundProgress(f, gifts(f, 99_600)).percent).toBe(99);
    expect(fundProgress(f, gifts(f, 99_600)).reached).toBe(false);
  });
  it("AC5/BR1: exact sums, deleted and unlinked ignored, percent exact at 1e14", () => {
    const f = fund(100_000_000_000);
    const rs = [...gifts(f, 10, 20), rec({ itemId: f.id, what: null, amountCents: 99, deletedAt: DEL }),
      rec({ amountCents: 77 })];
    expect(fundProgress(f, rs).raisedCents).toBe(30);
    const big = Array.from({ length: 1000 }, () => rec({ itemId: f.id, what: null, amountCents: 1e11 }));
    const p = fundProgress(f, big);
    expect(p.raisedCents).toBe(1e14);
    expect(p.percent).toBe(100_000);
  });
});

describe("giftsSummary (AC9, BR1)", () => {
  it("AC9: counts live rows, price 0 is a value, off list by deleted item", () => {
    const a = item({ amountCents: 9_550 });
    const fundItem = item({ kind: "fund", amountCents: 0 });
    const noPrice = item();
    const gone = item({ amountCents: 1_000, deletedAt: DEL });
    const rs = [
      rec({ itemId: a.id, what: null, amountCents: 9_000, thankedOn: "2026-06-02" }),
      rec({ amountCents: 500 }),
      rec({ itemId: gone.id, what: null }),
      rec({ amountCents: 123, deletedAt: DEL }),
    ];
    expect(giftsSummary([a, fundItem, noPrice, gone], rs)).toEqual({
      itemCount: 3, listTotalCents: 9_550, withoutPrice: 1, receivedCount: 3,
      offListCount: 2, moneyCents: 9_500, toThank: 2,
    });
  });
  it("AC9: empty", () => {
    expect(giftsSummary([], [])).toEqual({
      itemCount: 0, listTotalCents: 0, withoutPrice: 0, receivedCount: 0,
      offListCount: 0, moneyCents: 0, toThank: 0,
    });
  });
  it("AC9/BR8: limits stay exact (200 x 1e11, 1.000 x 1e11)", () => {
    const items = Array.from({ length: 200 }, () => item({ amountCents: 1e11 }));
    const rs = Array.from({ length: 1000 }, () => rec({ amountCents: 1e11 }));
    const s = giftsSummary(items, rs);
    expect(s.listTotalCents).toBe(2e13);
    expect(s.moneyCents).toBe(1e14);
    expect(Number.isSafeInteger(s.moneyCents)).toBe(true);
  });
});

describe("receivedView / eligibleItems (AC6, AC7, BR3, BR4)", () => {
  it("AC7: newest first by date then creation, live only", () => {
    const a = rec({ receivedOn: "2026-06-01", createdAt: "2026-06-01T09:00:00Z" });
    const b = rec({ receivedOn: "2026-06-03" });
    const c = rec({ receivedOn: "2026-06-01", createdAt: "2026-06-01T11:00:00Z" });
    const d = rec({ receivedOn: "2026-06-09", deletedAt: DEL });
    expect(receivedView([a, b, c, d], []).map((v) => v.received.id)).toEqual([b.id, c.id, a.id]);
  });
  it("BR4: deleted item makes the entry off list, label keeps the item name", () => {
    const live = item({ name: "Piatti" });
    const gone = item({ name: "Vaso", deletedAt: DEL });
    const views = receivedView(
      [rec({ itemId: live.id, what: null }), rec({ itemId: gone.id, what: null }), rec({ what: "Busta" })],
      [live, gone],
    );
    const by = Object.fromEntries(views.map((v) => [v.whatLabel, v.offList]));
    expect(by).toEqual({ Piatti: false, Vaso: true, Busta: true });
  });
  it("BR4: linked item missing from the list falls back to what, then Fuori lista", () => {
    const v = receivedView([rec({ itemId: "ghost", what: "Busta" }), rec({ itemId: "ghost", what: null })], []);
    expect(v.map((x) => x.whatLabel).sort()).toEqual(["Busta", "Fuori lista"]);
    expect(v.every((x) => x.offList)).toBe(true);
  });
  it("BR4: currentItemOf returns the deleted item, null when off list", () => {
    const gone = item({ deletedAt: DEL });
    expect(currentItemOf(rec({ itemId: gone.id, what: null }), [gone])).toBe(gone);
    expect(currentItemOf(rec(), [gone])).toBeNull();
    expect(currentItemOf(rec({ itemId: "ghost" }), [gone])).toBeNull();
  });
  it("AC4: receivedFor returns the live linked entry only", () => {
    const i = item();
    const r = rec({ itemId: i.id, what: null });
    expect(receivedFor(i, [r])).toBe(r);
    expect(receivedFor(i, [{ ...r, deletedAt: DEL }])).toBeUndefined();
    expect(receivedFor(i, [rec()])).toBeUndefined();
  });
  it("AC7: toThankOnly", () => {
    const vs = receivedView([rec({ thankedOn: "2026-06-02" }), rec()], []);
    expect(toThankOnly(vs)).toHaveLength(1);
  });
  it("BR3: eligible items skip deleted and already received gifts, keep funds", () => {
    const free = item();
    const taken = item();
    const fundItem = item({ kind: "fund" });
    const gone = item({ deletedAt: DEL });
    const rs = [rec({ itemId: taken.id, what: null }), rec({ itemId: fundItem.id, what: null })];
    const all = [free, taken, fundItem, gone];
    expect(eligibleItems(all, rs).map((i) => i.id)).toEqual([free.id, fundItem.id]);
  });
  it("BR3: editing keeps its own item; a deleted received frees the gift", () => {
    const taken = item();
    const r = rec({ itemId: taken.id, what: null });
    expect(eligibleItems([taken], [r], r.id)).toHaveLength(1);
    expect(eligibleItems([taken], [r])).toHaveLength(0);
    expect(eligibleItems([taken], [{ ...r, deletedAt: DEL }])).toHaveLength(1);
  });
});

describe("amounts (BR1, QA-5)", () => {
  it("BR1: item amount accepts 0 and 1e9 euros, rejects above", () => {
    expect(parseItemAmount("0")).toMatchObject({ ok: true, cents: 0 });
    expect(parseItemAmount("1.000.000.000,00")).toMatchObject({ ok: true, cents: 1e11 });
    expect(parseItemAmount("1.000.000.000,01").ok).toBe(false);
  });
  it("BR1: received amount must be > 0", () => {
    expect(parseReceivedAmount("0").ok).toBe(false);
    expect(parseReceivedAmount("0,01")).toMatchObject({ ok: true, cents: 1 });
    expect(parseReceivedAmount("95,5")).toMatchObject({ ok: true, cents: 9_550 });
  });
  it("BR1: invalid inputs", () => {
    for (const s of ["", "-5", "abc", "1e3", "NaN", "1,234,56"]) {
      expect(parseItemAmount(s).ok, s).toBe(false);
    }
  });
  it("BR1: 0,10 + 0,20 is exactly 30 cents", () => {
    const a = parseItemAmount("0,10");
    const b = parseItemAmount("0,20");
    expect(a.ok && b.ok && a.cents + b.cents).toBe(30);
  });
});

describe("links (AC3, P9, QA-7)", () => {
  it("AC3: only http/https without spaces, case-insensitive", () => {
    for (const ok of ["http://a.it", "https://a.it/x?y=1", "HTTP://A.IT", "Https://a.it"]) {
      expect(isHttpUrl(ok), ok).toBe(true);
    }
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "ftp://a.it", "https://a b",
      "https:// a.it", "https://", "//a.it", "a.it", " https://a.it", "https://a.it\n"]) {
      expect(isHttpUrl(bad), bad).toBe(false);
    }
  });
  it("AC3: length limit 2000", () => {
    const base = "https://a.it/";
    expect(isHttpUrl(base + "x".repeat(2000 - base.length))).toBe(true);
    expect(isHttpUrl(base + "x".repeat(2001 - base.length))).toBe(false);
  });
});

describe("dates (BR2, AC6, AC8, QA-4)", () => {
  const today = (iso: string) => todayInRome(new Date(iso));

  it("BR2: Rome midnight in summer time (UTC+2): 21:59Z vs 22:00Z", () => {
    expect(today("2026-07-01T21:59:00Z")).toBe("2026-07-01");
    expect(today("2026-07-01T22:00:00Z")).toBe("2026-07-02");
    // 23:30 UTC and 00:30 UTC are already the next day in Rome
    expect(today("2026-07-01T23:30:00Z")).toBe("2026-07-02");
    expect(today("2026-07-02T00:30:00Z")).toBe("2026-07-02");
  });
  it("BR2: Rome midnight in winter time (UTC+1): 22:59Z vs 23:00Z", () => {
    expect(today("2026-12-01T22:59:00Z")).toBe("2026-12-01");
    expect(today("2026-12-01T23:00:00Z")).toBe("2026-12-02");
    expect(today("2026-12-01T23:30:00Z")).toBe("2026-12-02");
    expect(today("2026-12-02T00:30:00Z")).toBe("2026-12-02");
  });
  it("BR2/AC6: today ok, tomorrow rejected, with the injected clock at the day change", () => {
    const t = today("2026-07-01T23:30:00Z"); // 2026-07-02 in Rome
    expect(notInFuture("2026-07-02", t)).toBe(true);
    expect(notInFuture("2026-07-03", t)).toBe(false);
    expect(notInFuture("2026-07-01", t)).toBe(true);
  });
  it("AC6: leap day and invalid dates", () => {
    expect(notInFuture("2028-02-29", "2028-03-01")).toBe(true);
    expect(notInFuture("2027-02-29", "2027-03-01")).toBe(false);
    expect(notInFuture("2026-13-01", "2026-12-31")).toBe(false);
  });
  it("AC8: thanked = gift date ok, day before rejected, future rejected", () => {
    expect(thankedValid("2026-06-01", "2026-06-01", "2026-06-10")).toBe(true);
    expect(thankedValid("2026-05-31", "2026-06-01", "2026-06-10")).toBe(false);
    expect(thankedValid("2026-06-10", "2026-06-01", "2026-06-10")).toBe(true);
    expect(thankedValid("2026-06-11", "2026-06-01", "2026-06-10")).toBe(false);
  });
});
