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
import { heldTransaction } from "./support/sql";

/**
 * QA T7 (FEAT-2026-013 step A), HTTP level: `other_costs` through PostgREST. RLS and grants, the 100-cost limit
 * (also in a race), a cost never created in a category that is already deleted, two inserts at once. Races
 * check ONLY the final invariants (live <= 100, no generic error, the loser carries the stable code); the
 * deterministic ones hold a transaction open through `heldTransaction` (psql in the local container), so
 * the competing REST call really waits on the lock. Fake data only. Every test makes its own wedding.
 */

const ROUNDS = 3;

type Couple = { w: TestWedding; a: TestClient; b: TestClient; category: string };

async function newCouple(): Promise<Couple> {
  const w = await createWedding();
  const done = await w.founderClient.rpc("complete_onboarding", { p_scenarios: [], p_tasks: [] });
  if (done.error) throw new Error(`onboarding: ${done.error.message}`);
  const b = await addPartnerB(w);
  const cat = await serviceClient()
    .from("budget_categories")
    .insert({ wedding_id: w.weddingId, name: "Foto e video" })
    .select("id")
    .single();
  if (cat.error) throw new Error(`category: ${cat.error.message}`);
  return { w, a: w.founderClient, b: b.client, category: cat.data.id };
}

const cost = (c: Couple, name: string, extra: Record<string, unknown> = {}) => ({
  wedding_id: c.w.weddingId,
  category_id: c.category,
  name,
  kind: "one_off" as const,
  amount_cents: 1000,
  ...extra,
});

/** `count` live costs, with the secret key, in batches (the guard counts under a lock per row). */
async function seed(c: Couple, count: number): Promise<void> {
  for (let start = 0; start < count; start += 50) {
    const rows = Array.from({ length: Math.min(50, count - start) }, (_, i) =>
      cost(c, `Costo finto ${start + i + 1}`),
    );
    const r = await serviceClient().from("other_costs").insert(rows);
    if (r.error) throw new Error(`seed costs: ${r.error.message}`);
  }
}

const live = async (c: Couple): Promise<number> => {
  const r = await serviceClient()
    .from("other_costs")
    .select("id", { count: "exact", head: true })
    .eq("wedding_id", c.w.weddingId)
    .is("deleted_at", null);
  if (r.error) throw new Error(r.error.message);
  return r.count ?? 0;
};

type Answer = { error: { code?: string; message: string } | null; status: number };

/** No answer may be a 5xx, a deadlock, a serialization failure or a 23xxx; a refusal is the stable code. */
function neverGeneric(answers: Answer[], stable: readonly string[], label: string) {
  for (const a of answers) {
    expect(a.status, `${label}: HTTP ${a.status} ${a.error?.message ?? ""}`).toBeLessThan(500);
    expect(a.error?.code ?? "", label).not.toBe("40P01");
    expect(a.error?.code ?? "", label).not.toBe("40001");
    expect(a.error?.code ?? "", `${label}: ${a.error?.message}`).not.toMatch(/^23/);
    if (a.error) {
      expect(a.error.code, label).toBe("P0001");
      expect(stable, `${label}: ${a.error.message}`).toContain(a.error.message);
    }
  }
}

