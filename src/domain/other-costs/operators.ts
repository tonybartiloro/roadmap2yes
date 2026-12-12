import type { OperatorRecord, OperatorSupplier, OperatorStatus, SupplierOperators } from "./types";

/** At most this many operators per wedding (D11). */
export const MAX_OPERATORS = 99;
export const ROLE_MAX_LENGTH = 60;

/** Pure mirror of the DB role check: 1..60 characters once trimmed. */
export type RoleCheck = { readonly ok: true; readonly role: string } | { readonly ok: false; readonly reason: "empty" | "too_long" };

export function validateRole(raw: string): RoleCheck {
  const role = raw.trim();
  if (role.length === 0) return { ok: false, reason: "empty" };
  if (role.length > ROLE_MAX_LENGTH) return { ok: false, reason: "too_long" };
  return { ok: true, role };
}

/** Deleted supplier: hidden (D7); optional: not counted (D8); else counted. */
export function operatorStatus(supplier: Pick<OperatorSupplier, "included" | "deleted">): OperatorStatus {
  if (supplier.deleted) return "hidden";
  return supplier.included ? "counted" : "not_counted";
}

/** Live operators grouped by supplier id, in input order. Operators of unknown suppliers are dropped. */
export function operatorsByCost(
  suppliers: readonly OperatorSupplier[],
  operators: readonly OperatorRecord[],
): ReadonlyMap<string, readonly OperatorRecord[]> {
  const known = new Set(suppliers.map((s) => s.id));
  const map = new Map<string, OperatorRecord[]>();
  for (const op of operators) {
    if (op.deleted || !known.has(op.otherCostId)) continue;
    const list = map.get(op.otherCostId);
    if (list) list.push(op);
    else map.set(op.otherCostId, [op]);
  }
  return map;
}

function countWhere(
  suppliers: readonly OperatorSupplier[],
  operators: readonly OperatorRecord[],
  keep: (status: OperatorStatus) => boolean,
): number {
  const status = new Map(suppliers.map((s) => [s.id, operatorStatus(s)] as const));
  let n = 0;
  for (const op of operators) {
    if (op.deleted) continue;
    const st = status.get(op.otherCostId);
    if (st !== undefined && keep(st)) n += 1;
  }
  return n;
}

/** Mirror of `location_operator_count()`: live operators of live, included suppliers. */
export const countedOperators = (suppliers: readonly OperatorSupplier[], operators: readonly OperatorRecord[]): number =>
  countWhere(suppliers, operators, (s) => s === "counted");

/** Mirror of the DB guard (D11): live operators of live suppliers, optional ones included. */
export const limitCount = (suppliers: readonly OperatorSupplier[], operators: readonly OperatorRecord[]): number =>
  countWhere(suppliers, operators, (s) => s !== "hidden");

/** Can one more operator be added, counting roles still pending in an unsaved sheet? */
export const canAddOperator = (limit: number, pending = 0): boolean => limit + pending < MAX_OPERATORS;

/** Counted operators grouped by supplier, for the Scelte summary (suppliers with none are left out). */
export function countedBySupplier(
  suppliers: readonly OperatorSupplier[],
  operators: readonly OperatorRecord[],
): readonly SupplierOperators[] {
  const byCost = operatorsByCost(suppliers, operators);
  const out: SupplierOperators[] = [];
  for (const s of suppliers) {
    if (operatorStatus(s) !== "counted") continue;
    const list = byCost.get(s.id);
    if (list && list.length > 0) out.push({ supplierId: s.id, name: s.name, roles: list.map((o) => o.role) });
  }
  return out;
}
