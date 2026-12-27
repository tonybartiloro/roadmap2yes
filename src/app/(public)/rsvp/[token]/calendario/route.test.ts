import { beforeEach, describe, expect, it, vi } from "vitest";

const load = vi.fn();
const info = vi.fn();
const image = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/features/rsvp/public-rpc", () => ({
  rsvpLoadPage: (...args: unknown[]) => load(...args),
  rsvpLoadInfo: (...args: unknown[]) => info(...args),
  rsvpLoadImage: (...args: unknown[]) => image(...args),
}));
vi.mock("@/lib/clock", () => ({ getNow: async () => new Date("2027-05-01T10:00:00.000Z") }));
vi.mock("@/lib/app-config", () => ({ readSiteUrl: () => "https://example.test" }));

const { GET: calendar } = await import("./route");
const { GET: photo } = await import("../immagine/[file]/route");

const TOKEN = "C".repeat(43);
const part = (time: string) => ({ style: "ceralacca", palette: 1, phrase: null, time });
const person = (first_name: string, party_only?: true) => ({
  first_name,
  ...(party_only ? { party_only } : {}),
});
const page = (people: unknown[], over: Record<string, unknown> = {}) => ({
  state: "ok",
  page: {
    couple: ["Jolanda", "Tito"],
    date: "2027-09-04",
    location: { name: "Villa dei Cipressi", comune: "Fiesole" },
    people,
    invitation: { first: 2, people: [], wedding: part("16:30"), party: part("22:30") },
    ...over,
  },
});
const ask = async (query = "") =>
  calendar(new Request(`https://example.test/rsvp/${TOKEN}/calendario${query}`), {
    params: Promise.resolve({ token: TOKEN }),
  });

beforeEach(() => {
  load.mockReset();
  info.mockReset().mockResolvedValue(null);
  image.mockReset().mockResolvedValue(null);
});

describe("GET /rsvp/{token}/calendario (FEAT-2026-039)", () => {
  it("is a calendar Safari opens, with the order of the invitation and never the token as UID", async () => {
    load.mockResolvedValue(page([person("Anna")]));
    const res = await ask("?per=wedding");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe('inline; filename="matrimonio.ics"');
    const text = (await res.text()).replace(/\r\n /g, "");
    expect(text).toContain("SUMMARY:Matrimonio di Tito e Jolanda");
    expect(text).toContain("LOCATION:Villa dei Cipressi\\, Fiesole");
    expect(text).toContain(`URL:https://example.test/rsvp/${TOKEN}`);
    const uid = /UID:(.*)\r\n/.exec(text)![1]!;
    expect(uid).not.toContain(TOKEN);
    expect(await (await ask()).text()).toContain(`UID:${uid}`);
  });

  it("party guests only get the party, whatever they ask", async () => {
    load.mockResolvedValue(page([person("Paolo", true)]));
    for (const query of ["", "?per=wedding", "?per=matrimonio", "?per=party"]) {
      const text = await (await ask(query)).text();
      expect(text).toContain("SUMMARY:Party di Tito e Jolanda");
      expect(text).toContain("DTSTART:20270904T203000Z");
      expect(text).not.toContain("T143000Z");
    }
  });

  it("a mixed link gives the wedding, and the party when asked", async () => {
    load.mockResolvedValue(page([person("Anna"), person("Paolo", true)]));
    expect(await (await ask()).text()).toContain("DTSTART:20270904T143000Z");
    expect(await (await ask("?per=party")).text()).toContain("DTSTART:20270904T203000Z");
  });

  it("with nobody of the party only, ?per=party is as absent", async () => {
    load.mockResolvedValue(page([person("Anna")]));
    expect(await (await ask("?per=party")).text()).toContain("SUMMARY:Matrimonio");
  });

  it("without a sent invitation is the whole day", async () => {
    load.mockResolvedValue(page([person("Anna")], { invitation: null }));
    expect(await (await ask()).text()).toContain("DTSTART;VALUE=DATE:20270904");
  });

  it("a dead link and a wedding without a date are the same neutral 404", async () => {
    load.mockResolvedValue({ state: "neutral" });
    const dead = await ask();
    load.mockResolvedValue(page([person("Anna")], { date: null }));
    const undated = await ask();
    expect([dead.status, undated.status]).toEqual([404, 404]);
    expect(await dead.text()).toBe(await undated.text());
  });

  it("says so when the database does not answer", async () => {
    load.mockResolvedValue({ state: "retry" });
    expect((await ask()).status).toBe(503);
  });
});

describe("GET /rsvp/{token}/immagine/{file} (FEAT-2026-039)", () => {
  const get = (file: string, token = TOKEN) =>
    photo(new Request("https://example.test/x"), { params: Promise.resolve({ token, file }) });

  it("serves the photo, kept by the browser for ever", async () => {
    image.mockResolvedValue(new Uint8Array([255, 216]));
    const res = await get("story-small-0a1b2c3d.jpg");
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(res.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([255, 216]));
    expect(image).toHaveBeenCalledWith(
      expect.objectContaining({ slot: "story", size: "small", stamp: "0a1b2c3d" }),
    );
  });

  it("answers an empty 404 for anything else, asking the database only for a good name", async () => {
    for (const [file, token] of [
      ["cover-large-0A1B2C3D.jpg", TOKEN],
      ["cover-huge-0a1b2c3d.jpg", TOKEN],
      ["cover-large-0a1b2c3d.png", TOKEN],
      ["cover-large-0a1b2c3d.jpg", "short"],
    ] as const) {
      const res = await get(file, token);
      expect([res.status, await res.text()]).toEqual([404, ""]);
    }
    expect(image).not.toHaveBeenCalled();
    expect((await get("cover-large-0a1b2c3d.jpg")).status).toBe(404);
  });
});