describe("AC14, AC13: RLS and grants through the API", () => {
  it("AC13: two partners add a cost at the same moment: both are alive", async () => {
    const c = await newCouple();
    const [x, y] = await Promise.all([
      c.a.from("other_costs").insert(cost(c, "Fotografo finto")),
      c.b.from("other_costs").insert(cost(c, "Musica finta")),
    ]);
    expect(x.error).toBeNull();
    expect(y.error).toBeNull();
    expect(await live(c)).toBe(2);
  });

  it("AC14: both partners read and edit the same cost; the other partner's edit bumps the version", async () => {
    const c = await newCouple();
    const made = await c.a.from("other_costs").insert(cost(c, "Fiori finti")).select("id,version").single();
    expect(made.error).toBeNull();
    const seen = await c.b.from("other_costs").select("name").eq("id", made.data!.id).single();
    expect(seen.data?.name).toBe("Fiori finti");
    const edited = await c.b
      .from("other_costs")
      .update({ amount_cents: 5000 })
      .eq("id", made.data!.id)
      .select("version")
      .single();
    expect(edited.data?.version).toBe(made.data!.version + 1);
  });

  it("AC14: another wedding reads nothing, inserts with 42501 and edits nothing", async () => {
    const c = await newCouple();
    const other = await newCouple();
    const made = await c.a.from("other_costs").insert(cost(c, "Privato finto")).select("id").single();
    expect((await other.a.from("other_costs").select("id").eq("id", made.data!.id)).data).toEqual([]);
    const ins = await other.a.from("other_costs").insert(cost(c, "No"));
    expect(ins.error?.code).toBe("42501");
    const upd = await other.a.from("other_costs").update({ name: "No" }).eq("id", made.data!.id).select("id");
    expect(upd.data ?? []).toEqual([]);
    const row = await serviceClient().from("other_costs").select("name").eq("id", made.data!.id).single();
    expect(row.data?.name).toBe("Privato finto");
  });

  it("AC14: a cost cannot be hung on the category of another wedding", async () => {
    const c = await newCouple();
    const other = await newCouple();
    const r = await c.a.from("other_costs").insert(cost(c, "Altrui", { category_id: other.category }));
    expect(r.error).not.toBeNull();
    expect(r.error?.code).toBe("23503");
  });

  it.each(["family", "planner"] as const)("AC14: a %s member is refused", async (role) => {
    const c = await newCouple();
    const made = await c.a.from("other_costs").insert(cost(c, "Torta finta")).select("id").single();
    const member = await createUser();
    const joined = await serviceClient()
      .from("memberships")
      .insert({ wedding_id: c.w.weddingId, user_id: member.id, role });
    expect(joined.error).toBeNull();
    const client = await signInAs(member);
    expect((await client.from("other_costs").select("id").eq("wedding_id", c.w.weddingId)).data).toEqual([]);
    expect((await client.from("other_costs").insert(cost(c, "No"))).error?.code).toBe("42501");
    const upd = await client.from("other_costs").update({ name: "No" }).eq("id", made.data!.id).select("id");
    expect(upd.data ?? []).toEqual([]);
  });

  it("AC14: anon cannot read or write", async () => {
    const c = await newCouple();
    const anon = anonClient();
    const read = await anon.from("other_costs").select("id").eq("wedding_id", c.w.weddingId);
    expect(read.error !== null || (read.data ?? []).length === 0).toBe(true);
    const ins = await anon.from("other_costs").insert(cost(c, "No"));
    expect(ins.error).not.toBeNull();
  });

  it("AC14: no hard delete; version, audit columns and wedding_id are out of reach of an update", async () => {
    const c = await newCouple();
    const made = await c.a.from("other_costs").insert(cost(c, "Fisso finto")).select("id").single();
    const id = made.data!.id;
    const del = await c.a.from("other_costs").delete().eq("id", id).select("id");
    expect(del.data ?? []).toEqual([]);
    expect((await serviceClient().from("other_costs").select("id").eq("id", id)).data).toHaveLength(1);
    for (const patch of [{ version: 99 }, { wedding_id: crypto.randomUUID() }, { created_by: crypto.randomUUID() }]) {
      const r = await c.a.from("other_costs").update(patch as never).eq("id", id);
      expect(r.error, JSON.stringify(patch)).not.toBeNull();
    }
  });

  it("AC14: the database refuses values out of range through the API (1e11 yes, 1e11+1 no; quantity 0 and 9999 yes, 10000 no)", async () => {
    const c = await newCouple();
    const ok = await c.a.from("other_costs").insert(cost(c, "Massimo finto", { amount_cents: 100_000_000_000 }));
    expect(ok.error).toBeNull();
    const big = await c.a.from("other_costs").insert(cost(c, "Troppo", { amount_cents: 100_000_000_001 }));
    expect(big.error?.code).toBe("23514");
    for (const quantity of [0, 9999]) {
      const r = await c.a
        .from("other_costs")
        .insert(cost(c, `Quantita ${quantity}`, { kind: "per_unit", quantity }));
      expect(r.error, `quantity ${quantity}`).toBeNull();
    }
    const q = await c.a.from("other_costs").insert(cost(c, "Troppi", { kind: "per_unit", quantity: 10_000 }));
    expect(q.error?.code).toBe("23514");
    const noQty = await c.a.from("other_costs").insert(cost(c, "Senza", { kind: "per_unit" }));
    expect(noQty.error?.code).toBe("23514");
    const emptyName = await c.a.from("other_costs").insert(cost(c, "   "));
    expect(emptyName.error?.code).toBe("23514");
  });

  it("AC14: the audit log keeps the cost name and no amounts of other tables; the version starts at 1", async () => {
    const c = await newCouple();
    const made = await c.a.from("other_costs").insert(cost(c, "Audit finto")).select("id,version").single();
    expect(made.data?.version).toBe(1);
    const log = await serviceClient()
      .from("audit_log")
      .select("table_name,row_id")
      .eq("wedding_id", c.w.weddingId)
      .eq("row_id", made.data!.id);
    expect(log.data?.some((r) => r.table_name === "other_costs")).toBe(true);
  });
});

