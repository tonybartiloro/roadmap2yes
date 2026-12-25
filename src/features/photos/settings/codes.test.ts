import { describe, expect, it } from "vitest";
import { STORAGE_WORDS, storageCode } from "@/lib/storage/errors";
import { CODE_SHAPE, codeStep, explain } from "./codes";

describe("codes of the connection check", () => {
  const all = (["drive", "b2"] as const).flatMap((kind) =>
    [1, 2, 3, 4, 5, 6, 7].flatMap((step) =>
      [...STORAGE_WORDS, 401, 403, 404, 429, 500].map((detail) => storageCode(kind, step, detail)),
    ),
  );

  it("every code the library can make is one of ours and says what happened and what to do", () => {
    for (const code of all) {
      expect(code).toMatch(CODE_SHAPE);
      const { what, todo } = explain(code);
      expect(what.length).toBeGreaterThan(10);
      expect(todo.length).toBeGreaterThan(10);
    }
  });

  it("speaks of the right service, and refuses what is not a code", () => {
    expect(explain("B1-401").what).toContain("Backblaze");
    expect(explain("D2-API-SPENTA").todo).toContain("Enable");
    expect(explain("D1-NEGATO").what).toContain("Google");
    expect(codeStep("D5-CORS")).toBe(5);
    expect(codeStep("<script>")).toBeNull();
    expect(codeStep("D9-CORS")).toBeNull();
  });
});
