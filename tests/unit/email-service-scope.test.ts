import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * ADR-0010 decision 4: the seventh scope of the secret key is `service-store.ts`, and it only calls its four RPCs.
 * ESLint cannot look inside the file, so the source is checked (as for recovery.ts). Also pinned: who may import
 * the store and the secret box (SEC-7).
 */
const root = new URL("../../", import.meta.url).pathname;
const source = readFileSync(join(root, "src/lib/email/service-store.ts"), "utf8");
const code = source
  .split("\n")
  .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
  .join("\n");

describe("service-store.ts stays inside its scope", () => {
  it.each([".insert(", ".update(", ".upsert(", ".delete(", ".select(", ".generateLink(", ".auth."])(
    "has no %s",
    (call) => {
      expect(code).not.toContain(call);
    },
  );

  it("reads no table (Buffer.from is not a table read)", () => {
    expect(code).not.toMatch(/\.from\(\s*["'`]/);
  });

  it("calls only its four RPCs, with literal names", () => {
    const rpcs = [...code.matchAll(/\.rpc\(\s*(["'`])([^"'`]+)\1/g)].map((m) => m[2]);
    expect(rpcs).toEqual([
      "email_service_read",
      "email_service_save",
      "email_service_test_take",
      "email_service_report",
    ]);
    expect(code.match(/\.rpc\(/g)).toHaveLength(4); // no rpc with a computed name
  });

  it("never logs", () => {
    expect(code).not.toMatch(/console\./);
  });
});

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const files = sources(join(root, "src"));
function importers(pattern: RegExp): string[] {
  return files
    .filter((file) => pattern.test(readFileSync(file, "utf8")))
    .map((file) => relative(root, file))
    .sort();
}

describe("who may reach the stored email secret", () => {
  const STORE =
    /from\s+["'](@\/lib\/email\/service-store|\.\/service-store|\.\.?\/[^"']*service-store)["']/;
  const BOX = /from\s+["'](@\/lib\/email\/secret-box|\.\/secret-box|\.\.?\/[^"']*secret-box)["']/;

  it("only service.ts and the email-service run and actions import service-store", () => {
    expect(importers(STORE)).toEqual([
      "src/features/email-service/actions.ts",
      "src/features/email-service/run.ts",
      "src/lib/email/service.ts",
    ]);
  });

  // ADR-0017: the photo storage keys use the same box (its own label), sealed and opened in one place only.
  const PHOTO_STORE = "src/features/photos/service-store.ts";

  // ADR-0022: the signing key of the phone alerts, with its own label, sealed and opened in one place only.
  const PUSH_KEYS = "src/features/alerts/keys.ts";

  it("only service.ts, the email-service run and actions, the photo store and the alert keys import secret-box", () => {
    expect(importers(BOX).filter((file) => ![PHOTO_STORE, PUSH_KEYS].includes(file))).toEqual([
      "src/features/email-service/actions.ts",
      "src/features/email-service/run.ts",
      "src/lib/email/service.ts",
    ]);
  });

  it("nobody else in lib/email imports the secret-key client", () => {
    const admin = /supabase\/admin/;
    expect(importers(admin).filter((file) => file.startsWith("src/lib/email/"))).toEqual([
      "src/lib/email/service-store.ts",
    ]);
  });
});
