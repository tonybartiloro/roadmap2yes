import { execFileSync } from "node:child_process";

/**
 * Runs SQL in the LOCAL database container of THIS project (`supabase_db_roadmap2yes`) to move
 * timestamps (the plan tests DB time by shifting rows, never by waiting). Local stack only: the
 * container name is fixed on purpose so it can never touch another project's database.
 */
const DB_CONTAINER = "supabase_db_roadmap2yes";

export function sql(statement: string): string {
  return execFileSync(
    "docker",
    [
      "exec",
      DB_CONTAINER,
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-At",
      "-c",
      statement,
    ],
    { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" },
  ).trim();
}

/** Every NEW wedding starts with 2 spouses (answer yes, couple) and 1 wedding-party table (M2). */
export const SPOUSES = 2;

/**
 * Turns a wedding created through the app into one as they looked BEFORE M2: no spouses, only the
 * wedding-party table. Removes the two spouses and their answers with the transaction-local
 * `r2y.spouse_admin` flag that M2 reserves to maintenance (the table owner, local stack only).
 */
export function existingWedding(weddingId: string): void {
  if (!/^[0-9a-f-]{36}$/i.test(weddingId)) throw new Error("not a wedding id");
  sql(
    `begin; select set_config('r2y.spouse_admin','on',true);` +
      ` delete from public.rsvp_responses r using public.guests g where g.id = r.id and g.wedding_id = '${weddingId}' and g.spouse is not null;` +
      ` delete from public.guests where wedding_id = '${weddingId}' and spouse is not null; commit;`,
  );
}

/** `\x…` bytea literal of the PostgREST wire format -> a SQL literal. */
export function byteaLiteral(wire: string): string {
  const hex = wire.replace(/^\\x/, "");
  if (!/^[0-9a-f]+$/i.test(hex)) throw new Error("not a hex key");
  return `decode('${hex}','hex')`;
}
