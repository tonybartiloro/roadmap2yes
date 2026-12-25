import { describe, expect, it, vi } from "vitest";
import type { Db } from "./data";
import { canWriteBudget } from "./server";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({}));

function db(wedding: { id: string } | null, allowed: unknown) {
  const rpc = vi.fn().mockResolvedValue(allowed);
  const query = { maybeSingle: () => Promise.resolve({ data: wedding }) };
  return {
    rpc,
    client: { from: () => ({ select: () => ({ limit: () => query }) }), rpc } as unknown as Db,
  };
}

describe("canWriteBudget (REV-4)", () => {
  it("asks for budget/write on the wedding", async () => {
    const { client, rpc } = db({ id: "w" }, { data: true, error: null });
    expect(await canWriteBudget(client)).toBe(true);
    expect(rpc).toHaveBeenCalledWith("has_permission", {
      p_wedding_id: "w",
      p_area: "budget",
      p_action: "write",
    });
  });

  it("no without the permission, without a wedding or when the question fails", async () => {
    expect(await canWriteBudget(db({ id: "w" }, { data: false, error: null }).client)).toBe(false);
    expect(await canWriteBudget(db(null, { data: true, error: null }).client)).toBe(false);
    const failed = db({ id: "w" }, { data: null, error: { message: "boom" } });
    expect(await canWriteBudget(failed.client)).toBe(false);
  });
});
