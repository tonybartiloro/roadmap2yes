import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FULL_SHARDS, MOBILE_SHARDS, onlyDocuments, passed, planMain, planPullRequest, type CheckRun } from "./ci-plan";

const run = (name: string, conclusion: string | null = "success", at = 10, slug = "github-actions"): CheckRun => ({
  name, conclusion, started_at: `2026-12-22T10:${at}:00Z`, app: { slug },
}); // prettier-ignore
const FULL = Array.from({ length: FULL_SHARDS }, (_, i) => run(`e2e-full (${i + 1}/${FULL_SHARDS})`));
const MOBILE = Array.from({ length: MOBILE_SHARDS }, (_, i) => run(`e2e-mobile (360, ${i + 1}/${MOBILE_SHARDS})`));
const BASE = [run("checks (lint)"), run("db (pgTAP)"), ...MOBILE];
const CODE = ["src/app/page.tsx"];
const flags = ({ checks, heavy, full }: ReturnType<typeof planMain>) => ({ checks, heavy, full });
const ALL = { checks: true, heavy: true, full: true };

describe("on main", () => {
  it("the same files, all green on the pull request: nothing runs twice", () => {
    expect(flags(planMain({ files: CODE, sameFiles: true, runs: [...BASE, ...FULL] }))).toEqual({
      checks: false, heavy: false, full: false,
    }); // prettier-ignore
  });

  it("without the e2e-full label on the pull request, only that part runs", () => {
    expect(flags(planMain({ files: CODE, sameFiles: true, runs: BASE }))).toEqual({
      checks: false, heavy: false, full: true,
    }); // prettier-ignore
  });

  it("different files (main moved on, or a direct push): everything runs, even if all was green", () => {
    expect(flags(planMain({ files: CODE, sameFiles: false, runs: [...BASE, ...FULL] }))).toEqual(ALL);
  });

  it.each([
    ["failed", "failure"],
    ["cancelled", "cancelled"],
    ["still running", null],
  ])("one shard %s: that part runs again", (_label, conclusion) => {
    const runs = [...BASE, FULL[0]!, run(FULL[1]!.name, conclusion)];
    expect(planMain({ files: CODE, sameFiles: true, runs }).full).toBe(true);
  });

  it("a missing shard or a merge before the tests ended does not count as tested", () => {
    expect(planMain({ files: CODE, sameFiles: true, runs: [...BASE, FULL[0]!] }).full).toBe(true);
    const half = [run("checks (lint)"), run("db (pgTAP)"), MOBILE[0]!, ...FULL];
    expect(planMain({ files: CODE, sameFiles: true, runs: half }).heavy).toBe(true);
    expect(flags(planMain({ files: CODE, sameFiles: true, runs: [] }))).toEqual(ALL);
  });

  it("only documents: database and browsers do not run", () => {
    expect(flags(planMain({ files: [".adf/roadmap.md"], sameFiles: false, runs: [] }))).toEqual({
      checks: true, heavy: false, full: false,
    }); // prettier-ignore
  });
});

describe("passed", () => {
  it("the last real answer counts: a retry fixes a failure, a later failure cancels a success", () => {
    expect(passed([run("db (x)", "failure", 10), run("db (x)", "success", 20)], "db (")).toBe(true);
    expect(passed([run("db (x)", "success", 10), run("db (x)", "failure", 20)], "db (")).toBe(false);
  });

  it("a skipped job neither passes nor hides a success", () => {
    expect(passed([run("db (x)", "skipped")], "db (")).toBe(false);
    expect(passed([run("db (x)", "success", 10), run("db (x)", "skipped", 20)], "db (")).toBe(true);
  });

  it("another app's check with the same name does not count", () => {
    expect(passed([run("db (x)", "success", 10, "someone")], "db (")).toBe(false);
  });
});

describe("on a pull request", () => {
  const pull = { action: "synchronize", label: null, labels: [], files: CODE };
  it("runs the base jobs; the full suite only with the label", () => {
    expect(flags(planPullRequest(pull))).toEqual({ checks: true, heavy: true, full: false });
    expect(flags(planPullRequest({ ...pull, labels: ["e2e-full"] }))).toEqual(ALL);
  });

  it("adding the label runs only the full suite; another label runs nothing", () => {
    const labeled = { ...pull, action: "labeled", labels: ["e2e-full", "x"] };
    expect(flags(planPullRequest({ ...labeled, label: "e2e-full" }))).toEqual({ checks: false, heavy: false, full: true });
    expect(flags(planPullRequest({ ...labeled, label: "x" }))).toEqual({ checks: false, heavy: false, full: false });
  });

  it("documents skip database and browsers; the Guide's pages, code and an unknown list do not", () => {
    expect(planPullRequest({ ...pull, files: ["docs/technical/a.md", "README.md"] }).heavy).toBe(false);
    for (const files of [["docs/functional/budget.md"], ["docs/technical/a.md", "src/a.ts"], ["src/readme.md"], []]) {
      expect(onlyDocuments(files), String(files)).toBe(false);
    }
  });
});

describe("the workflow agrees with the plan", () => {
  const workflow = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
  it("same shards, same job names", () => {
    expect(workflow).toContain(`shard: [${Array.from({ length: FULL_SHARDS }, (_, i) => i + 1).join(", ")}]`);
    expect(workflow).toContain(`name: e2e-full (\${{ matrix.shard }}/${FULL_SHARDS})`);
    expect(workflow).toContain(`name: e2e-mobile (Chromium 360 px, \${{ matrix.shard }}/${MOBILE_SHARDS})`);
    for (const name of ["name: checks (", "name: db (", "name: e2e-mobile ("]) expect(workflow).toContain(name);
  });

  it("a plan that failed or gave no answer runs the job (never `== 'true'`)", () => {
    for (const part of ["checks", "heavy", "heavy", "full"]) {
      expect(workflow).toContain(`if: \${{ !cancelled() && needs.plan.outputs.${part} != 'false' }}`);
    }
    expect(workflow).not.toMatch(/outputs\.(checks|heavy|full) == /);
  });

  it("the secret scan depends on nothing", () => {
    const job = workflow.slice(workflow.indexOf("\n  secrets:"), workflow.indexOf("\n  e2e-full:"));
    expect(job).not.toContain("needs:");
  });
});
