import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COST_ITEMS_CASES } from "@/domain/location-costs/cost-items.cases";

/**
 * Drift guard (QA-10, REV-5): the pgTAP of T2 keeps a copy of the shared `cost_items` cases. A case added,
 * renamed or removed on one side only fails here, so both validators always run the same list.
 */
describe("cost_items cases: pgTAP copy", () => {
  const sql = readFileSync(join(process.cwd(), "supabase/tests/location_costs.test.sql"), "utf8");
  const block = sql.slice(sql.indexOf("from (values"), sql.indexOf(") as t (label, j, expected)"));
  const labels = [
    ...[...block.matchAll(/^ {2}\('([^']+)', /gm)].map((m) => m[1]!),
    // cases refused already at ::jsonb (castError) are separate throws_ok assertions
    ...[...sql.matchAll(/'cost_items cast: ([^']+)'/g)].map((m) => m[1]!),
  ];

  it("lists exactly the names of cost-items.cases.ts", () => {
    expect([...labels].sort()).toEqual(COST_ITEMS_CASES.map((c) => c.name).sort());
  });
});
