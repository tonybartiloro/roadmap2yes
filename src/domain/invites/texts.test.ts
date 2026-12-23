import { describe, expect, it } from "vitest";
import {
  DEFAULT_TEXTS,
  TEXT_LIMITS,
  cleanInviteText,
  defaultText,
  renderTemplate,
  resolveText,
  resolveTextForPage,
  type TextValues,
} from "./texts";

const FULL: TextValues = {
  nomi: "Marta, Luca, Sofia, Leo e Nina",
  vi: "vi",
  sposi: "Jolanda e Tito",
  data: "12 giugno 2027",
  ora: "ore 16.30",
  luogo: "Villa dei Cipressi, Fiesole",
};

describe("default texts (BR5)", () => {
  it("match the table of the brief", () => {
    expect(DEFAULT_TEXTS.wedding.phrase).toBe("Con gioia {vi} invitiamo al nostro matrimonio");
    expect(DEFAULT_TEXTS.party.chat).toBe("Ciao {nomi}, si festeggia! Per aprire l'invito e rispondere:");
    for (const event of ["wedding", "party"] as const) {
      for (const field of ["phrase", "subject", "email", "chat"] as const) {
        expect(checkOwn(event, field)).toBe(true);
      }
    }
  });

  it("one name: 'si sposa' in the wedding subject only", () => {
    expect(defaultText("wedding", "subject", 1)).toBe("{sposi} si sposa: l'invito per {nomi}");
    expect(defaultText("wedding", "subject", 2)).toContain("si sposano");
    expect(defaultText("party", "subject", 1)).toBe("Party di {sposi}: l'invito per {nomi}");
  });
});

function checkOwn(event: "wedding" | "party", field: "phrase" | "subject" | "email" | "chat"): boolean {
  const text = DEFAULT_TEXTS[event][field];
  const result = cleanInviteText(field, text);
  return result.ok && result.value === text && [...text].length <= TEXT_LIMITS[field];
}

describe("validation (AC3)", () => {
  it("empty or blank is the default (null)", () => {
    expect(cleanInviteText("phrase", "   \n ")).toEqual({ ok: true, value: null });
  });

  it("limits count code points: 90 pass, 91 do not", () => {
    expect(cleanInviteText("phrase", "a".repeat(90)).ok).toBe(true);
    expect(cleanInviteText("phrase", "a".repeat(91))).toEqual({ ok: false, reason: "too_long" });
    expect(cleanInviteText("phrase", "😀".repeat(90)).ok).toBe(true);
    expect(cleanInviteText("email", "x".repeat(500)).ok).toBe(true);
    expect(cleanInviteText("chat", "x".repeat(501)).ok).toBe(false);
    expect(cleanInviteText("subject", "x".repeat(101)).ok).toBe(false);
  });

  it("names the unknown placeholder", () => {
    expect(cleanInviteText("phrase", "Ciao {nome}")).toEqual({ ok: false, reason: "unknown_placeholder", token: "{nome}" });
    expect(cleanInviteText("phrase", "Ciao {nomi}, {vi}, {sposi}, {data}, {ora}, {luogo}").ok).toBe(true);
  });

  it("one line for phrase and subject, several for email and chat; control characters never", () => {
    expect(cleanInviteText("phrase", "a\nb")).toEqual({ ok: false, reason: "multi_line" });
    expect(cleanInviteText("subject", "a\nb").ok).toBe(false);
    expect(cleanInviteText("email", "a\r\nb")).toEqual({ ok: true, value: "a\nb" });
    expect(cleanInviteText("chat", "a\u0000b")).toEqual({ ok: false, reason: "control_char" });
  });
});

describe("rendering", () => {
  it("fills the placeholders", () => {
    expect(renderTemplate(DEFAULT_TEXTS.wedding.subject, FULL).text).toBe(
      "Jolanda e Tito si sposano: l'invito per Marta, Luca, Sofia, Leo e Nina",
    );
  });

  it("'ti/vi' follows the people and takes a capital at the start of a sentence (BR2, BR5)", () => {
    expect(renderTemplate("Con gioia {vi} invitiamo", { ...FULL, vi: "ti" }).text).toBe("Con gioia ti invitiamo");
    expect(renderTemplate("{vi} aspettiamo", FULL).text).toBe("Vi aspettiamo");
    expect(renderTemplate("{vi} aspettiamo", { ...FULL, vi: "ti" }).text).toBe("Ti aspettiamo");
    expect(renderTemplate("Ciao! {vi} aspettiamo. Poi {vi} salutiamo", FULL).text).toBe("Ciao! Vi aspettiamo. Poi vi salutiamo");
    expect(renderTemplate("Ciao\n{vi} aspettiamo", FULL).text).toBe("Ciao\nVi aspettiamo");
  });

  it("lists the missing values once", () => {
    const r = renderTemplate("{data} {data} {luogo} {ora}", { ...FULL, data: null, ora: null });
    expect(r.missing).toEqual(["{data}", "{ora}"]);
    expect(r.text).toBe("  Villa dei Cipressi, Fiesole ");
  });
});

describe("missing value: send blocked, page falls back (BR5, P4)", () => {
  const noDate = { ...FULL, data: null };

  it("a custom phrase with {data} blocks the send and says which value", () => {
    expect(resolveText("wedding", "phrase", "Ci sposiamo il {data}", noDate)).toEqual({ ok: false, missing: ["{data}"] });
    expect(resolveText("wedding", "phrase", "Ci sposiamo il {data}", FULL)).toEqual({
      ok: true,
      text: "Ci sposiamo il 12 giugno 2027",
      usedDefault: false,
    });
  });

  it("the page shows the default phrase instead", () => {
    expect(resolveTextForPage("wedding", "phrase", "Ci sposiamo il {data}", noDate)).toBe("Con gioia vi invitiamo al nostro matrimonio");
    expect(resolveTextForPage("party", "phrase", "Si balla in {luogo}", { ...FULL, luogo: null })).toBe(
      "Vi aspettiamo per brindare e ballare fino a tardi",
    );
  });

  it("empty or missing custom text is the default and never blocks", () => {
    expect(resolveText("party", "chat", null, noDate)).toMatchObject({ ok: true, usedDefault: true });
    expect(resolveText("party", "chat", "", noDate)).toMatchObject({ ok: true, usedDefault: true });
  });

  it("the default wedding subject with one partner says 'si sposa'", () => {
    const solo = { ...FULL, sposi: "Jolanda" };
    expect(resolveText("wedding", "subject", null, solo, 1)).toMatchObject({
      ok: true,
      text: "Jolanda si sposa: l'invito per Marta, Luca, Sofia, Leo e Nina",
    });
  });
});
