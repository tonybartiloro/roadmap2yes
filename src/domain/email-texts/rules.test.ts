import { describe, expect, it } from "vitest";
import { EMAIL_TEXT_CASES } from "../../../tests/fixtures/email-text-cases";
import { cleanText, normalizeText } from "./rules";

describe("text rules: shared case table (the database test runs the same table)", () => {
  it("has unique names and a spread of kinds", () => {
    const names = EMAIL_TEXT_CASES.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    expect(EMAIL_TEXT_CASES.length).toBeGreaterThan(100);
  });

  it.each(EMAIL_TEXT_CASES.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const result = cleanText(c.kind, c.field, c.input);
    if ("value" in c.expected) {
      expect(result).toEqual({ ok: true, value: c.expected.value });
    } else {
      expect(result).toEqual({ ok: false, ...c.expected });
    }
  });
});

describe("normalizeText", () => {
  it("is idempotent on its own output", () => {
    for (const c of EMAIL_TEXT_CASES) {
      const once = normalizeText(c.input);
      if (once !== null) expect(normalizeText(once)).toBe(once);
    }
  });
});
