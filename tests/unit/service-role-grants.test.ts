import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * FEAT-2026-022. In production `service_role` reads only the tables granted by a migration; locally it reads them
 * all, so a missing grant is invisible to every other test. This one compares the code with the migrations.
 */
const root = path.resolve(import.meta.dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

function sources(dir: string): string[] {
  return readdirSync(path.join(root, dir)).flatMap((name) => {
    const file = path.join(dir, name);
    if (statSync(path.join(root, file)).isDirectory()) return sources(file);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [file] : [];
  });
}

/** Files that receive an already built secret-key client, so they do not import it. */
const RECEIVE_THE_CLIENT = ["src/features/email-texts/read.ts"];
const files = [
  ...new Set([
    ...sources("src").filter((file) => /@\/lib\/supabase\/admin"/.test(read(file))),
    ...sources("src/features/jobs"),
    ...sources("scripts").filter((file) => /SUPABASE_SECRET_KEY/.test(read(file))),
    ...RECEIVE_THE_CLIENT,
  ]),
];
const code = files
  .map(read)
  .join("\n")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^\s*\/\/.*$/gm, "");
const readTables = [
  ...new Set([...code.matchAll(/\.from\(\s*["'`](\w+)["'`]/g)].map((match) => match[1]!)),
].sort();

const migrations = readdirSync(path.join(root, "supabase/migrations"))
  .sort()
  .map((name) => read(`supabase/migrations/${name}`).replace(/--.*$/gm, ""))
  .join("\n");
const grants = [
  ...migrations.matchAll(
    /grant\s+select\s*(\([^)]*\))?\s+on\s+(public\.[^;]*?)\s+to\s+service_role\s*;/gi,
  ),
];
const grantedTables = [
  ...new Set(
    grants.flatMap((match) => [...match[2]!.matchAll(/public\.(\w+)/g)].map((m) => m[1]!)),
  ),
].sort();

describe("tables read with the secret key", () => {
  it("the scan sees the code (control)", () => {
    expect(files).toContain("src/features/accounts/admin-ops.ts");
    expect(files).toContain("src/features/auth/recovery.ts");
    expect(readTables).toContain("heartbeats");
  });

  it("each one has a grant in a migration, and no grant is left without a reader", () => {
    // `email_services` is the one grant with no reader in the code, on purpose: (id, wedding_id) only, so that the
    // acceptance harnesses, which list the tables through what the secret key can see, still see the table. The
    // server reads it through the RPC email_service_read, never with `.from`.
    expect(grantedTables).toEqual([...readTables, "email_services"].sort());
    expect(readTables).not.toContain("email_services");
  });

  it("the grant on `email_services` is the two identifiers and nothing personal or secret", () => {
    const grant = grants.find((match) => /public\.email_services\b/.test(match[2]!));
    expect(grant?.[1]?.match(/\w+/g)).toEqual(["id", "wedding_id"]);
  });

  it("a grant by columns exists only for `invitations` and `suppliers` (and the identifiers of `email_services`)", () => {
    const byColumns = grants.filter((match) => match[1]);
    expect(byColumns.map((match) => match[2])).toEqual([
      "public.invitations",
      "public.email_services",
      "public.suppliers",
    ]);
  });

  it.each(["invitations", "suppliers"])("the columns granted on `%s` are what the code selects and filters", (table) => {
    const grant = grants.find((match) => match[2] === `public.${table}`)!;
    const granted = grant[1]!.match(/\w+/g)!;
    const calls = [...code.matchAll(new RegExp(`\\.from\\("${table}"\\)([\\s\\S]*?);`, "g"))].map((m) => m[1]!);
    expect(calls).toHaveLength(1);
    const used = calls.flatMap((call) => [
      ...call.match(/\.select\("([^"]*)"\)/)![1]!.split(/,\s*/),
      ...[...call.matchAll(/\.(?:eq|is|in|order)\("(\w+)"/g)].map((m) => m[1]!),
    ]);
    expect(granted.sort()).toEqual([...new Set(used)].sort());
  });

  it("no select embeds another table or takes every column", () => {
    const selects = [...code.matchAll(/\.select\(\s*(["'`])([\s\S]*?)\1/g)].map((m) => m[2]!);
    expect(selects.length).toBeGreaterThan(5);
    for (const select of selects) expect(select).not.toMatch(/[(*]/);
  });

  it("no table is named by a variable and none is written directly", () => {
    const calls = [...code.matchAll(/(\w+)?\s*\.from\(\s*([^\s)])/g)];
    const named = calls.filter((m) => !["Buffer", "Array"].includes(m[1] ?? ""));
    expect(named.every((m) => /["'`]/.test(m[2]!))).toBe(true);
    for (const write of [/\.insert\(/, /\.update\(\s*\{/, /\.upsert\(/, /\.delete\(\)/]) {
      expect(code).not.toMatch(write);
    }
  });

  it.each([
    {
      file: "20261223100000_rsvp_splits.sql",
      some: ["public.rsvp_splits", "public.rsvp_set_split"],
      // the two RPCs of the gifts are the ones of before with one more column or argument: same privileges
      replaced: ["public.gift_reservations_list", "public.gift_reservation_restore"],
    },
    {
      file: "20261223200000_invite_settings.sql",
      some: ["public.invite_settings", "public.invite_texts", "public.rsvp_open_invite"],
      // as above: one more argument
      replaced: ["public.rsvp_mark_shared"],
    },
    {
      file: "20261224100000_invites_sent.sql",
      some: ["public.sent_invites", "public.sent_invite_people", "public.invite_mark_sent"],
      replaced: [],
    },
    {
      file: "20261225100000_invite_emails.sql",
      some: ["public.invite_email_claim", "public.invite_email_settle", "private.invite_email_slots"],
      replaced: [],
    },
    {
      file: "20261226100000_save_the_date.sql",
      some: ["public.sent_save_the_dates", "public.save_the_date_mark_sent", "private.save_the_date_card"],
      replaced: [],
    },
    {
      file: "20261231100000_guest_photos.sql",
      some: ["public.photos", "public.photo_services", "private.photo_trash", "public.photo_overview"],
      replaced: [],
    },
  ])("$file gives service_role nothing, and says so (the local stack grants by default)", ({ file, some, replaced }) => {
    const sql = read(`supabase/migrations/${file}`).replace(/--.*$/gm, "");
    const statements = sql.split(";");
    expect(statements.filter((s) => /\bto\s+[^;]*\bservice_role\b/i.test(s))).toEqual([]);
    const revoked = statements
      .filter((s) => /^\s*revoke all on\b[\s\S]*\bservice_role\s*$/i.test(s))
      .join("\n");
    const created = [
      ...sql.matchAll(/create\s+(?:table|function)\s+((?:public|private)\.\w+)/gi),
    ].map((m) => m[1]!);
    expect(created).toEqual(expect.arrayContaining(some));
    expect(created.filter((name) => !replaced.includes(name) && !new RegExp(`${name}\\b`).test(revoked))).toEqual([]);
  });

  it("20261227100000_suppliers.sql gives service_role three columns of suppliers, and nothing else new", () => {
    const sql = read("supabase/migrations/20261227100000_suppliers.sql").replace(/--.*$/gm, "");
    const statements = sql.split(";");
    expect(statements.filter((s) => /\bto\s+[^;]*\bservice_role\b/i.test(s)).map((s) => s.trim())).toEqual([
      "grant select (id, wedding_id, name) on public.suppliers to service_role",
    ]);
    const revoked = statements
      .filter((s) => /^\s*revoke all on\b[\s\S]*\bservice_role\s*$/i.test(s))
      .join("\n");
    const created = [...sql.matchAll(/create\s+(?:table|function)\s+((?:public|private)\.\w+)/gi)].map((m) => m[1]!);
    expect(created).toEqual([
      "public.suppliers",
      "private.suppliers_guard",
      "public.save_supplier",
      "public.delete_supplier",
      "public.restore_supplier",
    ]);
    expect(created.filter((name) => !new RegExp(`${name}\\b`).test(revoked))).toEqual([]);
  });

  it("20261229100000_programme.sql gives service_role the public read of the programme, and no table", () => {
    const sql = read("supabase/migrations/20261229100000_programme.sql").replace(/--.*$/gm, "");
    const statements = sql.split(";");
    expect(statements.filter((s) => /\bto\s+[^;]*\bservice_role\b/i.test(s)).map((s) => s.trim())).toEqual([
      "grant execute on function public.rsvp_programme(bytea, timestamptz) to service_role",
    ]);
    const revoked = statements
      .filter((s) => /^\s*revoke all on\b[\s\S]*\bservice_role\s*$/i.test(s))
      .join("\n");
    const created = [...sql.matchAll(/create\s+(?:table|function)\s+((?:public|private)\.\w+)/gi)].map((m) => m[1]!);
    expect(created).toEqual([
      "public.programme_moments",
      "public.programme_settings",
      "private.programme_moments_guard",
      "public.programme_set_visible",
      "private.rsvp_programme_json",
      "public.rsvp_programme",
    ]);
    expect(created.filter((name) => !new RegExp(`${name}\\b`).test(revoked))).toEqual([]);
  });

  it("20270107100000_test_page.sql gives service_role the two reads of the test page, and no table", () => {
    const sql = read("supabase/migrations/20270107100000_test_page.sql").replace(/--.*$/gm, "");
    const statements = sql.split(";");
    expect(statements.filter((s) => /\bto\s+[^;]*\bservice_role\b/i.test(s)).map((s) => s.trim().replace(/\s+/g, " "))).toEqual([
      "grant execute on function public.test_page(uuid, boolean, timestamptz), public.test_page_image(uuid, text, text, text) to service_role",
    ]);
    const revoked = statements
      .filter((s) => /^\s*revoke all on\b[\s\S]*\bservice_role\s*$/i.test(s))
      .join("\n");
    const created = [...sql.matchAll(/create\s+(?:table|function)\s+((?:public|private)\.\w+)/gi)].map((m) => m[1]!);
    expect(created).toHaveLength(8);
    expect(created.filter((name) => !new RegExp(`${name}\\b`).test(revoked))).toEqual([]);
  });

  it("20261231200000_guest_photos_public.sql gives service_role its functions only, no table", () => {
    const sql = read("supabase/migrations/20261231200000_guest_photos_public.sql").replace(/--.*$/gm, "");
    const statements = sql.split(";");
    const toService = statements.filter((s) => /\bto\s+[^;]*\bservice_role\b/i.test(s));
    expect(toService).toHaveLength(1);
    expect(toService[0]!.trim()).toMatch(/^grant execute on function\b/);
    const revoked = statements
      .filter((s) => /^\s*revoke all on\b[\s\S]*\bservice_role\s*$/i.test(s))
      .join("\n");
    const created = [...sql.matchAll(/create\s+(?:table|function)\s+((?:public|private)\.\w+)/gi)].map((m) => m[1]!);
    expect(created.length).toBeGreaterThan(20);
    expect(created.filter((name) => !new RegExp(`${name}\\b`).test(revoked))).toEqual([]);
  });

  it("no migration gives service_role a direct write, every table at once, or default privileges", () => {
    const toService = migrations
      .split(";")
      .filter((statement) => /\bto\s+[^;]*\bservice_role\b/i.test(statement));
    expect(toService.length).toBeGreaterThan(5);
    for (const statement of toService) {
      expect(statement).not.toMatch(/alter\s+default\s+privileges/i);
      expect(statement).not.toMatch(/\bon\s+all\s+tables\b/i);
      expect(statement).not.toMatch(
        /^\s*grant\s+(all|[^;]*\b(insert|update|delete|truncate)\b)[^;]*\bon\s+(table\s+)?public\./i,
      );
    }
  });
});
