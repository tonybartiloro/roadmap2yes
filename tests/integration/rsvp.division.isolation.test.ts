import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Db } from "@/features/guests/data";
import { purgeEntity } from "@/features/guests/data";
import { revokeLink, rotateLink, setSplit } from "@/features/rsvp/data";
import { deriveRsvpToken, hashRsvpToken } from "@/features/rsvp/token";
import { FAKE_RSVP_LINK_SECRET } from "@/lib/app-config";
import type { TestWedding } from "../support/supabase";
import { linkFor, makeGroup, NOW, namesOn, pageOf, setCouple } from "../acceptance/support/invites";
import { newWedding, submitRpc } from "../acceptance/support/rsvp";
import { sql } from "../acceptance/support/sql";

/**
 * FEAT-2026-026 T13, the core promise (BR1, BR15, AC8, AC17): whoever opens a link never reaches the names, the
 * answers, the gifts or the invitation of another recipient. One world with four links, all of them SENT as
 * invitations (so the page carries the invitation too), and after every event that can move people between links
 * (division, move, rotation, revocation, trash, permanent deletion of a person and of a group) every page is read
 * again and searched for the names and ids of the people of the OTHER links. Fake names only.
 */
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => null }));

const when = new Date(NOW);
let w: TestWedding;
let db: Db;
let ids: Record<string, string>;
let group: string;
let splitA: string;
let splitB: string;
const links: Record<"A" | "B" | "L" | "H", { id: string; hash: string }> = {} as never;

const OWN: Record<keyof typeof links, string[]> = {
  A: ["Anna", "Luca"],
  B: ["Marta", "Sofia"],
  L: ["Leo"],
  H: ["Nina", "Paolo"],
};
const EVERYONE = ["Anna", "Luca", "Marta", "Sofia", "Leo", "Nina", "Paolo"];

async function send(linkId: string): Promise<void> {
  const r = await w.founderClient.rpc("rsvp_mark_shared", {
    p_link_id: linkId,
    p_now: NOW,
    p_invite: true,
  });
  expect(r.error?.message).toBeUndefined();
  expect((r.data as { invited: boolean }).invited).toBe(true);
}

beforeAll(async () => {
  w = await newWedding();
  db = w.founderClient as unknown as Db;
  setCouple(w.weddingId);
  const g = await makeGroup(w, "Gruppo Isolato", [
    "Anna",
    "Luca",
    "Marta",
    ["Sofia", "child"],
    ["Leo", "infant"],
  ]);
  const h = await makeGroup(w, "Gruppo Insieme", ["Nina", "Paolo"]);
  ids = { ...g.ids, ...h.ids };
  group = g.group;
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
  [splitA, splitB] = done.data.splits.map((s) => s.id) as [string, string];
  links.A = await linkFor(w, { splitId: splitA }).then((l) => ({ id: l.linkId, hash: l.hash }));
  links.B = await linkFor(w, { splitId: splitB }).then((l) => ({ id: l.linkId, hash: l.hash }));
  links.L = await linkFor(w, { guestId: ids["Leo"]! }).then((l) => ({
    id: l.linkId,
    hash: l.hash,
  }));
  links.H = await linkFor(w, { groupId: h.group }).then((l) => ({ id: l.linkId, hash: l.hash }));
  for (const l of Object.values(links)) await send(l.id);
}, 60_000);

type Allowed = Partial<Record<keyof typeof links, string[] | "neutral">>;

/** Every page again: the names it shows are exactly `allowed` (own people), nothing of the others appears anywhere. */
async function assertWorld(label: string, allowed: Allowed): Promise<void> {
  for (const key of Object.keys(links) as (keyof typeof links)[]) {
    const want = allowed[key] ?? OWN[key];
    const page = await pageOf(links[key].hash);
    if (want === "neutral") {
      expect(page, `${label}: ${key}`).toEqual({ ok: false });
      continue;
    }
    expect(namesOn(page).sort(), `${label}: ${key}`).toEqual([...want].sort());
    const text = JSON.stringify(page);
    for (const other of EVERYONE.filter((n) => !want.includes(n))) {
      expect(text, `${label}: ${key} mentions ${other}`).not.toContain(other);
      expect(text, `${label}: ${key} holds the id of ${other}`).not.toContain(ids[other]!);
    }
    // the invitation, if there, is about the same people and nobody else
    const invitation = page["invitation"] as { people: string[] } | null;
    if (invitation) {
      const shown = (page["people"] as { id: string }[]).map((p) => p.id).sort();
      expect([...invitation.people].sort(), `${label}: ${key} invitation`).toEqual(shown);
    }
  }
}

