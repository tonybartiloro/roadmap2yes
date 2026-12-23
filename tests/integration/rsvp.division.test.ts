import { beforeAll, describe, expect, it, vi } from "vitest";
import { loadGuests, type Db } from "@/features/guests/data";
import { modeChangeImpact, type SplitItem } from "@/features/rsvp/division";
import { createLinks, loadRsvp, setNameOrder, setSplit } from "@/features/rsvp/data";
import { linkTargetOf, recipientsOf, linkOf } from "@/features/rsvp/view";
import { FAKE_RSVP_LINK_SECRET } from "@/lib/app-config";
import {
  addPartnerB,
  createUser,
  serviceClient,
  signInAs,
  type TestWedding,
} from "../support/supabase";
import {
  COUPLE,
  linkFor,
  linksCovering,
  makeGroup,
  markSharedSql,
  NOW,
  namesOn,
  pageOf,
  setCouple,
  targetsWithoutLink,
} from "../acceptance/support/invites";
import { newWedding } from "../acceptance/support/rsvp";
import { sql } from "../acceptance/support/sql";

/**
 * FEAT-2026-026 T13 (AC17, BR15): the division of a group against the real database. `modeChangeImpact` (the two
 * numbers of the confirmation) must equal what `private.rsvp_cover` says before and after `rsvp_set_split`, for the
 * three modes back and forth; `setSplit`, `setNameOrder`, `createLinks` with `splitId` and
 * `gift_reservation_restore` with `p_split_id` run for real. Fake names only.
 */
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => null }));

const when = new Date(NOW);
let w: TestWedding;
let db: Db;

beforeAll(async () => {
  w = await newWedding();
  setCouple(w.weddingId);
  db = w.founderClient as unknown as Db;
}, 60_000);

async function snapshot(group: string) {
  const g = await loadGuests(db);
  const r = (await loadRsvp(db, when))!;
  return { g, r, version: g.groups.find((x) => x.id === group)!.version };
}

/** A link for each recipient of the group that has none (the app's "Crea link per tutti"). */
async function linkEveryone(group: string): Promise<void> {
  const { g, r } = await snapshot(group);
  const members = new Set(g.guests.filter((x) => x.groupId === group).map((x) => x.id));
  const targets = recipientsOf(g.guests, g.groups, r)
    .filter((x) => x.memberIds.some((id) => members.has(id)) && linkOf(x, r.links) === null)
    .map(linkTargetOf);
  if (targets.length === 0) return;
  const done = await createLinks(db, { secret: FAKE_RSVP_LINK_SECRET, now: when, targets });
  expect(done.ok).toBe(true);
}

const sharedLinks = (): Set<string> =>
  new Set(
    sql(
      `select id from public.rsvp_links where wedding_id = '${w.weddingId}' and shared_at is not null`,
    )
      .split("\n")
      .filter(Boolean),
  );

const shareAll = (): void => {
  sql(
    `update public.rsvp_links set shared_at = '2027-01-05T10:00:00Z' where wedding_id = '${w.weddingId}' and shared_at is null and revoked_at is null`,
  );
};

