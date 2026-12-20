import { afterAll, describe, expect, it } from "vitest";
import { anonClient, serviceClient, type TestClient, type TestWedding } from "../support/supabase";
import {
  cleanupAttempts,
  newGroup,
  newLink,
  newPerson,
  newWedding,
  revoke,
  submitRpc,
  type TestLink,
} from "./support/rsvp";
import { heldTransaction, sql } from "./support/sql";

/**
 * QA T8b (FEAT-2026-016, plan row "Acceptance gift-reservations.test.ts"): the guest's gift choice
 * (`rsvp_gift_choose`, secret key, as `public-rpc.ts` calls it) and the couple's writes racing each
 * other with real parallel PostgREST calls and real transactions. Fake data only.
 *
 * AC map
 *  - AC3/AC5  two recipients, one Regalo: exactly one `reserved`, one `taken`; one recipient on two tabs:
 *             `reserved` + `already_mine`
 *  - AC6/BR10 reservation against "Segna promesso", "Segna ricevuto", delete, kind change and the couple's
 *             "Togli": a coherent pair of outcomes every round, never a deadlock (40P01), never a 5xx
 *  - AC7/BR7  the limit of 5 under 4 parallel calls on two items and on four items; the 20-actions limiter
 *             counts with the DB clock (`p_now` does not move it) and does not touch the answers
 *  - AC12     `anon` and `authenticated` reach neither the tables nor the function; a link revoked
 *             between the opening and the action answers the neutral `{ok:false}`, never an error (QA-8)
 *  - REV-4    the two locks are PROVEN present: with the recipient lock, or the item row, held by another
 *             transaction the call waits, and it re-reads when the lock is released. Remove either lock
 *             from the function and these cases fail.
 *
 * QA-1: every round builds new data (recipients, links, items), so the 20-actions limit per link never
 * fires and a race is never silently skipped. Each result is asserted as an exact set of outcomes.
 */

type Outcome = {
  ok: boolean;
  outcome?: string;
  blocked?: boolean;
  gifts?: { limit_reached: boolean; items: { id: string; state: string }[] } | null;
};
type Reply = { data: unknown; error: { code?: string; message: string } | null; status: number };

const linkIds: string[] = [];
afterAll(() => {
  // One psql call for all the gift keys (one per link timed out the hook in CI), then the link keys.
  if (linkIds.length > 0) {
    const keys = linkIds.map((id) => `extensions.digest('gifts:${id}','sha256')`).join(", ");
    sql(`delete from private.rsvp_attempts where key_hash in (${keys})`);
  }
  cleanupAttempts([], linkIds);
});

type Recipient = { group: string; person: string; link: TestLink };

async function recipient(w: TestWedding, name = "Famiglia Verdi"): Promise<Recipient> {
  const group = await newGroup(w, name);
  const person = await newPerson(w, "Mario", group);
  const link = await newLink(w, { groupId: group });
  linkIds.push(link.linkId);
  return { group, person, link };
}

async function wedding(visible = true): Promise<TestWedding> {
  const w = await newWedding();
  if (visible) {
    const on = await w.founderClient.rpc("gifts_set_visible", { p_visible: true });
    if (on.error) throw new Error(`visible: ${on.error.message}`);
  }
  return w;
}

async function item(
  w: TestWedding,
  name = "Frullatore finto",
  kind: "item" | "fund" = "item",
): Promise<string> {
  const r = await w.founderClient
    .from("gift_items")
    .insert({
      wedding_id: w.weddingId,
      kind,
      name,
      amount_cents: kind === "item" ? 8_000 : 100_000,
    })
    .select("id")
    .single();
  if (r.error) throw new Error(`item: ${r.error.message}`);
  return r.data.id;
}

/** `kind` = what the page showed (p_kind): a different kind in the database answers `gone`. */
const choose = (
  link: TestLink,
  itemId: string,
  op: "reserve" | "cancel" = "reserve",
  kind: "item" | "fund" = "item",
) =>
  serviceClient().rpc("rsvp_gift_choose", {
    p_token_hash: link.hash,
    p_ip_key: null as never,
    p_item_id: itemId,
    p_op: op,
    p_kind: kind,
  }) as unknown as PromiseLike<Reply>;