describe("the person whose link an invitation uses moves out (SEC2-2, BR15)", () => {
  it("the link Sofia was sent never shows Leo's name or answer once she is in another invitation, and cannot answer for him", async () => {
    const own = await newWedding();
    setCouple(own.weddingId);
    const ownDb = own.founderClient as unknown as Db;
    const g = await makeGroup(own, "Gruppo Origine", [
      "Marta",
      "Anna",
      ["Sofia", "child"],
      ["Leo", "infant"],
    ]);
    const sofia = g.ids["Sofia"]!;
    const leo = g.ids["Leo"]!;
    const version = () =>
      Number(sql(`select version from public.guest_groups where id = '${g.group}'`));
    expect(
      await setSplit(ownDb, { groupId: g.group, version: version(), mode: "separate" }),
    ).toMatchObject({ ok: true });
    const hers = await linkFor(own, { guestId: sofia }); // the link sent to Sofia
    expect(
      (
        await own.founderClient.rpc("rsvp_mark_shared", {
          p_link_id: hers.linkId,
          p_now: NOW,
          p_invite: true,
        })
      ).error,
    ).toBeNull();
    const made = await setSplit(ownDb, {
      groupId: g.group,
      version: version(),
      mode: "custom",
      splits: [
        { id: null, originGuestId: sofia, guestIds: [sofia, leo] },
        { id: null, originGuestId: null, guestIds: [g.ids["Marta"]!, g.ids["Anna"]!] },
      ],
    });
    if (!made.ok) throw new Error("setSplit");
    const [x, y] = made.data.splits;
    expect(namesOn(await pageOf(hers.hash)).sort()).toEqual(["Leo", "Sofia"]);
    expect(
      (await submitRpc(hers.hash, [{ id: leo, status: "yes", diet: ["vegan"] }])).error,
    ).toBeNull();

    // the couple moves Sofia to the other invitation
    const moved = await setSplit(ownDb, {
      groupId: g.group,
      version: version(),
      mode: "custom",
      splits: [
        { id: x!.id, originGuestId: null, guestIds: [leo] },
        { id: y!.id, originGuestId: null, guestIds: [g.ids["Marta"]!, g.ids["Anna"]!, sofia] },
      ],
    });
    expect(moved).toMatchObject({ ok: true });

    const page = await pageOf(hers.hash);
    const seen = page["ok"] === false ? [] : namesOn(page);
    expect(seen, "Sofia's link must not show Leo any more").not.toContain("Leo");
    expect(JSON.stringify(page)).not.toMatch(/vegan|Leo/);
    const answer = await submitRpc(hers.hash, [{ id: leo, status: "no" }]);
    expect(answer.error).toBeNull();
    expect(
      sql(`select status from public.rsvp_responses where id = '${leo}'`),
      "Leo's answer",
    ).toBe("yes");
  });
});

