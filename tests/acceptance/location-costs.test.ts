import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import {
  addPartnerB,
  createUser,
  createWedding,
  serviceClient,
  signInAs,
  stackEnv,
  type TestClient,
  type TestPartnerB,
  type TestWedding,
} from "../support/supabase";
import { catalogFromOpenApi, fetchOpenApi } from "./support/matrix";
import { sql } from "./support/sql";

/**
 * QA T11 (FEAT-2026-006, QA-5 and QA-7): the location costs and the Budget link over PostgREST, with
 * real parallel HTTP calls and the literal payloads of the OLD code. The SQL twins are
 * supabase/tests/location_costs.test.sql and qa_location_costs_security.test.sql.
 *
 *  - AC10/AC12 one live Budget item per location, however the calls cross: Porta against Porta (10
 *    rounds), Porta after the item was deleted, "Annulla" (restore) against a new Porta; the loser
 *    always gets 23505 and the category totals show only the winner
 *  - AC15      the same refusal for a missing, a foreign and a not-chosen location; costs only on a
 *    location; the RPC of the counts is not for anon; `rpc/set_config` (the `r2y.cost_convert` flag of
 *    T4) is not reachable from PostgREST with any key
 *  - NFR       old code on the new schema: the old payloads and the old explicit selects still work,
 *    `cost_cents` is untouched by the new code and the costs survive an old patch
 * Fake data only (@example.test); every group makes its own wedding.
 */

type Reply = { status: number; body: unknown };
type Row = Record<string, unknown>;
const rowsOf = (reply: Reply): Row[] => (Array.isArray(reply.body) ? (reply.body as Row[]) : []);
const codeOf = (reply: Reply): string | undefined => (reply.body as { code?: string } | null)?.code;
const messageOf = (reply: Reply): string | undefined =>
  (reply.body as { message?: string } | null)?.message;

async function jwtOf(client: TestClient): Promise<string> {
  return (await client.auth.getSession()).data.session!.access_token;
}

