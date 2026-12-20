import { describe, expect, it } from "vitest";
import {
  addPartnerB,
  anonClient,
  createUser,
  createWedding,
  serviceClient,
  signInAs,
  type TestClient,
  type TestWedding,
} from "../support/supabase";
import { newGroup, newLink, newPerson, newWedding } from "./support/rsvp";

/**
 * QA T11 (FEAT-2026-009), HTTP level: the three race scenarios of QA-2 (10 rounds each, two partners,
 * real parallel PostgREST calls), crossed items between two partners, RLS through the API and `anon`.
 * Every name starts with the AC/BR it proves (P10). Fake data only: names are invented, emails are
 * `@example.test`. Every test makes its own weddings, so the rows other suites left in the tables
 * never matter.
 *
 * Accepted outcomes (plan "Dati -> Guardie"): exactly one success, the loser carries the STABLE code
 * (P0001 + message), never a generic 23xxx, never a deadlock (40P01) nor a serialization failure.
 */

const ROUNDS = 10;
const STABLE = ["item_deleted", "amount_required", "item_already_received", "kind_locked"] as const;
const RECEIVED_ON = "2026-12-01";

type Failure = { code?: string; message: string } | null;
type Answer = { error: Failure; status: number };

const codeOf = (a: Answer): string => (a.error ? a.error.message : "ok");
const failures = (answers: Answer[]) => answers.filter((a) => a.error !== null);

/** No answer may be a 5xx, a deadlock, a serialization failure or a 23xxx (QA-2). */
function neverGeneric(answers: Answer[], label: string) {
  for (const a of answers) {
    expect(a.status, `${label}: HTTP ${a.status} ${a.error?.message ?? ""}`).toBeLessThan(500);
    expect(a.error?.code, label).not.toBe("40P01");
    expect(a.error?.code, label).not.toBe("40001");
    expect(a.error?.code ?? "", `${label}: ${a.error?.message}`).not.toMatch(/^23/);
  }
}

/** The loser's answer must be one of the stable business codes. */
function stable(a: Answer, allowed: readonly (typeof STABLE)[number][], label: string) {
  expect(a.error, label).not.toBeNull();
  expect(a.error!.code, label).toBe("P0001");
  expect(allowed as readonly string[], `${label}: ${a.error!.message}`).toContain(a.error!.message);
}

type Couple = { w: TestWedding; a: TestClient; b: TestClient };
async function newCouple(): Promise<Couple> {
  const w = await createWedding();
  const b = await addPartnerB(w);
  return { w, a: w.founderClient, b: b.client };
}

async function addItem(
  client: TestClient,
  weddingId: string,
  kind: "item" | "fund",
  name = "Regalo finto",
  amount: number | null = 10_000,
): Promise<string> {
  const r = await client
    .from("gift_items")
    .insert({ wedding_id: weddingId, kind, name, amount_cents: amount })
    .select("id")
    .single();
  if (r.error) throw new Error(`gift item: ${r.error.message}`);
  return r.data.id;
}

async function addReceived(
  client: TestClient,
  weddingId: string,
  itemId: string | null,
  extra: { amount?: number | null; giver?: string } = {},
): Promise<string> {
  const r = await client
    .from("gifts_received")
    .insert({
      wedding_id: weddingId,
      item_id: itemId,
      giver: extra.giver ?? "Zii Finti",
      what: itemId ? null : "Busta finta",
      amount_cents: extra.amount === undefined ? 5_000 : extra.amount,
      received_on: RECEIVED_ON,
    })
    .select("id")
    .single();
  if (r.error) throw new Error(`gift received: ${r.error.message}`);
  return r.data.id;
}

const now = () => new Date().toISOString();

