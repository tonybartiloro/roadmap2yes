// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StorageError } from "@/lib/storage/errors";

const mocks = vi.hoisted(() => ({
  removeBatch: vi.fn(),
  open: vi.fn(),
  report: vi.fn(),
  space: vi.fn(),
  note: vi.fn(),
  tidy: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/features/photos/public-rpc", () => ({ photoTidy: mocks.tidy }));
vi.mock("@/features/photos/removal", () => ({ removeBatch: mocks.removeBatch }));
vi.mock("@/features/photos/service-store", () => ({
  openPhotoStorage: mocks.open,
  reportPhotoService: mocks.report,
  savePhotoSpace: mocks.space,
  noteStorageFailure: mocks.note,
}));

import { PHOTO_ASK_AGAIN_MS, runPhotoJob } from "./daily";

const NOW = new Date("2027-06-13T05:30:00Z");
const ref = (id: string) => ({ id, kind: "drive", version: 3, state: "on", way: "direct" });
const batch = (over: object = {}) => ({ removed: 0, failed: 0, left: 0, services: [], ...over });
const opened = (id: string, space: () => Promise<unknown>) => ({
  storage: { space },
  service: { id, version: 3, kind: "drive" },
});

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.tidy.mockResolvedValue({ reports: 0, phones: 0 });
});

describe("daily job of the guest photos", () => {
  it("with nothing connected calls no service", async () => {
    mocks.removeBatch.mockResolvedValue(batch());
    expect(await runPhotoJob(NOW)).toMatchObject({ ok: true, removed: 0, answered: 0, silent: 0 });
    expect(mocks.open).not.toHaveBeenCalled();
    expect(mocks.removeBatch).toHaveBeenCalledTimes(1);
  });

  it("a service that answers loses its failure and has its space saved; one that does not keeps it", async () => {
    mocks.removeBatch.mockResolvedValue(batch({ services: [ref("good"), ref("bad")] }));
    const refusal = new Error("refused");
    mocks.open.mockImplementation(async (id: string) =>
      opened(id, async () => {
        if (id === "bad") throw refusal;
        return { limit: 100, used: 5 };
      }),
    );
    expect(await runPhotoJob(NOW)).toMatchObject({ ok: true, answered: 1, silent: 1 });
    expect(mocks.report.mock.calls).toEqual([["good", 3, null]]);
    expect(mocks.space.mock.calls).toEqual([["good", { limit: 100, used: 5 }]]);
    expect(mocks.note).toHaveBeenCalledWith(expect.objectContaining({ id: "bad" }), 4, refusal);
  });

  it("a service whose key cannot be opened is counted, not reported as answering", async () => {
    mocks.removeBatch.mockResolvedValue(batch({ services: [ref("x")] }));
    mocks.open.mockResolvedValue(null);
    expect(await runPhotoJob(NOW)).toMatchObject({ ok: true, answered: 0, silent: 1 });
    expect(mocks.report).not.toHaveBeenCalled();
  });

  it("goes on while batches remove something, and stops when one removes nothing", async () => {
    mocks.removeBatch
      .mockResolvedValueOnce(batch({ removed: 20, left: 25 }))
      .mockResolvedValueOnce(batch({ removed: 20, left: 5 }))
      .mockResolvedValueOnce(batch({ failed: 5, left: 5 }));
    expect(await runPhotoJob(NOW)).toMatchObject({ removed: 40, failed: 5, left: 5, cut: false });
    expect(mocks.removeBatch).toHaveBeenCalledTimes(3);
    expect(mocks.removeBatch).toHaveBeenCalledWith({ limit: 20, now: NOW });
  });

  it("goes on while the trash gets smaller too (SEC-4)", async () => {
    mocks.removeBatch
      .mockResolvedValueOnce(batch({ trashRemoved: 20, trashLeft: 30 }))
      .mockResolvedValueOnce(batch({ trashRemoved: 20, trashLeft: 10 }))
      .mockResolvedValueOnce(batch({ trashRemoved: 10, trashLeft: 0 }));
    await runPhotoJob(NOW);
    expect(mocks.removeBatch).toHaveBeenCalledTimes(3);
  });

  it("a service is marked only after two silences some seconds apart (REV-4, SEC-13)", async () => {
    mocks.removeBatch.mockResolvedValue(batch({ services: [ref("gone")] }));
    mocks.note.mockResolvedValue(false);
    const space = vi.fn(async () => {
      throw new StorageError("drive", "RETE");
    });
    mocks.open.mockResolvedValue(opened("gone", space));
    vi.useFakeTimers();
    try {
      const running = runPhotoJob(NOW);
      await vi.advanceTimersByTimeAsync(PHOTO_ASK_AGAIN_MS - 1);
      expect(space).toHaveBeenCalledTimes(1);
      expect(mocks.report).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      await running;
    } finally {
      vi.useRealTimers();
    }
    expect(space).toHaveBeenCalledTimes(2);
    expect(mocks.report.mock.calls).toEqual([["gone", 3, "D4-RETE"]]);
  });

  it("one silence and then an answer marks nothing (SEC-13)", async () => {
    mocks.removeBatch.mockResolvedValue(batch({ services: [ref("slow")] }));
    const space = vi
      .fn()
      .mockRejectedValueOnce(new StorageError("drive", "TEMPO"))
      .mockResolvedValue({ limit: 100, used: 5 });
    mocks.open.mockResolvedValue(opened("slow", space));
    vi.useFakeTimers();
    try {
      const running = runPhotoJob(NOW);
      await vi.advanceTimersByTimeAsync(PHOTO_ASK_AGAIN_MS);
      expect(await running).toMatchObject({ answered: 1, silent: 0 });
    } finally {
      vi.useRealTimers();
    }
    expect(mocks.report.mock.calls).toEqual([["slow", 3, null]]);
  });

  it("a hanging service does not keep the job past its time", async () => {
    mocks.removeBatch.mockResolvedValue(batch({ removed: 1, services: [ref("slow")] }));
    mocks.open.mockResolvedValue(opened("slow", () => new Promise(() => {})));
    expect(await runPhotoJob(NOW, 30)).toMatchObject({ ok: true, cut: true, removed: 1 });
  });

  it("tidies old reports and phones each day; a tidy not done is not ok, the files still go", async () => {
    mocks.removeBatch.mockResolvedValue(batch({ removed: 2 }));
    expect(await runPhotoJob(NOW)).toMatchObject({ ok: true });
    expect(mocks.tidy).toHaveBeenCalledWith(NOW);
    mocks.tidy.mockResolvedValue(null);
    expect(await runPhotoJob(NOW)).toMatchObject({ ok: false, removed: 2 });
  });

  it("is not ok when the database does not answer or something breaks", async () => {
    mocks.removeBatch.mockResolvedValue(null);
    expect(await runPhotoJob(NOW)).toMatchObject({ ok: false });
    mocks.removeBatch.mockRejectedValue(new Error("boom"));
    expect(await runPhotoJob(NOW)).toMatchObject({ ok: false });
  });
});
