// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/** REV-2 and REV-4 (FEAT-2026-039): the morning job says the alerts that are waiting, whatever the emails do. */
const spies = vi.hoisted(() => ({ flush: vi.fn(), job: vi.fn() }));
vi.mock("@/features/alerts/run", () => ({ flushAlerts: spies.flush }));
vi.mock("@/features/jobs", () => ({ createAdminJobDb: () => ({}), runDailyJob: spies.job }));
vi.mock("@/features/jobs/cron-auth", () => ({ isAuthorizedCron: () => true }));
vi.mock("@/lib/app-config", () => ({
  readJobSecrets: () => ({ cronSecret: "finto" }),
  readEmailCaps: () => ({ monthly: 1 }),
}));
vi.mock("@/lib/clock", () => ({ getNow: async () => new Date("2026-12-27T08:00:00Z") }));
vi.mock("@/lib/email", () => ({
  EMAIL_JOB_TIMEOUT_MS: 1,
  loadEmailService: async () => ({ state: "off", sender: {}, jobDailyCap: 1 }),
  loadEmailServiceWith: async () => ({ state: "off" }),
}));

import { GET } from "./route";

const call = () => GET(new Request("http://app.test/api/cron/daily"));

beforeEach(() => {
  spies.flush.mockReset().mockResolvedValue(undefined);
  spies.job.mockReset().mockResolvedValue({ ok: true });
});

describe("the morning job and the phone alerts", () => {
  it("sends what is waiting, of every wedding", async () => {
    expect((await call()).status).toBe(200);
    expect(spies.flush).toHaveBeenCalledWith(null, new Date("2026-12-27T08:00:00Z"));
  });

  it("does so also when the email job throws", async () => {
    spies.job.mockRejectedValue(new Error("finto"));
    expect((await call()).status).toBe(500);
    expect(spies.flush).toHaveBeenCalledTimes(1);
  });

  it("never makes the emails wait, and does not answer before the alerts are done", async () => {
    let release = () => {};
    spies.flush.mockReturnValue(new Promise<void>((done) => (release = done)));
    let answered = false;
    const response = call().then((r) => ((answered = true), r));
    await vi.waitFor(() => expect(spies.job).toHaveBeenCalled());
    await new Promise((done) => setTimeout(done, 20));
    expect(answered).toBe(false);
    release();
    expect((await response).status).toBe(200);
  });
});
