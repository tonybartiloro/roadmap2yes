"use client";

import { usePathname } from "next/navigation";
import { Breadcrumbs } from "./Breadcrumbs";
import { trailOf, type Trail } from "./trails";

/**
 * A `loading.tsx` or an `error.tsx` also stands for the pages below its own: the row comes from the
 * address, so it is the one of the page that was asked for.
 */
export const useTrail = (): Trail | undefined => trailOf(usePathname());

export function AddressBreadcrumbs({ className }: { className?: string }) {
  const trail = useTrail();
  return trail ? <Breadcrumbs trail={trail} {...(className ? { className } : {})} /> : null;
}
