import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createSupabaseJobDb } from "@/features/jobs/supabase-job-db";
import {
  addPartnerB,
  createWedding,
  serviceClient,
  type TestPartnerB,
  type TestWedding,
} from "../support/supabase";
import { heldTransaction, sql } from "./support/sql";

/**
 * T12 (QA) of FEAT-2026-020, acceptance level. Two proofs that nothing else carries:
 *  - AC13, B7: `recovery_take` counts and decides under two advisory locks. 20 parallel calls for one address give
 *    exactly 5 accepted; and the same race WITHOUT the locks gives more, so the first test can only be green because
 *    of them (CR-7). The mutated copies live in a scratch schema, built from `pg_get_functiondef` of the real
 *    function (never from the migration file), and are dropped at the end. Nothing of the real schema is touched.
 *  - B6: an edit of the texts is never news (Home "Novità" and the daily job's audit read).
 */
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => undefined }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const { loadHomeData } = await import("@/features/home/data");

const key = () => randomBytes(32);
const wire = (bytes: Buffer) => `\\x${bytes.toString("hex")}`;
const used: Buffer[] = [];
const fresh = () => {
  const bytes = key();
  used.push(bytes);
  return bytes;
};
const rowsOf = (bytes: Buffer, column: "email_key" | "ip_key") =>
  Number(
    sql(
      `select count(*) from private.recovery_attempts where ${column} = decode('${bytes.toString("hex")}','hex')`,
    ),
  );

afterAll(() => {
  if (used.length === 0) return;
  const list = used.map((bytes) => `decode('${bytes.toString("hex")}','hex')`).join(",");
  sql(`delete from private.recovery_attempts where email_key in (${list}) or ip_key in (${list})`);
});

type Take = { error: { message: string } | null; data: unknown };
const allowedCount = (answers: Take[]) => {
  for (const a of answers) expect(a.error, a.error?.message).toBeNull();
  return answers.filter((a) => (a.data as { allowed?: boolean } | null)?.allowed === true).length;
};

describe("recovery_take under parallel load (AC13, B7)", () => {
  it("20 parallel calls for one address: exactly 5 accepted, exactly 5 rows (the 5-per-15-minutes lock)", async () => {
    const email = fresh();
    const service = serviceClient();
    const answers = await Promise.all(
      Array.from({ length: 20 }, () =>
        service.rpc("recovery_take", { p_email_key: wire(email) }),
      ),
    );
    expect(allowedCount(answers)).toBe(5);
    expect(rowsOf(email, "email_key")).toBe(5);
  });

  it("25 parallel calls of one network, 25 different addresses: exactly 20 accepted (the network lock)", async () => {
    const ip = fresh();
    const service = serviceClient();
    const answers = await Promise.all(
      Array.from({ length: 25 }, () =>
        service.rpc("recovery_take", { p_email_key: wire(fresh()), p_ip_key: wire(ip) }),
      ),
    );
    expect(allowedCount(answers)).toBe(20);
    expect(rowsOf(ip, "ip_key")).toBe(20);
  });

  it("the function still takes the address lock, then the network lock, before it reads the clock and counts", () => {
    const def = sql("select pg_get_functiondef('public.recovery_take(bytea,bytea)'::regprocedure)");
    const at = (needle: string) => def.indexOf(needle);
    expect(at("pg_advisory_xact_lock(hashtextextended('r2y-recovery-email:")).toBeGreaterThan(-1);
    expect(at("r2y-recovery-email:")).toBeLessThan(at("r2y-recovery-ip:"));
    expect(at("r2y-recovery-ip:")).toBeLessThan(at("clock_timestamp()"));
    expect(at("clock_timestamp()")).toBeLessThan(at("select count(*) filter"));
    expect(at("select count(*) filter")).toBeLessThan(at("insert into private.recovery_attempts"));
  });
});

