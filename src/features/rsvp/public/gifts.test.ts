import { describe, expect, it } from "vitest";
import {
  arrangeGifts,
  chosenCount,
  countLine,
  ESITI,
  esitoAnchor,
  esitoOfOutcome,
  esitoText,
  giftHost,
  giftPrice,
  layoutGifts,
  nothingToChoose,
  parseEsito,
  pickGifts,
  RPC_OUTCOMES,
  type PublicGiftItem,
} from "./gifts";

const A = "00000000-0000-4000-8000-00000000000a";
const raw = (over: Record<string, unknown> = {}) => ({
  id: A,
  kind: "item",
  name: "Frullatore",
  price_cents: 12000,
  state: "available",
  url: "https://www.example.test/x",
  ...over,
});
const item = (
  id: string,
  state: PublicGiftItem["state"],
  kind: "item" | "fund" = "item",
): PublicGiftItem => ({
  id,
  kind,
  name: id,
  price_cents: null,
  state,
  url: null,
});

describe("pickGifts", () => {
  it("rebuilds key by key: unknown keys are dropped at every level", () => {
    const out = pickGifts({
      limit_reached: false,
      secret: 1,
      items: [raw({ promised_by: "Zia", notes: "x" })],
    });
    expect(out).toEqual({
      limit_reached: false,
      items: [
        {
          id: A,
          kind: "item",
          name: "Frullatore",
          price_cents: 12000,
          state: "available",
          url: "https://www.example.test/x",
        },
      ],
    });
    expect(JSON.stringify(out)).not.toMatch(/Zia|secret|notes/);
  });

  it("absent, null or empty = no section; malformed = undefined (retry)", () => {
    expect(pickGifts(undefined)).toBeNull();
    expect(pickGifts(null)).toBeNull();
    expect(pickGifts({ limit_reached: false, items: [] })).toBeNull();
    for (const bad of [
      "x",
      [],
      { items: [raw()] },
      { limit_reached: "no", items: [raw()] },
      { limit_reached: false, items: "x" },
      { limit_reached: false, items: [raw({ id: 3 })] },
      { limit_reached: false, items: [raw({ name: null })] },
      { limit_reached: false, items: [raw({ kind: "other" })] },
      { limit_reached: false, items: [raw({ state: "weird" })] },
      { limit_reached: false, items: [raw({ state: "open" })] },
      { limit_reached: false, items: [raw({ kind: "fund", state: "mine" })] },
      { limit_reached: false, items: [raw({ price_cents: -1 })] },
      { limit_reached: false, items: [raw({ price_cents: "5" })] },
      { limit_reached: false, items: [raw({ url: 5 })] },
      { limit_reached: false, items: [raw(), null] },
    ]) {
      expect(pickGifts(bad)).toBeUndefined();
    }
  });

  it("a Quota never carries a price; a non-http url becomes null", () => {
    const out = pickGifts({
      limit_reached: false,
      items: [
        raw({ kind: "fund", state: "open", price_cents: 500 }),
        raw({ id: "b", url: "javascript:alert(1)" }),
      ],
    });
    expect(out?.items[0]?.price_cents).toBeNull();
    expect(out?.items[1]?.url).toBeNull();
  });
});

describe("order (BR5)", () => {
  const items = [
    item("t1", "taken"),
    item("a1", "available"),
    item("m1", "mine"),
    item("f1", "open", "fund"),
    item("j1", "joined", "fund"),
    item("a2", "available"),
    item("t2", "taken"),
  ];

  it("yours, then available and open Quote, then taken; server order inside groups", () => {
    expect(layoutGifts(items)).toEqual({
      main: ["m1", "j1", "a1", "f1", "a2"],
      taken: ["t1", "t2"],
    });
  });

  it("stays put after an action: a conflict keeps the item where it was, new ids go last", () => {
    const layout = layoutGifts(items);
    const after = items.map((i) => (i.id === "a1" ? { ...i, state: "taken" as const } : i));
    after.push(item("n1", "available"), item("n2", "taken"));
    const out = arrangeGifts(
      layout,
      after.filter((i) => i.id !== "t2"),
    );
    expect(out.main.map((i) => i.id)).toEqual(["m1", "j1", "a1", "f1", "a2", "n1"]);
    expect(out.main[2]?.state).toBe("taken");
    expect(out.taken.map((i) => i.id)).toEqual(["t1", "n2"]);
  });

  it("'Tutto già preso' only when nothing is available or yours", () => {
    expect(nothingToChoose([item("t", "taken")])).toBe(true);
    expect(nothingToChoose([item("t", "taken"), item("a", "available")])).toBe(false);
    expect(nothingToChoose([item("m", "mine")])).toBe(false);
  });
});

