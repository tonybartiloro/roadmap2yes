import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * ADR-0009 decision 3 / SR-4: ESLint cannot look inside the one file allowed to use the secret key,
 * so the source itself is checked: it only reads, and the only RPC is `recovery_take`.
 */
const source = readFileSync(new URL("../../src/features/auth/recovery.ts", import.meta.url), "utf8");
const code = source
  .split("\n")
  .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
  .join("\n");

describe("recovery.ts stays read-only", () => {
  it.each([".insert(", ".update(", ".upsert(", ".delete("])("has no %s", (call) => {
    expect(code).not.toContain(call);
  });

  it("calls only the recovery_take RPC", () => {
    const rpcs = [...code.matchAll(/\.rpc\(\s*(["'`])([^"'`]+)\1/g)].map((m) => m[2]);
    expect(rpcs).toEqual(["recovery_take"]);
    expect(code.match(/\.rpc\(/g)).toHaveLength(1); // no rpc with a computed name
  });

  it("the control works: the file does call generateLink and select", () => {
    expect(code).toContain(".generateLink(");
    expect(code).toContain(".select(");
  });
});
