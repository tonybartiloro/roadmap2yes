import { describe, expect, it } from "vitest";
import { renderPreview } from "./preview";
import {
  entryOfSlug,
  invalidSummary,
  modifiedLabel,
  overLimit,
  partnerLabel,
  reasonMessage,
  inviteUsedNotice,
  EMAIL_ENTRIES,
  FIXED_BLOCKS,
} from "./copy";
import { EMAIL_TEXT_FIELD_LABELS } from "./field-labels";

describe("copy", () => {
  it("one message per reason, as in the design", () => {
    const ctx = { kind: "digest", field: "subject" } as const;
    expect(reasonMessage("too_long", { ...ctx, used: 103 })).toBe(
      "3 caratteri di troppo: il massimo è 100.",
    );
    expect(reasonMessage("too_long", { ...ctx, used: 101 })).toBe(
      "1 carattere di troppo: il massimo è 100.",
    );
    expect(reasonMessage("multi_line", ctx)).toBe("Qui va una riga sola: togli gli a capo.");
    expect(reasonMessage("control_char", ctx)).toContain("copia e incolla");
    expect(reasonMessage("web_address", ctx)).toContain("«://» né «www.»");
    expect(reasonMessage("not_editable", ctx)).toBe("Questo campo non si può cambiare.");
  });

  it("unknown placeholder names the token and the allowed ones; one allowed reads 'solo'; long tokens are cut", () => {
    expect(
      reasonMessage("unknown_placeholder", { kind: "digest", field: "body", token: "{link}" }),
    ).toBe("«{link}» non si può usare in questa email. Puoi usare: {nome}, {partner}.");
    expect(
      reasonMessage("unknown_placeholder", { kind: "reminder", field: "body", token: "{partner}" }),
    ).toContain("Puoi usare solo {nome}.");
    const long = `{${"x".repeat(60)}}`;
    expect(
      reasonMessage("unknown_placeholder", { kind: "invite", field: "body", token: long }),
    ).toContain(`«${long.slice(0, 30)}…»`);
  });

  it("summary, counters, status and partner fallback", () => {
    expect(invalidSummary(1)).toBe("Controlla 1 campo: non ho salvato niente.");
    expect(invalidSummary(3)).toBe("Controlla 3 campi: non ho salvato niente.");
    expect(overLimit(81, "greeting")).toBe("1 carattere di troppo");
    expect(modifiedLabel("me", "Luca", "3 dic")).toBe("Modificato da te il 3 dic");
    expect(modifiedLabel("partner", "Luca", "3 dic")).toBe("Modificato da Luca il 3 dic");
    expect(modifiedLabel("partner", null, "3 dic")).toBe("Modificato dal tuo partner il 3 dic");
    expect(partnerLabel("  ", true)).toBe("Il tuo partner");
    expect(inviteUsedNotice("Luca")).toBe(
      "Luca è già entrato: questa email non partirà più. Puoi cambiare il testo lo stesso.",
    );
  });

  it("six emails with two groups; every slug resolves; every editable email has its fixed block", () => {
    expect(EMAIL_ENTRIES.filter((e) => e.group === "editable")).toHaveLength(4);
    expect(EMAIL_ENTRIES.filter((e) => e.group === "fixed")).toHaveLength(2);
    expect(entryOfSlug("recupero-codice")?.kind).toBe("recovery");
    expect(entryOfSlug("nope")).toBeNull();
    for (const kind of ["invite", "reminder", "digest", "recovery"] as const)
      expect(FIXED_BLOCKS[kind].lines.length).toBeGreaterThan(1);
    expect(EMAIL_TEXT_FIELD_LABELS).toEqual({
      subject: "Oggetto",
      greeting: "Saluto",
      body: "Testo",
    });
  });

  it("every quoted phrase of a fixed block is in the real email (no drift from the renderers)", () => {
    const decode = (html: string) =>
      html
        .replace(/<[^>]*>/g, " ")
        .replace(/&#0?39;|&apos;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&gt;/g, ">")
        .replace(/&lt;/g, "<")
        .replace(/&amp;/g, "&")
        .replace(/\s+/g, " ");
    for (const kind of ["invite", "reminder", "digest", "recovery"] as const) {
      const result = renderPreview(kind, undefined, { now: new Date("2026-12-21T10:00:00Z") });
      if (!result.ok) throw new Error(kind);
      const text = decode(result.html);
      for (const line of FIXED_BLOCKS[kind].lines) {
        for (const quoted of line.matchAll(/«([^»]+)»/g)) {
          for (const part of quoted[1]!.split("…")) {
            const piece = part.trim().replace(/\s+/g, " ");
            if (piece) expect(text, `${kind}: ${piece}`).toContain(piece);
          }
        }
      }
    }
  });

  it("the invite block lists the parts in the order of the email: sentences, button, footer", () => {
    const lines = FIXED_BLOCKS.invite.lines;
    expect(lines.findIndex((l) => l.startsWith("Pulsante"))).toBeGreaterThan(1);
    expect(lines[lines.length - 1]).toContain("Piè di pagina");
  });
});
