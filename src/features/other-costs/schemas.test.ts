import { describe, expect, it } from "vitest";
import { schemas } from "./schemas";

const ID = "6f1b1c0e-5b7a-4a52-9a43-3a6b5c1d2e3f";
const cost = {
  name: "Fotografo",
  categoryId: ID,
  kind: "one_off",
  amountCents: 100,
  childAmountCents: null,
  quantity: null,
  included: true,
};

describe("operator schemas (QA-4)", () => {
  it("trims a role", () => {
    const r = schemas.addOperator.safeParse({ costId: ID, role: "  DJ  " });
    expect(r.success && r.data.role).toBe("DJ");
  });

  it("refuses an empty or whitespace-only role", () => {
    expect(schemas.addOperator.safeParse({ costId: ID, role: "" }).success).toBe(false);
    expect(schemas.addOperator.safeParse({ costId: ID, role: "   " }).success).toBe(false);
  });

  it("accepts 60 characters and refuses 61", () => {
    expect(schemas.addOperator.safeParse({ costId: ID, role: "a".repeat(60) }).success).toBe(true);
    expect(schemas.addOperator.safeParse({ costId: ID, role: "a".repeat(61) }).success).toBe(false);
  });

  it("update and removal need a version of at least 1", () => {
    expect(schemas.updateOperator.safeParse({ id: ID, version: 0, role: "DJ" }).success).toBe(
      false,
    );
    expect(schemas.removeOperator.safeParse({ id: ID, version: 1 }).success).toBe(true);
    expect(schemas.restoreOperator.safeParse({ id: ID, version: 1 }).success).toBe(true);
  });
});

describe("create with roles", () => {
  it("roles are optional and keep today's shape", () => {
    const r = schemas.create.safeParse(cost);
    expect(r.success && r.data.roles).toBeUndefined();
  });

  it("trims every role and refuses a bad one", () => {
    const ok = schemas.create.safeParse({ ...cost, roles: [" DJ ", "Fotografo"] });
    expect(ok.success && ok.data.roles).toEqual(["DJ", "Fotografo"]);
    expect(schemas.create.safeParse({ ...cost, roles: ["DJ", " "] }).success).toBe(false);
  });

  it("accepts 99 roles and refuses 100", () => {
    const roles = (n: number) => Array.from({ length: n }, (_, i) => `R${i}`);
    expect(schemas.create.safeParse({ ...cost, roles: roles(99) }).success).toBe(true);
    expect(schemas.create.safeParse({ ...cost, roles: roles(100) }).success).toBe(false);
  });
});
