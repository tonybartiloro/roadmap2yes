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
const programme = vi.fn();
const info = vi.fn();
vi.mock("@/features/rsvp/public-rpc", () => ({
  rsvpLoadPage: (...args: unknown[]) => load(...args),
  rsvpLoadProgramme: (...args: unknown[]) => programme(...args),
  rsvpLoadInfo: (...args: unknown[]) => info(...args),
}));
const photos = vi.fn();
vi.mock("@/features/photos/link/load", () => ({
  loadPhotosCard: (...args: unknown[]) => photos(...args),
}));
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

/** The names of the heading, without the markup around the "&". */
const heading = (out: string) =>
  /<h1[^>]*>(.*?)<\/h1>/s
    .exec(out)?.[1]
    ?.replace(/<!-- -->|<[^>]+>/g, "")
    .replace("&amp;", "&");

async function html(page: unknown, search: Record<string, string> = {}) {
  load.mockResolvedValue({ state: "ok", page });
  const element = await RsvpPage({
    params: Promise.resolve({ token: TOKEN }),
    searchParams: Promise.resolve(search),
  });
  return renderToStaticMarkup(element);
}

beforeEach(() => {
  load.mockReset();
  programme.mockReset();
  programme.mockResolvedValue(null);
  info.mockReset();
  info.mockResolvedValue(null);
  photos.mockReset();
  photos.mockResolvedValue(null);
});

const PROGRAMME = {
  moments: [{ starts: "16:30", title: "Cerimonia", place: null, note: null, for: null }],
};
const yes = [person("a", "Anna", { status: "yes" })];
const GIFTS = {
  limit_reached: false,
  items: [
    { id: "g", kind: "item", name: "Tostapane", price_cents: null, state: "available", url: null },
  ],
};
const CLOSED = { on: "2027-04-30", closed: true };

describe("guest page with the programme (FEAT-2026-037)", () => {
  it.each([
    ["open", {}],
    ["closed", { deadline: CLOSED }],
  ])("%s answers: after the answers, before the gift list, with the day", async (_, over) => {
    programme.mockResolvedValue(PROGRAMME);
    const out = await html(pageData({ people: yes, gifts: GIFTS, ...over }));
    const at = out.indexOf('id="programma"');
    expect(at).toBeGreaterThan(out.indexOf("rsvp-summary"));
    expect(at).toBeLessThan(out.indexOf('id="lista-nozze"'));
    expect(out).toContain("Il programma");
    // the header and the programme
    expect(out.match(/sabato 4 settembre 2027/gi)).toHaveLength(2);
    expect(programme).toHaveBeenCalledWith(expect.objectContaining({ token: TOKEN, people: yes }));
  });

  it.each([
    ["open", {}],
    ["closed", { deadline: CLOSED }],
  ])("%s answers: none, or not readable, is the same HTML as without it (AC8)", async (_, over) => {
    const data = pageData({ people: yes, gifts: GIFTS, ...over });
    const none = await html(data);
    expect(none).not.toContain("programma");
    programme.mockResolvedValue(undefined);
    expect(await html(data)).toBe(none);
  });

  it("without a date there is no day line", async () => {
    programme.mockResolvedValue(PROGRAMME);
    const out = await html(pageData({ people: yes, date: null }));
    expect(out.match(/Data da confermare/g)).toHaveLength(1);
  });

  it.each([
    ["open", {}],
    ["closed", { deadline: CLOSED }],
  ])("%s answers: nothing is drawn for a link with no yes", async (_, over) => {
    programme.mockResolvedValue(PROGRAMME);
    const out = await html(pageData({ people: [person("a", "Anna", { status: "no" })], ...over }));
    expect(out).not.toContain('id="programma"');
  });
});

describe("guest page with the wedding page (FEAT-2026-039)", () => {
  it("shows what was read, with the calendar of this link", async () => {
    info.mockResolvedValue({
      cover: { stamp: "0a1b2c3d", w: 1600, h: 1200 },
      place: { address: "Via Vecchia 1", note: null, lat: null, lon: null, map: null },
      story: null,
      dress: null,
    });
    const out = await html(pageData());
    expect(out).toContain("Via Vecchia 1");
    expect(out).toContain(`/rsvp/${TOKEN}/immagine/cover-large-0a1b2c3d.jpg`);
    expect(out).toContain(`/rsvp/${TOKEN}/calendario?per=wedding`);
    expect(info).toHaveBeenCalledWith(expect.objectContaining({ token: TOKEN }));
  });
});

