import { describe, expect, it } from "vitest";
import type { Db } from "@/features/guests/data";
import { loadRsvp, setNameOrder, setSplit } from "./data";

type Reply = { data: unknown; error: { code?: string; message?: string } | null };

function fakeDb(reply: (name: string, args: Record<string, unknown>) => Reply) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const db = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      return reply(name, args);
    },
    from: () => {
      const b: Record<string, unknown> = {};
      for (const n of ["select", "order"]) b[n] = () => b;
      b["range"] = async () => ({ data: [], error: null });
      return b;
    },
  } as unknown as Db;
  return { db, calls };
}

const id = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
const [GROUP, SPLIT, MARTA, LUCA, SOFIA] = [id(1), id(2), id(10), id(11), id(12)];
const NOW = new Date("2027-01-10T10:00:00Z");
const fail = (code: string, message: string): Reply => ({ data: null, error: { code, message } });

describe("loadRsvp: the division (M1)", () => {
  const status = (extra: Record<string, unknown>) => ({
    expires_on: null,
    links: [],
    resend_guest_ids: [],
    ...extra,
  });

  it("reads split_id of the links, the invitations and the order of the names", async () => {
    const body = status({
      links: [{ id: id(20), group_id: null, guest_id: null, split_id: SPLIT, working: true }],
      splits: [{ id: SPLIT, group_id: GROUP, origin_guest_id: SOFIA, guest_ids: [SOFIA, LUCA] }],
      people_order: [LUCA, SOFIA, MARTA],
    });
    const snap = await loadRsvp(fakeDb(() => ({ data: body, error: null })).db, NOW);
    expect(snap?.links[0]).toMatchObject({ splitId: SPLIT, groupId: null, guestId: null });
    expect(snap?.splits).toEqual([
      { id: SPLIT, groupId: GROUP, originGuestId: SOFIA, guestIds: [SOFIA, LUCA] },
    ]);
    expect(snap?.peopleOrder).toEqual([LUCA, SOFIA, MARTA]);
  });

  it("an old schema has none of them: empty, nothing breaks; a malformed invitation is dropped whole", async () => {
    const old = await loadRsvp(fakeDb(() => ({ data: status({}), error: null })).db, NOW);
    // the keys stay absent: the screens tell an old schema from it (QA2-2)
    expect(old).not.toHaveProperty("splits");
    expect(old).not.toHaveProperty("peopleOrder");
    expect(old?.links).toEqual([]);
    const bad = status({
      splits: [
        { id: "not-a-uuid", group_id: GROUP, guest_ids: [LUCA] },
        { id: SPLIT, group_id: GROUP, origin_guest_id: 7, guest_ids: [LUCA] },
        { id: SPLIT, group_id: GROUP, origin_guest_id: null, guest_ids: [LUCA, "x"] },
      ],
    });
    const snap = await loadRsvp(fakeDb(() => ({ data: bad, error: null })).db, NOW);
    expect(snap?.splits).toEqual([
      { id: SPLIT, groupId: GROUP, originGuestId: null, guestIds: [LUCA] },
    ]);
  });
});

