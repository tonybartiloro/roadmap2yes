/** Clipping, joining, simplification and path text. Points are flat lists `[x, y, x, y…]`. */
export type Rect = { left: number; top: number; right: number; bottom: number };

export function intersect(a: Rect, b: Rect): Rect {
  return {
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  };
}

export const grow = (rect: Rect, by: number): Rect => ({
  left: rect.left - by,
  top: rect.top - by,
  right: rect.right + by,
  bottom: rect.bottom + by,
});

/** Liang-Barsky on one segment: the part inside, as fractions of it, or null. */
function insideSpan(
  x: number,
  y: number,
  dx: number,
  dy: number,
  rect: Rect,
): [number, number] | null {
  let from = 0;
  let to = 1;
  const edges: [number, number][] = [
    [-dx, x - rect.left],
    [dx, rect.right - x],
    [-dy, y - rect.top],
    [dy, rect.bottom - y],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
    } else if (p < 0) from = Math.max(from, q / p);
    else to = Math.min(to, q / p);
  }
  return from <= to ? [from, to] : null;
}

export function clipLine(points: number[], rect: Rect): number[][] {
  const parts: number[][] = [];
  let open: number[] | null = null;
  for (let i = 0; i + 3 < points.length; i += 2) {
    const x = points[i]!;
    const y = points[i + 1]!;
    const dx = points[i + 2]! - x;
    const dy = points[i + 3]! - y;
    const span = insideSpan(x, y, dx, dy, rect);
    if (!span) {
      open = null;
      continue;
    }
    const [from, to] = span;
    if (!open || from > 0) parts.push((open = [x + dx * from, y + dy * from]));
    open.push(x + dx * to, y + dy * to);
    if (to < 1) open = null;
  }
  return parts;
}

/** Sutherland-Hodgman; keeps the direction of the ring, so holes stay holes. */
export function clipRing(points: number[], rect: Rect): number[] {
  let ring = points;
  const edges: [number, number, number][] = [
    [0, rect.left, 1],
    [0, rect.right, -1],
    [1, rect.top, 1],
    [1, rect.bottom, -1],
  ];
  for (const [axis, limit, side] of edges) {
    const out: number[] = [];
    for (let i = 0; i + 1 < ring.length; i += 2) {
      const j = (i + ring.length - 2) % ring.length;
      const now = (ring[i + axis]! - limit) * side;
      const before = (ring[j + axis]! - limit) * side;
      if (now >= 0 !== before >= 0) {
        const t = before / (before - now);
        out.push(
          ring[j]! + (ring[i]! - ring[j]!) * t,
          ring[j + 1]! + (ring[i + 1]! - ring[j + 1]!) * t,
        );
      }
      if (now >= 0) out.push(ring[i]!, ring[i + 1]!);
    }
    ring = out;
    if (ring.length === 0) break;
  }
  return ring;
}

/** Twice the signed area: positive for an outer ring of a vector tile (y points down). */
export function doubleArea(ring: number[]): number {
  let sum = 0;
  for (let i = 0; i + 1 < ring.length; i += 2) {
    const j = (i + 2) % ring.length;
    sum += ring[i]! * ring[j + 1]! - ring[j]! * ring[i + 1]!;
  }
  return sum;
}

export function lineLength(points: number[]): number {
  let sum = 0;
  for (let i = 0; i + 3 < points.length; i += 2) {
    sum += Math.hypot(points[i + 2]! - points[i]!, points[i + 3]! - points[i + 1]!);
  }
  return sum;
}

