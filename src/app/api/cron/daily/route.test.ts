// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  runDailyJob: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/clock", () => ({ getNow: async () => new Date("2027-03-11T10:00:00Z") }));
vi.mock("@/lib/email/service-store", () => ({
  readStoredService: mocks.read,
  reportStoredFailure: vi.fn(),
}));
vi.mock("@/features/jobs", () => ({
  createAdminJobDb: () => ({}),
  runDailyJob: mocks.runDailyJob,
}));

import { GET } from "./route";

const SECRET = "unit-cron-secret-0123456789";
const call = () =>
  GET(new Request("http://localhost/api/cron/daily", { headers: { authorization: `Bearer ${SECRET}` } }));

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.stubEnv("EMAIL_TRANSPORT", "");
  mocks.read.mockReset();
  mocks.runDailyJob.mockReset();
  mocks.runDailyJob.mockResolvedValue({ ok: true });
});
afterEach(() => vi.unstubAllEnvs());

describe("daily job route: reading the email service (ADR-0010, REV-1)", () => {
  it("a first read that fails and a second that works is not `unknown`", async () => {
    mocks.read.mockRejectedValueOnce(new Error("cold database")).mockResolvedValueOnce(null);
    expect((await call()).status).toBe(200);
    expect(mocks.read).toHaveBeenCalledTimes(2);
    expect(mocks.runDailyJob).toHaveBeenCalledWith(
      expect.objectContaining({ emailEnabled: false, emailUnknown: false }),
    );
  });

  it("both reads failing: `unknown`, one error for the run, nothing claimed by the route", async () => {
    mocks.read.mockRejectedValue(new Error("database down"));
    await call();
    expect(mocks.read).toHaveBeenCalledTimes(2);
    expect(mocks.runDailyJob).toHaveBeenCalledWith(
      expect.objectContaining({ emailEnabled: false, emailUnknown: true }),
    );
  });
});