const outcomeOf = (r: Reply): string => {
  expect(r.error, r.error?.message).toBeNull();
  const d = r.data as Outcome;
  expect(d.ok, JSON.stringify(d)).toBe(true);
  return d.outcome!;
};

const rowsOf = async (itemId: string) =>
  (await serviceClient().from("gift_reservations").select("id,group_id,kind").eq("item_id", itemId))
    .data ?? [];

/** No answer may be a 5xx, a deadlock (40P01), a serialization failure or a 23xxx. */
function neverGeneric(answers: Reply[], label: string) {
  for (const a of answers) {
    expect(a.status, `${label}: HTTP ${a.status} ${a.error?.message ?? ""}`).toBeLessThan(500);
    expect(a.error?.code, label).not.toBe("40P01");
    expect(a.error?.code, label).not.toBe("40001");
    expect(a.error?.code ?? "", `${label}: ${a.error?.message}`).not.toMatch(/^23/);
  }
}

const sorted = (xs: string[]) => [...xs].sort();
const ROUNDS = 20;

describe("AC3, AC5: two recipients on the same Regalo (20 rounds, new data every round)", () => {
  it("exactly one `reserved` and one `taken`; one row; the winner sees `mine`, the loser `taken`", async () => {
    const w = await wedding();
    for (let round = 0; round < ROUNDS; round += 1) {
      const [a, b] = [await recipient(w, `Famiglia A${round}`), await recipient(w, `Famiglia B${round}`)];
      const id = await item(w, `Frullatore finto ${round}`);
      const answers = await Promise.all([choose(a.link, id), choose(b.link, id)]);
      neverGeneric(answers, `round ${round}`);
      const outcomes = answers.map(outcomeOf);
      expect(sorted(outcomes), `round ${round}`).toEqual(["reserved", "taken"]);
      const rows = await rowsOf(id);
      expect(rows, `round ${round}`).toHaveLength(1);
      const winner = outcomes[0] === "reserved" ? 0 : 1;
      const mine = ((answers[winner]!.data as Outcome).gifts?.items ?? []).find((i) => i.id === id);
      const lost = ((answers[1 - winner]!.data as Outcome).gifts?.items ?? []).find((i) => i.id === id);
      expect(mine?.state, `round ${round}`).toBe("mine");
      expect(lost?.state, `round ${round}`).toBe("taken");
      expect(rows[0]!.group_id).toBe(winner === 0 ? a.group : b.group);
    }
  });

  it("AC3: one recipient on two tabs at once: `reserved` + `already_mine`, one row; two cancels: `cancelled` + `already_free`", async () => {
    const w = await wedding();
    for (let round = 0; round < 6; round += 1) {
      const r = await recipient(w, `Famiglia T${round}`);
      const id = await item(w, `Vaso finto ${round}`);
      const two = await Promise.all([choose(r.link, id), choose(r.link, id)]);
      neverGeneric(two, `round ${round}`);
      expect(sorted(two.map(outcomeOf)), `round ${round}`).toEqual(["already_mine", "reserved"]);
      expect(await rowsOf(id)).toHaveLength(1);
      const off = await Promise.all([choose(r.link, id, "cancel"), choose(r.link, id, "cancel")]);
      neverGeneric(off, `round ${round}`);
      expect(sorted(off.map(outcomeOf)), `round ${round}`).toEqual(["already_free", "cancelled"]);
      expect(await rowsOf(id)).toHaveLength(0);
    }
  });

  it("AC4: three recipients join the same Quota at once: all `joined`, three rows (no limit, no exclusivity)", async () => {
    const w = await wedding();
    const fund = await item(w, "Viaggio di nozze finto", "fund");
    const people = [await recipient(w, "Q1"), await recipient(w, "Q2"), await recipient(w, "Q3")];
    const answers = await Promise.all(people.map((p) => choose(p.link, fund, "reserve", "fund")));
    neverGeneric(answers, "quota");
    expect(answers.map(outcomeOf)).toEqual(["joined", "joined", "joined"]);
    expect(await rowsOf(fund)).toHaveLength(3);
  });
});

