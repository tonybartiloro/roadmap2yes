import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const load = vi.fn();
vi.mock("server-only", () => ({}));
const layerLoaded = vi.hoisted(() => ({ count: 0 }));
vi.mock("@/features/invites/fonts", () => {
  layerLoaded.count += 1; // runs when the layer's module graph (fonts first) is first loaded
  return { inviteFonts: { garamond: "serif", italiana: "serif" }, inviteFontClassName: "" };
});
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/features/rsvp/public-rpc", () => ({ rsvpLoadPage: (...args: unknown[]) => load(...args) }));
vi.mock("@/features/rsvp/public-actions", () => ({ submitRsvp: async () => ({ status: "idle" }) }));
vi.mock("@/features/rsvp/gift-actions", () => ({ chooseGift: async () => ({ status: "idle" }) }));
vi.mock("@/lib/clock", () => ({
  getNow: async () => new Date("2027-05-01T10:00:00.000Z"),
  isTestClockAllowed: () => false,
}));

const { default: RsvpPage, metadata } = await import("./page");

const TOKEN = "C".repeat(43);
const person = (id: string, first: string, over: Record<string, unknown> = {}) => ({
  id,
  first_name: first,
  last_name: null,
  category: "adult" as const,
  status: null,
  diet: [],
  diet_note: null,
  answered_at: null,
  ...over,
});
const PART = { style: "ceralacca", palette: 1 as const, phrase: null, time: "16:30" };
const PARTY = { style: "champagne", palette: 2 as const, phrase: null, time: "21:30" };

const pageData = (over: Record<string, unknown> = {}) => ({
  couple: ["Jolanda", "Tito"],
  date: "2027-09-04",
  location: { name: "Villa Aurora", comune: "Fiesole" },
  deadline: null,
  people: [person("a", "Anna"), person("l", "Luca", { party_only: true })],
  gifts: null,
  invitation: null,
  ...over,
});
const INVITATION = { first: 2, people: ["a", "l"], wedding: PART, party: PARTY };

async function html(page: unknown, search: Record<string, string> = {}) {
  load.mockResolvedValue({ state: "ok", page });
  const element = await RsvpPage({
    params: Promise.resolve({ token: TOKEN }),
    searchParams: Promise.resolve(search),
  });
  return renderToStaticMarkup(element);
}

beforeEach(() => load.mockReset());

describe("guest page with an invitation (FEAT-2026-026)", () => {
  it("without an invitation the page has no layer, no review button and no early script", async () => {
    const out = await html(pageData());
    for (const marker of ["data-invite", "Rivedi", "r2y", "Apri"]) expect(out).not.toContain(marker);
    expect(out).toContain("Jolanda e Tito si sposano");
    expect(out).toContain("Ora e luogo te li dicono gli sposi.");
    // This runs first: the layer (fonts, card, engine on demand) was never even loaded.
    expect(layerLoaded.count).toBe(0);
  });

  it("an invitation not sent (null) gives the same HTML as a page that never had the key", async () => {
    const old = Object.fromEntries(Object.entries(pageData()).filter(([key]) => key !== "invitation"));
    expect(await html(old)).toBe(await html(pageData()));
  });

  it("with an invitation: the layer first, the page below with the review button, the couple's order, the party's time", async () => {
    const out = await html(pageData({ invitation: INVITATION }));
    expect(out).toContain('role="dialog"');
    expect(out).toContain('data-phase="closed"');
    expect(out).toContain("Rivedi l&#x27;invito");
    expect(out).toContain("Tito e Jolanda si sposano");
    expect(out).not.toContain("Jolanda e Tito");
    expect(out).toContain("Dalle 21.30, Villa Aurora, Fiesole.");
    expect(out).not.toContain("Ora e luogo te li dicono gli sposi.");
  });

  it("answered, closed or coming back from the gift list: the page first, the button still there", async () => {
    const answered = pageData({
      invitation: INVITATION,
      people: [person("a", "Anna", { status: "yes" }), person("l", "Luca", { party_only: true })],
    });
    expect(await html(answered)).not.toContain('role="dialog"');
    expect(await html(answered)).toContain("Rivedi l&#x27;invito");
    const closed = pageData({ invitation: INVITATION, deadline: { on: "2027-04-30", closed: true } });
    const closedOut = await html(closed);
    expect(closedOut).not.toContain('role="dialog"');
    expect(closedOut).toContain("Rivedi l&#x27;invito");
    // The review button comes after the banner (a refusal alert must stay first, DES-91).
    expect(closedOut.indexOf("rsvp-closed-banner")).toBeLessThan(closedOut.indexOf("Rivedi"));
    expect(await html(pageData({ invitation: INVITATION }), { esito: "preso" })).not.toContain('role="dialog"');
  });

  it("?invito=party opens the party first; a bad value is ignored", async () => {
    const data = pageData({ invitation: INVITATION });
    const firstTitle = (out: string) => /data-style="([a-z-]+)"/.exec(out)?.[1];
    expect(firstTitle(await html(data))).toBe("ceralacca");
    expect(firstTitle(await html(data, { invito: "party" }))).toBe("champagne");
    expect(firstTitle(await html(data, { invito: "boh" }))).toBe("ceralacca");
  });

  it("keeps title, robots and the preview free of names", () => {
    expect(metadata).toMatchObject({
      title: { absolute: "Conferma la tua presenza" },
      robots: { index: false, follow: false },
    });
    expect(JSON.stringify(metadata)).not.toMatch(/Jolanda|Tito|Anna/);
  });

  it("a malformed invitation falls back to today's page", async () => {
    const out = await html(pageData({ invitation: { ...INVITATION, people: ["zz"] } }));
    expect(out).not.toContain('role="dialog"');
    expect(out).not.toContain("Rivedi");
  });
});
