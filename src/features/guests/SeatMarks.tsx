import type { Footprint, TableShape } from "@/domain/guests";

/** Seat marks sit on a ring this far (in cells) inside the table's box; the mark is `MARK` wide. */
const INSET = 0.75;
const MARK = 0.9;
/** On screen the chairs stand around the table top: nearer the edge of the box, a little bigger. */
export const AROUND = 0.55;
export const AROUND_MARK = 1;
/** Above this many seats the bigger mark would cover its neighbours. */
const BIG_MARK_SEATS = 20;
/** A number inside a mark is readable from this size. */
const NUMBER_PX = 13;
/** More marks than this are not drawn (capacity is at most 50; a table with no capacity grows). */
export const MARKS_MAX = 60;

type Point = { left: number; top: number };

/**
 * Centre of every seat, in percent of the box, clockwise from the top (seat 1 first). `pair`: the
 * couple alone at a table with no capacity sits side by side on one long side.
 */
export function seatPoints(
  shape: TableShape,
  count: number,
  fp: Footprint,
  inset = INSET,
  pair = false,
): Point[] {
  const n = Math.min(count, MARKS_MAX);
  const a = fp.w - 2 * inset;
  const b = fp.h - 2 * inset;
  const toPoint = (x: number, y: number): Point => ({
    left: ((inset + x) / fp.w) * 100,
    top: ((inset + y) / fp.h) * 100,
  });
  if (pair && n === 2) {
    if (shape === "rect_v") return [toPoint(0, b * 0.3), toPoint(0, b * 0.7)];
    if (shape === "rect") return [toPoint(a * 0.3, 0), toPoint(a * 0.7, 0)];
    const y = b / 2 - (b / 2) * Math.sin(Math.PI / 3);
    return [toPoint(a / 4, y), toPoint((a * 3) / 4, y)];
  }
  return Array.from({ length: n }, (_, i) => {
    if (shape === "round") {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      return toPoint(a / 2 + (a / 2) * Math.cos(angle), b / 2 + (b / 2) * Math.sin(angle));
    }
    // Rectangles: walk the perimeter of the inner rectangle in equal steps.
    const perimeter = 2 * (a + b);
    const d = ((i + 0.5) * perimeter) / n;
    if (d <= a) return toPoint(d, 0);
    if (d <= a + b) return toPoint(a, d - a);
    if (d <= 2 * a + b) return toPoint(a - (d - a - b), b);
    return toPoint(0, b - (d - 2 * a - b));
  });
}

/**
 * The chairs of one table: all `aria-hidden` (everything they do is in the panel). A taken seat is
 * `bg-primary` with its number where it is readable (`cellPx`), a free one only an outline
 * (`border-input`), never colour alone. On screen with names a taken seat is a small label (11 px) kept inside the box; in print each seat carries its
 * number and the colours are black on white.
 */
export function SeatMarks({
  shape,
  fp,
  seats,
  taken,
  names,
  print = false,
  pair = false,
  cellPx = 0,
}: {
  shape: TableShape;
  fp: Footprint;
  seats: number;
  /** Seat numbers in use. */
  taken: ReadonlySet<number>;
  /** Short name by seat; only given where the table may show names. */
  names?: ReadonlyMap<number, string>;
  print?: boolean;
  /** Two people at a table with no capacity. */
  pair?: boolean;
  /** Size of a cell on screen. */
  cellPx?: number;
}) {
  const points = seatPoints(shape, seats, fp, print ? INSET : AROUND, pair);
  // the chips with names keep the ring that `nameSeats` measures
  const chips = names ? seatPoints(shape, seats, fp, INSET, pair) : points;
  const size = print || seats > BIG_MARK_SEATS ? MARK : AROUND_MARK;
  const numbered = !print && seats <= BIG_MARK_SEATS && size * cellPx >= NUMBER_PX;
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {points.map((p, i) => {
        const seat = i + 1;
        const used = taken.has(seat);
        const name = names?.get(seat);
        const style = {
          left: `${p.left}%`,
          top: `${p.top}%`,
          width: `${(size / fp.w) * 100}%`,
          height: `${(size / fp.h) * 100}%`,
        };
        if (name && used && !print) {
          return (
            <span
              key={seat}
              data-mark={seat}
              // kept inside the box: a label centred on an edge seat would be cut off (DESV-9)
              style={{ left: `clamp(26%, ${chips[i]!.left}%, 74%)`, top: `${chips[i]!.top}%` }}
              className="bg-primary text-primary-foreground absolute max-w-[48%] -translate-x-1/2 -translate-y-1/2 truncate rounded-full px-1 text-[11px] leading-4"
            >
              {name}
            </span>
          );
        }
        return (
          <span
            key={seat}
            data-mark={seat}
            data-taken={used ? "" : undefined}
            style={style}
            className={
              print
                ? "absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-black bg-white text-[7px] leading-none text-black"
                : used
                  ? "bg-primary border-primary text-primary-foreground absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border text-[9px] leading-none font-semibold"
                  : "border-input bg-surface absolute -translate-x-1/2 -translate-y-1/2 rounded-full border"
            }
          >
            {print || (numbered && used) ? seat : null}
          </span>
        );
      })}
    </span>
  );
}
