import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * FEAT-2026-026 T0: golden results of the RSVP rules, taken on `main` BEFORE migration M1 rewrites
 * `private.rsvp_cover` and `rsvp_page`. Links already sent to real guests must keep answering exactly the
 * same, so this replays a fixed seed (tests/fixtures/rsvp-golden/seed.sql: groups together/separate,
 * personal links, people without a group, spouses, party-only and mixed groups, infants, deleted people
 * and groups, revoked / rotated / expired links, links with answers, deadline passed, gifts reserved,
 * people added after sharing) inside one transaction that is rolled back, and compares:
 *  - `pages`: the full answer of `rsvp_page` for every link at fixed instants (open, deadline edge,
 *    closed, expiry edge, expired) plus an unknown and a null token;
 *  - `resolve`: which link answers for each token (`rsvp_resolve`);
 *  - `cover`: the covered people of each wedding (`private.rsvp_cover`), and `cover_per_link`.
 * Nothing volatile is compared and nothing is ignored: ids, dates and tokens are fixed by the seed, `p_now` is
 * always passed, the spouses (random ids) are never covered so they never appear.
 *
 * After M1 (T1) the only allowed difference is the new keys that the plan adds to `rsvp_page`
 * (`invitation: null`): the T1 task updates `expected.json` for those keys only, in the same commit and
 * with the reason in the message. To regenerate on purpose: `GOLDEN_WRITE=1 npx vitest run --project
 * integration tests/acceptance/rsvp.golden.test.ts` (on a database at the version the fixture is for).
 */

const DIR = resolve(__dirname, "../fixtures/rsvp-golden");
const EXPECTED = resolve(DIR, "expected.json");
const DB_CONTAINER = "supabase_db_roadmap2yes"; // local stack of THIS project only, like support/sql.ts

type Golden = {
  pages: Record<string, unknown>;
  resolve: Record<string, string | null>;
  cover: Record<string, unknown[]>;
  cover_per_link: Record<string, string[]>;
};

function replay(): Golden {
  const seed = readFileSync(resolve(DIR, "seed.sql"), "utf8");
  const query = readFileSync(resolve(DIR, "query.sql"), "utf8");
  const out = execFileSync(
    "docker",
    ["exec", "-i", DB_CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-q", "-At", "-v", "ON_ERROR_STOP=1"],
    { input: `begin;\n${seed}\n${query}\nrollback;\n`, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  return JSON.parse(out.trim()) as Golden;
}

// Stable text form (sorted keys) so the committed file and the replay compare byte for byte.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, canonical(v)]),
    );
  }
  return value;
}

const actual = canonical(replay()) as Golden;

if (process.env["GOLDEN_WRITE"] === "1") {
  writeFileSync(EXPECTED, `${JSON.stringify(actual, null, 2)}\n`);
}
const expected = (existsSync(EXPECTED) ? canonical(JSON.parse(readFileSync(EXPECTED, "utf8"))) : null) as Golden | null;

describe("RSVP golden results (taken on main, before M1)", () => {
  it("has a fixture and the replay is deterministic", () => {
    expect(expected, "tests/fixtures/rsvp-golden/expected.json is missing").not.toBeNull();
    expect(canonical(replay())).toEqual(actual);
  });

  it("covers every case the seed lists (same set of cases, none added or lost)", () => {
    for (const section of ["pages", "resolve", "cover", "cover_per_link"] as const) {
      expect(Object.keys(actual[section]), section).toEqual(Object.keys(expected![section]));
    }
  });

  // One test per case: a failure names the link and the instant, and shows the diff of that one answer.
  describe.each(["pages", "resolve", "cover"] as const)("%s", (section) => {
    const keys = expected ? Object.keys(expected[section]) : [];
    it.each(keys)("%s", (key) => {
      expect(actual[section][key]).toEqual(expected![section][key]);
    });
  });

  it.each(expected ? Object.keys(expected.cover_per_link) : [])("people covered by link %s", (label) => {
    expect(actual.cover_per_link[label]).toEqual(expected!.cover_per_link[label]);
  });
});
