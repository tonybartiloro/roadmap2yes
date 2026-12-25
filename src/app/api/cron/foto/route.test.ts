// @vitest-environment node
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const job = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/clock", () => ({ getNow: async () => new Date("2027-06-13T05:30:00Z") }));
vi.mock("@/features/photos/jobs/daily", () => ({ runPhotoJob: job }));

import { GET } from "./route";

const SECRET = "unit-cron-secret-0123456789";
const call = (authorization?: string) =>
  GET(
    new Request("http://localhost/api/cron/foto", {
      headers: authorization ? { authorization } : {},
    }),
  );

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  job.mockReset();
  job.mockResolvedValue({ ok: true, removed: 2 });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("daily job route of the guest photos", () => {
  it("401 without the right secret, and nothing runs", async () => {
    for (const header of [undefined, "Bearer wrong", SECRET]) {
      expect((await call(header)).status).toBe(401);
    }
    vi.stubEnv("CRON_SECRET", "");
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await call(`Bearer ${SECRET}`)).status).toBe(401);
    expect(job).not.toHaveBeenCalled();
  });

  it("answers with the counters, never cached", async () => {
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ ok: true, removed: 2 });
  });

  it("500 when the job is not ok, with a fixed line in the log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    job.mockResolvedValue({ ok: false });
    expect((await call(`Bearer ${SECRET}`)).status).toBe(500);
    expect(log.mock.calls).toEqual([["foto: job failed"]]);
  });

  it("is a second daily cron, apart from the email one", () => {
    const { crons } = JSON.parse(readFileSync("vercel.json", "utf8")) as {
      crons: { path: string; schedule: string }[];
    };
    expect(crons.map((c) => c.path)).toEqual(["/api/cron/daily", "/api/cron/foto"]);
    // Once a day: Vercel Hobby refuses anything more frequent.
    for (const { schedule } of crons) expect(schedule).toMatch(/^\d+ \d+ \* \* \*$/);
  });
});
