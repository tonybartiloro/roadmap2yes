import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/features/page/couple/types";

const reads = vi.hoisted(() => ({ page: vi.fn(), programme: vi.fn() }));
vi.mock("@/features/page/couple/data", () => ({ loadPage: reads.page }));
vi.mock("@/features/programme/data", () => ({ loadProgramme: reads.programme }));
vi.mock("@/features/invites/data", () => ({
  chosenDateAndPlace: async () => ({ data: [], error: null }),
  readDateAndPlace: async () => ({
    date: "2027-09-03",
    location: { title: "Villa dei Cipressi", comune: "Fiesole" },
  }),
  loadInvites: async () => ({
    settings: { ceremonyTime: "16:30", partyTime: "22:00", firstPartner: 2 },
  }),
}));

import { loadPreview, type PreviewOptions } from "./data";

/** Partners; every other read is empty. */
const db = {
  from: (table: string) => {
    const answer =
      table === "wedding_partners"
        ? {
            data: [
              { slot: "A", first_name: "Jolanda" },
              { slot: "B", first_name: "Tito" },
            ],
            error: null,
          }
        : { data: null, error: null };
    const chain: Record<string, unknown> = {
      select: () => chain,
      limit: () => chain,
      order: () => chain,
      range: () => chain,
      maybeSingle: async () => answer,
      then: (done: (value: unknown) => void) => done(answer),
    };
    return chain;
  },
  rpc: async () => ({ data: null, error: null }),
} as unknown as Db;

const part = (over = {}) => ({
  version: 1,
  visible: true,
  body: null,
  note: null,
  lat: null,
  lon: null,
  map: null,
  colours: [],
  confirmed: true,
  ...over,
});

const moment = (starts: string, title: string, audience: string) => ({
  id: title,
  version: 1,
  starts,
  title,
  audience,
  place: null,
  note: null,
});

beforeEach(() => {
  reads.page.mockResolvedValue({
    status: "ready",
    parts: {
      cover: part(),
      place: part({ body: "Via di prova 1" }),
      story: part({ body: "Una cena.", visible: false }),
      dress: part(),
    },
    photos: { cover: null, story: null },
  });
  reads.programme.mockResolvedValue({
    status: "ready",
    visible: true,
    moments: [
      moment("16:30", "Cerimonia", "wedding"),
      moment("22:00", "Balli", "all"),
      moment("23:00", "Spaghettata", "party"),
    ],
  });
});

async function preview(over: Partial<PreviewOptions> = {}) {
  const load = await loadPreview(
    db,
    { view: "tutto", answered: true, showOff: false, ...over },
    new Date("2027-05-01T10:00:00Z"),
  );
  if (load.status !== "ready") throw new Error(load.status);
  return load;
}

const titles = (load: Awaited<ReturnType<typeof preview>>) =>
  load.programme?.moments.map((m) => m.title);

describe("loadPreview", () => {
  it("gives a party guest only the party: its hour and its moments", async () => {
    const load = await preview({ view: "party" });
    expect(titles(load)).toEqual(["Balli", "Spaghettata"]);
    expect(load.page.invitation?.wedding).toBeNull();
    expect(load.page.invitation?.party?.time).toBe("22:00");
    expect(JSON.stringify(load)).not.toMatch(/16:30|Cerimonia/);
    expect(load.page.people.every((p) => p.party_only === true)).toBe(true);
  });

  it("gives who is invited to everything the ceremony, in the couple's order", async () => {
    const load = await preview();
    expect(titles(load)).toEqual(["Cerimonia", "Balli"]);
    expect(load.page.invitation?.party).toBeNull();
    expect(load.page.couple).toEqual(["Tito", "Jolanda"]);
  });

  it("leaves out the parts switched off, names them, and shows them only on request", async () => {
    const hidden = await preview();
    expect(hidden.info.story).toBeNull();
    expect(hidden.off).toContain("La nostra storia");
    expect(hidden.offWithContent).toBe(true);
    expect((await preview({ showOff: true })).info.story?.text).toBe("Una cena.");
  });

  it("closes the answers from date + 31, also without a deadline, as the guests' page does", async () => {
    // the wedding is 2027-09-03
    const at = async (day: string) => {
      const load = await loadPreview(
        db,
        { view: "tutto", answered: true, showOff: false },
        new Date(`${day}T10:00:00Z`),
      );
      if (load.status !== "ready") throw new Error(load.status);
      return load.page;
    };
    expect((await at("2027-10-03")).deadline).toBeNull();
    expect((await at("2027-10-04")).deadline).toEqual({ on: "2027-10-03", closed: true });
    expect((await at("2027-10-04")).gifts).toBeNull();
  });

  it("never shows a place the couple has not confirmed", async () => {
    const page = await reads.page();
    page.parts.place.confirmed = false;
    const load = await preview({ showOff: true });
    expect(load.info.place).toBeNull();
    expect(load.placeToConfirm).toBe(true);
  });
});
