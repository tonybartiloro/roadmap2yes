// @vitest-environment jsdom
import { prerender } from "react-dom/static";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  gifts: true,
  loadGifts: vi.fn(),
  summary: vi.fn(),
  decisions: vi.fn(),
}));

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/components/nav-visibility", () => ({
  navVisibility: async () => ({ guests: true, gifts: mocks.gifts }),
}));
vi.mock("@/features/gifts/data", () => ({ loadGifts: mocks.loadGifts }));
vi.mock("@/domain/gifts", () => ({ giftsSummary: mocks.summary }));
vi.mock("@/features/decisions/data", () => ({ loadDecisionList: mocks.decisions }));
vi.mock("@/features/auth/SignOutButton", () => ({ SignOutButton: () => <button>Esci</button> }));

// The theme dots of "Aspetto" are decoration and need the theme provider.
vi.mock("./ThemeDots", () => ({ ThemeDots: () => null }));

const { default: AltroPage } = await import("./page");

/** The page as the browser ends up with it: every card read is done. */
async function render(): Promise<Document> {
  // A read that throws would leave the placeholder, which looks the same: no error may get out.
  const errors: unknown[] = [];
  const { prelude } = await prerender(<AltroPage />, { onError: (e) => void errors.push(e) });
  const html = await new Response(prelude).text();
  expect(errors).toEqual([]);
  return new DOMParser().parseFromString(html, "text/html");
}

/** Every copy of a card: the placeholder and, streamed after it, the one with what was read. */
const card = (doc: Document, href: string) =>
  [...doc.querySelectorAll(`a[href="${href}"]`)].map((a) => a.textContent);

beforeEach(() => {
  mocks.gifts = true;
  mocks.loadGifts.mockResolvedValue({ items: [], received: [] });
  mocks.summary.mockReturnValue({ toThank: 3, itemCount: 5 });
  mocks.decisions.mockResolvedValue([
    { key: "location", chosenText: "Tenuta di Castelvecchio" },
    { key: "date", chosenText: "3 set 2027" },
  ]);
});

describe("Altro", () => {
  it("has the two cards with what is waiting and what was chosen, date first", async () => {
    const doc = await render();
    expect(card(doc, "/regali")).toContain("Regali3 da ringraziare");
    expect(card(doc, "/scelte")).toContain("Data e location3 set 2027, Tenuta di Castelvecchio");
  });

  it.each([
    [2, "2 voci in lista"],
    [1, "1 voce in lista"],
    [0, "Nessuna voce in lista"],
  ])(
    "with nobody to thank and %i in the list the Regali card still says something",
    async (itemCount, line) => {
      mocks.summary.mockReturnValue({ toThank: 0, itemCount });
      expect(card(await render(), "/regali")).toContain(`Regali${line}`);
    },
  );

  it("without the gifts permission there is no Regali card", async () => {
    mocks.gifts = false;
    const doc = await render();
    expect(card(doc, "/regali")).toEqual([]);
    expect(card(doc, "/scelte")).not.toEqual([]);
  });

  it("a read that fails, or has nothing to say, leaves the title alone", async () => {
    mocks.loadGifts.mockRejectedValue(new Error("down"));
    mocks.decisions.mockResolvedValue([]);
    const doc = await render();
    expect(new Set(card(doc, "/regali"))).toEqual(new Set(["Regali"]));
    expect(new Set(card(doc, "/scelte"))).toEqual(new Set(["Data e location"]));
  });

  it("has the Guida once per width: first on a phone, after the groups on a computer (FEAT-2026-033)", async () => {
    const doc = await render();
    const guides = [...doc.querySelectorAll('a[href="/guida"]')];
    const boxes = guides.map((a) => a.closest(".bg-card")!.classList);
    expect(
      boxes.map((c) => [c.contains("lg:hidden"), c.contains("hidden") && c.contains("lg:block")]),
    ).toEqual([
      [true, false],
      [false, true],
    ]);
    const first = doc.querySelector('a[href="/altro/profili"]')!;
    const info = doc.querySelector('a[href="/altro/info"]')!;
    const before = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before(guides[0]!, first) && before(first, guides[1]!) && before(guides[1]!, info)).toBe(
      true,
    );
  });

  it("lists every option in the same order, under Voi, Matrimonio and Email e avvisi", async () => {
    const doc = await render();
    expect([...doc.querySelectorAll("h2")].map((h) => h.textContent)).toEqual([
      "Opzioni",
      "Voi",
      "Matrimonio",
      "Email e avvisi",
    ]);
    expect(
      [...doc.querySelectorAll('a[href^="/altro/"]')].map((a) => a.getAttribute("href")),
    ).toEqual(
      [
        // the order of design D7: inside Voi and Matrimonio the pages were regrouped
        "profili",
        "account",
        "invito",
        "impostazioni",
        "aspetto",
        "foto-ospiti",
        "giorno",
        "avvisi",
        "promemoria",
        "testi-email",
        "servizio-email",
        "info",
      ].map((page) => `/altro/${page}`),
    );
  });
});
