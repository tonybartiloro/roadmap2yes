import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));

const { rsvpGate, rsvpGiftChoose, rsvpLoadTestImage, rsvpLoadTestPage, rsvpLoadImage, rsvpLoadInfo, rsvpLoadPage, rsvpLoadProgramme, rsvpSubmit } =
  await import("./public-rpc");
const { hashRsvpToken } = await import("./token");
const { rsvpIpKey } = await import("./limiter");

const TOKEN = "B".repeat(43);
const NOW = new Date("2027-05-01T10:00:00.000Z");
const ANSWERS = [{ id: "p1", status: "yes" as const, diet: [], diet_note: null, seen_at: null }];
const PERSON = {
  id: "p1",
  first_name: "Anna",
  last_name: null,
  category: "adult",
  status: null,
  diet: [],
  diet_note: null,
  answered_at: null,
};

let logs: ReturnType<typeof vi.spyOn>[];

beforeEach(() => {
  vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_fake_for_the_rsvp_ip_key_0123456789");
  rpc.mockReset();
  logs = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
    vi.spyOn(console, m).mockImplementation(() => undefined),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const noLogs = () => logs.forEach((spy) => expect(spy).not.toHaveBeenCalled());

describe("rsvpLoadProgramme (FEAT-2026-037)", () => {
  const YES = [{ ...PERSON, category: "adult" as const, status: "yes" as const }];
  const MOMENT = { starts: "16:30", title: "Cerimonia", place: null, note: null, for: null };
  const read = () => rsvpLoadProgramme({ token: TOKEN, people: YES, now: NOW });
  const answer = (value: unknown) =>
    rpc.mockReturnValue({ abortSignal: () => Promise.resolve(value) });

  it("asks with the token hash and the server clock, and rebuilds what comes back", async () => {
    answer({ data: { ok: true, programme: { moments: [{ ...MOMENT, id: "x" }] } }, error: null });
    expect(await read()).toEqual({ moments: [MOMENT] });
    expect(rpc).toHaveBeenCalledWith("rsvp_programme", {
      p_token_hash: hashRsvpToken(TOKEN),
      p_now: NOW.toISOString(),
    });
    noLogs();
  });

  it("nobody with a yes, or a malformed token: null and no call", async () => {
    for (const status of [null, "no" as const]) {
      const people = [{ ...YES[0]!, status }];
      expect(await rsvpLoadProgramme({ token: TOKEN, people, now: NOW })).toBeNull();
    }
    expect(await rsvpLoadProgramme({ token: "short", people: YES, now: NOW })).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["hidden", { ok: true, programme: null }],
    ["a dead link", { ok: false }],
  ])("%s: null", async (_, data) => {
    answer({ data, error: null });
    expect(await read()).toBeNull();
    noLogs();
  });

  it.each([
    ["a database error", () => answer({ data: null, error: { code: "PGRST202", message: TOKEN } })],
    ["an odd answer", () => answer({ data: "boh", error: null })],
    [
      "a timeout or a network failure",
      () => rpc.mockReturnValue({ abortSignal: () => Promise.reject(new Error(TOKEN)) }),
    ],
  ])("%s: not read (undefined), with one fixed line and no data", async (_, arrange) => {
    arrange();
    expect(await read()).toBeUndefined();
    const calls = logs.flatMap((spy) => spy.mock.calls);
    expect(calls).toEqual([["[rsvp] programme:not_read"]]);
  });
});

describe("rsvpLoadInfo and rsvpLoadImage (FEAT-2026-039)", () => {
  const answer = (value: unknown) =>
    rpc.mockReturnValue({ abortSignal: () => Promise.resolve(value) });
  const info = () => rsvpLoadInfo({ token: TOKEN, now: NOW });
  const IMAGE = { token: TOKEN, ip: "203.0.113.7", slot: "cover", size: "small", stamp: "0a1b2c3d" } as const;
  const image = () => rsvpLoadImage({ ...IMAGE, now: NOW });

  it("asks with the token hash and keeps only the known keys", async () => {
    answer({
      data: { ok: true, info: { place: { address: "Via Vecchia 1", secret: "x" }, extra: 1 } },
      error: null,
    });
    expect(await info()).toEqual({
      cover: null,
      place: { address: "Via Vecchia 1", note: null, lat: null, lon: null, map: null },
      story: null,
      dress: null,
    });
    expect(rpc).toHaveBeenCalledWith("rsvp_info", {
      p_token_hash: hashRsvpToken(TOKEN),
      p_now: NOW.toISOString(),
    });
    noLogs();
  });

  it("gives the bytes of a photo, asked with the key of the address", async () => {
    answer({ data: { ok: true, data: Buffer.from([255, 216, 255]).toString("base64") }, error: null });
    expect(await image()).toEqual(new Uint8Array([255, 216, 255]));
    expect(rpc).toHaveBeenCalledWith("rsvp_info_image", {
      p_token_hash: hashRsvpToken(TOKEN),
      p_ip_key: rsvpIpKey("sb_secret_fake_for_the_rsvp_ip_key_0123456789", IMAGE.ip),
      p_slot: "cover",
      p_size: "small",
      p_stamp: "0a1b2c3d",
      p_now: NOW.toISOString(),
    });
    noLogs();
  });

  it("a dead link or a missing photo is null, with no line", async () => {
    for (const data of [{ ok: false }, { ok: true, data: null }]) {
      answer({ data, error: null });
      expect(await image()).toBeNull();
    }
    answer({ data: { ok: false }, error: null });
    expect(await info()).toBeNull();
    noLogs();
  });

  it.each([
    ["an old database", () => answer({ data: null, error: { code: "PGRST202", message: TOKEN } })],
    [
      "a timeout",
      () => rpc.mockReturnValue({ abortSignal: () => Promise.reject(new Error(TOKEN)) }),
    ],
  ])("%s: null, with fixed lines and no data", async (_, arrange) => {
    arrange();
    expect(await info()).toBeNull();
    expect(await image()).toBeNull();
    expect(logs.flatMap((spy) => spy.mock.calls)).toEqual([
      ["[rsvp] info:not_read"],
      ["[rsvp] image:not_read"],
    ]);
  });

  it("a malformed token never reaches the database", async () => {
    expect(await rsvpLoadInfo({ token: "short", now: NOW })).toBeNull();
    expect(await rsvpLoadImage({ ...IMAGE, token: "short", now: NOW })).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("rsvpLoadTestPage and rsvpLoadTestImage (FEAT-2026-039)", () => {
  const answer = (value: unknown) =>
    rpc.mockReturnValue({ abortSignal: () => Promise.resolve(value) });
  const WEDDING = "0b54c1de-8a2f-4f7e-9c61-3d2a5e7f9012";
  const read = () => rsvpLoadTestPage({ weddingId: WEDDING, party: true, now: NOW });
  const image = () => rsvpLoadTestImage({ weddingId: WEDDING, slot: "story", size: "large", stamp: "0a1b2c3d" });

  it("asks by wedding and kind of guest, and keeps only the known keys", async () => {
    answer({
      data: {
        ok: true,
        date: "2027-06-12",
        location: { name: "Villa dei Cipressi", comune: "Fiesole", secret: 1 },
        deadline: null,
        gifts: null,
        info: {},
        programme: null,
        photos: { state: "not_open", opens_on: "2027-06-11", closes_on: "x", gallery: null },
        extra: 1,
      },
      error: null,
    });
    expect(await read()).toEqual({
      date: "2027-06-12",
      location: { name: "Villa dei Cipressi", comune: "Fiesole" },
      deadline: null,
      gifts: null,
      info: { cover: null, place: null, story: null, dress: null },
      programme: null,
      photos: { state: "not_open", opensOn: "2027-06-11", gallery: false },
    });
    expect(rpc).toHaveBeenCalledWith("test_page", { p_wedding: WEDDING, p_party: true, p_now: NOW.toISOString() });
    noLogs();
  });

  it("a wedding that is not there is null, with no line", async () => {
    answer({ data: { ok: false }, error: null });
    expect(await read()).toBeNull();
    noLogs();
  });

  it("a database without the functions is null, with fixed lines and no data", async () => {
    answer({ data: null, error: { code: "PGRST202", message: WEDDING } });
    expect(await read()).toBeNull();
    expect(await image()).toBeNull();
    expect(logs.flatMap((spy) => spy.mock.calls)).toEqual([["[rsvp] test:not_read"], ["[rsvp] test:not_read"]]);
  });

  it("gives the bytes of a photo", async () => {
    answer({ data: { ok: true, data: Buffer.from([255, 216, 255]).toString("base64") }, error: null });
    expect(await image()).toEqual(new Uint8Array([255, 216, 255]));
    expect(rpc).toHaveBeenCalledWith("test_page_image", {
      p_wedding: WEDDING,
      p_slot: "story",
      p_size: "large",
      p_stamp: "0a1b2c3d",
    });
  });
});

describe("rsvpSubmit", () => {
  it("passes p_ip_key: null explicitly when there is no IP (no default in SQL)", async () => {
    rpc.mockResolvedValue({
      data: { ok: true, people: [PERSON], changed_meanwhile: [] },
      error: null,
    });
    await rsvpSubmit({ token: TOKEN, ip: null, answers: ANSWERS, now: NOW });
    const args = rpc.mock.calls[0]?.[1] as Record<string, unknown>;
    expect("p_ip_key" in args).toBe(true);
    expect(args["p_ip_key"]).toBeNull();
    expect(args["p_token_hash"]).toBe(hashRsvpToken(TOKEN));
    expect(args["p_now"]).toBe(NOW.toISOString());
  });

  it("projects the people of a submit to the AC3 keys too (REV-117)", async () => {
    rpc.mockResolvedValue({
      data: { ok: true, people: [{ ...PERSON, email: "a@example.test" }], changed_meanwhile: [] },
      error: null,
    });
    const result = await rsvpSubmit({ token: TOKEN, ip: null, answers: ANSWERS, now: NOW });
    expect(JSON.stringify(result)).not.toContain("example.test");
  });

  it("passes the keyed digest of the IP, never the IP", async () => {
    rpc.mockResolvedValue({ data: { ok: false }, error: null });
    await rsvpSubmit({ token: TOKEN, ip: "203.0.113.7", answers: ANSWERS, now: NOW });
    const args = rpc.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(args["p_ip_key"]).toBe(rsvpIpKey(process.env["SUPABASE_SECRET_KEY"]!, "203.0.113.7"));
    expect(JSON.stringify(args)).not.toContain("203.0.113.7");
  });

  it("maps the DB answers to closed states", async () => {
    rpc.mockResolvedValueOnce({
      data: { ok: true, people: [PERSON], changed_meanwhile: ["p1"] },
      error: null,
    });
    expect(await rsvpSubmit({ token: TOKEN, ip: null, answers: ANSWERS, now: NOW })).toEqual({
      state: "ok",
      people: [PERSON],
      changedMeanwhile: ["p1"],
    });
    rpc.mockResolvedValueOnce({ data: { ok: false }, error: null });
    expect(await rsvpSubmit({ token: TOKEN, ip: null, answers: ANSWERS, now: NOW })).toEqual({
      state: "neutral",
    });
    rpc.mockResolvedValueOnce({
      data: { ok: false, blocked: true, retry_after_seconds: 12.2 },
      error: null,
    });
    expect(await rsvpSubmit({ token: TOKEN, ip: null, answers: ANSWERS, now: NOW })).toEqual({
      state: "blocked",
      retryAfterSeconds: 13,
    });
  });

  it("maps a late submit to the closed state with the saved people and nothing else", async () => {
    const answer = () => rsvpSubmit({ token: TOKEN, ip: null, answers: ANSWERS, now: NOW });
    rpc.mockResolvedValueOnce({
      data: {
        ok: false,
        closed: true,
        deadline: { on: "2027-04-30", closed: true },
        people: [{ ...PERSON, email: "a@example.test" }],
      },
      error: null,
    });
    const result = await answer();
    expect(result).toEqual({ state: "closed", deadlineOn: "2027-04-30", people: [PERSON] });
    expect(JSON.stringify(result)).not.toContain("example.test");
    // Malformed closed answers are a generic retry, never a half view.
    for (const data of [
      { ok: false, closed: true, people: [PERSON] },
      { ok: false, closed: true, deadline: { on: "2027-04-30", closed: true } },
      { ok: false, closed: true, deadline: null, people: [PERSON] },
    ]) {
      rpc.mockResolvedValueOnce({ data, error: null });
      expect(await answer()).toEqual({ state: "retry" });
    }
  });

  it("invalid_answers is its own state; every other error (NUL, unknown) is a generic retry", async () => {
    const answer = () => rsvpSubmit({ token: TOKEN, ip: null, answers: ANSWERS, now: NOW });
    rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "invalid_answers" } });
    expect(await answer()).toEqual({ state: "invalid" });
    rpc.mockResolvedValueOnce({
      data: null,
      error: {
        code: "22P05",
        message: "unsupported Unicode escape sequence \\u0000 cannot be converted to text",
      },
    });
    expect(await answer()).toEqual({ state: "retry" });
    rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "invalid_key" } });
    expect(await answer()).toEqual({ state: "retry" });
    rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000", message: "boom" } });
    expect(await answer()).toEqual({ state: "retry" });
    rpc.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect(await answer()).toEqual({ state: "retry" });
    rpc.mockResolvedValueOnce({ data: "garbage", error: null });
    expect(await answer()).toEqual({ state: "retry" });
  });

  it("never forwards or logs Postgres messages, token, hash, IP or answers", async () => {
    const secretNote = "my-private-note";
    const message = `bad row for ${hashRsvpToken(TOKEN)} ${secretNote} 203.0.113.7 ${TOKEN}`;
    rpc.mockResolvedValue({ data: null, error: { code: "22P05", message, details: secretNote } });
    const result = await rsvpSubmit({
      token: TOKEN,
      ip: "203.0.113.7",
      answers: [{ ...ANSWERS[0]!, diet_note: secretNote }],
      now: NOW,
    });
    const text = JSON.stringify(result);
    for (const leak of [secretNote, TOKEN, "203.0.113.7", "22P05", "bad row"]) {
      expect(text).not.toContain(leak);
    }
    noLogs();
  });

  it("a malformed token never reaches the DB (QA-15)", async () => {
    for (const token of ["", "short", "A".repeat(44), `${"A".repeat(42)}!`, "é".repeat(43)]) {
      expect(await rsvpSubmit({ token, ip: null, answers: ANSWERS, now: NOW })).toEqual({
        state: "neutral",
      });
    }
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("rsvpLoadPage", () => {
  const PAGE = {
    ok: true,
    couple: ["A", "B"],
    date: null,
    location: null,
    theme_id: "giardino",
    people: [PERSON],
  };

  it("returns the page, the neutral state, or a generic retry", async () => {
    rpc.mockResolvedValueOnce({ data: PAGE, error: null });
    expect(await rsvpLoadPage({ token: TOKEN, ip: null, now: NOW })).toEqual({
      state: "ok",
      page: {
        couple: PAGE.couple,
        date: PAGE.date,
        location: PAGE.location,
        deadline: null,
        people: PAGE.people,
        gifts: null,
        invitation: null,
      },
    });
    rpc.mockResolvedValueOnce({ data: { ok: false }, error: null });
    expect(await rsvpLoadPage({ token: TOKEN, ip: null, now: NOW })).toEqual({ state: "neutral" });
    rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000", message: "secret detail" } });
    expect(await rsvpLoadPage({ token: TOKEN, ip: null, now: NOW })).toEqual({ state: "retry" });
    rpc.mockResolvedValueOnce({ data: { ok: true }, error: null });
    expect(await rsvpLoadPage({ token: TOKEN, ip: null, now: NOW })).toEqual({ state: "retry" });
    rpc.mockRejectedValueOnce(new Error("down"));
    expect(await rsvpLoadPage({ token: TOKEN, ip: null, now: NOW })).toEqual({ state: "retry" });
    noLogs();
  });

  it("returns only the AC3 keys: an extra key from the DB never reaches the caller (REV-117)", async () => {
    const dirty = {
      ...PAGE,
      couple_email: "x@example.test",
      location: { name: "Villa", comune: null, address: "secret" },
      people: [{ ...PERSON, email: "a@example.test", side: "A", diet: ["vegan", "evil"] }],
    };
    rpc.mockResolvedValueOnce({ data: dirty, error: null });
    const result = await rsvpLoadPage({ token: TOKEN, ip: null, now: NOW });
    const text = JSON.stringify(result);
    for (const leak of ["example.test", "secret", "side", "evil", "theme_id"]) {
      expect(text).not.toContain(leak);
    }
    expect(result).toMatchObject({ state: "ok", page: { people: [{ diet: ["vegan"] }] } });
    rpc.mockResolvedValueOnce({
      data: { ...PAGE, people: [{ ...PERSON, category: "alien" }] },
      error: null,
    });
    expect(await rsvpLoadPage({ token: TOKEN, ip: null, now: NOW })).toEqual({ state: "retry" });
  });

  it("parses party_only as a strict boolean: absent = false, invalid = retry (FEAT-2026-012)", async () => {
    const load = async (people: unknown[]) => {
      rpc.mockResolvedValueOnce({ data: { ...PAGE, people }, error: null });
      return rsvpLoadPage({ token: TOKEN, ip: null, now: NOW });
    };
    const ok = await load([
      { ...PERSON, party_only: true },
      { ...PERSON, party_only: false },
      PERSON,
    ]);
    expect(ok).toMatchObject({ state: "ok" });
    const people = ok.state === "ok" ? ok.page.people : [];
    expect(people.map((p) => p.party_only === true)).toEqual([true, false, false]);
    for (const bad of ["true", 1, null, {}]) {
      expect(await load([{ ...PERSON, party_only: bad }])).toEqual({ state: "retry" });
    }
  });

  it("parses the deadline of the new schema and treats an absent key (old schema) as null (P12)", async () => {
    const load = async (extra: Record<string, unknown>) => {
      rpc.mockResolvedValueOnce({ data: { ...PAGE, ...extra }, error: null });
      return rsvpLoadPage({ token: TOKEN, ip: null, now: NOW });
    };
    expect(await load({ deadline: { on: "2027-06-12", closed: false, x: "y" } })).toMatchObject({
      state: "ok",
      page: { deadline: { on: "2027-06-12", closed: false } },
    });
    expect(
      JSON.stringify(await load({ deadline: { on: "2027-06-12", closed: true, x: "leak" } })),
    ).not.toContain("leak");
    expect(await load({ deadline: null })).toMatchObject({ page: { deadline: null } });
    expect(await load({})).toMatchObject({ state: "ok", page: { deadline: null } });
    for (const bad of [
      "2027-06-12",
      { on: "12 giugno", closed: false },
      { on: "2027-06-12", closed: "no" },
      { on: null, closed: true },
      [],
    ]) {
      expect(await load({ deadline: bad })).toEqual({ state: "retry" });
    }
  });

  it("projects the gifts block key by key; absent (old schema) or null = no section; malformed = retry", async () => {
    const load = async (gifts: unknown) => {
      rpc.mockResolvedValueOnce({ data: { ...PAGE, gifts }, error: null });
      return rsvpLoadPage({ token: TOKEN, ip: null, now: NOW });
    };
    const block = {
      limit_reached: false,
      owner_note: "leak",
      items: [
        {
          id: "i1",
          kind: "item",
          name: "Frullatore",
          price_cents: 9000,
          state: "taken",
          url: null,
          promised_by: "leak",
        },
      ],
    };
    const ok = await load(block);
    expect(ok).toMatchObject({
      state: "ok",
      page: { gifts: { limit_reached: false, items: [{ id: "i1", state: "taken" }] } },
    });
    expect(JSON.stringify(ok)).not.toContain("leak");
    expect(await load(null)).toMatchObject({ page: { gifts: null } });
    expect(await load(undefined)).toMatchObject({ page: { gifts: null } });
    expect(await load({ limit_reached: false, items: [{ id: 1 }] })).toEqual({ state: "retry" });
  });

  it("projects the invitation key by key; absent, null or malformed = null, never an error (FEAT-2026-026)", async () => {
    const part = { style: "ceralacca", palette: 2, phrase: null, time: "16:30:00", extra: "x" };
    const load = async (invitation: unknown) => {
      rpc.mockResolvedValueOnce({ data: { ...PAGE, invitation }, error: null });
      const result = await rsvpLoadPage({ token: TOKEN, ip: null, now: NOW });
      return result.state === "ok" ? result.page.invitation : "not-ok";
    };
    const good = { first: 2, people: ["p1"], wedding: part, party: null, leak: "email" };
    expect(await load(good)).toEqual({
      first: 2,
      people: ["p1"],
      wedding: { style: "ceralacca", palette: 2, phrase: null, time: "16:30" },
      party: null,
    });
    expect(await load({ ...good, wedding: { ...part, palette: 5 } })).toMatchObject({ wedding: { palette: 5 } });
    expect(await load(undefined)).toBeNull();
    expect(await load(null)).toBeNull();
    for (const bad of [
      { ...good, first: 3 },
      { ...good, people: [1] },
      { ...good, wedding: { ...part, palette: 6 } },
      { ...good, wedding: { ...part, time: "25:00" } },
      { ...good, wedding: { ...part, style: 7 } },
      { ...good, wedding: null, party: null },
      "x",
    ]) {
      expect(await load(bad)).toBeNull();
    }
  });

  it("applies a timeout only when asked", async () => {
    const abortable = {
      abortSignal: vi.fn().mockResolvedValue({ data: { ok: false }, error: null }),
    };
    rpc.mockReturnValueOnce(abortable);
    expect(await rsvpLoadPage({ token: TOKEN, ip: null, now: NOW, timeoutMs: 3000 })).toEqual({
      state: "neutral",
    });
    expect(abortable.abortSignal).toHaveBeenCalledWith(expect.any(AbortSignal));
  });

  it("skips the DB for a malformed token and omits the IP key when there is no IP", async () => {
    expect(await rsvpLoadPage({ token: "nope", ip: null, now: NOW })).toEqual({ state: "neutral" });
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: { ok: false }, error: null });
    await rsvpLoadPage({ token: TOKEN, ip: null, now: NOW });
    expect((rpc.mock.calls[0]?.[1] as Record<string, unknown>)["p_ip_key"]).toBeUndefined();
  });
});

describe("rsvpGiftChoose", () => {
  const ITEM = "00000000-0000-4000-8000-00000000000a";
  const GIFTS = {
    limit_reached: true,
    items: [
      { id: ITEM, kind: "item", name: "Frullatore", price_cents: 9000, state: "mine", url: null },
    ],
  };
  const call = (over: Partial<Parameters<typeof rsvpGiftChoose>[0]> = {}) =>
    rsvpGiftChoose({
      token: TOKEN,
      ip: "203.0.113.7",
      itemId: ITEM,
      op: "reserve",
      kind: "item",
      now: NOW,
      ...over,
    });

  it("sends the hashed token, the keyed IP, item, op and the clock; maps an ok answer", async () => {
    rpc.mockResolvedValue({
      data: { ok: true, outcome: "reserved", gifts: GIFTS, extra: 1 },
      error: null,
    });
    expect(await call()).toEqual({ state: "ok", outcome: "reserved", gifts: GIFTS });
    expect(rpc).toHaveBeenCalledWith("rsvp_gift_choose", {
      p_token_hash: hashRsvpToken(TOKEN),
      p_ip_key: rsvpIpKey(process.env["SUPABASE_SECRET_KEY"]!, "203.0.113.7"),
      p_item_id: ITEM,
      p_op: "reserve",
      p_kind: "item",
      p_now: NOW.toISOString(),
    });
    rpc.mockResolvedValue({ data: { ok: true, outcome: "list_off", gifts: null }, error: null });
    expect(await call()).toEqual({ state: "ok", outcome: "list_off", gifts: null });
  });

  it("passes an explicit null IP key when there is no IP", async () => {
    rpc.mockResolvedValue({ data: { ok: false }, error: null });
    await call({ ip: null });
    expect((rpc.mock.calls[0]?.[1] as Record<string, unknown>)["p_ip_key"]).toBeNull();
  });

  it("validates token, item id and op BEFORE any DB call (SEC-3)", async () => {
    expect(await call({ token: "nope" })).toEqual({ state: "neutral" });
    expect(await call({ itemId: "not-a-uuid" })).toEqual({ state: "invalid" });
    expect(await call({ itemId: "" })).toEqual({ state: "invalid" });
    expect(await call({ op: "invert" })).toEqual({ state: "invalid" });
    expect(await call({ op: "" })).toEqual({ state: "invalid" });
    expect(await call({ kind: "" })).toEqual({ state: "invalid" });
    expect(await call({ kind: "gift" })).toEqual({ state: "invalid" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("maps neutral and blocked", async () => {
    rpc.mockResolvedValueOnce({ data: { ok: false }, error: null });
    expect(await call()).toEqual({ state: "neutral" });
    rpc.mockResolvedValueOnce({
      data: { ok: false, blocked: true, retry_after_seconds: 12.2 },
      error: null,
    });
    expect(await call()).toEqual({ state: "blocked", retryAfterSeconds: 13 });
  });

  it("any DB error (P0001 included), odd answer, unknown outcome or bad gifts is a generic retry, nothing logged", async () => {
    for (const reply of [
      { data: null, error: { code: "P0001", message: "invalid_choice" } },
      { data: null, error: { code: "P0001", message: "invalid_key" } },
      { data: null, error: { code: "XX000", message: `boom ${TOKEN} ${ITEM}` } },
      { data: "x", error: null },
      { data: { ok: true, outcome: "weird", gifts: null }, error: null },
      {
        data: { ok: true, outcome: "reserved", gifts: { limit_reached: 1, items: [] } },
        error: null,
      },
      { data: {}, error: null },
    ]) {
      rpc.mockResolvedValueOnce(reply);
      expect(await call()).toEqual({ state: "retry" });
    }
    rpc.mockRejectedValueOnce(new Error("down"));
    expect(await call()).toEqual({ state: "retry" });
    noLogs();
  });
});

describe("rsvpGate", () => {
  const abortable = { abortSignal: vi.fn() };

  it("returns the gate answer, bounded by a timeout", async () => {
    abortable.abortSignal.mockResolvedValue({
      data: { blocked: true, retry_after_seconds: 30, theme_id: null },
      error: null,
    });
    rpc.mockReturnValue(abortable);
    expect(await rsvpGate({ token: TOKEN, ip: "203.0.113.7", now: NOW, timeoutMs: 3000 })).toEqual({
      blocked: true,
      retryAfterSeconds: 30,
      themeId: null,
    });
    expect(abortable.abortSignal).toHaveBeenCalledWith(expect.any(AbortSignal));
  });

  it("is null (fail-open) on error, bad data, a throw or a malformed token, with no log", async () => {
    rpc.mockReturnValue(abortable);
    abortable.abortSignal.mockResolvedValueOnce({ data: null, error: { code: "X", message: "m" } });
    expect(await rsvpGate({ token: TOKEN, ip: null, now: NOW, timeoutMs: 3000 })).toBeNull();
    abortable.abortSignal.mockResolvedValueOnce({ data: [], error: null });
    expect(await rsvpGate({ token: TOKEN, ip: null, now: NOW, timeoutMs: 3000 })).toBeNull();
    abortable.abortSignal.mockRejectedValueOnce(new Error("timeout"));
    expect(await rsvpGate({ token: TOKEN, ip: null, now: NOW, timeoutMs: 3000 })).toBeNull();
    rpc.mockClear();
    expect(await rsvpGate({ token: "bad", ip: null, now: NOW, timeoutMs: 3000 })).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
    noLogs();
  });
});
