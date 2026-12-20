import { beforeEach, describe, expect, it, vi } from "vitest";

const choose = vi.fn();
vi.mock("./public-rpc", () => ({ rsvpGiftChoose: (input: unknown) => choose(input) }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }),
}));
const NOW = new Date("2027-03-10T10:00:00Z");
vi.mock("@/lib/clock", () => ({ getNow: async () => NOW }));
const redirect = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));

import { chooseGift } from "./gift-actions";
import { GIFT_IDLE } from "./public/gifts";

const TOKEN = "D-nIsgqL5dGbgoSIb9_oamFr3fXgA_dVLTkmc1J0vno";
const ITEM = "00000000-0000-4000-8000-00000000000a";
const GIFTS = { limit_reached: false, items: [] };

function form(entries: [string, string][]): FormData {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
}
const js = form([
  ["item", ITEM],
  ["op", "reserve"],
  ["kind", "item"],
  ["js", "1"],
]);
const noJs = form([
  ["item", ITEM],
  ["op", "reserve"],
  ["kind", "item"],
]);

beforeEach(() => {
  choose.mockReset();
  redirect.mockClear();
});

describe("chooseGift", () => {
  it("with JS: sends the bound token, clock and proxy IP and returns the state, no redirect", async () => {
    choose.mockResolvedValue({ state: "ok", outcome: "reserved", gifts: GIFTS });
    expect(await chooseGift(TOKEN, GIFT_IDLE, js)).toEqual({
      status: "result",
      esito: "preso",
      itemId: ITEM,
      gifts: GIFTS,
    });
    expect(choose).toHaveBeenCalledWith({
      token: TOKEN,
      ip: "203.0.113.7",
      itemId: ITEM,
      op: "reserve",
      kind: "item",
      now: NOW,
    });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("without JS: 303 path to the item with the outcome code", async () => {
    choose.mockResolvedValue({ state: "ok", outcome: "taken", gifts: GIFTS });
    await expect(chooseGift(TOKEN, GIFT_IDLE, noJs)).rejects.toThrow(
      `REDIRECT:/rsvp/${TOKEN}?esito=preso-da-altri#voce-${ITEM}`,
    );
  });

  it.each([
    ["gone", "sparita"],
    ["list_off", "spenta"],
  ])("without JS: %s lands on the section", async (outcome, esito) => {
    choose.mockResolvedValue({ state: "ok", outcome, gifts: null });
    await expect(chooseGift(TOKEN, GIFT_IDLE, noJs)).rejects.toThrow(
      `REDIRECT:/rsvp/${TOKEN}?esito=${esito}#lista-nozze`,
    );
  });

  it("blocked and retry: 'troppi' / 'riprova' (303 without JS, gifts untouched with JS)", async () => {
    choose.mockResolvedValue({ state: "blocked", retryAfterSeconds: 5 });
    expect(await chooseGift(TOKEN, GIFT_IDLE, js)).toEqual({
      status: "result",
      esito: "troppi",
      itemId: ITEM,
    });
    await expect(chooseGift(TOKEN, GIFT_IDLE, noJs)).rejects.toThrow(`?esito=troppi#lista-nozze`);
    choose.mockResolvedValue({ state: "retry" });
    expect(await chooseGift(TOKEN, GIFT_IDLE, js)).toEqual({
      status: "result",
      esito: "riprova",
      itemId: ITEM,
    });
    await expect(chooseGift(TOKEN, GIFT_IDLE, noJs)).rejects.toThrow(`?esito=riprova#voce-${ITEM}`);
  });

  it("a dead link never redirects, with or without JS", async () => {
    choose.mockResolvedValue({ state: "neutral" });
    expect(await chooseGift(TOKEN, GIFT_IDLE, noJs)).toEqual({ status: "unavailable" });
    expect(await chooseGift(TOKEN, GIFT_IDLE, js)).toEqual({ status: "unavailable" });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("a malformed token never reaches the DB", async () => {
    expect(await chooseGift("short", GIFT_IDLE, js)).toEqual({ status: "unavailable" });
    expect(await chooseGift(TOKEN, GIFT_IDLE, undefined as unknown as FormData)).toEqual({
      status: "unavailable",
    });
    expect(choose).not.toHaveBeenCalled();
  });

  it("bad item or op: 'riprova' on the section (the wrapper refuses before the DB), item id never echoed", async () => {
    choose.mockResolvedValue({ state: "invalid" });
    const bad = form([
      ["item", "<script>"],
      ["op", "swap"],
      ["js", "1"],
    ]);
    expect(await chooseGift(TOKEN, GIFT_IDLE, bad)).toEqual({
      status: "result",
      esito: "riprova",
      itemId: null,
    });
    await expect(chooseGift(TOKEN, GIFT_IDLE, form([["item", "<script>"]]))).rejects.toThrow(
      `REDIRECT:/rsvp/${TOKEN}?esito=riprova#lista-nozze`,
    );
    expect(await chooseGift(TOKEN, GIFT_IDLE, form([["js", "1"]]))).toMatchObject({
      esito: "riprova",
    });
  });

  it("a form without kind goes to the wrapper with an empty kind (refused before the DB): 'riprova', like a bad op", async () => {
    choose.mockResolvedValue({ state: "invalid" });
    const noKind = form([
      ["item", ITEM],
      ["op", "reserve"],
      ["js", "1"],
    ]);
    expect(await chooseGift(TOKEN, GIFT_IDLE, noKind)).toEqual({
      status: "result",
      esito: "riprova",
      itemId: ITEM,
    });
    expect(choose).toHaveBeenCalledWith(expect.objectContaining({ kind: "" }));
  });
});