const insertReceived = async (
  client: TestClient,
  weddingId: string,
  itemId: string,
  amount: number | null = 5_000,
): Promise<Answer> => {
  const r = await client
    .from("gifts_received")
    .insert({
      wedding_id: weddingId,
      item_id: itemId,
      giver: "Amici Finti",
      amount_cents: amount,
      received_on: RECEIVED_ON,
    })
    .select("id");
  return { error: r.error, status: r.status };
};

const liveReceived = async (itemId: string) => {
  const r = await serviceClient()
    .from("gifts_received")
    .select("id,amount_cents,deleted_at")
    .eq("item_id", itemId)
    .is("deleted_at", null);
  if (r.error) throw new Error(r.error.message);
  return r.data;
};

describe("AC11, AC12, BR3: concurrent second 'Segna ricevuto' on the same Regalo (QA-2, 10 rounds)", () => {
  it("AC11: two partners mark the same Regalo at once: exactly one wins, the other gets item_already_received", async () => {
    const { w, a, b } = await newCouple();
    for (let round = 0; round < ROUNDS; round += 1) {
      const item = await addItem(a, w.weddingId, "item", `Regalo finto ${round}`);
      const answers = await Promise.all([
        insertReceived(a, w.weddingId, item),
        insertReceived(b, w.weddingId, item),
      ]);
      neverGeneric(answers, `round ${round}`);
      expect(failures(answers), `round ${round}: ${answers.map(codeOf)}`).toHaveLength(1);
      stable(failures(answers)[0]!, ["item_already_received"], `round ${round}`);
      expect(await liveReceived(item), `round ${round}`).toHaveLength(1);
    }
  });

  it("BR3: a restore racing a new 'Segna ricevuto' on the same Regalo: exactly one live gift at the end, the loser is item_already_received", async () => {
    const { w, a, b } = await newCouple();
    for (let round = 0; round < ROUNDS; round += 1) {
      const item = await addItem(a, w.weddingId, "item", `Regalo ripristino ${round}`);
      const old = await addReceived(a, w.weddingId, item);
      const gone = await a.from("gifts_received").update({ deleted_at: now() }).eq("id", old);
      expect(gone.error).toBeNull();
      const answers = await Promise.all([
        a
          .from("gifts_received")
          .update({ deleted_at: null as unknown as string })
          .eq("id", old)
          .select("id")
          .then((r): Answer => ({ error: r.error, status: r.status })),
        insertReceived(b, w.weddingId, item),
      ]);
      neverGeneric(answers, `round ${round}`);
      expect(failures(answers), `round ${round}: ${answers.map(codeOf)}`).toHaveLength(1);
      stable(failures(answers)[0]!, ["item_already_received"], `round ${round}`);
      expect(await liveReceived(item), `round ${round}`).toHaveLength(1);
    }
  });

  it("AC11: on a Quota two partners can both add a contribution (the lock never refuses what is allowed)", async () => {
    const { w, a, b } = await newCouple();
    const fund = await addItem(a, w.weddingId, "fund", "Viaggio finto", 300_000);
    for (let round = 0; round < ROUNDS; round += 1) {
      const answers = await Promise.all([
        insertReceived(a, w.weddingId, fund),
        insertReceived(b, w.weddingId, fund),
      ]);
      neverGeneric(answers, `round ${round}`);
      expect(failures(answers), `round ${round}`).toHaveLength(0);
    }
    expect(await liveReceived(fund)).toHaveLength(ROUNDS * 2);
  });
});