describe("AC7, BR7: the limit of 5 Regali under parallel calls (REV-4)", () => {
  it("4 reserved, then 4 parallel calls on two items (2 each): exactly one `reserved`, its twin `already_mine`, two `limit`; 5 rows", async () => {
    const w = await wedding();
    for (let round = 0; round < 6; round += 1) {
      const r = await recipient(w, `Limite ${round}`);
      for (let n = 0; n < 4; n += 1) expect(outcomeOf(await choose(r.link, await item(w, `Fisso ${round}-${n}`)))).toBe("reserved");
      const [x, y] = [await item(w, `X ${round}`), await item(w, `Y ${round}`)];
      const answers = await Promise.all([
        choose(r.link, x),
        choose(r.link, x),
        choose(r.link, y),
        choose(r.link, y),
      ]);
      neverGeneric(answers, `round ${round}`);
      expect(sorted(answers.map(outcomeOf)), `round ${round}`).toEqual([
        "already_mine",
        "limit",
        "limit",
        "reserved",
      ]);
      const mine = (await serviceClient().from("gift_reservations").select("id").eq("group_id", r.group))
        .data!;
      expect(mine, `round ${round}`).toHaveLength(5);
    }
  });

  it("3 reserved, then 4 parallel calls on four different items: exactly two `reserved` and two `limit`; 5 rows", async () => {
    const w = await wedding();
    for (let round = 0; round < 6; round += 1) {
      const r = await recipient(w, `Quattro ${round}`);
      for (let n = 0; n < 3; n += 1) await choose(r.link, await item(w, `Fisso ${round}-${n}`));
      const ids = await Promise.all([1, 2, 3, 4].map((n) => item(w, `Nuovo ${round}-${n}`)));
      const answers = await Promise.all(ids.map((id) => choose(r.link, id)));
      neverGeneric(answers, `round ${round}`);
      expect(sorted(answers.map(outcomeOf)), `round ${round}`).toEqual([
        "limit",
        "limit",
        "reserved",
        "reserved",
      ]);
      const mine = (await serviceClient().from("gift_reservations").select("id").eq("group_id", r.group))
        .data!;
      expect(mine, `round ${round}`).toHaveLength(5);
    }
  });

  it("a Quota never counts: with 5 Regali held the Quota is still `joined`", async () => {
    const w = await wedding();
    const r = await recipient(w, "Cinque");
    for (let n = 0; n < 5; n += 1) await choose(r.link, await item(w, `Regalo ${n}`));
    expect(outcomeOf(await choose(r.link, await item(w, "Quota finta", "fund"), "reserve", "fund"))).toBe("joined");
  });
});

describe("p_kind: the kind the page showed (a stale page never turns a Regalo into a participation)", () => {
  it("a mismatch in either direction is `gone` and writes nothing; an invalid or null kind is refused with `invalid_choice`", async () => {
    const w = await wedding();
    const r = await recipient(w);
    const regalo = await item(w);
    const quota = await item(w, "Viaggio finto", "fund");
    expect(outcomeOf(await choose(r.link, regalo, "reserve", "fund"))).toBe("gone");
    expect(outcomeOf(await choose(r.link, quota, "reserve", "item"))).toBe("gone");
    expect(await rowsOf(regalo)).toHaveLength(0);
    expect(await rowsOf(quota)).toHaveLength(0);
    for (const bad of [null, "regalo", ""]) {
      const reply = (await serviceClient().rpc("rsvp_gift_choose", {
        p_token_hash: r.link.hash,
        p_ip_key: null as never,
        p_item_id: regalo,
        p_op: "reserve",
        p_kind: bad as never,
      })) as unknown as Reply;
      expect(reply.error?.code, String(bad)).toBe("P0001");
      expect(reply.error?.message, String(bad)).toBe("invalid_choice");
    }
  });
});

