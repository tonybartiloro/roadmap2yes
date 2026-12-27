import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** ADR-0022: the tenth scope of the secret key calls the server's `push_*` functions and reads no table. */
const root = join(process.cwd(), "src/features/alerts");
const code = readFileSync(join(root, "push-store.ts"), "utf8");

describe("push-store.ts stays inside its scope", () => {
  it("calls only its five functions, with literal names", () => {
    const names = [...code.matchAll(/await call\(\s*"([^"]+)"/g)].map((m) => m[1]);
    expect(names).toEqual([
      "push_key_save",
      "push_note",
      "push_take",
      "push_test_take",
      "push_done",
    ]);
    expect(code.match(/\.rpc\(/g)).toHaveLength(1);
    expect(code).not.toMatch(/\.from\(\s*["'`]|\.auth\./);
  });

  it("no other file of the alerts reaches the secret key", () => {
    const others = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\./.test(file) && file !== "push-store.ts")
      .filter((file) => readFileSync(join(root, file), "utf8").includes("supabase/admin"));
    expect(others).toEqual([]);
  });
});
