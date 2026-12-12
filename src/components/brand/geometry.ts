// Single source of the roadmap2yes logo ("Le fedi", proposal 4). Pure data:
// the React components and `svgString` both render this same tree.
export const BRAND_NAME = "roadmap2yes";

export type BrandNode = {
  tag: "g" | "path" | "circle";
  attrs: Record<string, string | number>;
  children?: BrandNode[];
};

export const LOGO_VIEWBOX = { width: 206, height: 48 } as const;
export const MARK_VIEWBOX = { width: 64, height: 64 } as const;
/** Wordmark stroke in the full logo's own units (scale 1). Must stay >= 2.2. */
export const WORDMARK_STROKE = 2.6;
export const RING_STROKE = 6;

const CUR = "currentColor";

const circle = (cx: number, cy: number, r: number): BrandNode => ({
  tag: "circle",
  attrs: { cx, cy, r },
});
const path = (d: string, attrs: BrandNode["attrs"] = {}): BrandNode => ({
  tag: "path",
  attrs: { d, ...attrs },
});
const group = (attrs: BrandNode["attrs"], children: BrandNode[]): BrandNode => ({
  tag: "g",
  attrs,
  children,
});

const rings = group(
  { fill: "none", stroke: CUR, "stroke-width": RING_STROKE },
  [circle(23, 41, 13.5), circle(41, 41, 13.5)],
);
const diamond = path("M41 5.5L49.5 14L41 22.5L32.5 14Z", {
  fill: CUR,
  stroke: CUR,
  "stroke-width": 1.5,
  "stroke-linejoin": "round",
});

/** The symbol (rings + diamond) in a 64x64 box. */
export const MARK_NODES: BrandNode[] = [rings, diamond];

const letter = (x: number, children: BrandNode[]): BrandNode =>
  group({ transform: `translate(${x})` }, children);

const wordmark = group(
  {
    transform: "translate(58 9)",
    fill: "none",
    stroke: CUR,
    "stroke-width": WORDMARK_STROKE,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  },
  [
    path("M1 10V20M1 14Q2 10 6.5 10"), // r
    circle(15, 15, 5), // o
    letter(23, [circle(5, 15, 5), path("M10 10V20")]), // a
    letter(36, [circle(5, 15, 5), path("M10 2V20")]), // d
    letter(49, [
      path(
        "M1 10V20M1 14Q1 10 5 10Q9 10 9 14V20M9 14Q9 10 13 10Q17 10 17 14V20",
      ),
    ]), // m
    letter(70, [circle(5, 15, 5), path("M10 10V20")]), // a
    letter(83, [circle(6, 15, 5), path("M1 10V28")]), // p
    letter(96, [path("M1 11Q1 6 6 6Q11 6 11 10.5Q11 13 1 20H11.5")]), // 2
    letter(109, [path("M0 10L5 20M10 10L4.5 23Q3 27 0 28")]), // y
    letter(122, [path("M0 15H10A5 5 0 1 0 8.5 18.5")]), // e
    letter(135, [path("M9 11.5Q5 9 2 11.5Q1 14 5 15Q10 16 8 19.5Q5 21 1 18.5")]), // s
  ],
);

/** The full logo (symbol + wordmark) in a 206x48 box. */
export const LOGO_NODES: BrandNode[] = [
  group({ transform: "translate(0 1) scale(.72)" }, MARK_NODES),
  wordmark,
];