describe("the same race without the locks gives more than the limit (the proof that the locks are what holds)", () => {
  const schema = `qa_scratch_${randomBytes(4).toString("hex")}`;
  let locked = "";
  let unlocked = "";

  beforeAll(() => {
    const original = sql("select pg_get_functiondef('public.recovery_take(bytea,bytea)'::regprocedure)");
    // Same body, table of the scratch schema, and a pause between "count" and "insert" so the race is the same on every
    // machine. The two copies differ ONLY in the two lock lines.
    const base = (name: string) =>
      original
        .replace("public.recovery_take", `${schema}.${name}`)
        .replace(
          "insert into private.recovery_attempts",
          `perform pg_sleep(0.15);\n  insert into ${schema}.recovery_attempts`,
        )
        .replaceAll("private.recovery_attempts", `${schema}.recovery_attempts`);
    const withLocks = base("take_locked");
    const lockLines = /^\s*perform pg_advisory_xact_lock\(.*\);\s*$/gm;
    const withoutLocks = base("take_unlocked").replace(lockLines, "");
    expect(withLocks.match(/pg_advisory_xact_lock/g)).toHaveLength(2);
    expect(withoutLocks).not.toContain("pg_advisory_xact_lock");
    expect(withLocks.match(/pg_sleep/g)).toHaveLength(1);
    expect(withoutLocks.match(/pg_sleep/g)).toHaveLength(1);
    // The only difference between the two copies is the two lock lines (and the name).
    expect(withLocks.replace(lockLines, "").replace("take_locked", "x")).toBe(
      withoutLocks.replace("take_unlocked", "x"),
    );
    sql(
      `create schema ${schema}; create table ${schema}.recovery_attempts (like private.recovery_attempts including all); ${withLocks}; ${withoutLocks}`,
    );
    locked = `${schema}.take_locked`;
    unlocked = `${schema}.take_unlocked`;
  });

  afterAll(() => {
    sql(`drop schema if exists ${schema} cascade`);
  });

  /** N sessions, all connected first, then all asked at the same instant; each commits its own transaction. */
  async function race(fn: string, calls: { email: Buffer; ip: Buffer | null }[]): Promise<boolean[]> {
    const sessions = calls.map(() => heldTransaction());
    await Promise.all(sessions.map((s) => s.run("select 1")));
    const hex = (b: Buffer) => `decode('${b.toString("hex")}','hex')`;
    const answers = await Promise.all(
      sessions.map((s, i) => {
        const { email, ip } = calls[i]!;
        return s.run(
          `select (${fn}(${hex(email)}, ${ip ? hex(ip) : "null"})->>'allowed'); commit`,
        );
      }),
    );
    await Promise.all(sessions.map((s) => s.rollback()));
    return answers.map((out) => out.split("\n")[0] === "true");
  }

  const taken = (answers: boolean[]) => answers.filter(Boolean).length;

  it("one address, 20 parallel: with the locks 5, without them all 20 get in", async () => {
    const email = key();
    expect(taken(await race(locked, Array.from({ length: 20 }, () => ({ email, ip: null }))))).toBe(5);
    const other = key();
    expect(taken(await race(unlocked, Array.from({ length: 20 }, () => ({ email: other, ip: null }))))).toBeGreaterThan(5);
  }, 60_000);

  it("one network, 25 addresses, 25 parallel: with the locks 20, without them more than 20", async () => {
    const ip = key();
    expect(
      taken(await race(locked, Array.from({ length: 25 }, () => ({ email: key(), ip })))),
    ).toBe(20);
    const otherIp = key();
    expect(
      taken(await race(unlocked, Array.from({ length: 25 }, () => ({ email: key(), ip: otherIp })))),
    ).toBeGreaterThan(20);
  }, 60_000);
});

