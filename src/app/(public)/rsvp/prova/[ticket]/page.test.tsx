import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RsvpSummary } from "@/features/rsvp/public/RsvpSummary";
import type { PageData } from "@/features/invites/test/ticket";

const NOW = new Date("2027-05-01T10:00:00.000Z");
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/cache", () => ({ refresh: () => undefined }));
vi.mock("@/features/invites/fonts", () => ({
  inviteFonts: { garamond: "serif", italiana: "serif" },
  inviteFontClassName: "",
}));
vi.mock("@/lib/clock", () => ({ getNow: async () => NOW, isTestClockAllowed: () => false }));
// the database of the test page: `null` = not there, the page is the one from the ticket
const loadTestPage = vi.fn(async (): Promise<unknown> => null);
vi.mock("@/features/rsvp/public-rpc", () => ({ rsvpLoadTestPage: loadTestPage }));

const { default: TestRsvpPage, metadata } = await import("./page");
const { sealPageTicket } = await import("@/features/invites/test/ticket");

const SECRET = "test-secret-0123456789abcdef0123456789";
const data: PageData = {
  event: "wedding",
  style: "ceralacca",
  palette: 1,
  people: [
    { firstName: "Marta", category: "adult" },
    { firstName: "Leo", category: "child" },
  ],
  couple: ["Jolanda", "Tito"],
  date: "2027-09-04",
  time: "16:30",
  location: { name: "Villa Aurora", comune: "Fiesole" },
  phrase: null,
  responsesUntil: "2027-06-12",
  themeId: "velluto",
};
const seal = (over: Partial<PageData> = {}, at = NOW) =>
  sealPageTicket({ ...data, ...over }, at, { RSVP_LINK_SECRET: SECRET })!;
const html = async (ticket: string) =>
  renderToStaticMarkup(await TestRsvpPage({ params: Promise.resolve({ ticket }) }));

beforeEach(() => {
  vi.stubEnv("RSVP_LINK_SECRET", SECRET);
  loadTestPage.mockReset().mockResolvedValue(null);
});

const WEDDING = "0b54c1de-8a2f-4f7e-9c61-3d2a5e7f9012";
const LIVE = {
  date: "2027-09-04",
  location: { name: "Villa dei Cipressi", comune: "Fiesole" },
  deadline: null,
  gifts: {
    limit_reached: false,
    items: [
      {
        id: "7a1f0b2c-0000-4000-8000-000000000001",
        kind: "item",
        name: "Piatti finti",
        price_cents: null,
        state: "available",
        url: null,
      },
    ],
  },
  info: {
    cover: null,
    place: { address: "Via Finta 1, Fiesole", note: null, lat: null, lon: null, map: null },
    story: { text: "Una storia finta.", photo: null },
    dress: null,
  },
  programme: {
    moments: [{ starts: "16:30", title: "Cerimonia finta", place: null, note: null, for: null }],
  },
  photos: { state: "not_open", opensOn: "2027-09-03", gallery: false },
};

describe("test page of an invitation (FEAT-2026-030, AC14)", () => {
  it("is the guest page with the invitation, the band first, no gift list", async () => {
    const out = await html(seal());
    expect(out).toContain("È una prova: le risposte non vengono salvate.");
    expect(out.indexOf("test-band")).toBeLessThan(out.indexOf('role="dialog"'));
    expect(out).toMatch(/<h1[^>]*>Jolanda <span[^>]*>&amp;<\/span> Tito<\/h1>/);
    expect(out).toContain("Sabato 4 settembre 2027, ore 16.30");
    expect(out).toContain("Invia le risposte");
    expect(out).toContain("Rivedi l&#x27;invito");
    expect(out).not.toMatch(/lista nozze/i);
  });

  it("a party test says time and place like the real one", async () => {
    const out = await html(seal({ event: "party", time: "21:30" }));
    // the header says it once, for the party alone; the cards do not repeat it
    expect(out).toContain("Vi aspettiamo al party");
    expect(out).toContain("Sabato 4 settembre 2027, dalle 21.30");
    expect(out).toContain("Villa Aurora, Fiesole");
    expect(out).toContain("Invito al party");
    expect(out).not.toContain("16.30");
  });

  it("expired says so, altered is the neutral page: no names, no form, no band", async () => {
    const expired = await html(seal({}, new Date("2027-04-20T10:00:00.000Z")));
    expect(expired).toContain("Questa prova è scaduta");
    const bad = await html(`${seal()}A`);
    for (const out of [expired, bad]) expect(out).not.toMatch(/Jolanda|Marta|<form|test-band/);
    expect(bad).not.toContain("scaduta");
  });

  it("shows what a guest sees now, programme and photos only after a yes (FEAT-2026-039)", async () => {
    loadTestPage.mockResolvedValue(LIVE);
    const ticket = seal({ weddingId: WEDDING });
    const out = await html(ticket);
    expect(loadTestPage).toHaveBeenCalledWith({ weddingId: WEDDING, party: false, now: NOW });
    for (const text of [
      "Via Finta 1, Fiesole",
      "Una storia finta.",
      "Lista nozze",
      "Piatti finti",
    ]) {
      expect(out).toContain(text);
    }
    expect(out).toContain(`/rsvp/prova/${ticket}/calendario?per=wedding`);
    expect(out).toContain("Villa dei Cipressi, Fiesole"); // the place of today, not the ticket's
    expect(out).not.toContain("Cerimonia finta");
    expect(out).not.toContain("Foto e video");
    expect(out).not.toContain(WEDDING);
  });

  it("a ticket made before reads nothing; without the functions the page is as before", async () => {
    const old = await html(seal());
    expect(loadTestPage).not.toHaveBeenCalled();
    const without = await html(seal({ weddingId: WEDDING }));
    for (const out of [old, without]) {
      expect(out).toContain("Villa Aurora, Fiesole");
      expect(out).not.toMatch(/lista nozze|calendario/i);
    }
  });

  it("does not say to keep the link: it lasts 72 hours", async () => {
    const out = await html(seal());
    expect(out).toContain("È una prova: questo link vale solo 72 ore.");
    expect(out).not.toContain("tutto quello che serve sta qui");
  });

  it("keeps names out of title, robots and preview", () => {
    expect(metadata).toMatchObject({
      title: { absolute: "Prova · Conferma la tua presenza" },
      robots: { index: false, follow: false },
    });
    expect(JSON.stringify(metadata)).not.toMatch(/Jolanda|Tito|Marta/);
  });

  it("the confirmation says that nothing was saved, not thank you", () => {
    const out = renderToStaticMarkup(
      <RsvpSummary people={[]} thanks changed={[]} title="Prova: non ho salvato nulla" />,
    );
    expect(out).toContain("Prova: non ho salvato nulla");
    expect(out).not.toContain("Grazie");
  });
});