/** Joins pieces that share an end (ways are cut at every crossing and at tile edges). */
export function joinLines(lines: number[][]): number[][] {
  const key = (line: number[], at: number) =>
    `${Math.round(line[at]!)},${Math.round(line[at + 1]!)}`;
  const ends = new Map<string, number[]>();
  const used = new Array<boolean>(lines.length).fill(false);
  const startKey = lines.map((line) => key(line, 0));
  const endKey = lines.map((line) => key(line, line.length - 2));
  lines.forEach((_, i) => {
    for (const k of [startKey[i]!, endKey[i]!]) {
      const list = ends.get(k);
      if (list) list.push(i);
      else ends.set(k, [i]);
    }
  });
  const reversed = (line: number[]) => {
    const out: number[] = [];
    for (let i = line.length - 2; i >= 0; i -= 2) out.push(line[i]!, line[i + 1]!);
    return out;
  };
  /** Takes pieces one after the other from `from`, appending them to `chain`. */
  const extend = (chain: number[], from: string) => {
    let at = from;
    for (;;) {
      const list = ends.get(at);
      let next: number | undefined;
      // each entry is looked at once: linear even with thousands of pieces on one point
      while (list && next === undefined && list.length > 0) {
        const i = list.pop()!;
        if (!used[i]) next = i;
      }
      if (next === undefined) return;
      used[next] = true;
      const forward = startKey[next] === at;
      const piece = forward ? lines[next]! : reversed(lines[next]!);
      for (let i = 2; i < piece.length; i++) chain.push(piece[i]!);
      at = forward ? endKey[next]! : startKey[next]!;
    }
  };
  const out: number[][] = [];
  lines.forEach((line, i) => {
    if (used[i]) return;
    used[i] = true;
    const forward = line.slice();
    extend(forward, endKey[i]!);
    const back = reversed(forward);
    extend(back, startKey[i]!);
    out.push(back);
  });
  return out;
}

/** Longest run simplified in one go: keeps a hostile zigzag from taking for ever. */
const WINDOW = 1000;

/** Douglas-Peucker. */
export function simplify(points: number[], tolerance: number): number[] {
  const count = points.length / 2;
  if (count <= 2) return points;
  const keep = new Uint8Array(count);
  const stack: [number, number][] = [];
  for (let start = 0; start < count - 1; start += WINDOW) {
    const end = Math.min(count - 1, start + WINDOW);
    keep[start] = keep[end] = 1;
    stack.push([start, end]);
  }
  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    const ax = points[first * 2]!;
    const ay = points[first * 2 + 1]!;
    const dx = points[last * 2]! - ax;
    const dy = points[last * 2 + 1]! - ay;
    const length = dx * dx + dy * dy;
    let worst = tolerance * tolerance;
    let at = -1;
    for (let i = first + 1; i < last; i++) {
      const px = points[i * 2]! - ax;
      const py = points[i * 2 + 1]! - ay;
      const t = length === 0 ? 0 : Math.max(0, Math.min(1, (px * dx + py * dy) / length));
      const distance = (px - t * dx) ** 2 + (py - t * dy) ** 2;
      if (distance > worst) {
        worst = distance;
        at = i;
      }
    }
    if (at >= 0) {
      keep[at] = 1;
      stack.push([first, at], [at, last]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < count; i++) if (keep[i]) out.push(points[i * 2]!, points[i * 2 + 1]!);
  return out;
}

/** No real outline needs more: the rest of a broken or hostile one is not drawn. */
const MAX_PATH_POINTS = 5000;

/** `M x y l dx dy…` in whole units; empty when nothing is left to draw. */
export function pathData(points: number[], closed: boolean): string {
  // built in pieces: adding to one string and reading its end is quadratic
  const d: string[] = [];
  let x = 0;
  let y = 0;
  let steps = 0;
  const number = (n: number, first = false) => (first || n < 0 ? `${n}` : ` ${n}`);
  const end = Math.min(points.length, MAX_PATH_POINTS * 2);
  for (let i = 0; i + 1 < end; i += 2) {
    const nx = Math.round(points[i]!);
    const ny = Math.round(points[i + 1]!);
    if (d.length === 0) {
      d.push("M", number(nx, true), number(ny));
    } else if (nx !== x || ny !== y) {
      const starts = steps++ === 0;
      if (starts) d.push("l");
      d.push(number(nx - x, starts), number(ny - y));
    }
    x = nx;
    y = ny;
  }
  if (steps < (closed ? 2 : 1)) return "";
  return closed ? `${d.join("")}z` : d.join("");
}
