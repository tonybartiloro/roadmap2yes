import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sql } from "../acceptance/support/sql";

/**
 * FEAT-2026-022: the grants under the privileges of the PRODUCTION project (nothing for `service_role` by default).
 * Everything happens in a transaction that is rolled back, so the local stack keeps its own privileges.
 */
const migration = readFileSync(
  new URL("../../supabase/migrations/20261222100000_service_role_reads.sql", import.meta.url),
  "utf8",
);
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
