import { describe, expect, it } from "vitest";
import { INVITE_TEXT_CASES } from "../../../tests/fixtures/invite-text-cases";
import { cleanInviteText } from "./texts";

describe("texts of an invitation: shared case table (the database test runs the same table)", () => {
  it("has unique names", () => {
    const names = INVITE_TEXT_CASES.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it.each(INVITE_TEXT_CASES.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    expect(cleanInviteText(c.field, c.input)).toEqual(
      "value" in c.expected ? { ok: true, value: c.expected.value } : { ok: false, ...c.expected },
    );
  });
});