describe("outcomes (design.md table)", () => {
  it("every RPC outcome maps to a closed code, and every code to a text", () => {
    const expected: Record<string, string> = {
      reserved: "preso",
      already_mine: "gia-tuo",
      cancelled: "libero",
      already_free: "libero",
      joined: "partecipi",
      already_joined: "gia-partecipi",
      left: "non-partecipi",
      already_left: "non-partecipi",
      taken: "preso-da-altri",
      limit: "limite",
      gone: "sparita",
      list_off: "spenta",
    };
    for (const o of RPC_OUTCOMES) expect(esitoOfOutcome(o)).toBe(expected[o]);
    for (const e of ESITI) {
      expect(parseEsito(e)).toBe(e);
      expect(esitoText(e, 0)).not.toMatch(/inverti/i);
    }
    expect(parseEsito("hack")).toBeNull();
    expect(parseEsito(undefined)).toBeNull();
  });

  it("exact texts", () => {
    expect(esitoText("preso", 0)).toBe("Fatto: lo regali tu.");
    expect(esitoText("partecipi", 3)).toBe("Fatto: partecipi. Lo segnalo agli sposi.");
    expect(esitoText("preso-da-altri", 2)).toBe(
      "Qualcun altro l'ha appena scelto: guarda gli altri regali.",
    );
    expect(esitoText("limite", 5)).toBe(
      "Puoi prenotare al massimo 5 regali. Togline uno per sceglierne un altro.",
    );
    expect(esitoText("sparita", 0)).toBe("Questa voce non c'è più.");
    expect(esitoText("spenta", 0)).toBe("La lista non è più visibile.");
    expect(esitoText("troppi", 0)).toBe("Troppi tentativi: riprova tra 15 minuti.");
    expect(esitoText("riprova", 0)).toBe("Non sono riuscito a salvare: riprova tra un momento.");
  });

  it("count line: N = 1, N = 5, N > 5 (P9), only after a Regalo choice and N > 0", () => {
    expect(countLine(1)).toBe("Hai scelto 1 regalo su 5");
    expect(countLine(5)).toBe("Hai scelto 5 regali su 5");
    expect(countLine(6)).toBe("Hai scelto 6 regali (massimo 5)");
    expect(esitoText("libero", 1)).toBe("Fatto: è di nuovo disponibile. Hai scelto 1 regalo su 5.");
    expect(esitoText("gia-tuo", 6)).toBe("Lo regali già tu. Hai scelto 6 regali (massimo 5).");
    expect(esitoText("preso", 0)).toBe("Fatto: lo regali tu.");
  });

  it("counts only Regali of the guest", () => {
    expect(chosenCount(null)).toBe(0);
    expect(
      chosenCount({
        limit_reached: false,
        items: [item("a", "mine"), item("b", "joined", "fund"), item("c", "taken")],
      }),
    ).toBe(1);
  });

  it("anchor: the item, or the section when there is no usable item", () => {
    expect(esitoAnchor("preso", A)).toBe(`#voce-${A}`);
    expect(esitoAnchor("troppi", A)).toBe("#lista-nozze");
    expect(esitoAnchor("sparita", A)).toBe("#lista-nozze");
    expect(esitoAnchor("spenta", A)).toBe("#lista-nozze");
    expect(esitoAnchor("riprova", null)).toBe("#lista-nozze");
    expect(esitoAnchor("riprova", "not-a-uuid")).toBe("#lista-nozze");
  });
});

describe("view helpers", () => {
  it("host: no www, subdomains and ports, IDN as punycode, cut at 30, http(s) only", () => {
    expect(giftHost("https://www.example.test/a?b=1")).toBe("example.test");
    expect(giftHost("https://shop.eu.example.test:8443/x")).toBe("shop.eu.example.test");
    expect(giftHost("https://münchen.example/x")).toBe("xn--mnchen-3ya.example");
    const long = giftHost(`https://${"a".repeat(60)}.test/`);
    expect(long).toHaveLength(30);
    expect(long?.endsWith("…")).toBe(true);
    expect(giftHost("javascript:alert(1)")).toBeNull();
    expect(giftHost("nonsense")).toBeNull();
  });

  it("price: only above zero", () => {
    expect(giftPrice(12000)).toBe("circa € 120");
    expect(giftPrice(1)).toBe("circa € 1");
    expect(giftPrice(0)).toBeNull();
    expect(giftPrice(null)).toBeNull();
    expect(giftPrice(1e11)).toBe("circa € 1.000.000.000");
  });
});