describe("the numbers of the confirmation equal the real coverage (AC17, BR15)", () => {
  it("together -> separate -> custom -> together -> custom (kept) -> separate: stop and needed are what the database does", async () => {
    const { group, ids } = await makeGroup(w, "Gruppo Numeri", [
      "Anna",
      "Luca",
      "Marta",
      ["Sofia", "child"],
      ["Leo", "infant"],
    ]);
    await linkEveryone(group); // together: the group's link
    shareAll();

    type Step = {
      to: "together" | "separate" | "custom";
      splits?: SplitItem[] | null;
      label: string;
    };
    const sequence = (splitIds: () => string[]): Step[] => [
      { to: "separate", label: "separate" },
      {
        to: "custom",
        label: "custom: Anna+Luca, Marta+Sofia, Leo alone",
        splits: [
          { id: null, originGuestId: null, guestIds: [ids["Anna"]!, ids["Luca"]!] },
          { id: null, originGuestId: null, guestIds: [ids["Marta"]!, ids["Sofia"]!] },
        ],
      },
      {
        to: "custom",
        label: "custom: Leo (a sé, with a link) joins the second invitation",
        get splits() {
          const [a, b] = splitIds();
          return [
            { id: a!, originGuestId: null, guestIds: [ids["Anna"]!, ids["Luca"]!] },
            { id: b!, originGuestId: null, guestIds: [ids["Marta"]!, ids["Sofia"]!, ids["Leo"]!] },
          ];
        },
      },
      { to: "together", label: "back to together" },
      { to: "custom", splits: null, label: "custom, the saved division kept" },
      { to: "separate", label: "separate again" },
      { to: "together", label: "together again" },
    ];

    let splitIds: string[] = [];
    let anyStop = false;
    let anyNeeded = false;
    for (const step of sequence(() => splitIds)) {
      const { g, r, version } = await snapshot(group);
      const change = {
        groupId: group,
        to: step.to,
        ...("splits" in step ? { splits: step.splits } : {}),
      };
      const predicted = modeChangeImpact(change, g.guests, g.groups, r);

      const shared = sharedLinks();
      const before = new Set(linksCovering(w.weddingId, group).keys());
      const done = await setSplit(db, {
        groupId: group,
        version,
        mode: step.to,
        splits: "splits" in step ? (step.splits ?? null) : undefined,
      });
      expect(done.ok, step.label).toBe(true);
      if (done.ok) splitIds = done.data.splits.map((s) => s.id);
      const after = new Set(linksCovering(w.weddingId, group).keys());

      const stop = [...before].filter((id) => shared.has(id) && !after.has(id)).length;
      const needed = targetsWithoutLink(w.weddingId, group);
      expect(predicted, step.label).toEqual({ stop, needed });
      anyStop ||= stop > 0;
      anyNeeded ||= needed > 0;

      await linkEveryone(group);
      shareAll();
    }
    expect(anyStop, "the matrix must include a change that stops a sent link").toBe(true);
    expect(anyNeeded, "the matrix must include a change that needs new links").toBe(true);
  }, 120_000);

  it("a new invitation that keeps Anna's own link, then a person moved inside it: the confirmation says what the database does (BR15)", async () => {
    const { group, ids } = await makeGroup(w, "Gruppo Origine", ["Anna", "Luca", "Marta"]);
    await linkEveryone(group);
    shareAll();
    // separate: Anna, Luca and Marta each have a personal link, then they go on
    let s = await snapshot(group);
    expect(
      await setSplit(db, { groupId: group, version: s.version, mode: "separate" }),
    ).toMatchObject({ ok: true });
    await linkEveryone(group);
    shareAll();
    s = await snapshot(group);
    const make = [
      { id: null, originGuestId: ids["Anna"]!, guestIds: [ids["Anna"]!, ids["Luca"]!] },
    ];
    const made = await setSplit(db, {
      groupId: group,
      version: s.version,
      mode: "custom",
      splits: make,
    });
    if (!made.ok) throw new Error("setSplit");
    const invitation = made.data.splits.find((x) => x.guestIds.includes(ids["Anna"]!))!;
    expect(invitation.originGuestId).toBe(ids["Anna"]);

    // the sheet keeps the invitation (id) and moves Marta into it; the origin is not sent again (SplitGroupSheet)
    s = await snapshot(group);
    const move: SplitItem[] = [
      {
        id: invitation.id,
        originGuestId: null,
        guestIds: [ids["Anna"]!, ids["Luca"]!, ids["Marta"]!],
      },
    ];
    const predicted = modeChangeImpact(
      { groupId: group, to: "custom", splits: move },
      s.g.guests,
      s.g.groups,
      s.r,
    );
    const shared = sharedLinks();
    const before = new Set(linksCovering(w.weddingId, group).keys());
    expect(
      await setSplit(db, { groupId: group, version: s.version, mode: "custom", splits: move }),
    ).toMatchObject({ ok: true });
    const after = new Set(linksCovering(w.weddingId, group).keys());
    const stop = [...before].filter((id) => shared.has(id) && !after.has(id)).length;
    expect(predicted).toEqual({ stop, needed: targetsWithoutLink(w.weddingId, group) });
  });

  it("a person moved between two invitations already sent: the confirmation says what the database does (BR15, SEC2-2)", async () => {
    const { group, ids } = await makeGroup(w, "Gruppo Sposta", ["Anna", "Luca", "Marta", "Sofia"]);
    let s = await snapshot(group);
    const made = await setSplit(db, {
      groupId: group,
      version: s.version,
      mode: "custom",
      splits: [
        { id: null, originGuestId: null, guestIds: [ids["Anna"]!, ids["Luca"]!] },
        { id: null, originGuestId: null, guestIds: [ids["Marta"]!, ids["Sofia"]!] },
      ],
    });
    if (!made.ok) throw new Error("setSplit");
    const [a, b] = made.data.splits;
    await linkEveryone(group);
    shareAll();
    s = await snapshot(group);
    const move: SplitItem[] = [
      { id: a!.id, originGuestId: null, guestIds: [ids["Anna"]!, ids["Luca"]!, ids["Sofia"]!] },
      { id: b!.id, originGuestId: null, guestIds: [ids["Marta"]!] },
    ];
    const predicted = modeChangeImpact(
      { groupId: group, to: "custom", splits: move },
      s.g.guests,
      s.g.groups,
      s.r,
    );
    const shared = sharedLinks();
    const before = new Set(linksCovering(w.weddingId, group).keys());
    expect(
      await setSplit(db, { groupId: group, version: s.version, mode: "custom", splits: move }),
    ).toMatchObject({ ok: true });
    const after = new Set(linksCovering(w.weddingId, group).keys());
    const stop = [...before].filter((id) => shared.has(id) && !after.has(id)).length;
    expect(predicted, "what the confirmation says").toEqual({
      stop,
      needed: targetsWithoutLink(w.weddingId, group),
    });
  });
});