async function http(
  method: string,
  path: string,
  options: { jwt?: string; key?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<Reply> {
  const env = stackEnv();
  const response = await fetch(`${env.url}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: options.key ?? env.publishableKey,
      ...(options.jwt ? { authorization: `Bearer ${options.jwt}` } : {}),
      ...(options.body === undefined ? {} : { "content-type": "application/json" }),
      prefer: "return=representation",
      ...options.headers,
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let body: unknown = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { message: text };
  }
  return { status: response.status, body };
}

type World = {
  w: TestWedding;
  b: TestPartnerB;
  aJwt: string;
  bJwt: string;
  decisionId: string;
  categoryId: string;
};

/** A wedding with two partners, the standard decisions and a "Location" budget category. */
async function world(): Promise<World> {
  const w = await createWedding();
  const b = await addPartnerB(w);
  const done = await w.founderClient.rpc("complete_onboarding", {
    p_scenarios: [],
    p_tasks: [],
  });
  if (done.error) throw new Error(`complete_onboarding: ${done.error.message}`);
  const decision = await w.founderClient
    .from("decisions")
    .select("id")
    .eq("wedding_id", w.weddingId)
    .eq("type", "location")
    .single();
  const category = await w.founderClient
    .from("budget_categories")
    .insert({ wedding_id: w.weddingId, name: "Location", default_key: "location", sort_order: 1 })
    .select("id")
    .single();
  if (decision.error || category.error) throw new Error("world: decision or category missing");
  return {
    w,
    b,
    aJwt: await jwtOf(w.founderClient),
    bJwt: await jwtOf(b.client),
    decisionId: decision.data.id,
    categoryId: category.data.id,
  };
}

const COST_ITEMS = [
  {
    id: randomUUID(),
    name: "Open bar",
    kind: "per_person",
    amountCents: 1000,
    childAmountCents: 500,
    included: true,
  },
];

/** A new candidate; a taken decision takes none, so it is reopened first (the old choice stays in the history). */
async function addOption(x: World, title: string, extra: Row = {}): Promise<string> {
  const status = await x.w.founderClient
    .from("decisions")
    .select("status")
    .eq("id", x.decisionId)
    .single();
  if (status.data?.status === "taken") {
    const reopened = await x.w.founderClient.rpc("reopen_decision", {
      p_decision_id: x.decisionId,
      p_reason: "Prova",
    });
    if (reopened.error) throw new Error(`reopen: ${reopened.error.message}`);
  }
  const inserted = await x.w.founderClient
    .from("decision_options")
    .insert({
      wedding_id: x.w.weddingId,
      decision_id: x.decisionId,
      title,
      price_adult_cents: 9500,
      cost_items: COST_ITEMS,
      ...extra,
    })
    .select("id")
    .single();
  if (inserted.error) throw new Error(`option: ${inserted.error.message}`);
  return inserted.data.id;
}

/** Reopens the decision when taken, then takes `optionId`: the location chosen NOW. */
async function choose(x: World, optionId: string): Promise<void> {
  const status = await x.w.founderClient
    .from("decisions")
    .select("status")
    .eq("id", x.decisionId)
    .single();
  if (status.data?.status === "taken") {
    const reopened = await x.w.founderClient.rpc("reopen_decision", {
      p_decision_id: x.decisionId,
      p_reason: "Prova",
    });
    if (reopened.error) throw new Error(`reopen: ${reopened.error.message}`);
  }
  const chosen = await x.w.founderClient.rpc("choose_option", {
    p_decision_id: x.decisionId,
    p_option_id: optionId,
  });
  if (chosen.error) throw new Error(`choose: ${chosen.error.message}`);
}

/** What "Porta nel Budget" sends. */
const bringBody = (x: World, optionId: string, planned = 1_090_000) => ({
  wedding_id: x.w.weddingId,
  category_id: x.categoryId,
  description: "Location: Prova",
  planned_cents: planned,
  status: "planned",
  location_option_id: optionId,
});

const bring = (x: World, jwt: string, optionId: string, planned?: number) =>
  http("POST", "budget_items", { jwt, body: bringBody(x, optionId, planned) });

const liveLinked = async (x: World, optionId: string) =>
  (
    await serviceClient()
      .from("budget_items")
      .select("id,planned_cents,version,deleted_at")
      .eq("wedding_id", x.w.weddingId)
      .eq("location_option_id", optionId)
      .is("deleted_at", null)
  ).data ?? [];

const categoryPlanned = async (x: World): Promise<number> =>
  (
    (
      await serviceClient()
        .from("budget_items")
        .select("planned_cents")
        .eq("category_id", x.categoryId)
        .is("deleted_at", null)
    ).data ?? []
  ).reduce((sum, r) => sum + r.planned_cents, 0);

const notServerError = (replies: Reply[], label: string) => {
  for (const r of replies) {
    expect(r.status, `${label}: HTTP ${r.status} ${JSON.stringify(r.body)}`).toBeLessThan(500);
  }
};

describe("one live Budget item per location, under parallel calls (QA-5, AC10, AC12)", () => {
  let x: World;
  beforeAll(async () => {
    x = await world();
  });

  it("10 rounds of two partners pressing Porta nel Budget at once: one item, one 23505, totals of the winner only", async () => {
    let expected = 0;
    for (let round = 0; round < 10; round += 1) {
      const option = await addOption(x, `Villa ${round}`);
      await choose(x, option);
      const planned = 1_000_000 + round;
      const replies = await Promise.all([
        bring(x, x.aJwt, option, planned),
        bring(x, x.bJwt, option, planned),
      ]);
      notServerError(replies, `round ${round}`);
      const won = replies.filter((r) => r.status === 201);
      const lost = replies.filter((r) => r.status !== 201);
      expect(won, `round ${round}: ${JSON.stringify(replies)}`).toHaveLength(1);
      expect(lost).toHaveLength(1);
      expect(codeOf(lost[0]!), `round ${round}`).toBe("23505");
      expect(lost[0]!.status).toBe(409);
      expect(JSON.stringify(lost[0]!.body)).toContain("budget_items_one_per_location");
      expect(await liveLinked(x, option), `round ${round}`).toHaveLength(1);
      expected += planned;
      // the failed attempt changed no total: the category holds exactly the winners so far
      expect(await categoryPlanned(x)).toBe(expected);
    }
  });

  it("Porta after the item was deleted makes a new one; two Porta at once on top of that still make one", async () => {
    const option = await addOption(x, "Villa dopo l'eliminazione");
    await choose(x, option);
    const first = await bring(x, x.aJwt, option);
    expect(first.status).toBe(201);
    const firstId = rowsOf(first)[0]!["id"] as string;
    const version = rowsOf(first)[0]!["version"] as number;
    const gone = await http("PATCH", `budget_items?id=eq.${firstId}&version=eq.${version}`, {
      jwt: x.aJwt,
      body: { deleted_at: new Date().toISOString() },
    });
    expect(gone.status).toBe(200);
    expect(await liveLinked(x, option)).toHaveLength(0);

    const replies = await Promise.all([bring(x, x.aJwt, option), bring(x, x.bJwt, option)]);
    notServerError(replies, "after delete");
    expect(replies.filter((r) => r.status === 201)).toHaveLength(1);
    expect(replies.filter((r) => codeOf(r) === "23505")).toHaveLength(1);
    const live = await liveLinked(x, option);
    expect(live).toHaveLength(1);
    expect(live[0]!.id).not.toBe(firstId); // a new row; the deleted one stays deleted
    const old = await serviceClient()
      .from("budget_items")
      .select("deleted_at")
      .eq("id", firstId)
      .single();
    expect(old.data?.deleted_at).not.toBeNull();
  });

  it("Annulla (restore of the deleted item) against a new Porta: exactly one wins, never two live", async () => {
    for (let round = 0; round < 5; round += 1) {
      const option = await addOption(x, `Villa annulla ${round}`);
      await choose(x, option);
      const first = await bring(x, x.aJwt, option);
      const id = rowsOf(first)[0]!["id"] as string;
      const gone = await http(
        "PATCH",
        `budget_items?id=eq.${id}&version=eq.${rowsOf(first)[0]!["version"]}`,
        {
          jwt: x.aJwt,
          body: { deleted_at: new Date().toISOString() },
        },
      );
      const deleted = rowsOf(gone)[0]!;
      const replies = await Promise.all([
        http("PATCH", `budget_items?id=eq.${id}&version=eq.${deleted["version"]}`, {
          jwt: x.aJwt,
          body: { deleted_at: null },
        }),
        bring(x, x.bJwt, option),
      ]);
      notServerError(replies, `restore round ${round}`);
      const [restore, again] = replies as [Reply, Reply];
      // restore answers 200 + row, or 409/23505; the new Porta 201, or 409/23505. One of each kind of success.
      const restoreOk = restore.status === 200 && rowsOf(restore).length === 1;
      const againOk = again.status === 201;
      expect(restoreOk !== againOk, `round ${round}: ${JSON.stringify(replies)}`).toBe(true);
      const loser = restoreOk ? again : restore;
      expect(codeOf(loser), `round ${round}`).toBe("23505");
      expect(await liveLinked(x, option), `round ${round}`).toHaveLength(1);
    }
  });
});

describe("the link is refused the same way whatever the reason (AC12, AC15)", () => {
  let x: World;
  let other: World;
  let chosen: string;
  let candidate: string;
  let foreign: string;
  beforeAll(async () => {
    x = await world();
    other = await world();
    chosen = await addOption(x, "Scelta");
    candidate = await addOption(x, "Candidata");
    await choose(x, chosen);
    foreign = await addOption(other, "Di un altro matrimonio");
    await choose(other, foreign);
  });

  it("a missing, a foreign and a not-chosen location answer the same location_not_chosen", async () => {
    const answers = await Promise.all(
      [randomUUID(), foreign, candidate].map((id) => bring(x, x.aJwt, id)),
    );
    const shapes = answers.map((a) => `${a.status}:${codeOf(a)}:${messageOf(a)}`);
    expect(new Set(shapes).size, shapes.join(" | ")).toBe(1);
    expect(messageOf(answers[0]!)).toBe("location_not_chosen");
    expect(
      (await serviceClient().from("budget_items").select("id").eq("wedding_id", x.w.weddingId))
        .data,
    ).toEqual([]);
  });

  it("a partner without budget/write cannot write the link, and the chosen one is linkable only by the allowed one", async () => {
    const family = await createUser();
    sql(
      `insert into public.memberships (wedding_id, user_id, role) values ('${x.w.weddingId}', '${family.id}', 'family')`,
    );
    const familyJwt = await jwtOf(await signInAs(family));
    const denied = await bring(x, familyJwt, chosen);
    expect(denied.status).toBeGreaterThanOrEqual(400);
    expect(await liveLinked(x, chosen)).toHaveLength(0);
    const ok = await bring(x, x.bJwt, chosen);
    expect(ok.status).toBe(201);
  });

  it("the link cannot be changed afterwards (immutable), neither to another location nor to none", async () => {
    const live = (await liveLinked(x, chosen))[0]!;
    for (const body of [{ location_option_id: candidate }, { location_option_id: null }]) {
      const reply = await http("PATCH", `budget_items?id=eq.${live.id}`, { jwt: x.aJwt, body });
      expect(reply.status, JSON.stringify(reply.body)).toBeGreaterThanOrEqual(400);
    }
    const still = await liveLinked(x, chosen);
    expect(still).toHaveLength(1);
  });

  it("anon and a signed-in stranger reach neither the estimates nor the counts", async () => {
    const strangerJwt = await jwtOf(await signInAs(await createUser()));
    const anon = await http("GET", "location_estimates?select=*");
    expect(codeOf(anon)).toBe("42501");
    const anonRpc = await http("POST", "rpc/location_estimate_counts", { body: {} });
    expect([401, 403]).toContain(anonRpc.status);
    expect(codeOf(anonRpc)).toBe("42501");
    // a person with no wedding: no rows, no numbers
    expect(rowsOf(await http("GET", "location_estimates?select=*", { jwt: strangerJwt }))).toEqual(
      [],
    );
    const none = await http("POST", "rpc/location_estimate_counts", { jwt: strangerJwt, body: {} });
    expect(none.body).toBeNull();
    // the RPC is advertised to a signed-in user and to nobody else
    const { publishableKey } = stackEnv();
    expect(catalogFromOpenApi(await fetchOpenApi(publishableKey)).functions).not.toContain(
      "location_estimate_counts",
    );
    expect(catalogFromOpenApi(await fetchOpenApi(publishableKey, x.aJwt)).functions).toContain(
      "location_estimate_counts",
    );
  });

  it("costs only on a location, at most 30, and nothing on a deleted one", async () => {
    const decisions = await x.w.founderClient
      .from("decisions")
      .select("id,type")
      .eq("wedding_id", x.w.weddingId);
    const date = decisions.data!.find((d) => d.type === "date")!;
    const onDate = await http("POST", "decision_options", {
      jwt: x.aJwt,
      body: {
        wedding_id: x.w.weddingId,
        decision_id: date.id,
        title: "Con prezzi",
        price_adult_cents: 100,
      },
    });
    expect(messageOf(onDate)).toBe("costs_location_only");
    const many = Array.from({ length: 31 }, (_, i) => ({
      id: randomUUID(),
      name: `Costo ${i}`,
      kind: "one_off",
      amountCents: 1,
      childAmountCents: null,
      included: true,
    }));
    const tooMany = await http("PATCH", `decision_options?id=eq.${candidate}`, {
      jwt: x.aJwt,
      body: { cost_items: many },
    });
    expect(codeOf(tooMany)).toBe("23514");
    // a deleted location cannot be edited (restore aside)
    const dead = await addOption(x, "Da eliminare");
    const del = await http("PATCH", `decision_options?id=eq.${dead}`, {
      jwt: x.aJwt,
      body: { deleted_at: new Date().toISOString() },
    });
    expect(del.status).toBe(200);
    const edit = await http("PATCH", `decision_options?id=eq.${dead}`, {
      jwt: x.aJwt,
      body: { price_adult_cents: 1234 },
    });
    expect(messageOf(edit)).toBe("option_deleted");
  });

  it("rpc/set_config (the r2y.cost_convert flag) is unreachable from PostgREST with any key", async () => {
    const { secretKey, publishableKey } = stackEnv();
    const probes: [string, Parameters<typeof http>[2]][] = [
      ["publishable key", { key: publishableKey }],
      ["partner JWT", { jwt: x.aJwt }],
      ["secret key", { key: secretKey }],
    ];
    for (const [label, who] of probes) {
      for (const fn of ["set_config", "current_setting"]) {
        const args = { setting_name: "r2y.cost_convert", new_value: "on", is_local: true };
        const inPublic = await http("POST", `rpc/${fn}`, { ...who, body: args });
        expect(inPublic.status, `${label} ${fn}`).toBe(404);
        expect(codeOf(inPublic), `${label} ${fn}`).toBe("PGRST202");
        const inCatalog = await http("POST", `rpc/${fn}`, {
          ...who,
          body: args,
          headers: { "content-profile": "pg_catalog" },
        });
        expect(inCatalog.status, `${label} ${fn} pg_catalog`).toBe(406);
        expect(codeOf(inCatalog), `${label} ${fn} pg_catalog`).toBe("PGRST106");
      }
    }
  });

  it("the conversion helper behind the flag is not an API function", async () => {
    const reply = await http("POST", "rpc/convert_cost_cents", { jwt: x.aJwt, body: {} });
    expect(codeOf(reply)).toBe("PGRST202");
  });
});

describe("old code on the new schema (QA-7, NFR compatibility)", () => {
  let x: World;
  let option: string;
  beforeAll(async () => {
    x = await world();
    option = await addOption(x, "Villa Vecchia", { cost_cents: 450_000 });
  });

  it("the old PATCH of an option (cost_cents, no new column) works, bumps the version and leaves the costs alone", async () => {
    const before = await serviceClient()
      .from("decision_options")
      .select("version,price_adult_cents,cost_items,cost_cents")
      .eq("id", option)
      .single();
    const old = await http(
      "PATCH",
      `decision_options?id=eq.${option}&version=eq.${before.data!.version}`,
      {
        jwt: x.aJwt,
        // the literal column list of the old `optionColumns`
        body: {
          title: "Villa Vecchia (rinominata)",
          comune: "Siena",
          link: null,
          notes: "scritto dal codice vecchio",
          pros: ["Giardino"],
          cons: [],
          cost_cents: 777_000,
        },
      },
    );
    expect(old.status, JSON.stringify(old.body)).toBe(200);
    const after = await serviceClient()
      .from("decision_options")
      .select("version,price_adult_cents,cost_items,cost_cents,title")
      .eq("id", option)
      .single();
    expect(after.data!.title).toBe("Villa Vecchia (rinominata)");
    expect(after.data!.cost_cents).toBe(777_000);
    expect(after.data!.version).toBe(before.data!.version + 1);
    expect(after.data!.price_adult_cents).toBe(9500);
    expect(after.data!.cost_items).toEqual(before.data!.cost_items);
  });

  it("the old insert of an option and of a Budget item (no link column) still works; the item has no link", async () => {
    const created = await http("POST", "decision_options", {
      jwt: x.aJwt,
      body: {
        wedding_id: x.w.weddingId,
        decision_id: x.decisionId,
        title: "Inserita dal codice vecchio",
        comune: null,
        pros: [],
        cons: [],
        cost_cents: 123_000,
      },
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(rowsOf(created)[0]!["cost_items"]).toEqual([]);
    expect(rowsOf(created)[0]!["price_adult_cents"]).toBeNull();
    const item = await http("POST", "budget_items", {
      jwt: x.aJwt,
      body: {
        wedding_id: x.w.weddingId,
        category_id: x.categoryId,
        description: "Voce normale",
        status: "planned",
        planned_cents: 100_000,
        agreed_cents: null,
      },
    });
    expect(item.status, JSON.stringify(item.body)).toBe(201);
    expect(rowsOf(item)[0]!["location_option_id"]).toBeNull();
  });

  it("select=* tolerates the new columns and the old explicit select of the export still answers", async () => {
    const star = await http("GET", `decision_options?id=eq.${option}&select=*`, { jwt: x.aJwt });
    expect(star.status).toBe(200);
    expect(Object.keys(rowsOf(star)[0]!)).toEqual(
      expect.arrayContaining(["id", "title", "cost_cents", "price_adult_cents", "cost_items"]),
    );
    // the literal select of the export of FEAT-2026-005 (before the new keys)
    const old = await http(
      "GET",
      `decision_options?select=${encodeURIComponent("id, decision_id, title, comune, link, notes, pros, cons, cost_cents, status, deleted_at, created_at, updated_at")}&order=created_at,id`,
      { jwt: x.aJwt },
    );
    expect(old.status, JSON.stringify(old.body)).toBe(200);
    expect(rowsOf(old).length).toBeGreaterThan(0);
    const items = await http(
      "GET",
      `budget_items?select=${encodeURIComponent("id, category_id, description, status, planned_cents, agreed_cents, deleted_at")}`,
      { jwt: x.aJwt },
    );
    expect(items.status).toBe(200);
  });

  it("an old write of cost_cents by the new code's neighbours never rewrites the costs, and the new code leaves cost_cents untouched", async () => {
    const before = await serviceClient()
      .from("decision_options")
      .select("cost_cents,cost_items")
      .eq("id", option)
      .single();
    // what the new code writes: prices and costs only, no cost_cents
    const written = await http("PATCH", `decision_options?id=eq.${option}`, {
      jwt: x.bJwt,
      body: { price_adult_cents: 10_500, cost_items: COST_ITEMS },
    });
    expect(written.status, JSON.stringify(written.body)).toBe(200);
    const after = await serviceClient()
      .from("decision_options")
      .select("cost_cents,price_adult_cents")
      .eq("id", option)
      .single();
    expect(after.data!.cost_cents).toBe(before.data!.cost_cents);
    expect(after.data!.price_adult_cents).toBe(10_500);
  });
});

/**
 * FEAT-2026-007 T6 (QA-7, AC10, AC11, BR2): literal R-08 payloads (six keys, no `cost_items_writer`) as the
 * OLD production code sends them, against the schema with the `per_unit` kind. The frozen R-08 reader is
 * tests/unit/cost-items-r08-reader.test.ts.
 */
describe("R-08 payloads on the per_unit schema (FEAT-2026-007 T6, BR2)", () => {
  let x: World;
  beforeAll(async () => {
    x = await world();
  });

  const perUnit = (name = "Torta") => ({
    id: randomUUID(),
    name,
    kind: "per_unit",
    amountCents: 500,
    childAmountCents: null,
    included: true,
    quantity: 12,
  });
  const patchItems = (id: string, items: unknown, extra: Row = {}, jwt = x.aJwt) =>
    http("PATCH", `decision_options?id=eq.${id}`, {
      jwt,
      body: { cost_items: items, ...extra },
    });
  const stored = async (id: string) =>
    (
      await serviceClient()
        .from("decision_options")
        .select("version,cost_items,cost_items_writer,title")
        .eq("id", id)
        .single()
    ).data!;

  it("the literal R-08 six-key payloads (per_person, one_off) still save, with no writer sent", async () => {
    const option = await addOption(x, "R-08 salva");
    const r08 = [
      { id: randomUUID(), name: "Menu", kind: "per_person", amountCents: 9000, childAmountCents: 4500, included: true },
      { id: randomUUID(), name: "Affitto", kind: "one_off", amountCents: 150000, childAmountCents: null, included: false },
    ];
    const reply = await patchItems(option, r08, { price_adult_cents: 9000 });
    expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    expect((await stored(option)).cost_items).toEqual(r08);
    const inserted = await http("POST", "decision_options", {
      jwt: x.aJwt,
      body: {
        wedding_id: x.w.weddingId,
        decision_id: x.decisionId,
        title: "R-08 inserita",
        price_adult_cents: 9000,
        cost_items: r08,
      },
    });
    expect(inserted.status, JSON.stringify(inserted.body)).toBe(201);
  });

  it("an old PATCH that removes the per_unit cost, without the writer, is refused and the row is intact", async () => {
    const option = await addOption(x, "Con quantita");
    const keep = { id: randomUUID(), name: "Menu", kind: "per_person", amountCents: 9000, childAmountCents: null, included: true };
    const unit = perUnit();
    const saved = await patchItems(option, [keep, unit], { cost_items_writer: 2 });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const before = await stored(option);
    expect(before.cost_items_writer).toBe(1); // the trigger puts it back
    // the old sheet only saw `keep`: it sends it back alone
    const removed = await patchItems(option, [keep]);
    expect(removed.status).toBe(400);
    expect(messageOf(removed)).toBe("cost_items_outdated");
    // ... or the same cost turned into a one_off (same id)
    const retyped = await patchItems(option, [
      keep,
      { id: unit.id, name: "Torta", kind: "one_off", amountCents: 500, childAmountCents: null, included: true },
    ]);
    expect(messageOf(retyped)).toBe("cost_items_outdated");
    // ... or everything emptied
    expect(messageOf(await patchItems(option, []))).toBe("cost_items_outdated");
    expect(await stored(option)).toEqual(before);
  });

  it("an old PATCH that keeps the per_unit cost untouched (e.g. only the title) still works; the old reader would not send it back, the new one does", async () => {
    const option = await addOption(x, "Titolo");
    const unit = perUnit();
    expect((await patchItems(option, [unit], { cost_items_writer: 2 })).status).toBe(200);
    const title = await http("PATCH", `decision_options?id=eq.${option}`, {
      jwt: x.aJwt,
      body: { title: "Titolo nuovo", cost_cents: 1000 },
    });
    expect(title.status, JSON.stringify(title.body)).toBe(200);
    expect((await stored(option)).cost_items).toEqual([unit]);
  });

  it("the writer 2 is honoured once: the next write without it is checked again", async () => {
    const option = await addOption(x, "Writer una volta");
    const unit = perUnit();
    expect((await patchItems(option, [unit], { cost_items_writer: 2 })).status).toBe(200);
    expect((await patchItems(option, [], { cost_items_writer: 2 })).status).toBe(200);
    expect((await stored(option)).cost_items_writer).toBe(1);
    const again = await patchItems(option, [unit], { cost_items_writer: 2 });
    expect(again.status).toBe(200);
    expect(messageOf(await patchItems(option, []))).toBe("cost_items_outdated");
  });

  it("R-08 kind per_head and a 7th key on an old kind with a non-null quantity stay refused (23514)", async () => {
    const option = await addOption(x, "Rifiuti");
    const base = { id: randomUUID(), name: "Menu", amountCents: 100, childAmountCents: null, included: true };
    for (const bad of [
      { ...base, kind: "per_head" },
      { ...base, kind: "per_person", quantity: 5 },
      { ...base, kind: "one_off", quantity: 5 },
      { ...base, kind: "per_unit" },
      { ...base, kind: "per_unit", quantity: null },
      { ...base, kind: "Per_Unit", quantity: 3 },
    ]) {
      const reply = await patchItems(option, [bad], { cost_items_writer: 2 });
      expect(codeOf(reply), JSON.stringify(bad)).toBe("23514");
    }
    expect((await stored(option)).cost_items).toEqual(COST_ITEMS);
  });

  it("old-kind items sent by the new code (six keys, no quantity) are stored as six keys, the shape the R-08 reader accepts", async () => {
    const option = await addOption(x, "Compatibili");
    const sixKeys = { id: randomUUID(), name: "Menu", kind: "per_person", amountCents: 9000, childAmountCents: 4500, included: true };
    const withNull = { id: randomUUID(), name: "Affitto", kind: "one_off", amountCents: 100, childAmountCents: null, included: true };
    expect((await patchItems(option, [sixKeys, withNull], { cost_items_writer: 2 })).status).toBe(200);
    const items = (await stored(option)).cost_items as Row[];
    // the frozen R-08 parseItem needs exactly six keys: a row the new code writes must keep that shape
    for (const item of items) {
      expect(Object.keys(item).sort(), "R-08 reader needs six keys").toEqual(
        ["amountCents", "childAmountCents", "id", "included", "kind", "name"],
      );
    }
  });
});