describe("AC12, BR5: a received gift racing a kind change (QA-2, 10 rounds)", () => {
  it("BR5: Regalo -> Quota while the other partner adds a received gift with no amount: exactly one wins, the state stays coherent", async () => {
    const { w, a, b } = await newCouple();
    for (let round = 0; round < ROUNDS; round += 1) {
      const item = await addItem(a, w.weddingId, "item", `Regalo tipo ${round}`);
      const answers = await Promise.all([
        a
          .from("gift_items")
          .update({ kind: "fund" })
          .eq("id", item)
          .select("id")
          .then((r): Answer => ({ error: r.error, status: r.status })),
        insertReceived(b, w.weddingId, item, null),
      ]);
      neverGeneric(answers, `round ${round}`);
      expect(failures(answers), `round ${round}: ${answers.map(codeOf)}`).toHaveLength(1);
      stable(failures(answers)[0]!, ["kind_locked", "amount_required"], `round ${round}`);
      // coherent end state: never a Quota with a live received gift without amount, never a Regalo with two
      const kind = (await serviceClient().from("gift_items").select("kind").eq("id", item).single())
        .data!.kind;
      const live = await liveReceived(item);
      if (kind === "fund") expect(live.filter((r) => r.amount_cents === null), `round ${round}`).toEqual([]);
      else expect(live.length, `round ${round}`).toBeLessThanOrEqual(1);
    }
  });
});

describe("AC12, BR4: a received gift racing the deletion of its item (QA-2, 10 rounds)", () => {
  it("BR4: the deletion wins and the gift fails with item_deleted, or the gift wins and stays linked; never a live gift created after", async () => {
    const { w, a, b } = await newCouple();
    for (let round = 0; round < ROUNDS; round += 1) {
      const item = await addItem(a, w.weddingId, "item", `Regalo eliminato ${round}`);
      const answers = await Promise.all([
        a
          .from("gift_items")
          .update({ deleted_at: now() })
          .eq("id", item)
          .select("id")
          .then((r): Answer => ({ error: r.error, status: r.status })),
        insertReceived(b, w.weddingId, item),
      ]);
      neverGeneric(answers, `round ${round}`);
      expect(answers[0]!.error, `round ${round}: the deletion never fails`).toBeNull();
      const gift = answers[1]!;
      if (gift.error) stable(gift, ["item_deleted"], `round ${round}`);
      const live = await liveReceived(item);
      expect(live.length, `round ${round}`).toBe(gift.error ? 0 : 1);
    }
  });
});

describe("AC12: crossed items between two partners never deadlock (QA-2, 40P01)", () => {
  it("AC12: A moves a gift to item Y while B moves another to item X, 10 rounds: both succeed, no 40P01", async () => {
    const { w, a, b } = await newCouple();
    for (let round = 0; round < ROUNDS; round += 1) {
      const x = await addItem(a, w.weddingId, "fund", `Quota X ${round}`, 100_000);
      const y = await addItem(a, w.weddingId, "fund", `Quota Y ${round}`, 100_000);
      const onX = await addReceived(a, w.weddingId, x);
      const onY = await addReceived(a, w.weddingId, y);
      const move = (client: TestClient, id: string, to: string) =>
        client
          .from("gifts_received")
          .update({ item_id: to })
          .eq("id", id)
          .select("id")
          .then((r): Answer => ({ error: r.error, status: r.status }));
      const answers = await Promise.all([
        move(a, onX, y),
        move(b, onY, x),
        // plus edits of the two items by the partners at the same time
        a
          .from("gift_items")
          .update({ notes: "nota finta" })
          .eq("id", x)
          .select("id")
          .then((r): Answer => ({ error: r.error, status: r.status })),
        b
          .from("gift_items")
          .update({ notes: "altra nota finta" })
          .eq("id", y)
          .select("id")
          .then((r): Answer => ({ error: r.error, status: r.status })),
      ]);
      neverGeneric(answers, `round ${round}`);
      expect(failures(answers), `round ${round}: ${answers.map(codeOf)}`).toHaveLength(0);
    }
  });

  it("BR8: two inserts racing at the 199th item may end at 201, never with an error (the app checks the limit)", async () => {
    const { w, a, b } = await newCouple();
    const rows = Array.from({ length: 199 }, (_, i) => ({
      wedding_id: w.weddingId,
      kind: "item",
      name: `Voce finta ${i + 1}`,
    }));
    const seeded = await serviceClient().from("gift_items").insert(rows);
    expect(seeded.error).toBeNull();
    const answers = await Promise.all(
      [a, b].map((client, i) =>
        client
          .from("gift_items")
          .insert({ wedding_id: w.weddingId, kind: "item", name: `Gara ${i}` })
          .select("id")
          .then((r): Answer => ({ error: r.error, status: r.status })),
      ),
    );
    neverGeneric(answers, "199th");
    expect(failures(answers)).toHaveLength(0);
    const count = await serviceClient()
      .from("gift_items")
      .select("id", { count: "exact", head: true })
      .eq("wedding_id", w.weddingId)
      .is("deleted_at", null);
    expect(count.count).toBe(201);
  });
});

