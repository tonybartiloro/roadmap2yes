"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarCheck,
  Gift,
  Home,
  Scale,
  Settings,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { GIFTS_HREF, GUESTS_HREF } from "./nav-routes";
import { OPTIONS_SECTION_LABEL } from "./section-label";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Other path prefixes that make this item the active one (the guide lives under Opzioni). */
  alsoActiveOn?: readonly string[];
}

/** The seven sections (design §1). The guide is a card in "Opzioni", not a bar item. */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "Home", icon: Home },
  { href: "/percorso", label: "Percorso", icon: CalendarCheck },
  { href: "/scelte", label: "Scelte", icon: Scale },
  { href: "/budget", label: "Budget", icon: Wallet },
  { href: GUESTS_HREF, label: "Invitati", icon: UsersRound },
  { href: GIFTS_HREF, label: "Regali", icon: Gift },
  { href: "/altro", label: OPTIONS_SECTION_LABEL, icon: Settings, alsoActiveOn: ["/guida"] },
];

export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * One `<nav>`: fixed bottom bar under 768 px, left rail from 768 px (icons + labels from 1024 px).
 * On a phone held sideways the rail is lower than its items: they get closer, and it scrolls if they still do not fit.
 * Targets are at least 44 px; text and icon together, active state not only by colour (bold + bar).
 */
export function AppNav({
  items: allItems = NAV_ITEMS,
  hiddenHrefs = [],
}: {
  items?: readonly NavItem[];
  /** Routes left out (no read permission on guests / gifts). */
  hiddenHrefs?: readonly string[];
}) {
  const pathname = usePathname();
  const items = allItems.filter((item) => !hiddenHrefs.includes(item.href));
  return (
    <nav
      aria-label="Principale"
      className="border-border bg-card fixed inset-x-0 bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)] md:inset-y-0 md:right-auto md:w-20 md:border-t-0 md:border-r md:overflow-y-auto md:pb-0 lg:w-56 print:hidden"
    >
      <ul className="flex md:flex-col md:gap-1 md:p-2 md:pt-6 lg:p-4 lg:pt-6 md:[@media(max-height:500px)]:gap-0 md:[@media(max-height:500px)]:pt-2">
        {items.map(({ href, label, icon: Icon, alsoActiveOn }) => {
          const active =
            isActivePath(pathname, href) ||
            (alsoActiveOn ?? []).some((prefix) => isActivePath(pathname, prefix));
          return (
            <li key={href} className="min-w-11 flex-auto whitespace-nowrap md:flex-none">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "text-muted-foreground relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-0.5 text-[11px] tracking-tight min-[360px]:text-xs md:min-h-14 md:rounded-md md:px-1 md:[@media(max-height:500px)]:min-h-11 md:tracking-normal lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:text-base",
                  active && "text-primary font-semibold",
                  !active && "hover:text-foreground",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "bg-primary absolute top-0 h-0.5 w-8 rounded-full md:top-3 md:[@media(max-height:500px)]:top-1.5 md:left-0 md:h-8 md:w-0.5 lg:h-6",
                    !active && "hidden",
                  )}
                />
                <Icon aria-hidden className="size-6 shrink-0" />
                <span>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