describe("setSplit, setNameOrder, createLinks with splitId against the real database", () => {
  it("setSplit saves, every call moves the version, a stale version is `group_changed`, and nothing is written", async () => {
    const { group, ids } = await makeGroup(w, "Gruppo Salva", ["Anna", "Luca", "Marta", "Paolo"]);
    const first = await setSplit(db, {
      groupId: group,
      version: 1,
      mode: "custom",
      splits: [{ id: null, originGuestId: null, guestIds: [ids["Anna"]!, ids["Luca"]!] }],
    });
    expect(first).toMatchObject({ ok: true, data: { version: 2 } });
    expect(first.ok && first.data.splits).toHaveLength(1); // Anna+Luca; Marta and Paolo are "a sé", in no invitation
    const stale = await setSplit(db, {
      groupId: group,
      version: 1,
      mode: "custom",
      splits: [{ id: null, originGuestId: null, guestIds: [ids["Marta"]!, ids["Paolo"]!] }],
    });
    expect(stale).toMatchObject({ ok: false, code: "group_changed" });
    const kept = sql(
      `select count(*) from public.rsvp_split_people sp join public.rsvp_splits s on s.id = sp.split_id where s.group_id = '${group}' and sp.guest_id in ('${ids["Marta"]}','${ids["Paolo"]}')`,
    );
    expect(Number(kept)).toBe(0);
  });

  it("raw shapes the app never sends: a person twice, one of another group, an empty invitation, a division with another mode", async () => {
    const one = await makeGroup(w, "Gruppo Uno", ["Anna", "Luca"]);
    const two = await makeGroup(w, "Gruppo Due", ["Nina"]);
    const raw = (splits: unknown, mode = "custom") =>
      w.founderClient.rpc("rsvp_set_split", {
        p_group_id: one.group,
        p_expected_version: 1,
        p_mode: mode,
        p_splits: splits as never,
      });
    const twice = await raw([
      { id: null, origin_guest_id: null, guest_ids: [one.ids["Anna"]] },
      { id: null, origin_guest_id: null, guest_ids: [one.ids["Anna"], one.ids["Luca"]] },
    ]);
    expect(twice.error?.message).toBe("invalid_split");
    const other = await raw([
      { id: null, origin_guest_id: null, guest_ids: [one.ids["Anna"], two.ids["Nina"]] },
    ]);
    expect(other.error?.message).toBe("group_changed");
    const empty = await raw([{ id: null, origin_guest_id: null, guest_ids: [] }]);
    expect(empty.error?.message).toBe("invalid_split");
    const mode = await raw(
      [{ id: null, origin_guest_id: null, guest_ids: [one.ids["Anna"], one.ids["Luca"]] }],
      "together",
    );
    expect(mode.error?.message).toBe("invalid_split");
    const origin = await raw([
      { id: null, origin_guest_id: two.ids["Nina"], guest_ids: [one.ids["Anna"], one.ids["Luca"]] },
    ]);
    expect(origin.error?.message).toBe("invalid_split");
    expect(sql(`select count(*) from public.rsvp_splits where group_id = '${one.group}'`)).toBe(
      "0",
    );
    expect(
      sql(`select rsvp_mode || version from public.guest_groups where id = '${one.group}'`),
    ).toBe("together1");
  });

  it("a person in the trash is not placed; a new invitation of one person is `a sé`", async () => {
    const { group, ids } = await makeGroup(w, "Gruppo Cestino", ["Anna", "Luca", "Marta"]);
    sql(`update public.guests set deleted_at = now() where id = '${ids["Marta"]}'`);
    const trashed = await setSplit(db, {
      groupId: group,
      version: 1,
      mode: "custom",
      splits: [{ id: null, originGuestId: null, guestIds: [ids["Anna"]!, ids["Marta"]!] }],
    });
    expect(trashed).toMatchObject({ ok: false, code: "group_changed" });
    const alone = await setSplit(db, {
      groupId: group,
      version: 1,
      mode: "custom",
      splits: [{ id: null, originGuestId: null, guestIds: [ids["Luca"]!] }],
    });
    expect(alone).toMatchObject({ ok: true });
    expect(alone.ok && alone.data.splits.filter((s) => s.guestIds.length < 2)).toEqual(
      alone.ok ? alone.data.splits : [],
    );
  });

  it("a partner with no `guests/write` (family) is refused, nothing changes", async () => {
    const { group, ids } = await makeGroup(w, "Gruppo Famiglia", ["Anna", "Luca"]);
    const fam = await createUser();
    await serviceClient()
      .from("memberships")
      .insert({ wedding_id: w.weddingId, user_id: fam.id, role: "family" });
    const f = (await signInAs(fam)) as unknown as Db;
    const denied = await setSplit(f, {
      groupId: group,
      version: 1,
      mode: "custom",
      splits: [{ id: null, originGuestId: null, guestIds: [ids["Anna"]!, ids["Luca"]!] }],
    });
    expect(denied.ok).toBe(false);
    const order = await setNameOrder(f, {
      expected: [ids["Anna"]!, ids["Luca"]!],
      order: [ids["Luca"]!, ids["Anna"]!],
    });
    expect(order.ok).toBe(false);
    expect(sql(`select count(*) from public.rsvp_splits where group_id = '${group}'`)).toBe("0");
    expect(
      sql(
        `select count(*) from public.rsvp_name_order where wedding_id = '${w.weddingId}' and guest_id = '${ids["Luca"]}'`,
      ),
    ).toBe("0");
  });

  it("setNameOrder: the new order reaches the link page; a stale `expected` is `order_changed`; the natural order forgets the rows", async () => {
    const { group, ids, list } = await makeGroup(w, "Gruppo Ordine", [
      "Anna",
      "Luca",
      "Marta",
      ["Sofia", "child"],
    ]);
    const link = await linkFor(w, { groupId: group });
    markSharedSql(link.linkId, true);
    expect(namesOn(await pageOf(link.hash))).toEqual(["Anna", "Luca", "Marta", "Sofia"]);

    const swapped = [ids["Luca"]!, ids["Anna"]!, ids["Marta"]!, ids["Sofia"]!];
    expect(await setNameOrder(db, { expected: list, order: swapped })).toMatchObject({ ok: true });
    const page = await pageOf(link.hash);
    expect(namesOn(page)).toEqual(["Luca", "Anna", "Marta", "Sofia"]);
    expect((page["invitation"] as { people: string[] }).people).toEqual(swapped);

    const stale = await setNameOrder(db, {
      expected: list,
      order: [ids["Marta"]!, ...list.filter((x) => x !== ids["Marta"])],
    });
    expect(stale).toMatchObject({ ok: false, code: "order_changed" });
    expect(namesOn(await pageOf(link.hash))).toEqual(["Luca", "Anna", "Marta", "Sofia"]);

    expect(await setNameOrder(db, { expected: swapped, order: list })).toMatchObject({ ok: true });
    expect(
      sql(
        `select count(*) from public.rsvp_name_order where guest_id = any ('{${list.join(",")}}')`,
      ),
    ).toBe("0");
    expect(namesOn(await pageOf(link.hash))).toEqual(["Anna", "Luca", "Marta", "Sofia"]);
  });

  it("setNameOrder: somebody deleted for good meanwhile is `order_changed`, never a half order", async () => {
    const { ids, list } = await makeGroup(w, "Gruppo Sparito", ["Anna", "Luca", "Marta"]);
    sql(`delete from public.guests where id = '${ids["Marta"]}'`);
    const done = await setNameOrder(db, { expected: list, order: [list[1]!, list[0]!, list[2]!] });
    expect(done).toMatchObject({ ok: false, code: "order_changed" });
  });

  it("createLinks with `splitId`: one link per invitation, a second call creates nothing, an unknown or other wedding's id is skipped", async () => {
    const { group, ids } = await makeGroup(w, "Gruppo Link", ["Anna", "Luca", "Marta", "Sofia"]);
    const done = await setSplit(db, {
      groupId: group,
      version: 1,
      mode: "custom",
      splits: [
        { id: null, originGuestId: null, guestIds: [ids["Anna"]!, ids["Luca"]!] },
        { id: null, originGuestId: null, guestIds: [ids["Marta"]!, ids["Sofia"]!] },
      ],
    });
    if (!done.ok) throw new Error("setSplit");
    const [a, b] = done.data.splits;
    const made = await createLinks(db, {
      secret: FAKE_RSVP_LINK_SECRET,
      now: when,
      targets: [{ splitId: a!.id }, { splitId: b!.id }],
    });
    expect(made).toMatchObject({ ok: true, data: { created: 2 } });
    const again = await createLinks(db, {
      secret: FAKE_RSVP_LINK_SECRET,
      now: when,
      targets: [{ splitId: a!.id }],
    });
    expect(again).toMatchObject({ ok: true, data: { created: 0 } });

    const strangers = await newWedding();
    const other = await makeGroup(strangers, "Gruppo Altrui", ["Nina", "Paolo"]);
    const theirs = await setSplit(strangers.founderClient as unknown as Db, {
      groupId: other.group,
      version: 1,
      mode: "custom",
      splits: [
        { id: null, originGuestId: null, guestIds: [other.ids["Nina"]!, other.ids["Paolo"]!] },
      ],
    });
    if (!theirs.ok) throw new Error("setSplit of the other wedding");
    const foreign = await createLinks(db, {
      secret: FAKE_RSVP_LINK_SECRET,
      now: when,
      targets: [{ splitId: theirs.data.splits[0]!.id }, { splitId: crypto.randomUUID() }],
    });
    expect(foreign).toMatchObject({ ok: true, data: { created: 0 } });
    expect(
      sql(
        `select count(*) from public.rsvp_links where split_id = '${theirs.data.splits[0]!.id}' or guest_id in ('${other.ids["Nina"]}')`,
      ),
    ).toBe("0");
  });
});

