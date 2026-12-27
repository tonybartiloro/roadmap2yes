"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import {
  CalendarCheck,
  Gift,
  Home,
  MapPin,
  Menu,
  SlidersHorizontal,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandLink } from "./BrandLink";
import { GIFTS_HREF, GUESTS_HREF } from "./nav-routes";
import { OPTIONS_SECTION_LABEL } from "./section-label";
import { useIntentPrefetch } from "./use-intent-prefetch";
import { useReturnRefresh } from "./use-return-refresh";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** `wide`: only from 1024 px; `narrow`: only below. Unset: always. */
  only?: "wide" | "narrow";
  /** Other path prefixes that make this item the current page (the guide lives under Opzioni). */
  alsoActiveOn?: readonly string[];
  /** Sections reached through this item: it stays lit, as `aria-current="true"`. */
  within?: readonly string[];
}

/**
 * Five items below 1024 px, seven from 1024 px (design §4). "Altro" and "Opzioni" are the same
 * address but two links, because what is lit changes with the width. Section names only: the
 * addresses stay `/budget`, `/scelte`, `/altro`.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "Home", icon: Home },
  { href: "/percorso", label: "Percorso", icon: CalendarCheck },
  { href: GUESTS_HREF, label: "Invitati", icon: UsersRound },
  { href: "/budget", label: "Soldi", icon: Wallet },
  { href: GIFTS_HREF, label: "Regali", icon: Gift, only: "wide" },
  { href: "/scelte", label: "Data e location", icon: MapPin, only: "wide" },
  {
    href: "/altro",
    label: OPTIONS_SECTION_LABEL,
    icon: SlidersHorizontal,
    only: "wide",
    alsoActiveOn: ["/guida"],
  },
  {
    href: "/altro",
    label: "Altro",
    icon: Menu,
    only: "narrow",
    alsoActiveOn: ["/guida"],
    within: [GIFTS_HREF, "/scelte"],
  },
];

export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function currentOf(pathname: string, item: NavItem): "page" | "true" | undefined {
  const matches = (prefix: string) => isActivePath(pathname, prefix);
  if (matches(item.href) || item.alsoActiveOn?.some(matches)) return "page";
  return item.within?.some(matches) ? "true" : undefined;
}

/**
 * One `<nav data-app-nav>`: a floating bottom bar under 768 px, a column from 768 px, the menu with
 * the logo and the couple's names from 1024 px. The width decides, not the orientation.
 * `--bar-space` in globals.css keeps content, focus and toasts clear of the bar.
 */
export function AppNav({
  names,
  hiddenHrefs = [],
}: {
  /** "Jolanda & Tito"; without it there is no names row. */
  names?: string | null;
  /** Routes left out (no read permission on guests / gifts). */
  hiddenHrefs?: readonly string[];
}) {
  const pathname = usePathname();
  const prefetchOn = useIntentPrefetch();
  useReturnRefresh();
  // On focus a browser scrolls a text area only until its caret shows, and the rest may stay under
  // the floating bar: the whole field is asked for (`scroll-padding` in globals.css clears the bar).
  useEffect(() => {
    const reveal = ({ target }: FocusEvent) => {
      if (target instanceof HTMLTextAreaElement) target.scrollIntoView?.({ block: "nearest" });
    };
    document.addEventListener("focusin", reveal);
    return () => document.removeEventListener("focusin", reveal);
  }, []);
  return (
    <nav
      data-app-nav
      aria-label="Principale"
      className={cn(
        "glass-float fixed inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom))] z-30 mx-auto h-[66px] max-w-[460px] rounded-[33px] px-[5px]",
        "md:inset-y-5 md:right-auto md:left-2 md:mx-0 md:flex md:h-auto md:w-[72px] md:max-w-none md:flex-col md:overflow-y-auto md:rounded-[24px] md:px-1 md:py-3 lg:inset-y-6 lg:left-4 lg:rounded-[28px]",
        "lg:w-[204px] lg:px-2.5 lg:pt-5 lg:pb-[18px] print:hidden",
        "max-lg:md:[@media(max-height:500px)]:inset-y-2 max-lg:md:[@media(max-height:500px)]:py-1.5",
      )}
    >
      <BrandLink variant="nav" className="lg:mb-2" />
      {names ? (
        <p className="font-heading border-border mb-[18px] hidden shrink-0 border-t px-3 pt-3.5 text-[23px] leading-[26px] font-semibold text-balance [overflow-wrap:anywhere] lg:block">
          {names}
        </p>
      ) : null}
      <ul
        className={cn(
          "flex h-full md:mt-1.5 md:h-auto md:flex-col md:gap-1.5 lg:mt-0 lg:gap-1",
          "max-lg:md:[@media(max-height:500px)]:mt-0 max-lg:md:[@media(max-height:500px)]:gap-0.5",
        )}
      >
        {NAV_ITEMS.filter((item) => !hiddenHrefs.includes(item.href)).map((item) => {
          const { href, label, icon: Icon, only } = item;
          const current = currentOf(pathname, item);
          return (
            <li
              key={label}
              className={cn(
                "min-w-0 flex-1 md:flex-none",
                only === "wide" && "hidden lg:block",
                only === "narrow" && "lg:hidden",
              )}
            >
              <Link
                href={href}
                aria-current={current}
                {...(pathname === href ? {} : prefetchOn(href))}
                className={cn(
                  "text-foreground my-[5px] flex h-14 flex-col items-center justify-center gap-0.5 rounded-[28px] text-xs leading-4 whitespace-nowrap",
                  "md:my-0 md:h-[62px] md:rounded-[20px] lg:h-auto lg:min-h-[46px] lg:flex-row lg:justify-start lg:gap-3 lg:rounded-[18px] lg:px-3 lg:text-base",
                  "max-lg:md:[@media(max-height:500px)]:h-[58px]",
                  current ? "tint text-primary font-semibold" : "hover:tint",
                )}
              >
                <span className={cn("grid h-7 w-[46px] place-items-center lg:h-auto lg:w-auto")}>
                  <Icon aria-hidden className="size-[22px] shrink-0" />
                </span>
                <span>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
