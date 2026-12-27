import { describe, expect, it, vi } from "vitest";
import { MAP_LAYERS } from "@/domain/page/contract";
import { jpegSize, savePhoto, savePlace, saveStory } from "./data";
import { schemas } from "./schemas";
import type { Db } from "./types";

/** SOI, a frame header of 300x200, an empty scan and EOI. */
const jpeg = (extra: number[] = []) =>
  new Uint8Array([
    0xff,
    0xd8,
    ...extra,
    0xff,
    0xc0,
    0x00,
    0x0b,
    0x08,
    0x00,
    0xc8,
    0x01,
    0x2c,
    0x01,
    0x01,
    0x11,
    0x00,
    0xff,
    0xda,
    0x00,
    0x08,
    0x01,
    0x01,
    0x00,
    0x00,
    0x3f,
    0x00,
    0x12,
    0x34,
    0xff,
    0xd9,
  ]);

/** APP1 with an EXIF header: where the camera writes the position. */
const EXIF = [0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00];

function fakeDb(stored: Record<string, unknown> | null) {
  const rpc = vi.fn(async (name: string) =>
    name === "map_take"
      ? { data: { ok: false, reason: "limit" }, error: null }
      : { data: { version: 3, stamp: "0a0b0c0d" }, error: null },
  );
  const from = vi.fn(() => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: stored, error: null }) }) }),
  }));
  return { db: { rpc, from } as unknown as Db, rpc };
}

const saved = (rpc: ReturnType<typeof fakeDb>["rpc"]) =>
  (rpc.mock.calls as unknown as [string, { p_fields: Record<string, unknown> }][]).find(
    ([name]) => name === "wedding_page_save",
  )![1].p_fields;

const INPUT = { version: 2, address: "Via di prova 1", note: null, location: "luogo-1" };

describe("savePlace", () => {
  it("keeps the drawing when the point has not moved, without asking for another", async () => {
    const stored = { version: 2, lat: 43.8, lon: 11.29, map: null };
    const map = {
      v: 1,
      center: { lat: 43.8, lon: 11.29 },
      metres: 1600,
      w: 720,
      h: 441,
      paths: Object.fromEntries(MAP_LAYERS.map((layer) => [layer, ""])),
      labels: [],
    };
    const { db, rpc } = fakeDb({ ...stored, map });
    await savePlace(db, "u", { ...INPUT, point: { lat: 43.8, lon: 11.29 } });
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(["wedding_page_save"]);
    expect(saved(rpc)).not.toHaveProperty("map");
  });

  it("never leaves the old drawing under a new point", async () => {
    const { db, rpc } = fakeDb({ version: 2, lat: 43.8, lon: 11.29, map: {} });
    const result = await savePlace(db, "u", { ...INPUT, point: { lat: 43.9, lon: 11.3 } }, {});
    expect(result).toMatchObject({ ok: true, data: { version: 3, map: null } });
    expect(saved(rpc)).toMatchObject({ lat: 43.9, lon: 11.3, map: null });
  });

  it("removes the point", async () => {
    const { db, rpc } = fakeDb(null);
    await savePlace(db, "u", { ...INPUT, point: null });
    expect(saved(rpc)).toEqual({
      body: "Via di prova 1",
      note: null,
      lat: null,
      lon: null,
      location: "luogo-1",
    });
  });

  it("says the location moved, and opens no dialog, when the part itself did not change", async () => {
    const row = { version: 2, body: "La stessa", note: null, lat: null, lon: null, colours: [] };
    const { db } = fakeDb(row);
    vi.mocked(db.rpc).mockResolvedValue({
      data: null,
      error: { code: "P0001", message: "changed_elsewhere" },
    } as never);
    expect(await savePlace(db, "u", { ...INPUT, point: null })).toMatchObject({
      ok: false,
      code: "location_changed",
    });
  });
});

describe("conflict", () => {
  it("compares only the fields of the form that was open", async () => {
    const row = { version: 4, body: "La sua", note: null, lat: null, lon: null, colours: [] };
    const { db } = fakeDb(row);
    vi.mocked(db.rpc).mockResolvedValue({
      data: null,
      error: { message: "changed_elsewhere" },
    } as never);
    const result = await saveStory(db, "u", { version: 3, body: "La mia" });
    expect(result).toMatchObject({ code: "conflict" });
    const { conflict } = result as unknown as { conflict: { current: unknown } };
    expect(conflict.current).toEqual({ body: "La sua", version: 4 });
  });
});

describe("photos", () => {
  it("reads the size of a JPEG", () => {
    expect(jpegSize(jpeg())).toEqual({ width: 300, height: 200 });
    expect(jpegSize(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it("refuses a photo that still says where it was taken", async () => {
    const { db, rpc } = fakeDb(null);
    const input = { slot: "cover" as const, version: 0, small: jpeg() };
    expect(await savePhoto(db, "u", { ...input, large: jpeg(EXIF) })).toMatchObject({
      ok: false,
    });
    expect(await savePhoto(db, "u", { ...input, large: jpeg(), small: jpeg(EXIF) })).toMatchObject({
      ok: false,
    });
    expect(rpc).not.toHaveBeenCalled();
    expect(await savePhoto(db, "u", { ...input, large: jpeg() })).toMatchObject({
      ok: true,
      data: { stamp: "0a0b0c0d", width: 300, height: 200 },
    });
  });
});

describe("shapes", () => {
  it("takes on the server what the form already parsed, empty fields included", () => {
    const place = { version: 0, address: "Via di prova 1", note: "", point: null, location: null };
    const sent = schemas.place.parse(place);
    expect(schemas.place.parse(sent)).toEqual(sent);
    const story = schemas.story.parse({ version: 1, body: " " });
    expect(schemas.story.parse(story)).toEqual({ version: 1, body: null });
    const dress = schemas.dress.parse({ version: 1, body: "", colours: [] });
    expect(schemas.dress.safeParse(dress).success).toBe(true);
  });

  it("trims the texts, empties to null, and wants a name for every colour", () => {
    expect(schemas.story.parse({ version: 0, body: "  \r\n " }).body).toBeNull();
    const dress = (name: string) =>
      schemas.dress.safeParse({ version: 0, body: "", colours: [{ name, hex: "#A62D02" }] });
    expect(dress(" ").success).toBe(false);
    expect(dress("Papavero").success).toBe(true);
  });
});
