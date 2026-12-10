import { execFileSync, spawn } from "node:child_process";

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

/**
 * A transaction held OPEN in its own psql session of the local container (there is no direct pg
 * connection in the project), for the race cases: lock or change something, run the competing REST
 * call meanwhile, then `commit()` or `rollback()` and look at the invariants. Each statement is sent
 * to psql's stdin; `run` resolves with the output once the statement finished (a sentinel line marks
 * the end), so a statement that blocks on a lock resolves only after the other side lets go.
 */
export type HeldTransaction = {
  run: (statement: string) => Promise<string>;
  commit: () => Promise<void>;
  rollback: () => Promise<void>;
};

export function heldTransaction(): HeldTransaction {
  const child = spawn(
    "docker",
    ["exec", "-i", DB_CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-At"],
    { stdio: ["pipe", "pipe", "pipe"] },
  );
  let buffer = "";
  let failure = "";
  let waiting: ((out: string) => void) | null = null;
  let marker = "";
  child.stderr.on("data", (c: Buffer) => {
    failure += c.toString("utf8");
  });
  child.stdout.on("data", (c: Buffer) => {
    buffer += c.toString("utf8");
    const at = marker ? buffer.indexOf(marker) : -1;
    if (at >= 0 && waiting) {
      const out = buffer.slice(0, at).trim();
      buffer = buffer.slice(at + marker.length);
      const done = waiting;
      waiting = null;
      done(out);
    }
  });
  let closed = false;
  child.once("close", () => {
    closed = true;
    waiting?.(`ERROR: session closed ${failure.trim()}`);
  });
  // Statements run one after the other (one marker at a time), in the order they were asked.
  let chain: Promise<unknown> = Promise.resolve();
  const runNow = (statement: string): Promise<string> =>
    new Promise((resolve, reject) => {
      if (closed) return reject(new Error(`held transaction closed: ${failure.trim()}`));
      marker = `@@done-${Math.random().toString(36).slice(2)}@@`;
      waiting = resolve;
      child.stdin.write(`${statement};\n\\echo ${marker}\n`);
    });
  const run = (statement: string): Promise<string> => {
    const next = chain.then(() => runNow(statement));
    chain = next.catch(() => undefined);
    return next;
  };
  void run("begin");
  const end = async (verb: "commit" | "rollback"): Promise<void> => {
    await run(verb);
    child.stdin.end();
  };
  return { run, commit: () => end("commit"), rollback: () => end("rollback") };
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
