// @vitest-environment node
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  enabled: true,
  load: vi.fn(),
  claims: vi.fn(),
}));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("@/lib/email", () => ({
  loadEmailState: async () => ({ state: mocks.enabled ? "on" : "off" }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getClaims: mocks.claims } }),
}));
vi.mock("./data", () => ({ loadEmailTexts: mocks.load }));

import EmailTextsPage from "../../app/(app)/altro/testi-email/page";
import { EmailTextsList } from "./EmailTextsList";
import { EMAIL_ENTRIES, INVITE_ONLY_COPY, NOT_READY_COPY } from "./copy";
import type { EmailTextItem, EmailTextsSnapshot } from "./types";

function item(kind: EmailTextItem["kind"], extra: Partial<EmailTextItem> = {}): EmailTextItem {
  return {
    kind,
    version: null,
    texts: { subject: kind === "reminder" ? null : "S", greeting: "G", body: "B" },
    modified: false,
    updatedBy: null,
    updatedAt: null,
    ...extra,
  };
}

function snapshot(extra: Partial<EmailTextsSnapshot> = {}): EmailTextsSnapshot {
  return {
    ready: true,
    allowed: true,
    items: [item("invite"), item("reminder"), item("digest"), item("recovery")],
    partnerJoined: true,
    partnerName: "Luca",
    ...extra,
  };
}

const html = (snap: EmailTextsSnapshot, emailEnabled = true) =>
  renderToStaticMarkup(<EmailTextsList snapshot={snap} emailEnabled={emailEnabled} />);

describe("EmailTextsList (AC1)", () => {
  it("shows the two groups with their h2 and the six emails, each a single link to its page", () => {
    const out = html(snapshot());
    expect(out).toContain("<h2");
    expect(out.indexOf("Le puoi riscrivere")).toBeLessThan(out.indexOf("Restano come sono"));
    for (const entry of EMAIL_ENTRIES) {
      expect(out).toContain(`href="/altro/testi-email/${entry.slug}"`);
      expect(out).toContain(entry.name);
      expect(out).toContain(entry.when.replace(/"/g, "&quot;").replace(/'/g, "&#x27;"));
    }
    expect(out.match(/<a /g)).toHaveLength(6);
    const fixedStart = out.indexOf("Restano come sono");
    expect(out.slice(fixedStart)).toContain("/altro/testi-email/codice-temporaneo");
    expect(out.slice(0, fixedStart)).not.toContain("/altro/testi-email/codice-temporaneo");
  });

  it("one intro line comes before the groups (DV-1)", () => {
    const out = html(snapshot());
    const intro =
      "Qui cambi le parole delle email che manda l&#x27;app. I testi valgono per tutti e due: in Anteprima vedi come arrivano.";
    expect(out).toContain(intro);
    expect(out.indexOf(intro)).toBeLessThan(out.indexOf("Le puoi riscrivere"));
  });

  it("the four editable emails say 'Predefinito' and the security ones carry no status", () => {
    const out = html(snapshot());
    expect(out.match(/Predefinito/g)).toHaveLength(4);
    expect(out).not.toContain("Modificato");
  });

  it("a saved change reads 'Modificato da te il 3 dic' or 'Modificato da Luca il 3 dic', as text", () => {
    const out = html(
      snapshot({
        items: [
          item("invite", { modified: true, updatedBy: "me", updatedAt: "2026-12-03T10:00:00Z" }),
          item("reminder", {
            modified: true,
            updatedBy: "partner",
            updatedAt: "2026-12-03T10:00:00Z",
          }),
          item("digest"),
          item("recovery"),
        ],
      }),
    );
    expect(out).toContain("Modificato da te il 3 dic");
    expect(out).toContain("Modificato da Luca il 3 dic");
    expect(out.match(/Predefinito/g)).toHaveLength(2);
  });

  it("a partner with no known name is 'dal tuo partner'", () => {
    const out = html(
      snapshot({
        partnerName: null,
        items: [
          item("invite", {
            modified: true,
            updatedBy: "partner",
            updatedAt: "2026-12-03T10:00:00Z",
          }),
        ],
      }),
    );
    expect(out).toContain("Modificato dal tuo partner il 3 dic");
  });

  it("old schema: a status notice and every row 'Predefinito' (1.6)", () => {
    const out = html(snapshot({ ready: false }));
    expect(out).toContain('role="status"');
    expect(out).toContain(NOT_READY_COPY.list.replace(/'/g, "&#x27;"));
    expect(out.match(/Predefinito/g)).toHaveLength(4);
  });

  it("emails off (AC2): the notice with its title; on: no notice", () => {
    expect(html(snapshot(), false)).toContain("Le email sono spente");
    expect(html(snapshot(), false)).toContain('role="status"');
    expect(html(snapshot(), true)).not.toContain("Le email sono spente");
  });
});

describe("Testi delle email page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.enabled = true;
    mocks.claims.mockResolvedValue({ data: { claims: { sub: "user-1" } } });
    mocks.load.mockResolvedValue(snapshot());
  });

  async function page(): Promise<string> {
    const stream = await renderToReadableStream(await EmailTextsPage());
    await stream.allReady;
    return new Response(stream).text();
  }

  it("shows the title and the list", async () => {
    const out = await page();
    expect(out).toContain("<h1");
    expect(out).toContain("Invito al partner");
    expect(out).not.toContain(INVITE_ONLY_COPY.testId);
  });

  it("without permission: the 'su invito' panel, no list and no link to any email (AC15)", async () => {
    mocks.load.mockResolvedValue(snapshot({ allowed: false }));
    const out = await page();
    expect(out).toContain(`data-testid="${INVITE_ONLY_COPY.testId}"`);
    expect(out).toContain(INVITE_ONLY_COPY.title);
    expect(out).not.toContain("/altro/testi-email/");
  });

  it("emails off shows the notice on the page", async () => {
    mocks.enabled = false;
    expect(await page()).toContain("Le email sono spente");
  });

  it("no session: goes to the login", async () => {
    mocks.claims.mockResolvedValue({ data: null });
    await expect(EmailTextsPage()).rejects.toThrow("redirect:/accesso");
    expect(mocks.load).not.toHaveBeenCalled();
  });
});
