import { describe, expect, it, vi } from "vitest";
import type { Db } from "@/features/guests/data";

vi.mock("server-only", () => ({}));

const { loadDayData } = await import("./data");

const db = (claims: unknown) =>
  ({
    auth: { getClaims: async () => claims },
    from: () => ({
      select: () => ({
        limit: () => ({ maybeSingle: async () => ({ data: { id: "w" }, error: null }) }),
      }),
    }),
  }) as unknown as Db;

describe("who may not, and what could not be known (REV-4)", () => {
  it("throws when the session could not be checked: the copy on the phone stays", async () => {
    const failed = db({ data: null, error: new Error("AuthRetryableFetchError") });
    await expect(loadDayData(failed, new Date())).rejects.toThrow();
  });

  it("is a refusal when there is no session", async () => {
    expect(await loadDayData(db({ data: null, error: null }), new Date())).toBeNull();
  });
});