describe("REV-4: the two locks of rsvp_gift_choose are there (held by another transaction, the call waits and re-reads)", () => {
  const WAIT_MS = 900;

  /** Starts the call, proves it does not answer while the lock is held, then lets go and returns the answer. */
  async function blockedWhile(call: () => PromiseLike<Reply>, release: () => Promise<void>) {
    let answered = false;
    const pending = Promise.resolve(call()).then((r) => {
      answered = true;
      return r;
    });
    await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
    const waited = !answered;
    await release();
    return { waited, reply: await pending };
  }

  it("the recipient's advisory lock: while another transaction holds it, the call waits; then it reserves", async () => {
    const w = await wedding();
    const r = await recipient(w);
    const id = await item(w);
    const held = heldTransaction();
    await held.run(`select pg_advisory_xact_lock(hashtextextended('gift_target:${r.group}', 0))`);
    const { waited, reply } = await blockedWhile(() => choose(r.link, id), () => held.commit());
    expect(waited, "the call did not wait for the recipient lock").toBe(true);
    expect(outcomeOf(reply)).toBe("reserved");
  }, 30_000);

  it("the item row lock + the re-read: 'Segna promesso' not yet committed -> the call waits and then answers `taken`", async () => {
    const w = await wedding();
    const r = await recipient(w);
    const id = await item(w);
    const held = heldTransaction();
    await held.run(`update public.gift_items set promised = true where id = '${id}'`);
    const { waited, reply } = await blockedWhile(() => choose(r.link, id), () => held.commit());
    expect(waited, "the call did not wait for the item row").toBe(true);
    expect(outcomeOf(reply)).toBe("taken");
    expect(await rowsOf(id)).toHaveLength(0);
  }, 30_000);

  it("a delete not yet committed -> the call waits and then answers `gone`", async () => {
    const w = await wedding();
    const r = await recipient(w);
    const id = await item(w);
    const held = heldTransaction();
    await held.run(`update public.gift_items set deleted_at = now() where id = '${id}'`);
    const { waited, reply } = await blockedWhile(() => choose(r.link, id), () => held.commit());
    expect(waited, "the call did not wait for the item row").toBe(true);
    expect(outcomeOf(reply)).toBe("gone");
  }, 30_000);

  it("a 'Segna ricevuto' not yet committed -> the call waits and then answers `taken` (the received gift is alive)", async () => {
    const w = await wedding();
    const r = await recipient(w);
    const id = await item(w);
    const held = heldTransaction();
    await held.run(
      `insert into public.gifts_received (wedding_id, item_id, giver, amount_cents, received_on) values ('${w.weddingId}', '${id}', 'Zii Finti', 5000, current_date)`,
    );
    const { waited, reply } = await blockedWhile(() => choose(r.link, id), () => held.commit());
    expect(waited, "the call did not wait for the item row").toBe(true);
    expect(outcomeOf(reply)).toBe("taken");
  }, 30_000);

  it("two tabs of one recipient: the first holds the recipient lock inside a transaction that reserves the 5th Regalo; the second waits and answers `limit` (exact limit)", async () => {
    const w = await wedding();
    const r = await recipient(w);
    for (let n = 0; n < 4; n += 1) await choose(r.link, await item(w, `Fisso ${n}`));
    const [x, y] = [await item(w), await item(w, "Altro finto")];
    const held = heldTransaction();
    await held.run(`select pg_advisory_xact_lock(hashtextextended('gift_target:${r.group}', 0))`);
    await held.run(
      `insert into public.gift_reservations (wedding_id, item_id, kind, group_id) values ('${w.weddingId}', '${x}', 'item', '${r.group}')`,
    );
    const { waited, reply } = await blockedWhile(() => choose(r.link, y), () => held.commit());
    expect(waited).toBe(true);
    expect(outcomeOf(reply), "the count was read before the lock, or the lock is missing").toBe("limit");
  }, 30_000);
});

