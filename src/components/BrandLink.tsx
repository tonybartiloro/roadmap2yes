import Link from "next/link";
import { BRAND_NAME } from "@/components/brand/geometry";
import { Logo, Mark } from "@/components/brand/Logo";
import { cn } from "@/lib/utils";

export const BRAND_LINK_LABEL = `${BRAND_NAME}, home`;

/**
 * - `nav`: top of the menu, from 768 px. Symbol only in the narrow column, full logo from 1024 px.
 * - `line`: the row above the page title, phone only (the app layout draws it).
 * - `pill`: on the Home hero, phone only. Where it is on the page, the layout drops its `line`
 *   (`data-brand-pill`), so there is one logo per page.
 */
export type BrandLinkVariant = "nav" | "line" | "pill";

const VARIANTS: Record<BrandLinkVariant, string> = {
  nav: "hidden shrink-0 self-center md:inline-flex md:w-11 md:justify-center lg:w-auto lg:self-start lg:px-3",
  line: "inline-flex md:hidden",
  pill: "bg-card shadow-card inline-flex rounded-full pr-4 pl-[13px] md:hidden",
};

/** The logo as the link to Home: one accessible name, decorative drawing, 44 px target. */
export function BrandLink({
  variant,
  className,
}: {
  variant: BrandLinkVariant;
  /** The pill is placed by its page (e.g. `absolute top-3.5 left-4`). */
  className?: string;
}) {
  return (
    <Link
      href="/"
      aria-label={BRAND_LINK_LABEL}
      {...(variant === "pill" ? { "data-brand-pill": "" } : {})}
      className={cn(
        "text-primary focus-visible:ring-ring h-11 items-center rounded-md focus-visible:ring-2 focus-visible:outline-none",
        VARIANTS[variant],
        className,
      )}
    >
      {variant === "nav" ? (
        <>
          <Mark decorative size={28} className="lg:hidden" />
          <Logo decorative size={28} className="hidden lg:block" />
        </>
      ) : (
        <Logo decorative size={22} />
      )}
    </Link>
  );
}
