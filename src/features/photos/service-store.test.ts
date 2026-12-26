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

  it("a cap reached while reading does not mark the service, while uploading it does", async () => {
    for (const kind of ["b2", "drive", "r2"] as const) {
      const cap = new StorageError(kind, "LIMITE", 403);
      expect(await noteStorageFailure({ ...service, kind }, 6, cap)).toBe(false);
    }
    expect(rpc).not.toHaveBeenCalled();
    const cap = new StorageError("b2", "LIMITE", 403);
    expect(await noteStorageFailure({ ...service, kind: "b2" }, 5, cap)).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("Cloudflare's cap while uploading marks it, so the next space takes the file", async () => {
    const cap = new StorageError("r2", "LIMITE", 429);
    expect(await noteStorageFailure({ ...service, kind: "r2" }, 5, cap)).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("a refusal while uploading, or a consent gone, marks it", async () => {
    expect(await noteStorageFailure(service, 5, new StorageError("drive", "PERMESSO", 403))).toBe(
      true,
    );
    expect(await noteStorageFailure(service, 6, new StorageError("drive", "RICOLLEGA"))).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});
