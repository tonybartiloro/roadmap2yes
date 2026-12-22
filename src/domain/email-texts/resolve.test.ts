import { describe, expect, it } from "vitest";
import { DEFAULT_TEXTS, EMAIL_KINDS } from "./definitions";
import { fillPlaceholders, fillWithFallback, invalidFields, resolveTexts } from "./resolve";

describe("resolveTexts", () => {
  it.each(EMAIL_KINDS)("%s: no row or all null gives the defaults", (kind) => {
    const expected = { subject: DEFAULT_TEXTS[kind].subject, greeting: DEFAULT_TEXTS[kind].greeting, body: DEFAULT_TEXTS[kind].body };
    expect(resolveTexts(kind, null)).toEqual(expected);
    expect(resolveTexts(kind, undefined)).toEqual(expected);
    expect(resolveTexts(kind, { subject: null, greeting: null, body: null })).toEqual(expected);
    expect(resolveTexts(kind, { subject: "  ", greeting: "", body: "\n" })).toEqual(expected);
  });

  it.each(EMAIL_KINDS)("%s: an invalid stored field falls back alone, the others are kept", (kind) => {
    const out = resolveTexts(kind, { subject: "http://x", greeting: "Ciao a tutti", body: "a".repeat(1001) });
    expect(out.subject).toBe(DEFAULT_TEXTS[kind].subject);
    expect(out.greeting).toBe("Ciao a tutti");
    expect(out.body).toBe(DEFAULT_TEXTS[kind].body);
  });

  it("the reminder subject stays null, even if a row holds one", () => {
    expect(resolveTexts("reminder", { subject: "Hack", greeting: null, body: null }).subject).toBeNull();
  });

  it("a stored value is used normalised, and a stored unknown placeholder falls back", () => {
    expect(resolveTexts("digest", { subject: null, greeting: " Ciao {partner} ", body: null }).greeting).toBe("Ciao {partner}");
    expect(resolveTexts("recovery", { subject: null, greeting: "Ciao {partner}", body: null }).greeting).toBe("Ciao,");
  });

  it("never throws on odd input", () => {
    expect(() => resolveTexts("invite", { subject: 5 as unknown as string, greeting: "\ud800", body: null })).not.toThrow();
    expect(resolveTexts("invite", { subject: 5 as unknown as string, greeting: "\ud800", body: null }).greeting).toBe("Ciao {nome},");
  });
});

describe("invalidFields", () => {
  it("lists field and reason only", () => {
    expect(invalidFields("digest", { subject: "ok", greeting: "{x}", body: "www.a" })).toEqual([
      { field: "greeting", reason: "unknown_placeholder" },
      { field: "body", reason: "web_address" },
    ]);
    expect(invalidFields("digest", null)).toEqual([]);
  });
});

describe("fillPlaceholders", () => {
  it("fills in one pass: a value is never read again (B2)", () => {
    expect(fillPlaceholders("Ciao {nome}, da {partner}", { nome: "{partner}", partner: "Anna" })).toBe(
      "Ciao {partner}, da Anna",
    );
    expect(fillPlaceholders("{nome}", { nome: "$& $1 {nome}" })).toBe("$& $1 {nome}");
  });

  it("an empty or missing value removes the placeholder and the space before it (B1)", () => {
    expect(fillPlaceholders("Ciao {nome},", { nome: "" })).toBe("Ciao,");
    expect(fillPlaceholders("Ciao {nome},", {})).toBe("Ciao,");
    expect(fillPlaceholders("Ciao {nome},", { nome: null })).toBe("Ciao,");
    expect(fillPlaceholders("{partner} ti ha invitato", { partner: "" })).toBe("ti ha invitato");
    expect(fillPlaceholders("{nome} {partner} x", { nome: "", partner: "Anna" })).toBe("Anna x");
    expect(fillPlaceholders("{nome} ciao", { nome: " Lu" })).toBe(" Lu ciao");
  });

  it("does not touch punctuation: the couple's own text stays as written", () => {
    expect(fillPlaceholders("{nome}, ciao", {})).toBe(", ciao");
  });

  it("fills every occurrence and leaves text without placeholders alone", () => {
    expect(fillPlaceholders("{nome} e {nome}", { nome: "Lu" })).toBe("Lu e Lu");
    expect(fillPlaceholders("a { b } c", { nome: "Lu" })).toBe("a { b } c");
  });
});

describe("fillWithFallback", () => {
  it("uses the fallback when nothing is left", () => {
    expect(fillWithFallback("{nome}", "Il tuo accesso", {})).toBe("Il tuo accesso");
    expect(fillWithFallback("{nome}", "Il tuo accesso", { nome: "Lu" })).toBe("Lu");
    expect(fillWithFallback("{nome} {partner}", "Fallback", { nome: "", partner: "" })).toBe("Fallback");
  });
});