describe("an edit of the texts is never news (B6)", () => {
  const HOUR = 60 * 60 * 1000;
  const TODAY = "2026-12-21";
  const SENTINEL = "TESTO-SENTINELLA-novita-7c1e";
  let wedding: TestWedding;
  let partnerB: TestPartnerB;

  beforeAll(async () => {
    wedding = await createWedding();
    partnerB = await addPartnerB(wedding);
    await wedding.founderClient
      .from("wedding_partners")
      .update({ first_name: "Tito" })
      .eq("user_id", wedding.founder.id);
    await serviceClient()
      .from("wedding_partners")
      .update({ first_name: "Jolanda" })
      .eq("user_id", partnerB.user.id);
    const done = await wedding.founderClient.rpc("complete_onboarding", {
      p_scenarios: [{ kind: "fixed", date_from: "2027-09-03", label: "3 settembre 2027" }],
    });
    if (done.error) throw new Error(`complete_onboarding failed: ${done.error.message}`);
  });

  it("Home 'Novità' and the daily job read nothing of an insert, an update and a restore (the audit does record them)", async () => {
    const a = wedding.founderClient;
    // B's first visit: what follows is news for B.
    const first = await loadHomeData(partnerB.client, partnerB.user.id, { today: TODAY, nowMs: Date.now() });
    expect(first?.news).toEqual({ ok: true, data: null });

    const control = await a.from("tasks").insert({ wedding_id: wedding.weddingId, title: "Prenotare la sala" });
    expect(control.error).toBeNull();
    const inserted = await a
      .from("email_texts")
      .insert({ wedding_id: wedding.weddingId, kind: "invite", subject: `Oggetto ${SENTINEL}`, greeting: null, body: SENTINEL })
      .select("version")
      .single();
    expect(inserted.error).toBeNull();
    const updated = await a
      .from("email_texts")
      .update({ greeting: `Saluto ${SENTINEL}`, body: `${SENTINEL} 2` })
      .eq("wedding_id", wedding.weddingId)
      .eq("kind", "invite")
      .select("version")
      .single();
    expect(updated.error).toBeNull();
    const restored = await a
      .from("email_texts")
      .update({ subject: null, greeting: null, body: null })
      .eq("wedding_id", wedding.weddingId)
      .eq("kind", "invite")
      .select("version")
      .single();
    expect(restored.error).toBeNull();
    expect(restored.data?.version).toBe((inserted.data?.version ?? 0) + 2);

    // The audit knows (who, when, which email), without the text: so "not in Novità" is the whitelist's doing.
    const audit = await serviceClient()
      .from("audit_log")
      .select("op, actor_id, new_data")
      .eq("table_name", "email_texts")
      .eq("wedding_id", wedding.weddingId);
    expect(audit.error).toBeNull();
    expect(audit.data?.map((r) => r.op).sort()).toEqual(["INSERT", "UPDATE", "UPDATE"]);
    expect(audit.data?.every((r) => r.actor_id === wedding.founder.id)).toBe(true);
    expect(JSON.stringify(audit.data)).not.toContain(SENTINEL);

    // Home, as B: only the control task, nothing about the texts.
    const back = await loadHomeData(partnerB.client, partnerB.user.id, {
      today: TODAY,
      nowMs: Date.now() + 2 * HOUR,
    });
    if (!back?.news.ok || back.news.data === null) throw new Error("no news");
    expect(back.news.data.map((n) => n.text)).toEqual(["Tito ha aggiunto il compito «Prenotare la sala»"]);
    expect(JSON.stringify(back.news.data)).not.toContain(SENTINEL);

    // The job's reader: the same whitelist, the same silence.
    const data = await createSupabaseJobDb(serviceClient()).loadWeddingData(wedding.weddingId, new Date());
    const tables = new Set(data.audit.map((e) => e.tableName));
    expect(tables.has("tasks")).toBe(true);
    expect(tables.has("email_texts")).toBe(false);
    expect(JSON.stringify(data.audit)).not.toContain(SENTINEL);
  });
});
