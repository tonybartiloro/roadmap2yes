import { describe, expect, it } from "vitest";
import { hasPhotos, loadPhotos } from "./data";
import { fakeDb, fileRow, type FakeData } from "./fake-db";
import { readQuery } from "./model";

const NOW = new Date("2027-06-12T20:00:00Z");

const world = (over: FakeData = {}): FakeData => ({
  tables: {
    photo_settings: [
      { version: 3, enabled: true, stopped: false, max_total_mb: null, qr_id: null },
    ],
    photo_services: [{ id: "s1", state: "on", failed_code: null }],
    photos: [
      fileRow("p1", { uploader_id: "u1", created_at: "2027-06-12T18:00:00Z" }),
      fileRow("p2", { uploader_id: "u2", kind: "video", created_at: "2027-06-12T19:00:00Z" }),
      fileRow("p3", { uploader_id: "u3", trial: true }),
      fileRow("p4", { state: "uploading", finished_at: null }),
    ],
    photo_uploaders: [
      { id: "u1", name: "Anna", guest_id: null, trial: false, created_at: "1" },
      { id: "u2", name: "Anna", guest_id: null, trial: false, created_at: "2" },
      { id: "u3", name: "Anna", guest_id: null, trial: true, created_at: "0" },
    ],
  },
  rpc: {
    photo_overview: {
      usable: true,
      window: { opens_on: "2027-06-11", closes_on: "2027-07-12" },
      services: [{ id: "s1", state: "on", files: 3, bytes: 3000, room: 5000 }],
      uploaders: [
        { id: "u1", from: "qr", files: 1, blocked: false, trial: false },
        { id: "u2", from: "qr", files: 1, blocked: true, trial: false },
        { id: "u3", from: "qr", files: 1, blocked: false, trial: true },
      ],
    },
  },
  ...over,
});

const load = async (data: FakeData, query = {}) => {
  const page = await loadPhotos(fakeDb(data), NOW, readQuery(query), true);
  if (page.kind !== "ok") throw new Error("not ok");
  return page;
};

describe("what the photos page reads (AC7, BR5, BR12)", () => {
  it("counts without the trial, numbers the second Anna and skips unfinished uploads", async () => {
    const page = await load(world());

    expect(page.counts).toMatchObject({ photos: 1, videos: 1, trial: 1, people: 2 });
    expect(page.items.map((i) => i.id)).toEqual(["p2", "p1", "p3"]);
    expect(page.items.map((i) => i.name)).toEqual(["Anna (2)", "Anna", "Anna"]);
    expect(page.people.map((p) => [p.name, p.blocked])).toEqual([
      ["Anna", false], // the trial one, older: it does not number the real ones
      ["Anna", false],
      ["Anna (2)", true],
    ]);
    expect(page.space).toEqual({ used: 3000, left: 5000 });
    expect(page.items[0]!.thumb).toMatch(/^\/foto\/dati\//);
    expect(page.first).toBe(false);
  });

  it("filters by kind and person", async () => {
    expect((await load(world(), { tipo: "video" })).items.map((i) => i.id)).toEqual(["p2"]);
    expect((await load(world(), { tipo: "foto" })).total).toBe(2);
  });

  it("calls a file of a space that does not answer unreachable, not a full one", async () => {
    const failing = (code: string) =>
      load(
        world({
          ...world(),
          tables: {
            ...world().tables,
            photo_services: [{ id: "s1", state: "on", failed_code: code }],
          },
        }),
      );
    expect((await failing("B5-RETE")).items[0]!.unreachable).toBe(true);
    expect((await failing("B5-PIENO")).items[0]!.unreachable).toBe(false);
  });

  it("with no space and no file shows only the invitation, ignoring a connection in progress", async () => {
    const page = await load(
      world({
        tables: { photo_services: [{ id: "s9", state: "off", failed_code: null }] },
        rpc: {
          photo_overview: { usable: false, window: null, services: [], uploaders: [] },
        },
      }),
    );
    expect(page).toMatchObject({ first: true, connected: false, items: [] });
  });

  it("is unavailable, and the tab hidden, on a database without the photos", async () => {
    const old = world({
      errors: {
        photo_overview: { code: "PGRST202", message: "no function" },
        photo_settings: { code: "PGRST205", message: "no table" },
      },
    });
    await expect(loadPhotos(fakeDb(old), NOW, readQuery({}), true)).resolves.toEqual({
      kind: "unavailable",
    });
    await expect(hasPhotos(fakeDb(old))).resolves.toBe(false);
    await expect(hasPhotos(fakeDb(world()))).resolves.toBe(true);
  });

  it("does not hide a real failure", async () => {
    const broken = world({ errors: { photo_overview: { code: "57014", message: "timeout" } } });
    await expect(loadPhotos(fakeDb(broken), NOW, readQuery({}), true)).rejects.toMatchObject({
      code: "57014",
    });
  });

  const waiting = () => {
    const base = world();
    return world({
      tables: {
        ...base.tables,
        photos: [
          ...base.tables!.photos!,
          fileRow("old", {
            uploader_id: "u1",
            state: "hidden",
            hidden_why: "review",
            to_decide: true,
            created_at: "2027-06-12T10:00:00Z",
          }),
        ],
      },
    });
  };

  it("puts what waits for a decision first, counts it and filters it (AC11)", async () => {
    const page = await load(waiting());
    expect(page.moderation).toBe(true);
    expect(page.counts.decide).toBe(1);
    expect(page.items[0]).toMatchObject({ id: "old", sight: "review" });
    expect(page.items[1]).toMatchObject({ id: "p2", sight: "visible" });
    expect((await load(waiting(), { tipo: "da-decidere" })).items.map((i) => i.id)).toEqual([
      "old",
    ]);
  });

  it("on the old schema reads without the new columns and offers no new command", async () => {
    const page = await load(
      { ...world(), missing: ["hidden_why", "shown_at", "to_decide"] },
      { tipo: "da-decidere" },
    );
    expect(page.moderation).toBe(false);
    expect(page.counts.decide).toBe(0);
    expect(page.items.map((i) => i.id)).toEqual(["p2", "p1", "p3"]);
    expect(page.items.every((i) => i.sight === null)).toBe(true);
  });

  it("names a person of a personal link from the guest list, also a second Anna (BR5, BR8)", async () => {
    const base = world();
    const page = await load(
      world({
        tables: {
          ...base.tables,
          photo_uploaders: [
            { id: "u1", name: null, guest_id: "g1", trial: false, created_at: "1" },
            { id: "u2", name: null, guest_id: null, trial: false, created_at: "2" },
            { id: "u3", name: "Anna", guest_id: null, trial: true, created_at: "0" },
          ],
          guests: [{ id: "g1", first_name: "Marta", last_name: "Rossi" }],
        },
        rpc: {
          photo_overview: {
            usable: true,
            window: { opens_on: "2027-06-11", closes_on: "2027-07-12" },
            services: [{ id: "s1", state: "on", files: 3, bytes: 3000, room: 5000 }],
            uploaders: [
              { id: "u1", from: "link", files: 1, blocked: false, trial: false },
              { id: "u2", from: "link", files: 1, blocked: false, trial: false },
            ],
          },
        },
      }),
    );
    expect(page.items.find((i) => i.id === "p1")!.name).toBe("Marta Rossi");
    expect(page.items.find((i) => i.id === "p2")!.name).toBe("Un ospite");
    expect(page.people.map((p) => [p.name, p.from, p.typed])).toEqual([
      ["Marta Rossi", "link", ""],
      ["Un ospite", "link", ""],
    ]);
  });
});