describe("guest page with the photos (FEAT-2026-035)", () => {
  const CARD = {
    text: "Carica e guarda le foto della giornata.",
    button: { label: "Apri foto e video", href: `/foto/${TOKEN}` },
    open: true,
  };

  it.each([
    ["open", {}],
    ["closed", { deadline: CLOSED }],
  ])("%s answers: the card after the programme, before the gift list", async (_, over) => {
    programme.mockResolvedValue(PROGRAMME);
    photos.mockResolvedValue(CARD);
    const out = await html(pageData({ people: yes, gifts: GIFTS, ...over }));
    const at = out.indexOf('id="foto-video"');
    expect(at).toBeGreaterThan(out.indexOf('id="programma"'));
    expect(at).toBeLessThan(out.indexOf('id="lista-nozze"'));
    expect(out).toContain("Apri foto e video");
    // the jump links at the top (FEAT-2026-039)
    const top = out.indexOf('href="#foto-video"');
    expect(top).toBeGreaterThan(-1);
    expect(top).toBeLessThan(at);
    expect(photos).toHaveBeenCalledWith(expect.objectContaining({ token: TOKEN, people: yes }));
  });

  it.each([
    ["open", {}],
    ["closed", { deadline: CLOSED }],
  ])("%s answers: no card for a link with no yes", async (_, over) => {
    photos.mockResolvedValue(CARD);
    const out = await html(pageData({ people: [person("a", "Anna", { status: "no" })], ...over }));
    expect(out).not.toContain("foto-video");
    expect(out).not.toContain("foto e video");
  });

  it("not open yet: the card without a button and no link at the top", async () => {
    photos.mockResolvedValue({
      text: "Potrai caricare dal 3 settembre.",
      button: null,
      open: false,
    });
    const out = await html(pageData({ people: yes }));
    expect(out).toContain("Potrai caricare dal 3 settembre.");
    expect(out).not.toContain("Vai a foto e video");
    expect(out).not.toContain(`/foto/`);
  });
});

describe("guest page with an invitation (FEAT-2026-026)", () => {
  it("without an invitation the page has no layer, no review button and no early script", async () => {
    const out = await html(pageData());
    for (const marker of ["data-invite", "Rivedi", "r2y", "Apri"])
      expect(out).not.toContain(marker);
    expect(heading(out)).toBe("Jolanda & Tito");
    expect(out).toContain("Ora e luogo te li dicono gli sposi.");
    // This runs first: the layer (fonts, card, engine on demand) was never even loaded.
    expect(layerLoaded.count).toBe(0);
  });

  it("an invitation not sent (null) gives the same HTML as a page that never had the key", async () => {
    const old = Object.fromEntries(
      Object.entries(pageData()).filter(([key]) => key !== "invitation"),
    );
    expect(await html(old)).toBe(await html(pageData()));
  });

  it("with an invitation: the layer first, the page below with the review button, the couple's order, the party's time", async () => {
    const out = await html(pageData({ invitation: INVITATION }));
    expect(out).toContain('role="dialog"');
    expect(out).toContain('data-phase="closed"');
    expect(out).toContain("Rivedi l&#x27;invito");
    expect(heading(out)).toBe("Tito & Jolanda");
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
    const closed = pageData({
      invitation: INVITATION,
      deadline: { on: "2027-04-30", closed: true },
    });
    const closedOut = await html(closed);
    expect(closedOut).not.toContain('role="dialog"');
    expect(closedOut).toContain("Rivedi l&#x27;invito");
    // The review button comes after the banner (a refusal alert must stay first, DES-91).
    expect(closedOut.indexOf("rsvp-closed-banner")).toBeLessThan(closedOut.indexOf("Rivedi"));
    expect(await html(pageData({ invitation: INVITATION }), { esito: "preso" })).not.toContain(
      'role="dialog"',
    );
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
      title: { absolute: "Il tuo invito" },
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
