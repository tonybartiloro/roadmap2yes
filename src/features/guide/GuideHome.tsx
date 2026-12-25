"use client";

import type { ReactNode } from "react";
import { useWide } from "@/components/SideColumn";
import { Skeleton } from "@/components/Skeleton";

/**
 * `/guida`: the index on a phone, the overview page on a computer (the index is already at the
 * side there). Only one of the two is in the document once the width is known, so one `h1`.
 */
export function GuideHome({ index, overview }: { index: ReactNode; overview: ReactNode }) {
  if (useWide()) return overview;
  return (
    <>
      <div className="lg:hidden">{index}</div>
      <Skeleton className="hidden h-96 w-full max-w-[39rem] rounded-xl lg:block" />
    </>
  );
}
