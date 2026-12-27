/**
 * The photo and calendar routes under a test ticket (FEAT-2026-039): the ticket is the only way in, checked at every
 * call, and the headers are those of the routes of a real link. The database is a stand-in.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PageData } from "./ticket";

const NOW = new Date("2027-05-01T10:00:00.000Z");
const clock = { now: NOW };
vi.mock("server-only", () => ({}));
vi.mock("@/lib/clock", () => ({ getNow: async () => clock.now }));
const loadTestImage = vi.fn();
const loadTestPage = vi.fn();
vi.mock("@/features/rsvp/public-rpc", () => ({
  rsvpLoadTestImage: loadTestImage,
  rsvpLoadTestPage: loadTestPage,
}));

const { GET: photo } = await import("@/app/(public)/rsvp/prova/[ticket]/immagine/[file]/route");
const { GET: calendar } = await import("@/app/(public)/rsvp/prova/[ticket]/calendario/route");
const { sealPageTicket } = await import("./ticket");

const SECRET = "test-secret-0123456789abcdef0123456789";
const WEDDING = "0b54c1de-8a2f-4f7e-9c61-3d2a5e7f9012";
const data: PageData = {
  event: "party",
  style: "nero-oro",
  palette: 1,
  people: [{ firstName: "Marta", category: "adult" }],
  couple: ["Jolanda", "Tito"],
  date: "2027-09-04",
  time: "22:00",
  location: null,
  phrase: null,
  responsesUntil: null,
  themeId: "velluto",
  weddingId: WEDDING,
};
const seal = (over: Partial<PageData> = {}) =>
  sealPageTicket({ ...data, ...over }, NOW, { RSVP_LINK_SECRET: SECRET })!;
const request = new Request("http://localhost:3000/");
const image = (ticket: string, file = "cover-small-0a1b2c3d.jpg") =>
  photo(request, { params: Promise.resolve({ ticket, file }) });
const ics = (ticket: string) => calendar(request, { params: Promise.resolve({ ticket }) });

const before = () => {
  const rest: PageData = { ...data };
  delete (rest as { weddingId?: string }).weddingId;
  return sealPageTicket(rest, NOW, { RSVP_LINK_SECRET: SECRET })!;
};

beforeEach(() => {
  clock.now = NOW;
  vi.stubEnv("RSVP_LINK_SECRET", SECRET);
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
  loadTestImage.mockReset().mockResolvedValue(new Uint8Array([255, 216, 255]));
  loadTestPage.mockReset().mockResolvedValue({
    date: "2027-09-04",
    location: { name: "Villa dei Cipressi", comune: "Fiesole" },
    deadline: null,
    gifts: null,
    info: { cover: null, place: null, story: null, dress: null },
    programme: null,
    photos: null,
  });
});

describe("photo of a test", () => {
  it("gives the bytes of the ticket's wedding, with the headers of the real route", async () => {
    const out = await image(seal());
    expect(loadTestImage).toHaveBeenCalledWith({
      weddingId: WEDDING,
      slot: "cover",
      size: "small",
      stamp: "0a1b2c3d",
    });
    expect(out.status).toBe(200);
    expect(out.headers.get("Content-Type")).toBe("image/jpeg");
    expect(out.headers.get("Cache-Control")).toBe("private, max-age=31536000, immutable");
  });

  it("altered, expired, made before, or another file name: an empty 404 and nothing is read", async () => {
    const good = seal();
    const answers = [await image(`${good}A`), await image(before()), await image(good, "../x.jpg")];
    clock.now = new Date(NOW.getTime() + 73 * 3_600_000);
    answers.push(await image(good));
    for (const out of answers) {
      expect(out.status).toBe(404);
      expect(await out.text()).toBe("");
    }
    expect(loadTestImage).not.toHaveBeenCalled();
  });
});

describe("calendar of a test", () => {
  it("is the event of that kind of guest, with the test's own address and no wedding id", async () => {
    const ticket = seal();
    const out = await ics(ticket);
    expect(out.status).toBe(200);
    expect(out.headers.get("Content-Type")).toBe("text/calendar; charset=utf-8");
    expect(out.headers.get("Cache-Control")).toBe("private, no-store");
    const file = (await out.text()).replaceAll("\r\n ", "");
    expect(file).toContain("Party di Jolanda e Tito");
    expect(file).toContain("Villa dei Cipressi");
    expect(file).toContain(`/rsvp/prova/${ticket}`);
    expect(file).not.toContain(WEDDING);
  });

  it("altered, made before, or a database that cannot say: the neutral 404", async () => {
    expect((await ics(`${seal()}A`)).status).toBe(404);
    expect((await ics(before())).status).toBe(404);
    expect(loadTestPage).not.toHaveBeenCalled();
    loadTestPage.mockResolvedValue(null);
    expect((await ics(seal())).status).toBe(404);
  });
});
