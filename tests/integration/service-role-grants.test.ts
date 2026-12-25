import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { linkFor, makeGroup, NOW, setCouple } from "../acceptance/support/invites";
import { newWedding } from "../acceptance/support/rsvp";
import { byteaLiteral, sql } from "../acceptance/support/sql";

/**
 * FEAT-2026-022: the grants under the privileges of the PRODUCTION project (nothing for `service_role` by default).
 * Everything happens in a transaction that is rolled back, so the local stack keeps its own privileges.
 */
const migration = readFileSync(
  new URL("../../supabase/migrations/20261222100000_service_role_reads.sql", import.meta.url),
  "utf8",
);
// The suppliers migration creates objects and cannot run twice: only its grant to the server key is replayed.
const suppliersGrant = readFileSync(
  new URL("../../supabase/migrations/20261227100000_suppliers.sql", import.meta.url),
  "utf8",
).match(/^grant select \([^)]*\) on public\.suppliers to service_role;$/m)![0];
const likeProduction = (after: string) => `begin;
revoke all on all tables in schema public from service_role;
${after}
rollback;`;
const asService = (statement: string) => `set local role service_role;\n${statement};`;

describe("service_role reads, as in production", () => {
  it("without the migration the heartbeats are refused (control)", () => {
    expect(() => sql(likeProduction(asService("select count(*) from public.heartbeats")))).toThrow(
      /permission denied for table heartbeats/,
    );
  });

  it("with it, every read of the server code works", () => {
    const tables = [
      "audit_log", "budget_items", "decision_events", "decision_options", "decisions", "email_texts", "heartbeats",
      "memberships", "notification_log", "payments", "tasks", "wedding_partners", "weddings",
    ]; // prettier-ignore
    const reads = [
      ...tables.map(
        (table) => `select 'ok' from (select count(*) from (select * from public.${table}) t) c`,
      ),
      "select 'ok' from (select count(email) from public.invitations where id is not null and wedding_id is not null) c",
    ];
    const out = sql(likeProduction(`${migration}\n${asService(reads.join(" union all "))}`));
    expect(out.match(/^ok$/gm)).toHaveLength(tables.length + 1);
  });

  it("reads id, wedding and name of the suppliers, and no contact (FEAT-2026-034)", () => {
    const granted = `${migration}\n${suppliersGrant}\n`;
    const read =
      "select 'ok' from (select count(*) from (select id, wedding_id, name from public.suppliers) t) c";
    expect(sql(likeProduction(granted + asService(read))).match(/^ok$/gm)).toHaveLength(1);
    expect(() =>
      sql(likeProduction(granted + asService("select phone from public.suppliers"))),
    ).toThrow(/permission denied for table suppliers/);
  });

  it.each([
    ["the invite token hash", "select token_hash from public.invitations", "invitations"],
    ["the guests", "select id from public.guests", "guests"],
    ["a write", "delete from public.heartbeats", "heartbeats"],
    ["an insert", "insert into public.heartbeats (source) values ('x')", "heartbeats"],
  ])("still refuses %s", (_what, statement, table) => {
    expect(() => sql(likeProduction(`${migration}\n${asService(statement)}`))).toThrow(
      new RegExp(`permission denied for table ${table}`),
    );
  });
});

/**
 * FEAT-2026-026 T13 (QA-2): the public page of the invitation under the privileges of PRODUCTION, where `service_role`
 * has no default grant on any table. The server reads only through the SECURITY DEFINER functions; it must still
 * open a sent invitation, a divided group's link, the gate and an answer, and it must still be refused every new table.
 */
