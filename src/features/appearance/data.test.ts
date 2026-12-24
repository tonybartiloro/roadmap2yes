import { describe, expect, it } from "vitest";
import { readSavedThemeName, saveTheme, type Db } from "./data";

function fakeDb(saved: string | null = "toscana", failRead = false) {
  const written: unknown[] = [];
  const from = () => ({
    select: () => ({
      limit: () => ({
        maybeSingle: async () =>
          failRead
            ? { data: null, error: { code: "XX000" } }
            : { data: { id: "w1", theme_id: saved }, error: null },
      }),
    }),
    update: (values: unknown) => {
      written.push(values);
      return { eq: () => ({ select: async () => ({ data: [{ id: "w1" }], error: null }) }) };
    },
  });
  return { db: { from } as unknown as Db, written };
}

/** FEAT-2026-029 AC1: a page of the previous version may still send a removed name. */
describe("saveTheme", () => {
  it.each([
    "giardino",
    "essenziale",
    "art-deco",
    "velluto",
    "rosa-antico",
    "toscana",
    "boho",
    "sera",
    "vivace",
    "mediterraneo",
    "amalfi",
    "provenza",
  ])("stores %s as sent", async (name) => {
    const { db, written } = fakeDb();
    expect(await saveTheme(db, name)).toEqual({ ok: true });
    expect(written).toEqual([{ theme_id: name }]);
  });

  it.each(["", "nope", "constructor", "<script>"])(
    "refuses %j and writes nothing",
    async (name) => {
      const { db, written } = fakeDb();
      expect(await saveTheme(db, name)).toMatchObject({ ok: false, code: "invalid" });
      expect(written).toEqual([]);
    },
  );
});

describe("readSavedThemeName", () => {
  it("returns the name untranslated and writes nothing", async () => {
    const { db, written } = fakeDb("toscana");
    expect(await readSavedThemeName(db)).toBe("toscana");
    expect(written).toEqual([]);
  });

  it("is null when the read fails", async () => {
    expect(await readSavedThemeName(fakeDb("toscana", true).db)).toBeNull();
  });
});
