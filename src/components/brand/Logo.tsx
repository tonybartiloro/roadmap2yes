import { createElement, type ReactElement, type ReactNode } from "react";
import {
  BRAND_NAME,
  LOGO_NODES,
  LOGO_VIEWBOX,
  MARK_NODES,
  MARK_VIEWBOX,
  type BrandNode,
} from "./geometry";

type BrandProps = {
  className?: string;
  /** Height in px; the width follows the aspect ratio. */
  size?: number;
  /** Hidden from assistive technology (the name is given elsewhere). */
  decorative?: boolean;
};

const camel = (name: string) =>
  name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

function render(nodes: BrandNode[]): ReactNode[] {
  return nodes.map((node, i) =>
    createElement(
      node.tag,
      {
        key: i,
        ...Object.fromEntries(
          Object.entries(node.attrs).map(([k, v]) => [camel(k), v]),
        ),
      },
      ...(node.children ? render(node.children) : []),
    ),
  );
}

function Brand({
  nodes,
  box,
  className,
  size,
  decorative,
}: BrandProps & {
  nodes: BrandNode[];
  box: { width: number; height: number };
}): ReactElement {
  const a11y = decorative
    ? { "aria-hidden": true as const }
    : { role: "img", "aria-label": BRAND_NAME };
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${box.width} ${box.height}`}
      width={size === undefined ? undefined : (size * box.width) / box.height}
      height={size}
      className={className}
      focusable="false"
      {...a11y}
    >
      {render(nodes)}
    </svg>
  );
}

/** Full logo (symbol + wordmark). Colour follows `currentColor`. */
export function Logo(props: BrandProps) {
  return <Brand nodes={LOGO_NODES} box={LOGO_VIEWBOX} {...props} />;
}

/** Symbol only (rings + diamond). Colour follows `currentColor`. */
export function Mark(props: BrandProps) {
  return <Brand nodes={MARK_NODES} box={MARK_VIEWBOX} {...props} />;
}