describe("nobody reaches another recipient's names, answers, gifts or invitation (AC8, AC17, BR15)", () => {
  it("the starting world: four links, each with its own people and its own invitation", async () => {
    await assertWorld("start", {});
    for (const l of Object.values(links)) {
      expect((await pageOf(l.hash))["invitation"], "sent = invitation").not.toBeNull();
    }
  });

  it("an answer for a person of another link is refused and writes nothing (also the answers of the others stay private)", async () => {
    const own = await submitRpc(links.B.hash, [
      { id: ids["Marta"]!, status: "yes", diet: ["vegan"] },
    ]);
    expect(own.error?.message).toBeUndefined();
    for (const [key, foreign] of [
      ["A", "Marta"],
      ["H", "Marta"],
      ["L", "Sofia"],
      ["B", "Anna"],
    ] as const) {
      const r = await submitRpc(links[key].hash, [{ id: ids[foreign]!, status: "no" }]);
      // the database skips an id the link does not cover: the answer says nothing of that person and writes nothing
      expect(JSON.stringify(r.data), `${key} -> ${foreign}`).not.toContain(ids[foreign]!);
    }
    expect(sql(`select status from public.rsvp_responses where id = '${ids["Marta"]}'`)).toBe(
      "yes",
    );
    expect(
      sql(
        `select count(*) from public.rsvp_responses where id in ('${ids["Anna"]}','${ids["Sofia"]}')`,
      ),
    ).toBe("0");
    expect(JSON.stringify(await pageOf(links.A.hash))).not.toContain("vegan");
    await assertWorld("after answers", {});
  });

  it("a gift reserved by one invitation shows as taken to the others, with no name", async () => {
    expect((await w.founderClient.rpc("gifts_set_visible", { p_visible: true })).error).toBeNull();
    const item = await w.founderClient
      .from("gift_items")
      .insert({ wedding_id: w.weddingId, kind: "item", name: "Pentola finta", amount_cents: 5_000 })
      .select("id")
      .single();
    const reserved = await w.founderClient.rpc("gift_reservation_restore", {
      p_item_id: item.data!.id,
      p_group_id: null as never,
      p_guest_id: null as never,
      p_split_id: splitA,
    });
    expect(reserved.error).toBeNull();
    const stateFor = async (key: keyof typeof links) =>
      (
        (await pageOf(links[key].hash))["gifts"] as { items: { id: string; state: string }[] }
      ).items.find((i) => i.id === item.data!.id)!.state;
    expect(await stateFor("A")).toBe("mine");
    for (const key of ["B", "L", "H"] as const) expect(await stateFor(key)).toBe("taken");
    await assertWorld("after gift", {});
  });

  it("a person moves from one invitation to the other and back: each page follows, never shows both", async () => {
    const [a, b] = [splitA, splitB];
    const move = (a_: string[], b_: string[]) =>
      setSplit(db, {
        groupId: group,
        version: Number(sql(`select version from public.guest_groups where id = '${group}'`)),
        mode: "custom",
        splits: [
          { id: a, originGuestId: null, guestIds: a_.map((n) => ids[n]!) },
          { id: b, originGuestId: null, guestIds: b_.map((n) => ids[n]!) },
        ],
      });
    expect(await move(["Anna", "Luca", "Sofia"], ["Marta"])).toMatchObject({ ok: true });
    await assertWorld("Sofia to A", { A: ["Anna", "Luca", "Sofia"], B: ["Marta"] });
    expect(await move(["Anna", "Luca"], ["Marta", "Sofia"])).toMatchObject({ ok: true });
    await assertWorld("Sofia back", {});
  });

  it("a rotation: the old link is neutral, the new one covers the same people and is NOT an invitation yet (BR16)", async () => {
    const rotated = await rotateLink(db, {
      secret: FAKE_RSVP_LINK_SECRET,
      now: when,
      linkId: links.A.id,
    });
    if (!rotated.ok) throw new Error("rotate");
    const fresh = hashRsvpToken(deriveRsvpToken(FAKE_RSVP_LINK_SECRET, rotated.data.linkId));
    expect(await pageOf(links.A.hash)).toEqual({ ok: false });
    const page = await pageOf(fresh);
    expect(namesOn(page).sort()).toEqual(["Anna", "Luca"]);
    expect(page["invitation"]).toBeNull();
    expect(JSON.stringify(page)).not.toMatch(/Marta|Sofia|Leo|Nina|Paolo/);
    links.A = { id: rotated.data.linkId, hash: fresh };
    await send(links.A.id);
    await assertWorld("after rotation", {});
  });

  it("a revocation: that link is neutral, the others do not change", async () => {
    expect(await revokeLink(db, { linkId: links.B.id })).toMatchObject({ ok: true });
    await assertWorld("B revoked", { B: "neutral" });
  });

  it("a person in the trash disappears from their invitation and from every other page; coming back restores them", async () => {
    sql(`update public.guests set deleted_at = now() where id = '${ids["Luca"]}'`);
    await assertWorld("Luca in the trash", { A: ["Anna"], B: "neutral" });
    sql(`update public.guests set deleted_at = null where id = '${ids["Luca"]}'`);
    await assertWorld("Luca back", { B: "neutral" });
  });

  it("an invitation whose people are all in the trash, then back: still nobody else's names", async () => {
    sql(
      `update public.guests set deleted_at = now() where id in ('${ids["Anna"]}','${ids["Luca"]}')`,
    );
    await assertWorld("A empty", { A: "neutral", B: "neutral" });
    sql(
      `update public.guests set deleted_at = null where id in ('${ids["Anna"]}','${ids["Luca"]}')`,
    );
    await assertWorld("A back", { B: "neutral" });
  });

  it("permanent deletion of a person: gone from the page, the invitation goes on for the others, nobody gets their name", async () => {
    sql(`update public.guests set deleted_at = now() where id = '${ids["Luca"]}'`);
    expect(await purgeEntity(db, { kind: "guest", id: ids["Luca"]! })).toMatchObject({ ok: true });
    await assertWorld("Luca deleted for good", { A: ["Anna"], B: "neutral" });
    const text = JSON.stringify(await Promise.all(Object.values(links).map((l) => pageOf(l.hash))));
    expect(text).not.toContain("Luca");
  });

  it("permanent deletion of the group: its invitations and links are gone, Leo (own link) and the other group are untouched", async () => {
    sql(`update public.guest_groups set deleted_at = now() where id = '${group}'`);
    expect(await purgeEntity(db, { kind: "group", id: group })).toMatchObject({ ok: true });
    const pages = {
      A: await pageOf(links.A.hash),
      B: await pageOf(links.B.hash),
      L: await pageOf(links.L.hash),
      H: await pageOf(links.H.hash),
    };
    // whatever the neighbours show, it is only their own people
    expect(namesOn(pages.H).sort()).toEqual(["Nina", "Paolo"]);
    for (const key of ["A", "B", "L"] as const) {
      const text = JSON.stringify(pages[key]);
      expect(text, `${key} mentions the other group`).not.toMatch(/Nina|Paolo/);
    }
    expect(pages.L).toMatchObject({ ok: true });
    expect(namesOn(pages.L)).toEqual(["Leo"]);
    expect(JSON.stringify(pages.L)).not.toMatch(/Anna|Marta|Sofia/);
  });
});
