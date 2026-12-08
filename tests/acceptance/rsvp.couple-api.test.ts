import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import {
  createUser,
  createWedding,
  signInAs,
  stackEnv,
  type TestClient,
  type TestWedding,
} from "../support/supabase";
import { catalogFromOpenApi, fetchOpenApi } from "./support/matrix";
import { newPerson } from "./support/rsvp";
import { SPOUSES, sql } from "./support/sql";

/**
 * QA T20 (QA-26), HTTP half: the 5 couple RPCs of FEAT-2026-005 PR2 over PostgREST, with the real
 * keys. SQL twin: supabase/tests/qa_rsvp_couple_security.test.sql (7 roles, flag, oracle, audit).
 *
 *  - the publishable key alone (anon) reaches none of them, nor the two tables
 *  - a JWT without guests/write (no wedding, family member) gets 42501 `forbidden` from each one
 *  - a partner of ANOTHER wedding learns nothing: foreign, deleted and random ids look the same
 *  - the partner's own call works (so the denials above are not an artefact of a missing function)
 *  - no write verb on rsvp_responses / rsvp_settings, and `rpc/set_config` (the restore flag) cannot
 *    be reached from PostgREST with any key
 * Fake data only (@example.test); every test creates its own weddings.
 */

type Reply = { status: number; body: Record<string, unknown> & { code?: string; message?: string } };

const NAMES = [
  "rsvp_set_response",
  "rsvp_mark_presence",
  "rsvp_restore_responses",
  "rsvp_set_deadline",
  "rsvp_dismiss_date_notice",
] as const;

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
      ...options.headers,
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let body: Reply["body"] = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { message: text };
  }
  return { status: response.status, body };
}

const rpc = (name: string, args: unknown, jwt?: string) => http("POST", `rpc/${name}`, { jwt, body: args });

/** Well-formed arguments for every RPC, aimed at one person. */
function argsFor(name: (typeof NAMES)[number], guestId: string): Record<string, unknown> {
  switch (name) {
    case "rsvp_set_response":
      return { p_guest_id: guestId, p_status: "yes", p_diet: [], p_diet_note: null, p_expected: null };
    case "rsvp_mark_presence":
      return { p_ids: [guestId], p_status: "yes" };
    case "rsvp_restore_responses":
      return { p_items: [{ id: guestId, token: null, previous: null }] };
    case "rsvp_set_deadline":
      return { p_until: "2099-01-01", p_expected_version: null };
    case "rsvp_dismiss_date_notice":
      return { p_chosen_at: new Date().toISOString() };
  }
}

