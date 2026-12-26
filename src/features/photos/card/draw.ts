/**
 * The picture of one card: background, ornaments in the corners, seal, words and the frame of the QR, all from the
 * style of the invitation. The QR is never drawn here (see `qrShapes`). Pure canvas.
 */
import { luminance } from "@/domain/invites";
import { cardTones, mix, type Tones } from "@/features/invites/public/tones";
import { fontCss, type Ctx, type FontFamilies, type Pen } from "@/features/invites/scene/text";
import { BASELINE, type Block, type CardLayout, type CardStyle, type Measure } from "./layout";

/** Widths as `cardLayout` wants them, from a canvas with the invitation's faces. */
export function canvasMeasure(g: Ctx, fonts: FontFamilies): Measure {
  return (font, text) => {
    if ("letterSpacing" in g) g.letterSpacing = "0px";
    g.font = fontCss(fonts, font, 100);
    return g.measureText(text).width / 100;
  };
}

const TAU = Math.PI * 2;

function dot(g: Ctx, x: number, y: number, r: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}

function ring(g: Ctx, x: number, y: number, r: number, color: string, width: number) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.stroke();
}

/** A petal or a leaf from `(x, y)`, pointing at `turn` radians. */
function petal(
  g: Ctx,
  x: number,
  y: number,
  turn: number,
  long: number,
  wide: number,
  color: string,
) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(long * 0.25, -wide, long * 0.85, -wide * 0.9, long, 0);
  g.bezierCurveTo(long * 0.85, wide * 0.9, long * 0.25, wide, 0, 0);
  g.fill();
  g.restore();
}

/** A rose petal: narrow where it was held, broad and round at the other end, with its crease. */
function rosePetal(g: Ctx, x: number, y: number, turn: number, long: number, color: string) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(long * 0.2, -long * 0.5, long * 1.05, -long * 0.72, long, -long * 0.05);
  g.bezierCurveTo(long * 1.12, long * 0.68, long * 0.25, long * 0.5, 0, 0);
  g.fill();
  g.strokeStyle = "rgba(255,255,255,0.28)";
  g.lineWidth = long * 0.045;
  g.beginPath();
  g.moveTo(long * 0.14, 0);
  g.quadraticCurveTo(long * 0.45, long * 0.09, long * 0.76, -long * 0.02);
  g.stroke();
  g.restore();
}

type Paint = Readonly<{ g: Ctx; tones: Tones; style: CardStyle }>;

/**
 * One corner, drawn as the top left one in a square of 22 units (100 = the card's width): the caller mirrors it.
 * `low` = the two at the bottom, where less room is free (15 units).
 */
type Corner = (paint: Paint, low: boolean, right: boolean) => void;

const flourish: Corner = ({ g, style }, low) => {
  g.strokeStyle = style.colors.edge;
  g.lineWidth = 0.35;
  const s = low ? 0.8 : 1;
  g.beginPath();
  g.moveTo(6 * s, 18 * s);
  g.quadraticCurveTo(6 * s, 6 * s, 18 * s, 6 * s);
  g.stroke();
  dot(g, 8.4 * s, 8.4 * s, 0.8, style.colors.seal);
};

