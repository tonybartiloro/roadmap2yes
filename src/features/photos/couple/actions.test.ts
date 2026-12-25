import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const db = {
  rpc,
  from: () => ({
    select: () => ({
      limit: () => ({ maybeSingle: async () => ({ data: { id: "w1" }, error: null }) }),
    }),
  }),
};
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));
vi.mock("@/lib/clock", () => ({ getNow: async () => new Date("2027-06-12T20:00:00Z") }));
const removeBatch = vi.hoisted(() => vi.fn());
vi.mock("@/features/photos/removal", () => ({ removeBatch }));

import { blockUploader, deletePhotos, removeStep, renameUploader } from "./actions";

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";

beforeEach(() => {
  rpc.mockReset();
  removeBatch.mockReset();
});

describe("the writes of the photos page (AC7, AC9)", () => {
  it("marks the chosen files and says how many", async () => {
    rpc.mockResolvedValue({ data: { count: 2 }, error: null });
    await expect(deletePhotos([ID])).resolves.toEqual({ ok: true, count: 2 });
    expect(rpc).toHaveBeenCalledWith("photos_delete", { p_ids: [ID] });
  });

  it("refuses what is not a list of files without asking the database", async () => {
    await expect(deletePhotos([])).resolves.toMatchObject({ ok: false });
    await expect(deletePhotos(["x"])).resolves.toMatchObject({ ok: false });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("takes files off the services only for who can write the guests", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    await expect(removeStep()).resolves.toEqual({ ok: false });
    expect(removeBatch).not.toHaveBeenCalled();

    rpc.mockResolvedValue({ data: true, error: null });
    removeBatch.mockResolvedValue({ removed: 20, left: 40 });
    await expect(removeStep()).resolves.toEqual({ ok: true, removed: 20, left: 40 });
    expect(removeBatch).toHaveBeenCalledWith({
      limit: 20,
      now: new Date("2027-06-12T20:00:00Z"),
      weddingId: "w1",
    });
  });

  it("says in words why a name or a block was refused", async () => {
    await expect(renameUploader(ID, " ")).resolves.toEqual({
      ok: false,
      message: "Scrivete un nome da 2 a 40 caratteri.",
    });
    rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "forbidden" } });
    await expect(blockUploader(ID, true)).resolves.toEqual({
      ok: false,
      message: "Non avete il permesso di cambiare le foto.",
    });
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(renameUploader(ID, "Zia Marta")).resolves.toEqual({ ok: true });
    expect(rpc).toHaveBeenLastCalledWith("photo_uploader_rename", {
      p_id: ID,
      p_name: "Zia Marta",
    });
  });
});
