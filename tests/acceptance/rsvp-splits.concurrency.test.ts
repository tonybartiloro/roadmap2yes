import { beforeAll, describe, expect, it } from "vitest";
import {
  addPartnerB,
  createWedding,
  type TestClient,
  type TestWedding,
} from "../support/supabase";
import { heldTransaction, sql } from "./support/sql";

/**
 * FEAT-2026-026 (T1, BR13): the two partners divide the same group at the same time. No timing: partner A's save
 * is held open in its own transaction, partner B's real API call is SEEN waiting for A's lock (pg_blocking_pids),
 * and only then A commits or rolls back.
 */

let w: TestWedding;
let b: TestClient;

beforeAll(async () => {
  w = await createWedding("sposo");
  b = (await addPartnerB(w)).client;
}, 60_000);

async function family(name: string): Promise<{ group: string; people: string[] }> {
  const { data, error } = await w.founderClient.rpc("create_guest_family", {
    p_name: name,
    p_side: "both",
    p_rows: ["Anna", "Luca", "Marta", "Paolo"].map((first_name) => ({ first_name })),
  });
  if (error) throw new Error(`create_guest_family: ${error.message}`);
  const made = data as { group_id: string; guest_ids: string[] };
  return { group: made.group_id, people: made.guest_ids };
}

const invitation = (people: string[]) => [{ id: null, origin_guest_id: null, guest_ids: people }];

/** A saves Anna + Luca and stops before the commit; B, on the same version, saves Luca + Marta and waits. */
async function race(group: string, people: string[]) {
  const a = heldTransaction();
  const claims = JSON.stringify({ sub: w.founder.id, role: "authenticated" });
  const pid = await a.run("select pg_backend_pid()");
  await a.run(`select set_config('request.jwt.claims', '${claims}', true)`);
  await a.run("set local role authenticated");
  const first = await a.run(
    `select public.rsvp_set_split('${group}', 1, 'custom', '${JSON.stringify(invitation(people.slice(0, 2)))}') ->> 'version'`,
  );
  expect(first).toBe("2");

  let settled = false;
  const second = Promise.resolve(
    b.rpc("rsvp_set_split", {
      p_group_id: group,
      p_expected_version: 1,
      p_mode: "custom",
      p_splits: invitation(people.slice(1, 3)),
    }),
  ).finally(() => {
    settled = true;
  });
  await expect
    .poll(
      () => sql(`select count(*) from pg_stat_activity where ${Number(pid)} = any (pg_blocking_pids(pid))`),
      { timeout: 15_000 },
    )
    .toBe("1");
  expect(settled).toBe(false);
  return { a, second };
}

const saved = async (group: string) => {
  const { data, error } = await b
    .from("rsvp_split_people")
    .select("guest_id, rsvp_splits!inner(group_id)")
    .eq("rsvp_splits.group_id", group);
  if (error) throw new Error(error.message);
  return data.map((r) => r.guest_id).sort();
};

describe("two partners divide the same group together (BR13)", () => {
  it("the first commits: the second gets `group_changed` and overwrites nothing", async () => {
    const { group, people } = await family("Gara uno");
    const { a, second } = await race(group, people);
    await a.commit();
    expect((await second).error?.message).toBe("group_changed");
    expect(await saved(group)).toEqual(people.slice(0, 2).sort());
  }, 60_000);

  it("the first is undone: the second is saved", async () => {
    const { group, people } = await family("Gara due");
    const { a, second } = await race(group, people);
    await a.rollback();
    expect((await second).error).toBeNull();
    expect(await saved(group)).toEqual(people.slice(1, 3).sort());
  }, 60_000);
});