const CORNERS: Readonly<Record<CardStyle["style"], Corner>> = {
  ceralacca(paint, low, right) {
    const { g, style, tones } = paint;
    // petals drifting from two opposite corners, a fine flourish in the other two
    if (low !== right) return flourish(paint, low, right);
    const s = low ? 0.72 : 1;
    const red = style.colors.seal;
    for (const [x, y, turn, long, color] of [
      [5.5, 7.5, 0.3, 8, red],
      [15.5, 5.5, 2.5, 5.2, mix(red, tones.lift, 0.3)],
      [7, 18.5, -1.3, 6.2, mix(red, "#000000", 0.2)],
      [15, 14, 0.9, 3.8, mix(red, tones.lift, 0.18)],
    ] as const) {
      rosePetal(g, x * s, y * s, turn, long * s, color);
    }
  },
  fioritura({ g, style, tones }, low) {
    const s = low ? 0.66 : 1;
    const { edge, seal } = style.colors;
    for (const [turn, long] of [
      [0.12, 17],
      [0.62, 11],
      [1.45, 17],
      [1.02, 10],
    ] as const) {
      petal(g, 6 * s, 6 * s, turn, long * s, long * s * 0.26, tones.leaf);
    }
    const bloom = (x: number, y: number, r: number) => {
      for (const [count, size, color] of [
        [7, 1, tones.soft],
        [5, 0.66, edge],
      ] as const) {
        for (let i = 0; i < count; i++) {
          const a = (i * TAU) / count + size;
          petal(g, x, y, a, r * size, r * size * 0.62, color);
          petal(g, x, y, a, r * size * 0.45, r * size * 0.2, tones.pale);
        }
      }
      dot(g, x, y, r * 0.18, seal);
    };
    bloom(7 * s, 7 * s, 8 * s);
    bloom(17 * s, 5 * s, 3.6 * s);
    bloom(4.5 * s, 17 * s, 3 * s);
  },
  fedi(paint, low, right) {
    const { g, style, tones } = paint;
    // the rings stand alone above; a flourish below, in their gold
    if (low)
      return flourish(
        { ...paint, style: { ...style, colors: { ...style.colors, edge: style.colors.seal } } },
        low,
        right,
      );
    ring(g, 10.5, 12, 4.4, style.colors.seal, 1);
    ring(g, 15, 12, 4.4, tones.silver, 1);
    // the first ring passes over the second on one side only: they are linked
    g.strokeStyle = style.colors.seal;
    g.beginPath();
    g.arc(10.5, 12, 4.4, -1.1, -0.2);
    g.stroke();
  },
  "nero-oro"({ g, style }, low) {
    const s = (low ? 15 : 22) / 34;
    g.strokeStyle = style.colors.edge;
    g.lineWidth = 0.35;
    for (const points of [
      [
        [4, 34],
        [4, 13],
        [13, 13],
        [13, 4],
        [34, 4],
      ],
      [
        [8.5, 34],
        [8.5, 17.5],
        [17.5, 17.5],
        [17.5, 8.5],
        [34, 8.5],
      ],
    ] as const) {
      g.beginPath();
      points.forEach(([x, y], i) => (i === 0 ? g.moveTo(x * s, y * s) : g.lineTo(x * s, y * s)));
      g.stroke();
    }
  },
  champagne({ g, style }, low) {
    const s = low ? 0.68 : 1;
    // on white the accent is the dark of the style: the bubbles stay gold
    const color = style.light ? style.colors.edge : style.colors.accent;
    for (const [x, y, r] of [
      [7, 8, 4.6],
      [15.5, 5.5, 2.6],
      [5.5, 17, 2.9],
      [13, 13.5, 1.5],
      [20, 10.5, 1],
      [10, 21, 0.9],
    ] as const) {
      g.globalAlpha = 0.14;
      dot(g, x * s, y * s, r * s, color);
      g.globalAlpha = 0.85;
      ring(g, x * s, y * s, r * s, color, 0.28);
      g.globalAlpha = 1;
      dot(g, (x - r * 0.35) * s, (y - r * 0.35) * s, r * 0.14 * s, color);
    }
  },
  luci({ g, style, tones }, low) {
    const { ink, edge, seal } = style.colors;
    if (low) {
      // cypresses
      for (const [x, size] of [
        [7, 1],
        [11.5, 0.68],
      ] as const) {
        const foot = 16;
        const tall = 15 * size;
        g.fillStyle = style.light ? mix(tones.leaf, "#000000", 0.15) : mix(edge, "#000000", 0.25);
        g.beginPath();
        g.moveTo(x, foot);
        g.quadraticCurveTo(x - 2.6 * size, foot - tall * 0.3, x, foot - tall);
        g.quadraticCurveTo(x + 2.6 * size, foot - tall * 0.3, x, foot);
        g.fill();
      }
      return;
    }
    g.strokeStyle = edge;
    g.lineWidth = 0.3;
    for (const [from, control, to] of [
      [
        [0, 13],
        [15, 15],
        [27, 4],
      ],
      [
        [0, 21],
        [7, 22],
        [15, 13],
      ],
    ] as const) {
      g.beginPath();
      g.moveTo(from[0], from[1]);
      g.quadraticCurveTo(control[0], control[1], to[0], to[1]);
      g.stroke();
      for (const t of [0.22, 0.5, 0.78]) {
        const at = (i: 0 | 1) =>
          (1 - t) ** 2 * from[i] + 2 * t * (1 - t) * control[i] + t * t * to[i];
        const [x, y] = [at(0), at(1) + 1.3];
        g.globalAlpha = 0.28;
        dot(g, x, y, 2.3, seal);
        g.globalAlpha = 1;
        dot(g, x, y, 0.85, style.light ? seal : ink);
      }
    }
  },
};

/** An uneven round of wax, the shape of the seal on the invitation. */
function wax(g: Ctx, x: number, y: number, r: number) {
  const at = (i: number) => {
    const a = (i / 28) * TAU;
    const far = (r * (45 + 2.6 * Math.sin(3 * a + 1) + 1.7 * Math.sin(7 * a + 2))) / 49;
    return [x + far * Math.cos(a), y + far * Math.sin(a)] as const;
  };
  const middle = (i: number) => {
    const [a, b] = [at(i), at(i + 1)];
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
  };
  g.beginPath();
  g.moveTo(...middle(27));
  for (let i = 0; i < 28; i++) g.quadraticCurveTo(...at(i), ...middle(i));
  g.closePath();
  g.fill();
}