describe("the invitation page and the divided groups, as in production", () => {
  let hash = "";
  let splitHash = "";
  let personId = "";

  beforeAll(async () => {
    const w = await newWedding();
    setCouple(w.weddingId);
    const g = await makeGroup(w, "Gruppo Produzione", ["Anna", "Luca", "Marta"]);
    personId = g.ids["Anna"]!;
    const done = await w.founderClient.rpc("rsvp_set_split", {
      p_group_id: g.group,
      p_expected_version: 1,
      p_mode: "custom",
      p_splits: [
        { id: null, origin_guest_id: null, guest_ids: [g.ids["Anna"], g.ids["Luca"]] },
      ] as never,
    });
    const splitId = (done.data as { splits: { id: string }[] }).splits[0]!.id;
    const l = await linkFor(w, { splitId });
    await w.founderClient.rpc("rsvp_mark_shared", {
      p_link_id: l.linkId,
      p_now: NOW,
      p_invite: true,
    });
    splitHash = l.hash;
    const alone = await linkFor(w, { guestId: g.ids["Marta"]! });
    hash = alone.hash;
  }, 60_000);

  /** psql prints the command tags too: keep the value only. */
  const value = (out: string): string =>
    out
      .split("\n")
      .filter((l) => !/^(BEGIN|REVOKE|SET|ROLLBACK)$/.test(l))
      .join("\n");

  const page = (h: string) => `select public.rsvp_page(${byteaLiteral(h)}, null, '${NOW}')`;

  it("rsvp_page of a sent invitation of a divided group works and carries the invitation", () => {
    const out = value(
      sql(likeProduction(asService(`${page(splitHash)} -> 'invitation' ->> 'first'`))),
    );
    expect(out).toBe("1");
  });

  it("rsvp_page of a link not sent works too, with `invitation: null`", () => {
    const out = value(sql(likeProduction(asService(`${page(hash)} -> 'invitation'`))));
    expect(out).toBe("null");
  });

  it("the gate and a submit still work for the invitation's people", () => {
    const gate = value(
      sql(
        likeProduction(
          asService(
            `select public.rsvp_gate(${byteaLiteral(splitHash)}, null, '${NOW}') ->> 'blocked'`,
          ),
        ),
      ),
    );
    expect(gate).toBe("false");
    const answers = JSON.stringify([
      { id: personId, status: "yes", diet: [], diet_note: null, seen_at: null },
    ]);
    const out = value(
      sql(
        likeProduction(
          asService(
            `select public.rsvp_submit(${byteaLiteral(splitHash)}, null, '${answers}'::jsonb, '${NOW}') ->> 'ok'`,
          ),
        ),
      ),
    );
    expect(out).toBe("true");
  });

  it.each([
    ["rsvp_splits", "select id from public.rsvp_splits"],
    ["rsvp_split_people", "select guest_id from public.rsvp_split_people"],
    ["rsvp_name_order", "select guest_id from public.rsvp_name_order"],
    ["invite_settings", "select wedding_id from public.invite_settings"],
    ["invite_texts", "select value from public.invite_texts"],
    ["rsvp_links", "select invite_at from public.rsvp_links"],
    ["gift_reservations", "select split_id from public.gift_reservations"],
    ["sent_invites", "select id from public.sent_invites"],
    ["sent_invites", "delete from public.sent_invites"],
    ["sent_invite_people", "select first_name from public.sent_invite_people"],
    ["sent_invite_people", "update public.sent_invite_people set first_name = 'x'"],
    ["sent_save_the_dates", "select id from public.sent_save_the_dates"],
    ["sent_save_the_dates", "delete from public.sent_save_the_dates"],
  ])("the server key cannot read %s directly", (table, statement) => {
    expect(() => sql(likeProduction(asService(statement)))).toThrow(
      new RegExp(`permission denied for table ${table}`),
    );
  });

  it.each([
    "select public.rsvp_set_split(gen_random_uuid(), 1, 'together', null)",
    "select public.rsvp_set_name_order(array[gen_random_uuid()], array[gen_random_uuid()])",
    "select public.invite_settings_save(0, '{}'::jsonb)",
    "select public.invite_text_save('wedding', 'phrase', 0, 'x')",
    "select public.rsvp_open_invite(gen_random_uuid())",
    "select public.rsvp_mark_shared(gen_random_uuid(), null, true)",
  ])("the server key cannot run a couple's function: %s", (statement) => {
    expect(() => sql(likeProduction(asService(statement)))).toThrow(
      /permission denied for function|forbidden/,
    );
  });

  // T23: the archive. These exist since the revokes name service_role, so the refusal is the privilege itself, also on
  // the local stack, where the server key has a default grant on everything new.
  const archive = [
    "select id from public.sent_invites",
    "select first_name from public.sent_invite_people",
    "select public.invite_prepare(gen_random_uuid())",
    "select public.invite_mark_sent(gen_random_uuid(), 'video', '{}'::jsonb, '{link}')",
    "select public.invite_unmark_sent(gen_random_uuid())",
    "select public.invite_sent_list(array[gen_random_uuid()])",
    "select public.invite_sent_latest()",
    "select service, status, subject from public.sent_invites",
    "select public.invite_email_claim(gen_random_uuid(), 'wedding', gen_random_uuid(), 'x', '{}'::jsonb, 'gmail')",
    "select public.invite_email_settle(gen_random_uuid(), 'x', 'sent')",
    "select public.invite_email_usage('gmail')",
    "select message from public.sent_save_the_dates",
    "select public.save_the_date_mark_sent(gen_random_uuid(), '{}'::jsonb)",
    "select public.save_the_date_unmark_sent(gen_random_uuid())",
  ];
  it.each(archive)("nobody but the couple's session reaches the archive: %s", (statement) => {
    for (const role of ["service_role", "anon"]) {
      expect(() => sql(`begin; set local role ${role}; ${statement}; rollback;`), role).toThrow(
        /permission denied for (table|function)/,
      );
    }
  });
});
