import { beforeEach, describe, expect, it, vi } from "vitest";
import MoneyLayout from "@/app/(app)/budget/(soldi)/layout";

const mocks = vi.hoisted(() => ({ canWrite: vi.fn(), loadBudget: vi.fn() }));
vi.mock("./server", () => ({
  canWriteBudget: mocks.canWrite,
  pageContext: async () => ({ db: {}, userId: "u", today: "2026-11-24" }),
}));
vi.mock("./data", () => ({ loadBudget: mocks.loadBudget }));
vi.mock("./model", () => ({ withSupplierNames: (snapshot: unknown) => snapshot }));
vi.mock("@/features/suppliers/reads", () => ({
  loadSupplierNames: async () => ({ status: "off" }),
}));
vi.mock("./MoneyShell", () => ({ MoneyShell: () => null }));
vi.mock("@/features/other-costs/reads", () => ({
  loadCostsSummary: async () => ({ status: "off" }),
}));

beforeEach(() => vi.clearAllMocks());

describe("the layout of Soldi (REV-4)", () => {
  it.each([true, false])("writer %s: only a writer seeds the default categories", async (may) => {
    mocks.canWrite.mockResolvedValue(may);
    const page = await MoneyLayout({ children: null });
    expect(mocks.loadBudget).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ seedMissing: may }),
    );
    expect(page.props.canWrite).toBe(may);
  });
});
