// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StorageError } from "@/lib/storage/errors";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));

import { noteStorageFailure } from "./service-store";

const service = { id: "s", version: 1, kind: "drive" } as const;

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: true, error: null });
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("when a service refuses", () => {
  it("one file refused while reading or removing does not mark the whole service (SEC-10)", async () => {
    for (const step of [6, 7]) {
      for (const error of [
        new StorageError("drive", "PERMESSO", 403),
        new StorageError("drive", undefined, 403),
      ]) {
        expect(await noteStorageFailure(service, step, error)).toBe(false);
      }
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("a refusal while uploading, or a consent gone, marks it", async () => {
    expect(await noteStorageFailure(service, 5, new StorageError("drive", "PERMESSO", 403))).toBe(
      true,
    );
    expect(await noteStorageFailure(service, 6, new StorageError("drive", "RICOLLEGA"))).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});
