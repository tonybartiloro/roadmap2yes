import { describe, expect, it, vi } from "vitest";
import type { Db } from "@/features/guests/data";
import { loadInvites, parseSettings, saveSettings, saveText, sentOnLink } from "./data";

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
      weddingMusic: null,
      partyMusic: null,
      saveTheDateMusic: null,
      version: 3,
    });
  });

  it("the music of each use; a track this app does not know is none, and the rest stays", () => {
    const read = parseSettings({
      ...SETTINGS,
      wedding_music: "canone",
      party_music: "valzer-nuovo",
      save_the_date_music: null,
    });
    expect(read).toMatchObject({
      weddingMusic: "canone",
      partyMusic: null,
      saveTheDateMusic: null,
      weddingStyle: "fioritura",
    });
  });

  it("a time with seconds loses them; anything unknown is refused", () => {
    expect(parseSettings({ ...SETTINGS, ceremony_time: "16:30:00" })?.ceremonyTime).toBe("16:30");
    expect(parseSettings({ ...SETTINGS, wedding_style: "luci" })).toBeNull();
    expect(parseSettings({ ...SETTINGS, wedding_palette: 6 })).toBeNull();
    expect(parseSettings(null)).toBeNull();
  });
});

describe("sentOnLink (REV3-7)", () => {
  const sent = (shared_at: string | null, ...invite_marks: string[]) => sentOnLink({ shared_at, invite_marks });
  const SHARE = "2026-12-20T10:00:00.000001+00:00";
  const MARK = "2026-12-20T10:00:00.004211+00:00";
  const LATER = "2026-12-23T09:00:00+00:00";

  it("a send of release 2 writes the share and the mark together: sent, also after a later download", () => {
    expect(sent(SHARE, MARK)).toBe(true);
    expect(sent(SHARE, MARK, LATER)).toBe(true);
  });

  it("a download without L'ho mandato writes only the mark: not sent", () => {
    expect(sent(null, MARK)).toBe(false);
    // shared before the invitations existed, opened by a download since
    expect(sent(SHARE, LATER)).toBe(false);
  });

  it("no mark, no invitation", () => {
    expect(sent(SHARE)).toBe(false);
    expect(sentOnLink({ shared_at: SHARE, invite_marks: null })).toBe(false);
  });

  it("loadInvites counts only those", async () => {
    const answers: Record<string, unknown[]> = {
      rsvp_links: [
        { id: "sent", shared_at: SHARE, invite_marks: [MARK] },
        { id: "opened", shared_at: null, invite_marks: [MARK] },
      ],
    };
    const from = (table: string) => {
      const list = { data: answers[table] ?? [], error: null };
      const query: Record<string, unknown> = {
        maybeSingle: async () => ({ data: null, error: null }),
        then: (done: (value: unknown) => unknown) => Promise.resolve(list).then(done),
      };
      for (const step of ["select", "in", "eq", "not", "is", "order", "range"]) query[step] = () => query;
      return query;
    };
    expect((await loadInvites({ from } as unknown as Db))?.openLinkIds).toEqual(["sent"]);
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
