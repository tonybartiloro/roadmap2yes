import { describe, expect, it, vi } from "vitest";

/** The policy and the proxy of the guest photos, and that the rest of the app keeps its own (FEAT-2026-035). */
vi.mock("server-only", () => ({}));

const { default: nextConfig } = await import("../../next.config");
const { config } = await import("../../src/proxy");

type Rule = { source: string; headers: { key: string; value: string }[] };
const rules = (await nextConfig.headers!()) as Rule[];
const csp = (rule: Rule) =>
  rule.headers.find((h) => h.key === "Content-Security-Policy")?.value ?? "";
const directive = (value: string, name: string) =>
  value.split("; ").find((d) => d.startsWith(`${name} `));

describe("Content-Security-Policy", () => {
  const [app, ...rest] = rules;
  // the other rule is only the revalidation of the service worker (below): it carries no policy
  const wider = rest.filter((rule) => rule.source !== "/sw.js");
  const services =
    "https://www.googleapis.com https://*.backblazeb2.com https://*.r2.cloudflarestorage.com";

  it("keeps the app's policy for every path: no storage service, no media", () => {
    expect(app?.source).toBe("/:path*");
    expect(csp(app!)).not.toMatch(/googleapis|backblaze|cloudflare|media-src/);
    expect(directive(csp(app!), "connect-src")).toContain("'self'");
  });

  it("is wider only on the guests' page, the connection check and Scarica tutto", () => {
    expect(wider.map((r) => r.source)).toEqual([
      "/foto/:path*",
      "/altro/foto-ospiti/prova",
      "/invitati/foto/scarica",
    ]);
    for (const rule of wider) {
      expect(rule.headers.map((h) => h.key)).toEqual(["Content-Security-Policy"]);
      expect(directive(csp(rule), "connect-src")).toContain(services);
      // Everything else is the app's policy, word for word.
      const media = directive(csp(rule), "media-src");
      const without = csp(rule)
        .replace(` ${services}`, "")
        .replace(media ? `${media}; ` : "", "");
      expect(without).toBe(csp(app!));
    }
  });

  it("plays videos from Backblaze and Cloudflare on the guests' page only (AC10, AC13)", () => {
    const [guests, check, download] = wider;
    expect(directive(csp(guests!), "media-src")).toBe(
      "media-src 'self' blob: https://*.backblazeb2.com https://*.r2.cloudflarestorage.com",
    );
    expect(directive(csp(check!), "media-src")).toBe("media-src 'self' blob:");
    expect(directive(csp(download!), "media-src")).toBeUndefined();
  });
});

describe("proxy matcher", () => {
  const matches = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path);

  it("leaves out the service worker of the wedding day, always checked again; the page itself stays in", () => {
    expect(matches("/sw.js")).toBe(false);
    expect(matches("/giorno")).toBe(true);
    expect(rules.find((r) => r.source === "/sw.js")?.headers).toEqual([
      { key: "Cache-Control", value: "no-cache" },
    ]);
  });

  it("leaves out the byte routes of the guest photos", () => {
    for (const path of [
      "/foto/dati/carico",
      "/foto/dati/pezzo/u~x",
      "/foto/dati/anteprima/u~x/s",
      "/foto/dati/o/o~x",
      "/foto/dati/m/s~x.jpg",
    ]) {
      expect(matches(path), path).toBe(false);
    }
  });

  it("keeps the guest page and everything else as before", () => {
    for (const path of [
      "/foto/abc",
      "/foto",
      "/foto/dati",
      "/",
      "/rsvp/abc",
      "/invitati/foto",
      "/altro/foto-ospiti",
      "/altro/foto/dati/x",
      "/api/cron/daily",
      "/api/x.png",
    ]) {
      expect(matches(path), path).toBe(true);
    }
    for (const path of ["/_next/static/a.js", "/favicon.ico", "/icon.svg"]) {
      expect(matches(path), path).toBe(false);
    }
  });
});