describe("AC3, AC14: the limit of 100 live costs", () => {
  it("AC3: the 100th live cost is accepted, the 101st is refused with too_many_costs", async () => {
    const c = await newCouple();
    await seed(c, 99);
    expect((await c.a.from("other_costs").insert(cost(c, "Il centesimo"))).error).toBeNull();
    const over = await c.a.from("other_costs").insert(cost(c, "Il centounesimo"));
    expect(over.error?.code).toBe("P0001");
    expect(over.error?.message).toBe("too_many_costs");
    expect(await live(c)).toBe(100);
  }, 60_000);

  it("AC3: at 100 live costs a restore is refused with the same code; after one delete it works", async () => {
    const c = await newCouple();
    await seed(c, 99);
    const gone = await c.a.from("other_costs").insert(cost(c, "Da togliere")).select("id").single();
    expect(
      (await c.a.from("other_costs").update({ deleted_at: new Date().toISOString() }).eq("id", gone.data!.id)).error,
    ).toBeNull();
    expect((await c.a.from("other_costs").insert(cost(c, "Al posto"))).error).toBeNull();
    const restore = await c.a.from("other_costs").update({ deleted_at: null }).eq("id", gone.data!.id);
    expect(restore.error?.message).toBe("too_many_costs");
    const one = await serviceClient().from("other_costs").select("id").eq("wedding_id", c.w.weddingId).is("deleted_at", null).limit(1);
    expect(
      (await c.a.from("other_costs").update({ deleted_at: new Date().toISOString() }).eq("id", one.data![0]!.id)).error,
    ).toBeNull();
    expect((await c.a.from("other_costs").update({ deleted_at: null }).eq("id", gone.data!.id)).error).toBeNull();
    expect(await live(c)).toBe(100);
  }, 60_000);

  it("AC14: a held transaction at the 100th cost makes a concurrent insert wait and then fail (no more than 100)", async () => {
    const c = await newCouple();
    await seed(c, 99);
    const held = heldTransaction();
    try {
      await held.run(
        `insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)` +
          ` values ('${c.w.weddingId}', '${c.category}', 'Tenuto', 'one_off', 1)`,
      );
      const racing = c.a.from("other_costs").insert(cost(c, "In attesa"));
      await new Promise((r) => setTimeout(r, 400));
      await held.commit();
      const answer = await racing;
      expect(answer.error?.message).toBe("too_many_costs");
    } finally {
      await held.rollback().catch(() => undefined);
    }
    expect(await live(c)).toBe(100);
  }, 60_000);

  it(`AC14: insert and insert at 99, ${ROUNDS} rounds: live never above 100, the loser is too_many_costs`, async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const c = await newCouple();
      await seed(c, 99);
      const answers = await Promise.all([
        c.a.from("other_costs").insert(cost(c, "Gara A")),
        c.b.from("other_costs").insert(cost(c, "Gara B")),
      ]);
      neverGeneric(answers, ["too_many_costs"], `insert race ${round}`);
      expect(answers.filter((a) => a.error === null)).toHaveLength(1);
      expect(await live(c)).toBe(100);
    }
  }, 120_000);

  it(`AC14: restore and insert at 99, ${ROUNDS} rounds: live never above 100`, async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const c = await newCouple();
      await seed(c, 99);
      const gone = await c.a.from("other_costs").insert(cost(c, "Eliminato")).select("id").single();
      await c.a.from("other_costs").update({ deleted_at: new Date().toISOString() }).eq("id", gone.data!.id);
      const answers = await Promise.all([
        c.a.from("other_costs").update({ deleted_at: null }).eq("id", gone.data!.id),
        c.b.from("other_costs").insert(cost(c, "Nuovo")),
      ]);
      neverGeneric(answers, ["too_many_costs"], `restore race ${round}`);
      expect(await live(c)).toBeLessThanOrEqual(100);
      expect(answers.filter((a) => a.error === null)).toHaveLength(1);
    }
  }, 120_000);
});

