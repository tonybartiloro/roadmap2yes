// A tiny vector tile writer, for made-up tiles in the tests.
export type FakeFeature = {
  type: 1 | 2 | 3;
  tags?: Record<string, string | boolean>;
  /** Flat `[x, y, …]` per part, in tile units (extent 4096). */
  parts: number[][];
};

const varint = (n: number): number[] =>
  n < 128 ? [n] : [(n % 128) + 128, ...varint(Math.floor(n / 128))];
const zigzag = (n: number) => (n < 0 ? -2 * n - 1 : 2 * n);
const block = (field: number, body: number[]): number[] => [
  ...varint(field * 8 + 2),
  ...varint(body.length),
  ...body,
];
const text = (value: string) => [...new TextEncoder().encode(value)];

function geometry({ type, parts }: FakeFeature): number[] {
  let x = 0;
  let y = 0;
  const out: number[] = [];
  const step = (px: number, py: number) => {
    out.push(...varint(zigzag(px - x)), ...varint(zigzag(py - y)));
    x = px;
    y = py;
  };
  for (const part of parts) {
    out.push(...varint(1 * 8 + 1));
    step(part[0]!, part[1]!);
    if (part.length > 2) {
      out.push(...varint(((part.length - 2) / 2) * 8 + 2));
      for (let i = 2; i < part.length; i += 2) step(part[i]!, part[i + 1]!);
    }
    if (type === 3) out.push(15);
  }
  return out;
}

export function fakeTile(layers: Record<string, FakeFeature[]>): Uint8Array {
  return new Uint8Array(
    Object.entries(layers).flatMap(([name, features]) => {
      const keys: string[] = [];
      const values: (string | boolean)[] = [];
      const index = <T>(list: T[], value: T) => {
        const at = list.indexOf(value);
        return at >= 0 ? at : list.push(value) - 1;
      };
      const encoded = features.flatMap((feature) => {
        const tags = Object.entries(feature.tags ?? {}).flatMap(([k, v]) => [
          ...varint(index(keys, k)),
          ...varint(index(values, v)),
        ]);
        return block(2, [
          ...block(2, tags),
          ...varint(3 * 8),
          feature.type,
          ...block(4, geometry(feature)),
        ]);
      });
      return block(3, [
        ...block(1, text(name)),
        ...encoded,
        ...keys.flatMap((k) => block(3, text(k))),
        ...values.flatMap((v) =>
          block(4, typeof v === "string" ? block(1, text(v)) : [7 * 8, v ? 1 : 0]),
        ),
        ...varint(5 * 8),
        ...varint(4096),
      ]);
    }),
  );
}
