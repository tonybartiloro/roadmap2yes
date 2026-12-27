import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDLE } from "@/features/rsvp/public/state";
import type { PageData } from "./ticket";

const refresh = vi.fn();
const clock = { now: new Date("2027-05-01T10:00:00.000Z") };
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh }));
vi.mock("@/lib/clock", () => ({ getNow: async () => clock.now }));

const { answerTest } = await import("./answer-action");
const { sealPageTicket } = await import("./ticket");
const { testPageData } = await import("./page-data");

const SECRET = "test-secret-0123456789abcdef0123456789";
const data: PageData = {
  event: "wedding",
  style: "ceralacca",
  palette: 1,
  people: [
    { firstName: "Marta", category: "adult" },
    { firstName: "Leo", category: "child" },
  ],
  couple: ["Jolanda", "Tito"],
  date: "2027-09-04",
  time: "16:30",
  location: { name: "Villa Aurora", comune: "Fiesole" },
  phrase: null,
  responsesUntil: "2027-06-12",
  themeId: "velluto",
};
const ticket = () => sealPageTicket(data, clock.now, { RSVP_LINK_SECRET: SECRET })!;
const ids = testPageData(data, clock.now).people.map((p) => p.id);

function form(fields: Record<string, string> = {}) {
  const body = new FormData();
  for (const id of ids) body.append("p", id);
  for (const [key, value] of Object.entries(fields)) body.append(key, value);
  return body;
}

beforeEach(() => {
  vi.stubEnv("RSVP_LINK_SECRET", SECRET);
  clock.now = new Date("2027-05-01T10:00:00.000Z");
  refresh.mockReset();
});

describe("pretend answer of a test page (FEAT-2026-030, AC13)", () => {
  it("gives back the choices as the confirmation would show them", async () => {
    const state = await answerTest(ticket(), IDLE, form({ [`status:${ids[0]}`]: "yes", [`diet:${ids[0]}`]: "vegetarian" }));
    expect(state).toMatchObject({ status: "saved", changed: [] });
    expect(state.status === "saved" && state.people.map((p) => p.status)).toEqual(["yes", null]);
  });

  it("asks for a choice like the real form", async () => {
    expect(await answerTest(ticket(), IDLE, form())).toMatchObject({ status: "error", kind: "none" });
  });

  it("checks the ticket again: altered is unavailable, expired also redraws the page", async () => {
    const good = ticket();
    expect(await answerTest(`${good}A`, IDLE, form())).toEqual({ status: "unavailable" });
    expect(refresh).not.toHaveBeenCalled();
    clock.now = new Date("2027-05-05T10:00:00.000Z");
    expect(await answerTest(good, IDLE, form({ [`status:${ids[0]}`]: "yes" }))).toEqual({ status: "unavailable" });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("uses today's deadline when the page hands it, not the ticket's (FEAT-2026-039)", async () => {
    const late = sealPageTicket({ ...data, responsesUntil: "2027-04-30" }, clock.now, { RSVP_LINK_SECRET: SECRET })!;
    const yes = form({ [`status:${ids[0]}`]: "yes" });
    const answer = (value: { on: string; closed: boolean } | null) => answerTest(late, IDLE, yes, { deadline: value });
    expect(await answer({ on: "2027-05-30", closed: false })).toMatchObject({ status: "saved" });
    expect(await answer(null)).toMatchObject({ status: "saved" });
    // the page was open over midnight
    expect(await answer({ on: "2027-04-30", closed: false })).toMatchObject({ status: "closed" });
    expect(await answer({ on: "2027-05-30", closed: true })).toMatchObject({ status: "closed" });
  });

  it("after the last day for answers it refuses like the real page", async () => {
    const late = sealPageTicket({ ...data, responsesUntil: "2027-04-30" }, clock.now, { RSVP_LINK_SECRET: SECRET })!;
    expect(await answerTest(late, IDLE, form())).toMatchObject({ status: "closed", deadlineOn: "2027-04-30" });
  });

  it("reaches no module that can write: no Supabase, no public-rpc, in all its imports", () => {
    const src = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
    const seen = new Set<string>();
    const packages = new Set<string>();
    const file = (base: string) =>
      [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((p) => /\.tsx?$/.test(p) && existsSync(p));
    const visit = (path: string) => {
      if (seen.has(path)) return;
      seen.add(path);
      // type imports are erased: only what runs counts
      const code = readFileSync(path, "utf8").replace(/^(import|export) type [\s\S]*?;$/gm, "");
      for (const [, spec = ""] of code.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|^import\s+)["']([^"']+)["']/gm)) {
        const local = spec.startsWith("@/") ? resolve(src, spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(path), spec) : null;
        if (local === null) packages.add(spec);
        else visit(file(local) ?? local);
      }
    };
    visit(resolve(src, "features/invites/test/answer-action.ts"));
    expect(seen.size).toBeGreaterThan(5);
    expect([...seen].filter((p) => /public-rpc|supabase|public-actions|gift-actions/.test(p))).toEqual([]);
    expect([...packages].filter((p) => /supabase|postgres|^pg$/.test(p))).toEqual([]);
  });
});