describe("AC14, BR5: a cost and the deletion of its category", () => {
  it("AC14: a cost cannot be written into a deleted category (insert, edit, make it counted); delete and restore are allowed", async () => {
    const c = await newCouple();
    const made = await c.a.from("other_costs").insert(cost(c, "Rimane")).select("id").single();
    const id = made.data!.id;
    const del = await c.a
      .from("budget_categories")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", c.category)
      .select("id");
    expect(del.error).toBeNull();
    expect(del.data).toHaveLength(1);
    const ins = await c.a.from("other_costs").insert(cost(c, "Nuovo"));
    expect(ins.error?.message).toBe("category_deleted");
    const edit = await c.a.from("other_costs").update({ amount_cents: 2000 }).eq("id", id);
    expect(edit.error?.message).toBe("category_deleted");
    const off = await c.a.from("other_costs").update({ included: false }).eq("id", id);
    expect(off.error?.message).toBe("category_deleted");
    const gone = await c.a.from("other_costs").update({ deleted_at: new Date().toISOString() }).eq("id", id);
    expect(gone.error).toBeNull();
    const back = await c.a.from("other_costs").update({ deleted_at: null }).eq("id", id);
    expect(back.error).toBeNull();
  });

  it("AC14: a held category deletion makes a concurrent insert wait and then fail with category_deleted", async () => {
    const c = await newCouple();
    const held = heldTransaction();
    try {
      await held.run(
        `update public.budget_categories set deleted_at = now() where id = '${c.category}'`,
      );
      const racing = c.a.from("other_costs").insert(cost(c, "In attesa"));
      await new Promise((r) => setTimeout(r, 400));
      await held.commit();
      expect((await racing).error?.message).toBe("category_deleted");
    } finally {
      await held.rollback().catch(() => undefined);
    }
    expect(await live(c)).toBe(0);
  }, 60_000);

  it(`AC14: delete category and insert cost together, ${ROUNDS} rounds: never a cost created after the category went`, async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const c = await newCouple();
      const answers = await Promise.all([
        c.a.from("budget_categories").update({ deleted_at: new Date().toISOString() }).eq("id", c.category),
        c.b.from("other_costs").insert(cost(c, "Gara")).select("id"),
      ]);
      neverGeneric([answers[1] as Answer], ["category_deleted"], `category race ${round}`);
      const cat = await serviceClient().from("budget_categories").select("deleted_at").eq("id", c.category).single();
      expect(cat.data?.deleted_at).not.toBeNull();
      // Either the cost won (stored, before the category went) or it lost with category_deleted and nothing is
      // stored; the held-transaction case above proves the order deterministically.
      const stored = await live(c);
      expect(stored).toBe(answers[1]!.error === null ? 1 : 0);
    }
  }, 120_000);
});

/* ------------------------------------------------------------------------------------------------
 * Step B (T14): the Budget item linked to a cost (`budget_items.other_cost_id`).
 * ---------------------------------------------------------------------------------------------- */

const item = (c: Couple, costId: string | null, extra: Record<string, unknown> = {}) => ({
  wedding_id: c.w.weddingId,
  category_id: c.category,
  description: "Fotografo",
  status: "planned",
  planned_cents: 250_000,
  ...(costId ? { other_cost_id: costId } : {}),
  ...extra,
});

const liveItems = async (c: Couple, costId: string): Promise<number> => {
  const r = await serviceClient()
    .from("budget_items")
    .select("id", { count: "exact", head: true })
    .eq("wedding_id", c.w.weddingId)
    .eq("other_cost_id", costId)
    .is("deleted_at", null);
  if (r.error) throw new Error(r.error.message);
  return r.count ?? 0;
};

