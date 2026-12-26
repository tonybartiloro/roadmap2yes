import { describe, expect, it, vi } from "vitest";
import { DEFAULT_TEXTS } from "@/domain/email-texts";
import { previewEmailText, renderPreview, stripHrefs } from "./preview";
import type { PreviewKind } from "./types";

const NOW = new Date("2026-12-21T09:00:00Z");
const KINDS: PreviewKind[] = ["invite", "reminder", "digest", "recovery", "temp_code", "email_changed"];

function ok(kind: PreviewKind, draft?: Parameters<typeof renderPreview>[1], themeId?: string) {
  const r = renderPreview(kind, draft, { now: NOW, ...(themeId ? { themeId } : {}) });
  if (!r.ok) throw new Error("not ok");
  return r;
}

describe("renderPreview", () => {
  it.each(KINDS)("%s: no href, no script, sample names, logo alt", (kind) => {
    const r = ok(kind);
    expect(r.html).not.toMatch(/href\s*=/i);
    expect(r.html).not.toMatch(/<script/i);
    expect(r.html).not.toMatch(/javascript:/i);
    // The default recovery greeting is "Ciao," (no name): only the other five show the sample name.
    if (kind !== "recovery") expect(r.html).toContain("Anna");
    expect(r.html).toContain('alt="roadmap2yes"');
    expect(r.subject.length).toBeGreaterThan(0);
    expect(r.invalid).toEqual([]);
  });

  it("without a draft it shows the defaults; the digest subject is the default", () => {
    expect(ok("digest").subject).toBe(DEFAULT_TEXTS.digest.subject);
    expect(ok("invite").subject).toBe("Luca ti ha invitato su roadmap2yes");
  });

  it("shows what is not saved yet, composed with the sample names", () => {
    const r = ok("invite", { subject: "Per {nome} da {partner}", greeting: "Ehi {nome}", body: "Riga uno\nriga due" });
    expect(r.subject).toBe("Per Anna da Luca");
    expect(r.html).toContain("Ehi Anna");
    expect(r.html).toContain("Riga uno<br>riga due");
  });

  it("an invalid field shows the default of that field only and is reported", () => {
    const r = ok("digest", { subject: "{link}", greeting: "Ehi {nome}", body: "vai su www.x.it" });
    expect(r.subject).toBe(DEFAULT_TEXTS.digest.subject);
    expect(r.html).toContain("Ehi Anna");
    expect(r.html).toContain(DEFAULT_TEXTS.digest.body);
    expect(r.invalid).toEqual([
      { field: "subject", reason: "unknown_placeholder", token: "{link}" },
      { field: "body", reason: "web_address" },
    ]);
  });

  it("couple text is text, never markup or a link", () => {
    const r = ok("recovery", { subject: "<b>x</b>", greeting: '<a href="evil">Ciao</a>', body: 'href="evil" <script>1</script>' });
    expect(r.html).not.toMatch(/<script/i);
    expect(r.html).not.toContain("<b>x");
    expect(r.html).not.toMatch(/<a [^>]*evil/);
    // The text "href=" typed by the couple is text: it stays (only attributes of real tags are removed).
    expect(r.html).toContain("href=&quot;evil&quot;");
  });

  it("the reminder subject is the app's; a typed one is ignored", () => {
    const r = ok("reminder", { subject: "Mio", greeting: "Ciao", body: "Testo" });
    expect(r.subject).not.toBe("Mio");
    expect(r.invalid).toEqual([]);
  });

  it("the theme changes roses, logo and colours", () => {
    expect(ok("invite", undefined, "provenza").html).toContain("logo-provenza.png");
    // A removed name as still saved: the logo of the theme shown (FEAT-2026-029 AC1).
    expect(ok("invite", undefined, "sera").html).toContain("logo-velluto.png");
    expect(ok("invite").html).toContain("logo-giardino.png");
  });

  it("the security notices ignore a draft", () => {
    const r = ok("temp_code", { subject: "x", greeting: "y", body: "z" });
    expect(r.subject).toBe("Hanno impostato un codice temporaneo per te");
    expect(r.html).toContain("Luca");
  });
});

describe("stripHrefs", () => {
  it("removes the attribute of every tag, quoted either way, and keeps the text", () => {
    expect(stripHrefs(`<a class="x" href="https://a.test">Vai</a><a href='b'>B</a>`)).toBe(`<a class="x">Vai</a><a>B</a>`);
  });
});

describe("previewEmailText", () => {
  const dbWith = (sub: string | undefined, theme: { data: unknown; error: unknown } | "throw" = { data: { theme_id: "sera" }, error: null }) => {
    const from = vi.fn(() => ({
      select: () => ({
        limit: () => ({ maybeSingle: () => (theme === "throw" ? Promise.reject(new Error("x")) : Promise.resolve(theme)) }),
      }),
    }));
    const db = { auth: { getClaims: () => Promise.resolve({ data: sub ? { claims: { sub } } : null }) }, from };
    return { db: db as never, from };
  };

  it("refuses without a session and reads nothing", async () => {
    const { db, from } = dbWith(undefined);
    expect(await previewEmailText(db, "invite", undefined, NOW)).toEqual({ ok: false, reason: "session" });
    expect(from).not.toHaveBeenCalled();
  });

  it("with a session: reads only the theme (never email_texts) and renders", async () => {
    const { db, from } = dbWith("u1");
    const r = await previewEmailText(db, "invite", undefined, NOW);
    expect(r).toMatchObject({ ok: true });
    expect(from.mock.calls.map((c) => (c as unknown[])[0])).toEqual(["weddings"]);
    expect(r.ok && r.html).toContain("logo-velluto.png"); // saved "sera", translated
  });

  it("a failed theme read costs only the look: Giardino", async () => {
    const { db } = dbWith("u1", { data: null, error: { code: "x" } });
    const r = await previewEmailText(db, "recovery", undefined, NOW);
    expect(r.ok && r.html).toContain("logo-giardino.png");
  });

  it("an unexpected failure is reason 'error', never a throw", async () => {
    const { db } = dbWith("u1", "throw");
    expect(await previewEmailText(db, "invite", undefined, NOW)).toEqual({ ok: false, reason: "error" });
  });
});
