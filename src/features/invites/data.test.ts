import { describe, expect, it, vi } from "vitest";
import type { Db } from "@/features/guests/data";
import { parseSettings, saveSettings, saveText } from "./data";

const rpc = (result: { data?: unknown; error?: { code?: string; message?: string; details?: string } | null }) =>
  ({ rpc: vi.fn().mockResolvedValue({ data: null, error: null, ...result }) }) as unknown as Db & { rpc: ReturnType<typeof vi.fn> };

const SETTINGS = {
  wedding_style: "fioritura",
  wedding_palette: 2,
  party_style: "luci",
  party_palette: 4,
  ceremony_time: "16:30",
  party_time: null,
  first_partner: 2,
  version: 3,
};

describe("parseSettings", () => {
  it("reads what the database function returns", () => {
    expect(parseSettings(SETTINGS)).toEqual({
      weddingStyle: "fioritura",
      weddingPalette: 2,
      partyStyle: "luci",
      partyPalette: 4,
      ceremonyTime: "16:30",
      partyTime: null,
      firstPartner: 2,
      version: 3,
    });
  });

  it("a time with seconds loses them; anything unknown is refused", () => {
    expect(parseSettings({ ...SETTINGS, ceremony_time: "16:30:00" })?.ceremonyTime).toBe("16:30");
    expect(parseSettings({ ...SETTINGS, wedding_style: "luci" })).toBeNull();
    expect(parseSettings({ ...SETTINGS, wedding_palette: 5 })).toBeNull();
    expect(parseSettings(null)).toBeNull();
  });
});

describe("saveSettings", () => {
  it("sends the version seen and the fields", async () => {
    const db = rpc({ data: SETTINGS });
    const result = await saveSettings(db, 2, { wedding_style: "fioritura" });
    expect(db.rpc).toHaveBeenCalledWith("invite_settings_save", { p_expected_version: 2, p_fields: { wedding_style: "fioritura" } });
    expect(result.ok && result.settings.version).toBe(3);
  });

  it("a newer version is changed_elsewhere, a lost permission is forbidden, the rest a fixed text", async () => {
    expect(await saveSettings(rpc({ error: { code: "P0001", message: "changed_elsewhere" } }), 0, {})).toEqual({
      ok: false,
      code: "changed_elsewhere",
    });
    expect(await saveSettings(rpc({ error: { code: "42501", message: "x" } }), 0, {})).toMatchObject({ code: "forbidden" });
    const other = await saveSettings(rpc({ error: { code: "XX000", message: "secret detail" } }), 0, {});
    expect(other).toMatchObject({ ok: false, code: "error", message: "Non sono riuscito a salvare. Riprova." });
  });
});

describe("saveText", () => {
  it("returns the saved value and its version", async () => {
    const db = rpc({ data: { event: "wedding", field: "phrase", value: "Ciao {nomi}", version: 2 } });
    expect(await saveText(db, { event: "wedding", field: "phrase", version: 1, value: "Ciao {nomi}" })).toEqual({
      ok: true,
      value: "Ciao {nomi}",
      version: 2,
    });
  });

  it("reads the field and reason of an invalid text", async () => {
    const db = rpc({ error: { code: "P0001", message: "invalid_text", details: "phrase:too_long" } });
    expect(await saveText(db, { event: "wedding", field: "phrase", version: 0, value: "x" })).toEqual({
      ok: false,
      code: "invalid_text",
      field: "phrase",
      reason: "too_long",
    });
  });
});