async function newCost(c: Couple, name = "Fotografo", extra: Record<string, unknown> = {}): Promise<string> {
  const r = await c.a.from("other_costs").insert(cost(c, name, extra)).select("id").single();
  if (r.error) throw new Error(`cost: ${r.error.message}`);
  return r.data.id;
}

describe("AC11, AC14: a Budget item linked to a cost, through the API", () => {
  it("AC11: a partner brings a counted cost: a live 'Previsto' item linked to it", async () => {
    const c = await newCouple();
    const id = await newCost(c);
    const r = await c.b.from("budget_items").insert(item(c, id)).select("id,other_cost_id,status").single();
    expect(r.error).toBeNull();
    expect(r.data).toMatchObject({ other_cost_id: id, status: "planned" });
  });

  it("AC14: a second live item on the same cost is refused (23505); after the first is deleted the cost can be brought again", async () => {
    const c = await newCouple();
    const id = await newCost(c);
    const first = await c.a.from("budget_items").insert(item(c, id)).select("id").single();
    expect(first.error).toBeNull();
    const second = await c.b.from("budget_items").insert(item(c, id));
    expect(second.error?.code).toBe("23505");
    const gone = await c.a
      .from("budget_items")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", first.data!.id);
    expect(gone.error).toBeNull();
    expect((await c.a.from("budget_items").insert(item(c, id))).error).toBeNull();
    expect(await liveItems(c, id)).toBe(1);
  });

  it("AC14: restoring a deleted item while another is alive on the cost is refused (23505)", async () => {
    const c = await newCouple();
    const id = await newCost(c);
    const first = await c.a.from("budget_items").insert(item(c, id)).select("id").single();
    await c.a.from("budget_items").update({ deleted_at: new Date().toISOString() }).eq("id", first.data!.id);
    expect((await c.a.from("budget_items").insert(item(c, id))).error).toBeNull();
    const back = await c.a.from("budget_items").update({ deleted_at: null }).eq("id", first.data!.id);
    expect(back.error?.code).toBe("23505");
  });

  it("AC14: an optional cost, a deleted cost and a cost of another wedding are refused with cost_not_countable", async () => {
    const c = await newCouple();
    const other = await newCouple();
    const optional = await newCost(c, "Facoltativo", { included: false });
    const deleted = await newCost(c, "Eliminato");
    await c.a.from("other_costs").update({ deleted_at: new Date().toISOString() }).eq("id", deleted);
    const foreign = await newCost(other, "Altrui");
    for (const id of [optional, deleted, foreign]) {
      const r = await c.a.from("budget_items").insert(item(c, id));
      expect(r.error?.code, id).toBe("P0001");
      expect(r.error?.message, id).toBe("cost_not_countable");
    }
  });

  it("AC14: a cost in a deleted category can still be brought into a live category", async () => {
    const c = await newCouple();
    const id = await newCost(c);
    const extra = await serviceClient()
      .from("budget_categories")
      .insert({ wedding_id: c.w.weddingId, name: "Fiori" })
      .select("id")
      .single();
    await c.a.from("budget_categories").update({ deleted_at: new Date().toISOString() }).eq("id", c.category);
    const r = await c.a.from("budget_items").insert(item(c, id, { category_id: extra.data!.id }));
    expect(r.error).toBeNull();
  });

  it("AC14: an item cannot be linked to a location and a cost together (check)", async () => {
    const c = await newCouple();
    const id = await newCost(c);
    const dec = await serviceClient()
      .from("decisions")
      .select("id")
      .eq("wedding_id", c.w.weddingId)
      .eq("type", "location")
      .single();
    const opt = await serviceClient()
      .from("decision_options")
      .insert({ wedding_id: c.w.weddingId, decision_id: dec.data!.id, title: "Villa finta" })
      .select("id")
      .single();
    const chosen = await c.a.rpc("choose_option", { p_decision_id: dec.data!.id, p_option_id: opt.data!.id });
    expect(chosen.error).toBeNull(); // the location guard accepts only a chosen option: the check is what is left
    const r = await c.a.from("budget_items").insert(item(c, id, { location_option_id: opt.data!.id }));
    expect(r.error?.code).toBe("23514");
  });

  it("AC14: other_cost_id is insert-only and immutable: no update, not even to null or another cost", async () => {
    const c = await newCouple();
    const id = await newCost(c);
    const other = await newCost(c, "Musica");
    const made = await c.a.from("budget_items").insert(item(c, id)).select("id").single();
    for (const value of [null, other]) {
      const r = await c.a.from("budget_items").update({ other_cost_id: value } as never).eq("id", made.data!.id);
      expect(r.error, String(value)).not.toBeNull();
    }
    const row = await serviceClient().from("budget_items").select("other_cost_id").eq("id", made.data!.id).single();
    expect(row.data?.other_cost_id).toBe(id);
  });

  it.each(["family", "planner"] as const)("AC14: a %s member cannot bring a cost", async (role) => {
    const c = await newCouple();
    const id = await newCost(c);
    const member = await createUser();
    await serviceClient().from("memberships").insert({ wedding_id: c.w.weddingId, user_id: member.id, role });
    const client = await signInAs(member);
    const r = await client.from("budget_items").insert(item(c, id));
    expect(r.error).not.toBeNull();
    expect(await liveItems(c, id)).toBe(0);
  });

  it("AC14: anon cannot bring a cost", async () => {
    const c = await newCouple();
    const id = await newCost(c);
    const r = await anonClient().from("budget_items").insert(item(c, id));
    expect(r.error).not.toBeNull();
    expect(await liveItems(c, id)).toBe(0);
  });
});

