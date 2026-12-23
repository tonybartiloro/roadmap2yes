import { beforeEach, describe, expect, it } from "vitest";
import { addPartnerB, createWedding, type TestClient, type TestWedding } from "../support/supabase";
import { heldTransaction, sql } from "./support/sql";

/**
 * FEAT-2026-026 (T2, BR13): the two partners save the choices or the same text of the invitation together. No
 * timing: A's save is held open in its own transaction, B's real API call is SEEN waiting for it
 * (pg_blocking_pids), and only then A commits or rolls back. Both the very first save (no row to lock: the unique
 * key decides) and a later one (the row lock decides).
 */

let w: TestWedding;
let b: TestClient;

beforeEach(async () => {
  w = await createWedding("sposo");
  b = (await addPartnerB(w)).client;
}, 60_000);

type Save = { call: string; other: (version: number) => PromiseLike<{ error: { message: string } | null }> };

const SAVES: Record<string, Save> = {
  "the choices": {
    call: `public.invite_settings_save(%v, '{"wedding_style":"fedi"}')`,
    other: (version) =>
      b.rpc("invite_settings_save", { p_expected_version: version, p_fields: { party_style: "luci" } }),
  },
  "a text": {
    call: `public.invite_text_save('wedding', 'phrase', %v, 'Frase di A')`,
    other: (version) =>
      b.rpc("invite_text_save", {
        p_event: "wedding",
        p_field: "phrase",
        p_expected_version: version,
        p_value: "Frase di B",
      }),
  },
};

const read = async () => {
  const settings = await b.from("invite_settings").select("wedding_style, party_style").maybeSingle();
  const text = await b.from("invite_texts").select("value").maybeSingle();
  return [settings.data?.wedding_style, settings.data?.party_style, text.data?.value];
};

async function race(save: Save, version: number) {
  const a = heldTransaction();
  const pid = Number(await a.run("select pg_backend_pid()"));
  await a.run(
    `select set_config('request.jwt.claims', '${JSON.stringify({ sub: w.founder.id, role: "authenticated" })}', true)`,
  );
  await a.run("set local role authenticated");
  expect(await a.run(`select ${save.call.replace("%v", String(version))} ->> 'version'`)).toBe(String(version + 1));
  const second = Promise.resolve(save.other(version));
  await expect
    .poll(() => sql(`select count(*) from pg_stat_activity where ${pid} = any (pg_blocking_pids(pid))`), {
      timeout: 15_000,
    })
    .toBe("1");
  return { a, second };
}

describe.each(Object.entries(SAVES))("two partners save %s together (BR13)", (name, save) => {
  const mine = name === "a text" ? [undefined, undefined, "Frase di A"] : ["fedi", "nero-oro", undefined];
  const theirs = name === "a text" ? [undefined, undefined, "Frase di B"] : ["ceralacca", "luci", undefined];

  it("first save ever, A commits: B gets `changed_elsewhere` and overwrites nothing", async () => {
    const { a, second } = await race(save, 0);
    await a.commit();
    expect((await second).error?.message).toBe("changed_elsewhere");
    expect(await read()).toEqual(mine);
  }, 60_000);

  it("first save ever, A is undone: B is saved", async () => {
    const { a, second } = await race(save, 0);
    await a.rollback();
    expect((await second).error).toBeNull();
    expect(await read()).toEqual(theirs);
  }, 60_000);

  it("a later save, A commits: B gets `changed_elsewhere`", async () => {
    expect((await save.other(0)).error).toBeNull();
    const { a, second } = await race(save, 1);
    await a.commit();
    expect((await second).error?.message).toBe("changed_elsewhere");
    expect((await read())[name === "a text" ? 2 : 0]).toBe(name === "a text" ? "Frase di A" : "fedi");
  }, 60_000);
});