describe("AC12, AC14: RLS through the API (partners, other wedding, family, planner, anon)", () => {
  it("AC12: both partners read and write the same list; the other partner's edit is visible", async () => {
    const { w, a, b } = await newCouple();
    const item = await addItem(a, w.weddingId, "item", "Servizio finto");
    const seen = await b.from("gift_items").select("id,name").eq("id", item).single();
    expect(seen.data?.name).toBe("Servizio finto");
    const edited = await b.from("gift_items").update({ promised: true, promised_by: "Anna Finta" }).eq("id", item).select("id");
    expect(edited.error).toBeNull();
    expect(edited.data).toHaveLength(1);
    const received = await addReceived(b, w.weddingId, item);
    const back = await a.from("gifts_received").select("id").eq("id", received);
    expect(back.data).toHaveLength(1);
  });

  it("AC12: another wedding sees nothing, writes nothing and cannot link a received gift to my item", async () => {
    const mine = await newCouple();
    const theirs = await createWedding();
    const item = await addItem(mine.a, mine.w.weddingId, "item", "Vaso finto");
    const received = await addReceived(mine.a, mine.w.weddingId, item);
    const x = theirs.founderClient;

    expect((await x.from("gift_items").select("id").eq("id", item)).data).toEqual([]);
    expect((await x.from("gifts_received").select("id").eq("id", received)).data).toEqual([]);

    // update and soft delete of my rows match nothing
    const upd = await x.from("gift_items").update({ name: "Rubato" }).eq("id", item).select("id");
    expect(upd.data ?? []).toEqual([]);
    const del = await x.from("gifts_received").update({ deleted_at: now() }).eq("id", received).select("id");
    expect(del.data ?? []).toEqual([]);

    // an insert into my wedding is refused by RLS (42501)
    const into = await x
      .from("gift_items")
      .insert({ wedding_id: mine.w.weddingId, kind: "item", name: "Intruso" });
    expect(into.error?.code).toBe("42501");
    const intoReceived = await x.from("gifts_received").insert({
      wedding_id: mine.w.weddingId,
      item_id: item,
      giver: "Intruso",
      received_on: RECEIVED_ON,
    });
    // QA-17: the guard checks the caller's gifts write permission first: an outsider gets 42501 and
    // learns nothing about the item (no stable business code).
    expect(intoReceived.error?.code, intoReceived.error?.message).toBe("42501");
    const strangers = await serviceClient()
      .from("gifts_received")
      .select("id")
      .eq("wedding_id", mine.w.weddingId)
      .eq("giver", "Intruso");
    expect(strangers.data).toEqual([]);

    // with THEIR wedding id the composite FK refuses my item (a gift never points to a foreign item)
    const cross = await x.from("gifts_received").insert({
      wedding_id: theirs.weddingId,
      item_id: item,
      giver: "Intruso",
      received_on: RECEIVED_ON,
    });
    expect(cross.error?.code, cross.error?.message).toBe("23503");

    // and I cannot move my gift to their item either
    const theirItem = await addItem(x, theirs.weddingId, "fund", "Quota loro");
    const moved = await mine.a.from("gifts_received").update({ item_id: theirItem }).eq("id", received).select("id");
    expect(moved.error?.code, moved.error?.message).toBe("23503");

    // nothing of mine changed
    const row = await serviceClient().from("gift_items").select("name,version").eq("id", item).single();
    expect(row.data).toEqual({ name: "Vaso finto", version: 1 });
  });

  it.each(["family", "planner"] as const)("AC12: a %s member of the wedding is refused on both tables", async (role) => {
    const { w, a } = await newCouple();
    const item = await addItem(a, w.weddingId, "item", "Lampada finta");
    const member = await createUser();
    const joined = await serviceClient().from("memberships").insert({ wedding_id: w.weddingId, user_id: member.id, role });
    expect(joined.error).toBeNull();
    const client = await signInAs(member);
    expect((await client.from("gift_items").select("id").eq("wedding_id", w.weddingId)).data).toEqual([]);
    expect((await client.from("gifts_received").select("id").eq("wedding_id", w.weddingId)).data).toEqual([]);
    const ins = await client.from("gift_items").insert({ wedding_id: w.weddingId, kind: "item", name: "No" });
    expect(ins.error?.code).toBe("42501");
    const upd = await client.from("gift_items").update({ name: "No" }).eq("id", item).select("id");
    expect(upd.data ?? []).toEqual([]);
  });

  it("AC12: no hard delete, and the grant keeps version, wedding_id and the audit columns out of reach", async () => {
    const { w, a } = await newCouple();
    const item = await addItem(a, w.weddingId, "item", "Piatto finto");
    const received = await addReceived(a, w.weddingId, item);
    const del = await a.from("gift_items").delete().eq("id", item);
    expect(del.error?.code).toBe("42501");
    const delReceived = await a.from("gifts_received").delete().eq("id", received);
    expect(delReceived.error?.code).toBe("42501");
    for (const column of ["version", "wedding_id", "created_by", "deleted_by"] as const) {
      const r = await a.from("gift_items").update({ [column]: column === "version" ? 99 : w.weddingId } as never).eq("id", item);
      expect(r.error?.code, column).toBe("42501");
    }
    const bad = await a.from("gifts_received").update({ version: 99 }).eq("id", received);
    expect(bad.error?.code).toBe("42501");
  });

  it("AC12: the database refuses the pgTAP rules also through the API (link, amount, dates, limits)", async () => {
    const { w, a } = await newCouple();
    const bad = async (row: Record<string, unknown>) =>
      (await a.from("gift_items").insert({ wedding_id: w.weddingId, kind: "item", name: "Voce finta", ...row } as never)).error?.code;
    expect(await bad({ url: "javascript:alert(1)" })).toBe("23514");
    expect(await bad({ url: "https://esempio.invalid/con spazio" })).toBe("23514");
    expect(await bad({ url: "HTTP://esempio.invalid/x" })).toBeUndefined(); // P9: case-insensitive scheme
    expect(await bad({ amount_cents: 100_000_000_001 })).toBe("23514");
    expect(await bad({ amount_cents: 100_000_000_000 })).toBeUndefined();
    expect(await bad({ name: "x".repeat(81) })).toBe("23514");
    const fund = await addItem(a, w.weddingId, "fund", "Quota finta");
    const noAmount = await insertReceived(a, w.weddingId, fund, null);
    stable(noAmount, ["amount_required"], "fund without amount");
    const thanksEarly = await a.from("gifts_received").insert({
      wedding_id: w.weddingId,
      item_id: fund,
      giver: "Zii Finti",
      amount_cents: 100,
      received_on: "2026-12-05",
      thanked_on: "2026-12-04",
    });
    expect(thanksEarly.error?.code).toBe("23514");
  });

  it("AC14: anon cannot read or write either table", async () => {
    const { w, a } = await newCouple();
    const item = await addItem(a, w.weddingId, "item", "Cornice finta");
    const received = await addReceived(a, w.weddingId, item);
    const anon = anonClient();
    for (const table of ["gift_items", "gifts_received"] as const) {
      const r = await anon.from(table).select("id");
      expect((r.data ?? []).length, table).toBe(0);
      expect(r.error?.code, table).toBe("42501");
    }
    const ins = await anon.from("gift_items").insert({ wedding_id: w.weddingId, kind: "item", name: "Anon" });
    expect(ins.error?.code).toBe("42501");
    const upd = await anon.from("gifts_received").update({ giver: "Anon" }).eq("id", received);
    expect(upd.error?.code).toBe("42501");
  });

  it("AC14: nothing of the list reaches the public RSVP page of R-04 nor anon", async () => {
    const w = await newWedding({ date: "2031-06-01" });
    const SENTINEL = "Sentinella Finta Zzq";
    const item = await addItem(w.founderClient, w.weddingId, "item", `Vaso ${SENTINEL}`);
    await w.founderClient.from("gift_items").update({ notes: SENTINEL, url: `https://esempio.invalid/${SENTINEL}` }).eq("id", item);
    await addReceived(w.founderClient, w.weddingId, item, { giver: SENTINEL });
    const group = await newGroup(w, "Famiglia Finta");
    await newPerson(w, "Anna", group);
    const link = await newLink(w, { groupId: group });
    const page = await serviceClient().rpc("rsvp_page", { p_token_hash: link.hash });
    expect(page.error).toBeNull();
    // FEAT-2026-016 (ADR-0008): no gift_settings row = the list is visible (it starts ON): the page carries
    // the block with the live item (its name and link are meant for guests)
    expect((page.data as Record<string, unknown>)["gifts"]).toEqual(expect.objectContaining({ items: expect.any(Array) }));
    expect(JSON.stringify(page.data)).not.toContain("giver");
    // Switched off (an explicit row), the key `gifts` is always there and is `null`: no trace of the list at all
    expect((await w.founderClient.rpc("gifts_set_visible", { p_visible: false })).error).toBeNull();
    const closed = await serviceClient().rpc("rsvp_page", { p_token_hash: link.hash });
    expect(closed.error).toBeNull();
    expect(JSON.stringify(closed.data)).not.toContain(SENTINEL);
    expect((closed.data as Record<string, unknown>)["gifts"]).toBeNull();
    expect(JSON.stringify(closed.data).replace('"gifts":null', "")).not.toMatch(/gift|regal/i);
    const anon = await anonClient().rpc("rsvp_page", { p_token_hash: link.hash } as never);
    expect(anon.error?.code).toBe("42501");
  });

  it("AC14: the audit log keeps no name, giver or note of the list, only who and when", async () => {
    const { w, a } = await newCouple();
    const SENTINEL = "Marco Finto Qxz";
    const item = await addItem(a, w.weddingId, "item", `Vaso ${SENTINEL}`);
    await a.from("gift_items").update({ promised: true, promised_by: SENTINEL, notes: SENTINEL }).eq("id", item);
    const received = await addReceived(a, w.weddingId, item, { giver: SENTINEL });
    await a.from("gifts_received").update({ notes: SENTINEL }).eq("id", received);
    await a.from("gift_items").update({ deleted_at: now() }).eq("id", item);
    const rows = await serviceClient().from("audit_log").select("*").eq("wedding_id", w.weddingId);
    expect(rows.error).toBeNull();
    expect((rows.data ?? []).length).toBeGreaterThan(0);
    expect(JSON.stringify(rows.data)).not.toContain("Qxz");
  });
});

describe("AC11: the stable business code reaches the API caller", () => {
  it("AC11: a new link to a deleted item answers P0001 item_deleted, never a generic error", async () => {
    const { w, a } = await newCouple();
    const item = await addItem(a, w.weddingId, "item", "Regalo da eliminare");
    await a.from("gift_items").update({ deleted_at: now() }).eq("id", item);
    const r = await insertReceived(a, w.weddingId, item);
    stable(r, STABLE, "deleted item");
    expect(r.error!.message).toBe("item_deleted");
  });
});