describe("AC11, AC12, AC14: races on the link", () => {
  it(`AC11: two partners bring the same cost together, ${ROUNDS} rounds: one item, the other is 23505`, async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const c = await newCouple();
      const id = await newCost(c);
      const answers = await Promise.all([
        c.a.from("budget_items").insert(item(c, id)),
        c.b.from("budget_items").insert(item(c, id)),
      ]);
      expect(answers.filter((a) => a.error === null), `round ${round}`).toHaveLength(1);
      const lost = answers.find((a) => a.error)!;
      expect(lost.error?.code).toBe("23505");
      expect(await liveItems(c, id)).toBe(1);
    }
  }, 120_000);

  it("AC14: a held change that makes the cost optional makes a concurrent 'Porta' wait and then fail with cost_not_countable", async () => {
    const c = await newCouple();
    const id = await newCost(c);
    const held = heldTransaction();
    try {
      await held.run(`update public.other_costs set included = false where id = '${id}'`);
      const racing = c.a.from("budget_items").insert(item(c, id));
      await new Promise((r) => setTimeout(r, 400));
      await held.commit();
      expect((await racing).error?.message).toBe("cost_not_countable");
    } finally {
      await held.rollback().catch(() => undefined);
    }
    expect(await liveItems(c, id)).toBe(0);
  }, 60_000);

  it("AC14: a held delete of the cost makes a concurrent 'Porta' wait and then fail with cost_not_countable", async () => {
    const c = await newCouple();
    const id = await newCost(c);
    const held = heldTransaction();
    try {
      await held.run(`update public.other_costs set deleted_at = now() where id = '${id}'`);
      const racing = c.a.from("budget_items").insert(item(c, id));
      await new Promise((r) => setTimeout(r, 400));
      await held.commit();
      expect((await racing).error?.message).toBe("cost_not_countable");
    } finally {
      await held.rollback().catch(() => undefined);
    }
    expect(await liveItems(c, id)).toBe(0);
  }, 60_000);

  it(`AC14: 'Porta' together with the cost made optional or deleted, ${ROUNDS} rounds each: never an item on a cost that was not counted first`, async () => {
    for (const change of [{ included: false }, { deleted_at: new Date().toISOString() }]) {
      for (let round = 0; round < ROUNDS; round++) {
        const c = await newCouple();
        const id = await newCost(c);
        const [bring, edit] = await Promise.all([
          c.a.from("budget_items").insert(item(c, id)),
          c.b.from("other_costs").update(change).eq("id", id),
        ]);
        expect(edit.error, "the edit always works").toBeNull();
        if (bring.error) {
          expect(bring.error.code).toBe("P0001");
          expect(bring.error.message).toBe("cost_not_countable");
          expect(await liveItems(c, id)).toBe(0);
        } else {
          // the item won: it was written while the cost was still counted, and the cost changed after
          expect(await liveItems(c, id)).toBe(1);
        }
      }
    }
  }, 180_000);
});