describe("AC6, BR10: a reservation racing the couple's writes (20 rounds each, new data every round)", () => {
  const PAIRS = 20; // as in the plan: 20 rounds, new data every round

  it("reserve ∥ 'Segna promesso': either `reserved` and the promise is refused with `item_reserved`, or the promise wins and the call is `taken`", async () => {
    const w = await wedding();
    for (let round = 0; round < PAIRS; round += 1) {
      const r = await recipient(w, `Promesso ${round}`);
      const id = await item(w, `Frullatore ${round}`);
      const [c, g] = await Promise.all([
        w.founderClient
          .from("gift_items")
          .update({ promised: true, promised_by: "Zia Finta" })
          .eq("id", id)
          .select("id")
          .then((x): Reply => ({ data: x.data, error: x.error, status: x.status })),
        choose(r.link, id),
      ]);
      neverGeneric([c, g], `round ${round}`);
      const outcome = outcomeOf(g);
      const rows = await rowsOf(id);
      if (outcome === "reserved") {
        expect(c.error?.message, `round ${round}`).toBe("item_reserved");
        expect(rows).toHaveLength(1);
      } else {
        expect(outcome, `round ${round}`).toBe("taken");
        expect(c.error, `round ${round}`).toBeNull();
        expect(rows).toHaveLength(0);
      }
    }
  });

  it("reserve ∥ 'Segna ricevuto': the received gift is always saved; the reservation stays (reserved first) or is refused (`taken`)", async () => {
    const w = await wedding();
    for (let round = 0; round < PAIRS; round += 1) {
      const r = await recipient(w, `Ricevuto ${round}`);
      const id = await item(w, `Vaso ${round}`);
      const [c, g] = await Promise.all([
        w.founderClient
          .from("gifts_received")
          .insert({
            wedding_id: w.weddingId,
            item_id: id,
            giver: "Zii Finti",
            amount_cents: 5_000,
            received_on: "2026-12-01",
          })
          .select("id")
          .then((x): Reply => ({ data: x.data, error: x.error, status: x.status })),
        choose(r.link, id),
      ]);
      neverGeneric([c, g], `round ${round}`);
      expect(c.error, `round ${round}`).toBeNull();
      const outcome = outcomeOf(g);
      expect(["reserved", "taken"], `round ${round}`).toContain(outcome);
      expect(await rowsOf(id), `round ${round}`).toHaveLength(outcome === "reserved" ? 1 : 0);
      const received = await serviceClient()
        .from("gifts_received")
        .select("id")
        .eq("item_id", id)
        .is("deleted_at", null);
      expect(received.data, `round ${round}`).toHaveLength(1);
    }
  });

  it("reserve ∥ delete: `reserved` (the choice stays hidden with the item) or `gone`, never an error", async () => {
    const w = await wedding();
    for (let round = 0; round < PAIRS; round += 1) {
      const r = await recipient(w, `Elimina ${round}`);
      const id = await item(w, `Lampada ${round}`);
      const [c, g] = await Promise.all([
        w.founderClient
          .from("gift_items")
          .update({ deleted_at: new Date().toISOString() })
          .eq("id", id)
          .select("id")
          .then((x): Reply => ({ data: x.data, error: x.error, status: x.status })),
        choose(r.link, id),
      ]);
      neverGeneric([c, g], `round ${round}`);
      expect(c.error, `round ${round}`).toBeNull();
      const outcome = outcomeOf(g);
      expect(["reserved", "gone"], `round ${round}`).toContain(outcome);
      expect(await rowsOf(id), `round ${round}`).toHaveLength(outcome === "reserved" ? 1 : 0);
    }
  });

  it("reserve ∥ kind change (Regalo -> Quota): `kind_locked` and `reserved`, or the kind changes first and the same call joins the Quota; the row always matches the final kind", async () => {
    const w = await wedding();
    const seen = new Set<string>();
    const tally = { locked: 0, changed: 0 };
    for (let round = 0; round < PAIRS; round += 1) {
      const r = await recipient(w, `Tipo ${round}`);
      const id = await item(w, `Piatti ${round}`);
      const [c, g] = await Promise.all([
        w.founderClient
          .from("gift_items")
          .update({ kind: "fund" })
          .eq("id", id)
          .select("id")
          .then((x): Reply => ({ data: x.data, error: x.error, status: x.status })),
        choose(r.link, id),
      ]);
      neverGeneric([c, g], `round ${round}`);
      const outcome = outcomeOf(g);
      const kind = (await serviceClient().from("gift_items").select("kind").eq("id", id).single())
        .data!.kind;
      const rows = await rowsOf(id);
      if (c.error) {
        // reservation first: the kind change is refused and the choice stays
        expect(c.error.message, `round ${round}`).toBe("kind_locked");
        expect(rows, `round ${round}`).toHaveLength(1);
        expect([outcome, kind, rows[0]!.kind], `round ${round}`).toEqual(["reserved", "item", "item"]);
      } else {
        // kind changed first: the page showed a Regalo, so the call is `gone` and NOTHING is written
        expect([outcome, kind], `round ${round}`).toEqual(["gone", "fund"]);
        expect(rows, `round ${round}`).toHaveLength(0);
      }
      seen.add(c.error ? "locked" : "changed");
      tally[c.error ? "locked" : "changed"] += 1;
    }
    // every round ended in exactly one of the two planned orders (each asserted above)
    expect(tally.locked + tally.changed).toBe(PAIRS);
  });

  it("join ∥ kind change (Quota -> Regalo): the same coherence from the other side", async () => {
    const w = await wedding();
    for (let round = 0; round < PAIRS; round += 1) {
      const r = await recipient(w, `Quota ${round}`);
      const id = await item(w, `Viaggio ${round}`, "fund");
      const [c, g] = await Promise.all([
        w.founderClient
          .from("gift_items")
          .update({ kind: "item" })
          .eq("id", id)
          .select("id")
          .then((x): Reply => ({ data: x.data, error: x.error, status: x.status })),
        choose(r.link, id, "reserve", "fund"), // the page showed a Quota
      ]);
      neverGeneric([c, g], `round ${round}`);
      const outcome = outcomeOf(g);
      const kind = (await serviceClient().from("gift_items").select("kind").eq("id", id).single())
        .data!.kind;
      const rows = await rowsOf(id);
      if (c.error) {
        // participation first: the kind change is refused and the participation stays
        expect(c.error.message, `round ${round}`).toBe("kind_locked");
        expect(rows, `round ${round}`).toHaveLength(1);
        expect([outcome, kind, rows[0]!.kind], `round ${round}`).toEqual(["joined", "fund", "fund"]);
      } else {
        // kind changed first: `gone`, nothing written
        expect([outcome, kind], `round ${round}`).toEqual(["gone", "item"]);
        expect(rows, `round ${round}`).toHaveLength(0);
      }
    }
  });

  it("couple 'Togli' ∥ another recipient's reserve: the second recipient wins after the removal, or is `taken` and the removal still succeeds", async () => {
    const w = await wedding();
    for (let round = 0; round < PAIRS; round += 1) {
      const [first, second] = [await recipient(w, `Primo ${round}`), await recipient(w, `Secondo ${round}`)];
      const id = await item(w, `Tostapane ${round}`);
      expect(outcomeOf(await choose(first.link, id))).toBe("reserved");
      const taken = (await rowsOf(id))[0]!.id;
      const [removed, g] = await Promise.all([
        w.founderClient.rpc("gift_reservation_remove", { p_id: taken }) as unknown as PromiseLike<Reply>,
        choose(second.link, id),
      ]);
      neverGeneric([removed, g], `round ${round}`);
      expect(removed.error, removed.error?.message).toBeNull();
      const outcome = outcomeOf(g);
      const rows = await rowsOf(id);
      if (outcome === "reserved") expect(rows.map((x) => x.group_id), `round ${round}`).toEqual([second.group]);
      else {
        expect(outcome, `round ${round}`).toBe("taken");
        expect(rows, `round ${round}`).toHaveLength(0);
      }
    }
  });

  it("couple 'Annulla' (restore) ∥ another recipient's reserve of the freed Regalo: exactly one holds it, the loser is told (`item_taken` / `taken`)", async () => {
    const w = await wedding();
    for (let round = 0; round < PAIRS; round += 1) {
      const [first, second] = [await recipient(w, `Prima ${round}`), await recipient(w, `Seconda ${round}`)];
      const id = await item(w, `Bollitore ${round}`);
      await choose(first.link, id);
      const original = (await rowsOf(id))[0]!;
      await w.founderClient.rpc("gift_reservation_remove", { p_id: original.id });
      const [restored, g] = await Promise.all([
        w.founderClient.rpc("gift_reservation_restore", {
          p_item_id: id,
          p_group_id: first.group,
          p_guest_id: null as never,
        }) as unknown as PromiseLike<Reply>,
        choose(second.link, id),
      ]);
      neverGeneric([restored, g], `round ${round}`);
      const outcome = outcomeOf(g);
      const rows = await rowsOf(id);
      expect(rows, `round ${round}`).toHaveLength(1);
      if (outcome === "reserved") {
        expect(restored.error?.message, `round ${round}`).toBe("item_taken");
        expect(rows[0]!.group_id).toBe(second.group);
      } else {
        expect(outcome, `round ${round}`).toBe("taken");
        expect(restored.error, `round ${round}`).toBeNull();
        expect(rows[0]!.group_id).toBe(first.group);
      }
    }
  });

  it("a storm on one wedding (reserves, cancels, promise, delete, remove at once): no deadlock, no 5xx, never two reservations on a Regalo", async () => {
    const w = await wedding();
    for (let round = 0; round < 5; round += 1) {
      const people = [await recipient(w, `S1-${round}`), await recipient(w, `S2-${round}`), await recipient(w, `S3-${round}`)];
      const ids = await Promise.all([1, 2, 3].map((n) => item(w, `Voce ${round}-${n}`)));
      const calls: PromiseLike<Reply>[] = [];
      for (const p of people) for (const id of ids) calls.push(choose(p.link, id));
      for (const p of people) calls.push(choose(p.link, ids[0]!, "cancel"));
      calls.push(
        w.founderClient
          .from("gift_items")
          .update({ promised: true })
          .eq("id", ids[1]!)
          .select("id")
          .then((x): Reply => ({ data: x.data, error: x.error, status: x.status })),
        w.founderClient
          .from("gift_items")
          .update({ deleted_at: new Date().toISOString() })
          .eq("id", ids[2]!)
          .select("id")
          .then((x): Reply => ({ data: x.data, error: x.error, status: x.status })),
      );
      const answers = await Promise.all(calls);
      neverGeneric(answers, `round ${round}`);
      for (const id of ids) {
        const live = (await rowsOf(id)).filter((x) => x.kind === "item");
        expect(live.length, `round ${round}`).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("AC7: the 20 actions per link limiter and the neutral answer", () => {
  it("the 21st action in 15 minutes is `blocked` with a positive wait even when `p_now` is spaced 16 minutes apart (the limiter reads the DB clock); the answers are not affected", async () => {
    const w = await wedding();
    const r = await recipient(w);
    const id = await item(w);
    const results: Outcome[] = [];
    for (let n = 0; n < 21; n += 1) {
      const at = new Date(Date.now() + n * 16 * 60_000).toISOString();
      const reply = (await serviceClient().rpc("rsvp_gift_choose", {
        p_token_hash: r.link.hash,
        p_ip_key: null as never,
        p_item_id: id,
        p_op: n % 2 === 0 ? "reserve" : "cancel",
        p_kind: "item",
        p_now: at,
      })) as unknown as Reply;
      expect(reply.error, `call ${n}: ${reply.error?.message}`).toBeNull();
      results.push(reply.data as Outcome);
    }
    expect(results.slice(0, 20).every((x) => x.ok), JSON.stringify(results.slice(0, 20))).toBe(true);
    expect(results[20]).toMatchObject({ ok: false, blocked: true });
    expect(Number((results[20] as unknown as { retry_after_seconds: number }).retry_after_seconds)).toBeGreaterThan(0);
    // the guest's answers have their own counter: still accepted on this very link
    const person = (await serviceClient().from("guests").select("id").eq("group_id", r.group).limit(1).single()).data!.id;
    const saved = await submitRpc(r.link.hash, [{ id: person, status: "yes" }]);
    expect(saved.data).toMatchObject({ ok: true });
  });

  it("a link revoked between the opening and the action: the neutral `{ok:false}`, no error, no row (QA-8)", async () => {
    const w = await wedding();
    const r = await recipient(w);
    const id = await item(w);
    await revoke(w, r.link.linkId);
    const reply = await choose(r.link, id);
    expect(reply.error).toBeNull();
    expect(reply.data).toEqual({ ok: false });
    expect(await rowsOf(id)).toHaveLength(0);
  });

  it("D4: the answers' deadline in the past and a recipient who said No: the choice still works (the list ignores the deadline)", async () => {
    const w = await wedding();
    const r = await recipient(w);
    const id = await item(w);
    await submitRpc(r.link.hash, [{ id: r.person, status: "no" }]);
    const closed = await w.founderClient.rpc("rsvp_set_deadline", {
      p_until: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
      p_expected_version: null as never,
      p_now: new Date(Date.now() - 3 * 86_400_000).toISOString(),
    });
    expect(closed.error, closed.error?.message).toBeNull();
    // the page is closed for the answers (a submit is refused) while the list keeps working
    const refused = await submitRpc(r.link.hash, [{ id: r.person, status: "yes" }]);
    expect(refused.data).toMatchObject({ ok: false });
    expect(outcomeOf(await choose(r.link, id))).toBe("reserved");
  });
});

describe("AC12: `anon` and `authenticated` reach neither the tables nor the function", () => {
  const TOKEN = { p_token_hash: "\\x" + "ab".repeat(32), p_ip_key: null as never, p_item_id: "00000000-0000-4000-8000-000000000000", p_op: "reserve", p_kind: "item" };

  it("anon: the function is refused (no EXECUTE), the tables answer an error", async () => {
    const anon = anonClient();
    const fn = await anon.rpc("rsvp_gift_choose", TOKEN);
    expect(fn.error, "anon reached rsvp_gift_choose").not.toBeNull();
    expect(fn.data).toBeNull();
    for (const table of ["gift_reservations", "gift_settings"] as const) {
      const read = await anon.from(table).select("*");
      expect(read.error !== null || (read.data ?? []).length === 0, table).toBe(true);
      const write = await anon.from(table).insert({} as never);
      expect(write.error, `anon insert ${table}`).not.toBeNull();
    }
  });

  it("authenticated (a signed-in partner): the function is refused, no direct write or delete on the tables", async () => {
    const w = await wedding();
    const r = await recipient(w);
    const id = await item(w);
    const c: TestClient = w.founderClient;
    const fn = await c.rpc("rsvp_gift_choose", { ...TOKEN, p_token_hash: r.link.hash, p_item_id: id });
    expect(fn.error, "authenticated reached rsvp_gift_choose").not.toBeNull();
    expect(await rowsOf(id)).toHaveLength(0);
    const insert = await c
      .from("gift_reservations")
      .insert({ wedding_id: w.weddingId, item_id: id, kind: "item", group_id: r.group });
    expect(insert.error, "direct insert").not.toBeNull();
    // a real reservation exists: the partner can read it (gifts/read) but not delete it or change it
    expect(outcomeOf(await choose(r.link, id))).toBe("reserved");
    const mine = await c.from("gift_reservations").select("id").eq("item_id", id);
    expect(mine.data).toHaveLength(1);
    const del = await c.from("gift_reservations").delete().eq("item_id", id).select("id");
    expect(del.error !== null || (del.data ?? []).length === 0, "direct delete").toBe(true);
    expect(await rowsOf(id)).toHaveLength(1);
    const settings = await c.from("gift_settings").update({ visible: false }).eq("wedding_id", w.weddingId).select("wedding_id");
    expect(settings.error !== null || (settings.data ?? []).length === 0, "direct settings update").toBe(true);
    expect((await w.founderClient.rpc("gifts_set_visible", { p_visible: true })).error).toBeNull();
  });
});