function seal(g: Ctx, layout: CardLayout, style: CardStyle, pen: Pen, ppm: number) {
  if (!layout.seal) return;
  const [x, y, r] = [layout.seal.x * ppm, layout.seal.y * ppm, layout.seal.r * ppm];
  const color = style.colors.seal;
  const shade = g.createRadialGradient(x - r * 0.3, y - r * 0.4, 0, x, y, r * 1.2);
  shade.addColorStop(0, mix(color, "#ffffff", 0.24));
  shade.addColorStop(0.6, color);
  shade.addColorStop(1, mix(color, "#000000", 0.2));
  g.fillStyle = shade;
  if (style.style === "ceralacca" || style.style === "nero-oro") {
    wax(g, x, y, r);
    ring(g, x, y, r * 0.68, "rgba(0,0,0,0.28)", r * 0.045);
  } else {
    g.beginPath();
    g.arc(x, y, r * 0.94, 0, TAU);
    g.fill();
    ring(g, x, y, r * 0.78, "rgba(255,255,255,0.3)", r * 0.035);
  }
  g.fillStyle = luminance(color) > 0.2 ? "#2e1c06" : "#fff7ec";
  pen.line(g, layout.mark, x, y + r * 0.19, r * 0.58, "italic", r * 1.15);
}

function roundRect(g: Ctx, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function words(g: Ctx, block: Block, width: number, color: string, pen: Pen, ppm: number) {
  g.fillStyle = g.strokeStyle = color;
  block.lines.forEach((row, i) =>
    pen.line(
      g,
      row,
      (width / 2) * ppm,
      (block.top + block.size * BASELINE + i * block.lineHeight) * ppm,
      block.size * ppm,
      block.font,
      // the layout already fits it: this only guards against a rounding of the browser
      width * 0.86 * ppm,
    ),
  );
}

/** Draws the card from `(0, 0)`, `ppm` pixels for each millimetre. */
export function drawCard(
  g: Ctx,
  layout: CardLayout,
  style: CardStyle,
  pen: Pen,
  ppm: number,
): void {
  const { width, height, unit: u } = layout;
  const tones = cardTones(style.style, style.colors);
  const { bg, ink, accent, edge } = style.colors;
  g.save();
  g.textAlign = "center";
  g.textBaseline = "alphabetic";

  if (style.light) g.fillStyle = bg;
  else {
    // the light of the cover: brighter at the top, the colour of the style lower down
    const light = g.createRadialGradient(
      (width / 2) * ppm,
      0,
      0,
      (width / 2) * ppm,
      0,
      height * 0.8 * ppm,
    );
    light.addColorStop(0, tones.lift);
    light.addColorStop(1, bg);
    g.fillStyle = light;
  }
  g.fillRect(0, 0, width * ppm, height * ppm);

  // fine double frame
  g.strokeStyle = edge;
  for (const [inset, thick] of [
    [3, 0.3],
    [4.1, 0.14],
  ] as const) {
    g.lineWidth = thick * u * ppm;
    g.strokeRect(
      inset * u * ppm,
      inset * u * ppm,
      (width - 2 * inset * u) * ppm,
      (height - 2 * inset * u) * ppm,
    );
  }

  for (const [right, low] of [
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ] as const) {
    g.save();
    g.translate(right ? width * ppm : 0, low ? height * ppm : 0);
    g.scale((right ? -1 : 1) * u * ppm, (low ? -1 : 1) * u * ppm);
    // cypresses stand on the ground: not upside down
    if (style.style === "luci" && low) {
      g.translate(0, 18);
      g.scale(1, -1);
    }
    CORNERS[style.style]({ g, tones, style }, low, right);
    g.restore();
  }

  seal(g, layout, style, pen, ppm);
  if (layout.names) words(g, layout.names, width, accent, pen, ppm);
  words(g, layout.title, width, ink, pen, ppm);
  words(g, layout.line, width, ink, pen, ppm);

  // the white card of the code, with a fine line in the colour of the style
  const { qr, frame } = layout;
  const [x, y, side] = [(qr.x - frame) * ppm, (qr.y - frame) * ppm, (qr.side + 2 * frame) * ppm];
  g.fillStyle = "#ffffff";
  roundRect(g, x, y, side, side, frame * 1.6 * ppm);
  g.fill();
  g.strokeStyle = edge;
  g.lineWidth = 0.3 * u * ppm;
  g.stroke();
  g.restore();
}