describe("gift_reservation_restore with p_split_id (BR15: gifts follow the invitation)", () => {
  it("restores for an invitation, is idempotent, refuses two targets and a taken item, and the page of each link sees its own state", async () => {
    expect((await w.founderClient.rpc("gifts_set_visible", { p_visible: true })).error).toBeNull();
    const item = await w.founderClient
      .from("gift_items")
      .insert({
        wedding_id: w.weddingId,
        kind: "item",
        name: "Frullatore finto",
        amount_cents: 8_000,
      })
      .select("id")
      .single();
    const itemId = item.data!.id;
    const { group, ids } = await makeGroup(w, "Gruppo Regali", ["Anna", "Luca", "Marta", "Sofia"]);
    const done = await setSplit(db, {
      groupId: group,
      version: 1,
      mode: "custom",
      splits: [
        { id: null, originGuestId: null, guestIds: [ids["Anna"]!, ids["Luca"]!] },
        { id: null, originGuestId: null, guestIds: [ids["Marta"]!, ids["Sofia"]!] },
      ],
    });
    if (!done.ok) throw new Error("setSplit");
    const [a, b] = done.data.splits;
    const la = await linkFor(w, { splitId: a!.id });
    const lb = await linkFor(w, { splitId: b!.id });

    const restore = (split: string | null, extra: Record<string, string | null> = {}) =>
      w.founderClient.rpc("gift_reservation_restore", {
        p_item_id: itemId,
        p_group_id: null as never,
        p_guest_id: null as never,
        p_split_id: split as never,
        ...extra,
      });
    const first = await restore(a!.id);
    expect(first.error).toBeNull();
    const id = (first.data as { id: string }).id;
    expect(((await restore(a!.id)).data as { id: string }).id).toBe(id); // idempotent

    const stateOf = async (hash: string) =>
      ((await pageOf(hash))["gifts"] as { items: { id: string; state: string }[] }).items.find(
        (i) => i.id === itemId,
      )!.state;
    expect(await stateOf(la.hash)).toBe("mine");
    expect(await stateOf(lb.hash)).toBe("taken");
    expect(JSON.stringify((await pageOf(lb.hash))["gifts"])).not.toMatch(/Anna|Luca/);

    expect((await restore(b!.id)).error?.message).toBe("item_taken");
    expect((await restore(a!.id, { p_group_id: group })).error?.message).toBe("invalid_target");
    expect((await restore(null)).error?.message).toBe("invalid_target");

    const listed = await w.founderClient.rpc("gift_reservations_list");
    const mine = (listed.data ?? []).find((r) => r.id === id);
    expect(mine).toMatchObject({
      split_id: a!.id,
      guest_id: null,
      group_id: null,
      label: "Anna e Luca",
      active: true,
    });
    expect(COUPLE).toEqual(["Jolanda", "Tito"]);
  });
});

describe("two partners: the second one sees the first one's division", () => {
  it("the other partner reads the same division and its write on an old version is refused", async () => {
    const partner = await addPartnerB(w);
    const { group, ids } = await makeGroup(w, "Gruppo Due Partner", ["Anna", "Luca", "Marta"]);
    expect(
      await setSplit(db, {
        groupId: group,
        version: 1,
        mode: "custom",
        splits: [{ id: null, originGuestId: null, guestIds: [ids["Anna"]!, ids["Luca"]!] }],
      }),
    ).toMatchObject({ ok: true });
    const theirs = (await loadRsvp(partner.client as unknown as Db, when))!;
    expect(theirs.splits?.filter((s) => s.groupId === group).map((s) => s.guestIds)).toContainEqual(
      [ids["Anna"], ids["Luca"]],
    );
    const late = await setSplit(partner.client as unknown as Db, {
      groupId: group,
      version: 1,
      mode: "separate",
    });
    expect(late).toMatchObject({ ok: false, code: "group_changed" });
  });
});
