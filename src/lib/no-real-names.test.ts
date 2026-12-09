import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * FEAT-2026-010 BR15, AC28, QA-1: the repository is PUBLIC, so it must stay free of real data. The names
 * scan covers the app, its tests, scripts, database files and docs (`.adf/`, the method's history, is
 * out of scope).
 *
 * Two checks, no name written here:
 *  1. NAMES (optional, skipped when absent): the real names come from OUTSIDE the repo, either
 *     `R2Y_REAL_NAMES` (comma separated) or a file whose path is in `R2Y_REAL_NAMES_FILE` (one per line).
 *     The scan folds accents and case and looks for each name at the START of a word, so compounds
 *     (`NameSurname`, `name2027`, `zz1name`) are caught too. The GitHub owner handle (from
 *     `GITHUB_REPOSITORY_OWNER` or the `origin` remote) is removed first: it is public by nature.
 *  2. STRUCTURE (always): in the migrations and seeds every email literal is `@example.test`, every
 *     phone literal is the fictional `+39 000 ...` pattern, and a seed that inserts into `guests`
 *     uses no value outside those. The one-off script holds no uuid and no email.
 */
const root = process.cwd();

function externalNames(): string[] {
  const names = new Set<string>();
  for (const n of (process.env["R2Y_REAL_NAMES"] ?? "").split(",")) if (n.trim()) names.add(n.trim());
  const file = process.env["R2Y_REAL_NAMES_FILE"];
  if (file && existsSync(file)) {
    for (const n of readFileSync(file, "utf8").split(/\r?\n/)) if (n.trim()) names.add(n.trim());
  }
  return [...names];
}

function walk(path: string, keep: (file: string) => boolean): string[] {
  if (!existsSync(path)) return [];
  if (statSync(path).isFile()) return keep(path) ? [path] : [];
  return readdirSync(path).flatMap((entry) => walk(join(path, entry), keep));
}

const text = (f: string) => /\.(ts|tsx|sql|md|json)$/.test(f);
const migrations = walk(join(root, "supabase/migrations"), text);
const seeds = walk(join(root, "supabase/seeds"), text);
const oneoff = walk(join(root, ".adf/features/FEAT-2026-010/oneoff"), text);
// Everything the app and its tests are made of. `.adf/` stays out: it is the history of the method.
const repoText = (f: string) =>
  /\.(ts|tsx|js|mjs|cjs|sql|md|json|ya?ml|toml|css|html|txt|fixture|example)$/.test(f) && !f.endsWith("package-lock.json");
const skipDirs = new Set(["node_modules", ".next", "test-results", "playwright-report", "coverage"]);
function walkRepo(path: string): string[] {
  if (!existsSync(path)) return [];
  if (statSync(path).isFile()) return repoText(path) ? [path] : [];
  return readdirSync(path)
    .filter((entry) => !skipDirs.has(entry))
    .flatMap((entry) => walkRepo(join(path, entry)));
}
const repoFiles = [
  ...["src", "tests", "e2e", "scripts", "supabase", "docs", ".github"].flatMap((d) => walkRepo(join(root, d))),
  // root files: configs, README, AGENTS.md, .env.example, .gitleaks.toml (not recursive)
  ...readdirSync(root)
    .map((f) => join(root, f))
    .filter((f) => statSync(f).isFile() && repoText(f)),
];

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function ownerHandle(): string | null {
  const env = process.env["GITHUB_REPOSITORY_OWNER"];
  if (env) return env;
  const config = join(root, ".git/config");
  if (!existsSync(config)) return null;
  const url = /\[remote "origin"\][^[]*?url\s*=\s*(\S+)/.exec(readFileSync(config, "utf8"))?.[1];
  return url ? (/[:/]([^/:]+)\/[^/]+?(?:\.git)?$/.exec(url)?.[1] ?? null) : null;
}

const names = externalNames();
const scope: [string, string[]][] = [
  ["migrations", migrations],
  ["seeds", seeds],
  ["one-off script", oneoff],
  ["app, tests and docs", repoFiles],
];

describe("BR15: no real data in the public repository", () => {
  it("has files to scan (the checks are not vacuous)", () => {
    expect(migrations.length).toBeGreaterThan(10);
    expect(seeds.length).toBeGreaterThan(3);
    expect(repoFiles.length).toBeGreaterThan(500);
  });

  it.runIf(names.length > 0).each(scope)("%s: none of the real names (R2Y_REAL_NAMES)", (_l, files) => {
    const hits: string[] = [];
    const owner = ownerHandle();
    const ownerRe = owner ? new RegExp(escape(fold(owner)), "g") : null;
    const patterns = names.map((n) => new RegExp(`(?<!\\p{L})${escape(fold(n))}`, "u"));
    for (const file of files) {
      let body = fold(readFileSync(file, "utf8"));
      if (ownerRe) body = body.replace(ownerRe, " ");
      for (const re of patterns) if (re.test(body)) hits.push(file.slice(root.length + 1));
    }
    expect(hits).toEqual([]);
  });

  it("migrations and seeds: every email literal is @example.test", () => {
    const bad: string[] = [];
    for (const file of [...migrations, ...seeds]) {
      for (const m of readFileSync(file, "utf8").matchAll(/'([^'\s]+@[^'\s]+)'/g)) {
        const mail = m[1]!.toLowerCase();
        // a pattern or a placeholder in a function body is not a literal address
        if (/[%_$*\\()[\]{}|]/.test(mail) || mail.startsWith("@")) continue;
        if (!mail.endsWith("@example.test")) bad.push(`${file.slice(root.length + 1)}: ${mail}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("seeds: every phone literal is the fictional +39 000 pattern", () => {
    const bad: string[] = [];
    for (const file of seeds) {
      for (const m of readFileSync(file, "utf8").matchAll(/'(\+?[0-9][0-9+()./ -]{5,19})'/g)) {
        if (!/^\+39 000 000 \d{4}$/.test(m[1]!) && !/^\d{4}-\d{2}-\d{2}$/.test(m[1]!))
          bad.push(`${file.slice(root.length + 1)}: ${m[1]}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("seeds that insert into guests carry only fixed fake ids", () => {
    for (const file of seeds) {
      const body = readFileSync(file, "utf8");
      if (!/insert into public\.guests\b/.test(body)) continue;
      for (const m of body.matchAll(/'([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})'/g))
        expect(m[1], file).toMatch(/^00000000-0000-(4000-8000|0000-0000)-/);
    }
  });

  const oneoffReady = oneoff.length > 0;
  it.runIf(oneoffReady)("the one-off script holds no uuid and no email address", () => {
    const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
    const email = /[\w.+-]+@[\w-]+\.[\w.]+/;
    for (const file of oneoff) {
      const body = readFileSync(file, "utf8");
      expect(uuid.test(body), `${file}: a uuid`).toBe(false);
      expect(email.test(body), `${file}: an email`).toBe(false);
    }
  });
});
