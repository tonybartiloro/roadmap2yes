import {
  BRAND_NAME,
  LOGO_NODES,
  LOGO_VIEWBOX,
  MARK_NODES,
  MARK_VIEWBOX,
  type BrandNode,
} from "./geometry";

export type SvgStringOptions = {
  variant?: "logo" | "mark";
  /** Fixed colour (#rgb, #rrggbb) or `currentColor`. */
  color: string;
  /** Height in px; the width follows the aspect ratio. */
  size?: number;
  /** Hidden from assistive technology instead of named. */
  decorative?: boolean;
};

const COLOR = /^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6}|currentColor)$/;

function markup(nodes: BrandNode[], color: string): string {
  return nodes
    .map((n) => {
      const attrs = Object.entries(n.attrs)
        .map(([k, v]) => ` ${k}="${v === "currentColor" ? color : v}"`)
        .join("");
      return n.children
        ? `<${n.tag}${attrs}>${markup(n.children, color)}</${n.tag}>`
        : `<${n.tag}${attrs}/>`;
    })
    .join("");
}

/** Standalone SVG document string (icons, static HTML, email PNG rendering). */
export function svgString({
  variant = "logo",
  color,
  size,
  decorative = false,
}: SvgStringOptions): string {
  if (!COLOR.test(color)) throw new Error(`Invalid brand colour: ${color}`);
  const box = variant === "mark" ? MARK_VIEWBOX : LOGO_VIEWBOX;
  const nodes = variant === "mark" ? MARK_NODES : LOGO_NODES;
  const dims =
    size === undefined
      ? ""
      : ` width="${(size * box.width) / box.height}" height="${size}"`;
  const a11y = decorative
    ? ' aria-hidden="true"'
    : ` role="img" aria-label="${BRAND_NAME}"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box.width} ${box.height}"${dims}${a11y}>${markup(nodes, color)}</svg>`;
}
