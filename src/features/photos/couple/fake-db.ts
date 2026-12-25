/**
 * Tests only: the few things of the database client that the couple's reads use (filters, order, ranges,
 * counts and `rpc`), over plain arrays. The real policies are tested in `supabase/tests`.
 */
type Row = Record<string, unknown>;
type Failure = { code: string; message: string };

export type FakeData = {
  tables?: Record<string, Row[]>;
  rpc?: Record<string, unknown>;
  /** A table or function that answers with this error. */
  errors?: Record<string, Failure>;
  /** Columns of `photos` this database does not have yet. */
  missing?: string[];
};

export function fakeDb({ tables = {}, rpc = {}, errors = {}, missing = [] }: FakeData) {
  const builder = (name: string) => {
    let columns = "";
    const filtered: string[] = [];
    let rows = [...(tables[name] ?? [])];
    let head = false;
    let window: [number, number] | null = null;
    const orders: [string, boolean][] = [];
    const answer = () => {
      const unknown = missing.find((c) => columns.includes(c) || filtered.includes(c));
      const error =
        errors[name] ??
        (name === "photos" && unknown ? { code: "42703", message: `no column ${unknown}` } : null);
      if (error) return { data: null, count: null, error };
      const sorted = [...rows].sort((a, b) => {
        for (const [column, up] of orders) {
          const [x, y] = [String(a[column]), String(b[column])];
          if (x !== y) return (x < y ? -1 : 1) * (up ? 1 : -1);
        }
        return 0;
      });
      const data = window ? sorted.slice(window[0], window[1] + 1) : sorted;
      return { data: head ? null : data, count: rows.length, error: null };
    };
    const query = {
      select: (chosen: string, options?: { head?: boolean }) => {
        columns = chosen;
        head = options?.head ?? false;
        return query;
      },
      eq: (column: string, value: unknown) => {
        filtered.push(column);
        rows = rows.filter((r) => r[column] === value);
        return query;
      },
      in: (column: string, values: unknown[]) => {
        rows = rows.filter((r) => values.includes(r[column]));
        return query;
      },
      not: (column: string) => {
        rows = rows.filter((r) => r[column] !== null && r[column] !== undefined);
        return query;
      },
      order: (column: string, options?: { ascending?: boolean }) => {
        orders.push([column, options?.ascending ?? true]);
        return query;
      },
      range: (from: number, to: number) => {
        window = [from, to];
        return query;
      },
      limit: (n: number) => {
        window = [0, n - 1];
        return query;
      },
      maybeSingle: () => {
        const { data, error } = answer();
        return Promise.resolve({ data: data?.[0] ?? null, error });
      },
      then: <T>(resolve: (value: ReturnType<typeof answer>) => T) =>
        Promise.resolve(answer()).then(resolve),
    };
    return query;
  };
  return {
    from: builder,
    rpc: (name: string) =>
      Promise.resolve(
        errors[name]
          ? { data: null, error: errors[name] }
          : { data: rpc[name] ?? null, error: null },
      ),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- stands in for the typed client
  } as any;
}

/** One stored file, ready and arrived. */
export const fileRow = (id: string, over: Row = {}): Row => ({
  id,
  uploader_id: "u1",
  service_id: "s1",
  state: "ready",
  trial: false,
  kind: "photo",
  real_bytes: 1000,
  declared_bytes: 900,
  created_at: "2027-06-12T18:00:00Z",
  finished_at: "2027-06-12T18:00:05Z",
  s_ref: "s",
  m_ref: "m",
  duration_ms: null,
  hidden_why: null,
  shown_at: null,
  to_decide: false,
  ...over,
});
