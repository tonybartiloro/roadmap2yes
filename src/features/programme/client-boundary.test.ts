import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * REV-1: what a server module imports from a "use client" module is a client reference, not the value. Only
 * components (and types) may cross: a string would reach the page as the source of a function. Unit tests render
 * both sides in one environment and cannot see it, so the imports themselves are checked.
 */
const SRC = resolve(__dirname, "../..");
const FOLDERS = ["features/programme", "app/(app)/invitati/programma"];

const sources = FOLDERS.flatMap((folder) =>
  readdirSync(join(SRC, folder))
    .filter((name) => /\.tsx?$/.test(name) && !name.includes(".test."))
    .map((name) => join(SRC, folder, name)),
);

const isClient = (file: string) => /^\s*["']use client["']/.test(readFileSync(file, "utf8"));

function moduleFile(from: string, specifier: string): string | null {
  const base = specifier.startsWith("@/")
    ? join(SRC, specifier.slice(2))
    : specifier.startsWith(".")
      ? resolve(dirname(from), specifier)
      : null;
  if (base === null) return null;
  return [`${base}.ts`, `${base}.tsx`, join(base, "index.ts")].find((f) => existsSync(f)) ?? null;
}

/** Names imported as values ("type" ones disappear at build time). */
function valueImports(file: string): { name: string; from: string }[] {
  const found = readFileSync(file, "utf8").matchAll(
    /^import\s+(type\s+)?\{([^}]*)\}\s+from\s+["']([^"']+)["']/gm,
  );
  return [...found].flatMap(([, typeOnly, names, from]) =>
    typeOnly
      ? []
      : names!
          .split(",")
          .map((n) => n.trim())
          .filter((n) => n !== "" && !n.startsWith("type "))
          .map((n) => ({ name: n.split(/\s+as\s+/)[0]!, from: from! })),
  );
}

describe("the server and client boundary of the programme", () => {
  it("a server module takes only components from a client module", () => {
    const wrong = sources
      .filter((file) => !isClient(file))
      .flatMap((file) =>
        valueImports(file)
          .filter(({ name, from }) => {
            const target = moduleFile(file, from);
            return target !== null && isClient(target) && !/^[A-Z][A-Za-z0-9]*[a-z]/.test(name);
          })
          .map(({ name, from }) => `${file.slice(SRC.length + 1)}: ${name} from ${from}`),
      );
    expect(wrong).toEqual([]);
  });
});
