import { heldTransaction, sql } from "../../tests/acceptance/support/sql";

/**
 * A member who can only read does not exist in the product yet: `planner` gets the read rows for as long as `run` lasts.
 * The rows are shared by the whole database, so whoever finishes first would take them from another test in another
 * worker: one test at a time, on a lock of the database (released by itself if the test dies).
 */
export async function withPlannerReads<T>(
  run: () => Promise<T>,
  /** Also the chosen date and place: without them every email looks to be sent again. */
  options: { decisions?: boolean } = {},
): Promise<T> {
  const turn = heldTransaction();
  await turn.run("select pg_advisory_xact_lock(hashtextextended('e2e planner reads', 0))");
  sql(
    "insert into private.role_permissions (role, area, action) values ('planner','guests','read'), ('planner','partners','read'), ('planner','wedding','read') on conflict do nothing",
  );
  if (options.decisions) {
    sql("insert into private.role_permissions (role, area, action) values ('planner','decisions','read')");
  }
  try {
    return await run();
  } finally {
    sql("delete from private.role_permissions where role = 'planner'");
    await turn.commit();
  }
}
