import { describe, expect, it } from "vitest";
import { STORAGE_WORDS, storageCode } from "@/lib/storage/errors";
import { CODE_SHAPE, codeStep, explain, kindOfSlug, SERVICE_SLUG } from "./codes";
import { r2CorsText } from "./r2-cors";

describe("codes of the connection check", () => {
  const all = (["drive", "r2", "b2"] as const).flatMap((kind) =>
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

  it("Cloudflare: its own words for what the couple made themselves", () => {
    expect(explain("R1-REGIONE").todo).toContain("European Union");
    expect(explain("R1-INDIRIZZO").todo).toContain(".eu.r2.cloudflarestorage.com");
    expect(explain("R1-403").todo).toContain("Object Read & Write");
    expect(explain("R5-CORS").todo).toContain("CORS Policy");
    expect(explain("R6-CORS").what).toContain("rileggere");
    expect(explain("B6-CORS").what).toContain("Backblaze");
    for (const kind of ["drive", "r2", "b2"] as const) {
      expect(kindOfSlug(SERVICE_SLUG[kind])).toBe(kind);
    }
  });

  it("the CORS text: our address only, sending and reading", () => {
    expect(JSON.parse(r2CorsText("https://r2y.example.test"))).toEqual([
      {
        AllowedOrigins: ["https://r2y.example.test"],
        AllowedMethods: ["GET", "PUT"],
        AllowedHeaders: ["content-type", "range"],
        MaxAgeSeconds: 3600,
      },
    ]);
  });
});
