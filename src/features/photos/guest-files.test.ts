// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: client }));

import { guestFileCounts } from "./guest-files";

const UPLOADERS = [
  { id: "u1", guest_id: "a" },
  { id: "u2", guest_id: "b" },
  { id: "u3", guest_id: "c" },
];
const FILES: Record<string, number> = { u1: 14, u3: 3 };

function db(failing?: "photo_uploaders" | "photos") {
  const asked: string[] = [];
  return {
    asked,
    from: (table: string) => ({
      select: () => {
        const error = table === failing ? { code: "42P01" } : null;
        if (table === "photo_uploaders") {
          return { not: async () => ({ data: error ? null : UPLOADERS, error }) };
        }
        return {
          eq: (_: string, id: string) => ({
            in: async () => {
              asked.push(id);
              return { count: FILES[id] ?? 0, error };
            },
          }),
        };
      },
    }),
  };
}

beforeEach(() => {
  client.mockReset();
});

describe("files of the people about to be deleted", () => {
  it("counts only those asked, and lists only who has some", async () => {
    const fake = db();
    client.mockResolvedValue(fake);
    expect(await guestFileCounts(["a", "b"])).toEqual({ a: 14 });
    expect(fake.asked).toEqual(["u1", "u2"]);
  });

  it("is empty without people, on a database without photos, or without an answer", async () => {
    expect(await guestFileCounts([])).toEqual({});
    expect(client).not.toHaveBeenCalled();
    client.mockResolvedValue(db("photo_uploaders"));
    expect(await guestFileCounts(["a"])).toEqual({});
    client.mockResolvedValue(db("photos"));
    expect(await guestFileCounts(["a"])).toEqual({});
    client.mockImplementation(async () => {
      throw new Error("offline");
    });
    expect(await guestFileCounts(["a"])).toEqual({});
  });
});