describe("setSplit (AC17)", () => {
  const ok = (name: string): Reply =>
    name === "rsvp_set_split"
      ? {
          data: {
            version: 5,
            splits: [
              { id: SPLIT, group_id: GROUP, origin_guest_id: null, guest_ids: [MARTA, LUCA] },
            ],
          },
          error: null,
        }
      : fail("XX", "x");
  const input = { groupId: GROUP, version: 4, mode: "custom" as const };

  it("sends the division in the shape of the RPC and returns the new version and invitations", async () => {
    const { db, calls } = fakeDb(ok);
    const splits = [
      { id: SPLIT, originGuestId: null, guestIds: [MARTA, LUCA] },
      { id: null, originGuestId: SOFIA, guestIds: [SOFIA, id(13)] },
    ];
    const result = await setSplit(db, { ...input, splits });
    expect(result).toEqual({
      ok: true,
      data: {
        version: 5,
        splits: [{ id: SPLIT, groupId: GROUP, originGuestId: null, guestIds: [MARTA, LUCA] }],
      },
    });
    expect(calls[0]).toEqual({
      name: "rsvp_set_split",
      args: {
        p_group_id: GROUP,
        p_expected_version: 4,
        p_mode: "custom",
        p_splits: [
          { id: SPLIT, origin_guest_id: null, guest_ids: [MARTA, LUCA] },
          { id: null, origin_guest_id: SOFIA, guest_ids: [SOFIA, id(13)] },
        ],
      },
    });
  });

  it("null keeps the saved division (no p_splits at all), [] removes it", async () => {
    const { db, calls } = fakeDb(ok);
    await setSplit(db, { ...input, splits: null });
    await setSplit(db, { ...input, mode: "together" });
    await setSplit(db, { ...input, splits: [] });
    expect(calls[0]!.args).not.toHaveProperty("p_splits");
    expect(calls[1]!.args).not.toHaveProperty("p_splits");
    expect(calls[2]!.args["p_splits"]).toEqual([]);
  });

  it("refuses a malformed division before calling the database", async () => {
    const { db, calls } = fakeDb(ok);
    const cases = [
      [
        { id: null, originGuestId: null, guestIds: [MARTA] },
        { id: null, originGuestId: null, guestIds: [MARTA] },
      ],
      [{ id: null, originGuestId: null, guestIds: [] }],
      [{ id: null, originGuestId: SOFIA, guestIds: [MARTA, LUCA] }],
      [{ id: "no", originGuestId: null, guestIds: [MARTA] }],
      [
        { id: SPLIT, originGuestId: null, guestIds: [MARTA] },
        { id: SPLIT, originGuestId: null, guestIds: [LUCA] },
      ],
    ];
    for (const splits of cases) {
      expect(await setSplit(db, { ...input, splits })).toMatchObject({
        ok: false,
        code: "invalid_split",
      });
    }
    expect(
      await setSplit(db, {
        ...input,
        mode: "separate",
        splits: [{ id: null, originGuestId: null, guestIds: [MARTA] }],
      }),
    ).toMatchObject({ ok: false, code: "invalid_split" });
    expect(calls).toHaveLength(0);
  });

  it("answers with the fixed text of the code: partner first, invalid, not allowed, generic", async () => {
    const run = async (e: Reply) => setSplit(fakeDb(() => e).db, { ...input, splits: [] });
    expect(await run(fail("P0001", "group_changed"))).toMatchObject({
      ok: false,
      code: "group_changed",
      message: "Il tuo partner ha appena cambiato questo gruppo. Ho ricaricato la pagina.",
    });
    expect(await run(fail("P0001", "invalid_split"))).toMatchObject({ code: "invalid_split" });
    expect(await run(fail("42501", "forbidden"))).toMatchObject({ code: "forbidden" });
    const generic = await run(fail("XX000", "secret database text"));
    expect(generic).toEqual({
      ok: false,
      code: "unknown",
      message: "Non sono riuscito a salvare la divisione. Riprova.",
    });
  });

  it("a reply without version is a failure, never half used", async () => {
    const { db } = fakeDb(() => ({ data: { splits: [] }, error: null }));
    expect(await setSplit(db, { ...input, splits: [] })).toMatchObject({ ok: false });
  });
});

describe("setNameOrder (BR1)", () => {
  it("sends the order seen and the order wanted, and returns what was saved", async () => {
    const { db, calls } = fakeDb(() => ({ data: { order: [LUCA, MARTA] }, error: null }));
    const result = await setNameOrder(db, { expected: [MARTA, LUCA], order: [LUCA, MARTA] });
    expect(result).toEqual({ ok: true, data: { order: [LUCA, MARTA] } });
    expect(calls[0]).toEqual({
      name: "rsvp_set_name_order",
      args: { p_expected: [MARTA, LUCA], p_order: [LUCA, MARTA] },
    });
  });

  it("refuses an order that is not the same people, repeated or empty, without calling the database", async () => {
    const { db, calls } = fakeDb(() => ({ data: { order: [] }, error: null }));
    for (const [expected, order] of [
      [
        [MARTA, LUCA],
        [LUCA, SOFIA],
      ],
      [[MARTA, LUCA], [LUCA]],
      [
        [MARTA, MARTA],
        [MARTA, MARTA],
      ],
      [[], []],
      [["x"], ["x"]],
    ] as [string[], string[]][]) {
      expect(await setNameOrder(db, { expected, order })).toMatchObject({
        ok: false,
        code: "invalid_order",
      });
    }
    expect(calls).toHaveLength(0);
  });

  it("order_changed is told apart and has its own text", async () => {
    const { db } = fakeDb(() => fail("P0001", "order_changed"));
    expect(await setNameOrder(db, { expected: [MARTA, LUCA], order: [LUCA, MARTA] })).toEqual({
      ok: false,
      code: "order_changed",
      message: "L'ordine dei nomi è cambiato nel frattempo. Ho ricaricato la pagina.",
    });
  });
});
