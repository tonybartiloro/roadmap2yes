import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * AC12 / ADR-0009 / QA-16: the recovery email is composed by the app, so Supabase Auth has no recovery
 * template and no custom SMTP. Replaces the deleted `recovery-template.test.ts`.
 */
const root = new URL("../../", import.meta.url);
const config = readFileSync(new URL("supabase/config.toml", root), "utf8");
const active = config
  .split("\n")
  .filter((line) => !line.trim().startsWith("#"))
  .join("\n");

describe("Supabase has no recovery template (AC12)", () => {
  it("supabase/templates/recovery.html does not exist", () => {
    expect(existsSync(new URL("supabase/templates/recovery.html", root))).toBe(false);
  });

  it("config.toml has no [auth.email.template.recovery] and points to no template file", () => {
    expect(active).not.toMatch(/\[auth\.email\.template\.recovery\]/);
    expect(active).not.toMatch(/recovery\.html/);
  });

  it("the local Auth keeps the custom SMTP off (ADR-0009 decision 6)", () => {
    expect(active).not.toMatch(/\[auth\.email\.smtp\]/);
  });

  it("the link lifetime the email promises (one hour) matches otp_expiry", () => {
    expect(active).toMatch(/^otp_expiry\s*=\s*3600\s*$/m);
  });
});