describe("couple RPCs over HTTP (FEAT-2026-005 PR2, T20)", () => {
  let w1: TestWedding;
  let w2: TestWedding;
  let person: string;
  let gone: string;
  let w1Jwt: string;
  let w2Jwt: string;
  let strangerJwt: string;
  let familyJwt: string;

  beforeAll(async () => {
    w1 = await createWedding();
    w2 = await createWedding();
    person = await newPerson(w1, "Uno");
    gone = await newPerson(w1, "Eliminato");
    const del = await w1.founderClient
      .from("guests")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", gone);
    if (del.error) throw new Error(`soft delete: ${del.error.message}`);
    w1Jwt = await jwtOf(w1.founderClient);
    w2Jwt = await jwtOf(w2.founderClient);
    strangerJwt = await jwtOf(await signInAs(await createUser()));
    const family = await createUser();
    sql(
      `insert into public.memberships (wedding_id, user_id, role) values ('${w1.weddingId}', '${family.id}', 'family')`,
    );
    familyJwt = await jwtOf(await signInAs(family));
  });

  it("the surface: the 5 RPCs are advertised to a signed-in user and to nobody else", async () => {
    const { publishableKey } = stackEnv();
    const anon = catalogFromOpenApi(await fetchOpenApi(publishableKey));
    const user = catalogFromOpenApi(await fetchOpenApi(publishableKey, w1Jwt));
    for (const name of NAMES) {
      expect(anon.functions, name).not.toContain(name);
      expect(user.functions, name).toContain(name);
    }
    expect(anon.tables).not.toContain("rsvp_settings");
    expect(anon.tables).not.toContain("rsvp_responses");
  });

  it.each(NAMES)("the publishable key alone cannot call %s (42501)", async (name) => {
    const reply = await rpc(name, argsFor(name, person));
    expect(reply.body.code, name).toBe("42501");
    expect([401, 403]).toContain(reply.status);
  });

  it.each(NAMES)("a JWT with no wedding gets forbidden from %s", async (name) => {
    const reply = await rpc(name, argsFor(name, person), strangerJwt);
    expect(reply.body.code, name).toBe("42501");
    expect(reply.body.message, name).toBe("forbidden");
  });

  it.each(NAMES)("a family member (no guests/write) gets forbidden from %s", async (name) => {
    const reply = await rpc(name, argsFor(name, person), familyJwt);
    expect(reply.body.code, name).toBe("42501");
    expect(reply.body.message, name).toBe("forbidden");
  });

  it("the denied calls changed nothing (no answer, no deadline) and the partner sees none", async () => {
    const answers = await http("GET", `rsvp_responses?wedding_id=eq.${w1.weddingId}`, { jwt: w1Jwt });
    expect(answers.status).toBe(200);
    // nothing written: only the answers of the spouses (yes, couple) that M2 creates with the wedding
    const rows: unknown = answers.body; // PostgREST answers with an array (typed as a record by `http`)
    if (!Array.isArray(rows)) throw new Error("rsvp_responses: expected an array");
    expect(rows).toHaveLength(SPOUSES);
    expect(
      rows.every((r: Record<string, unknown>) => r["status"] === "yes" && r["source"] === "couple"),
    ).toBe(true);
    const settings = await http("GET", `rsvp_settings?wedding_id=eq.${w1.weddingId}`, { jwt: w1Jwt });
    expect(settings.status).toBe(200);
    expect(settings.body).toEqual([]);
  });

  it("the partner's own call works: the denials are about the role, not a missing function", async () => {
    const reply = await rpc("rsvp_set_response", argsFor("rsvp_set_response", person), w1Jwt);
    expect(reply.status).toBe(200);
    expect(reply.body["ok"]).toBe(true);
    const response = reply.body["response"] as Record<string, unknown>;
    expect(response["status"]).toBe("yes");
    expect(response["source"]).toBe("couple");
    expect(typeof response["updated_at"]).toBe("string");
  });

  it("a partner of another wedding: foreign, deleted and random ids are indistinguishable", async () => {
    const random = randomUUID();
    const calls = [person, gone, random].map((id) =>
      rpc("rsvp_set_response", { ...argsFor("rsvp_set_response", id), p_status: "no" }, w2Jwt),
    );
    const replies = await Promise.all(calls);
    for (const reply of replies) {
      expect(reply.body.code).toBe("P0001");
      expect(reply.body.message).toBe("guest_not_found");
    }
    const shape = async (name: "rsvp_mark_presence" | "rsvp_restore_responses", id: string) =>
      JSON.stringify((await rpc(name, argsFor(name, id), w2Jwt)).body).split(id).join("X");
    for (const name of ["rsvp_mark_presence", "rsvp_restore_responses"] as const) {
      const [foreign, deleted, none] = [
        await shape(name, person),
        await shape(name, gone),
        await shape(name, random),
      ];
      expect(foreign, name).toBe(none);
      expect(deleted, name).toBe(none);
    }
    // the answer written by the partner above is still there, as written
    const answers = await http("GET", `rsvp_responses?id=eq.${person}&select=status,source`, { jwt: w1Jwt });
    expect(answers.body).toEqual([{ status: "yes", source: "couple" }]);
  });

  it("no write verb reaches rsvp_responses or rsvp_settings, with any signed-in role", async () => {
    for (const jwt of [w1Jwt, w2Jwt, familyJwt]) {
      for (const table of ["rsvp_responses", "rsvp_settings"]) {
        const row =
          table === "rsvp_responses"
            ? { id: person, wedding_id: w1.weddingId, status: "no" }
            : { wedding_id: w1.weddingId, responses_until: "2099-01-01" };
        const patch = table === "rsvp_responses" ? { status: "no" } : { responses_until: "2099-01-01" };
        const results = [
          await http("POST", table, { jwt, body: row, headers: { prefer: "return=minimal" } }),
          await http("PATCH", `${table}?wedding_id=eq.${w1.weddingId}`, { jwt, body: patch }),
          await http("DELETE", `${table}?wedding_id=eq.${w1.weddingId}`, { jwt }),
        ];
        for (const reply of results) {
          expect([401, 403], `${table}`).toContain(reply.status);
          expect(reply.body.code, `${table}`).toBe("42501");
        }
      }
    }
    const mine = await http("GET", `rsvp_responses?id=eq.${person}&select=source`, { jwt: w1Jwt });
    expect(mine.body).toEqual([{ source: "couple" }]);
  });

  it("anon reads neither table", async () => {
    for (const table of ["rsvp_responses", "rsvp_settings"]) {
      const reply = await http("GET", `${table}?select=*`);
      expect(reply.body.code, table).toBe("42501");
    }
  });

  it("rpc/set_config (the restore flag) is unreachable from PostgREST with any key", async () => {
    const { secretKey, publishableKey } = stackEnv();
    const probes: [string, Parameters<typeof http>[2]][] = [
      ["publishable key", { key: publishableKey }],
      ["partner JWT", { jwt: w1Jwt }],
      ["secret key", { key: secretKey }],
    ];
    for (const [label, who] of probes) {
      for (const fn of ["set_config", "current_setting"]) {
        const args = { setting_name: "r2y.rsvp_restore", new_value: "on", is_local: true };
        // default profile (public): the function does not exist there
        const inPublic = await http("POST", `rpc/${fn}`, { ...who, body: args });
        expect(inPublic.status, `${label} ${fn}`).toBe(404);
        expect(inPublic.body.code, `${label} ${fn}`).toBe("PGRST202");
        // pg_catalog is not an exposed schema
        const inCatalog = await http("POST", `rpc/${fn}`, {
          ...who,
          body: args,
          headers: { "content-profile": "pg_catalog" },
        });
        expect(inCatalog.status, `${label} ${fn} pg_catalog`).toBe(406);
        expect(inCatalog.body.code, `${label} ${fn} pg_catalog`).toBe("PGRST106");
      }
    }
  });

  it("the helpers behind the flag are not API functions either", async () => {
    for (const fn of ["rsvp_deadline_closed", "rsvp_responses_stamp"]) {
      const reply = await rpc(fn, {}, w1Jwt);
      expect(reply.body.code, fn).toBe("PGRST202");
    }
  });
});
