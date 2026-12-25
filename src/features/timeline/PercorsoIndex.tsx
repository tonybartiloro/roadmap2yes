"use client";

import type { ReactNode } from "react";
import { SideIndex, type IndexEntry } from "@/components/SideIndex";
import { StackedBar } from "@/components/StackedBar";

/** From 1280 px: what is done out of the total, the months, and what follows them. */
export function PercorsoIndex({
  done,
  total,
  late,
  entries,
  current,
  onSelect,
  children,
}: {
  done: number;
  total: number;
  late: number;
  entries: readonly IndexEntry[];
  current: string | null;
  onSelect: (id: string) => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4" data-testid="percorso-index">
      <div className="bg-card shadow-card flex flex-col gap-1 rounded-xl p-5">
        <p>
          <span className="font-heading block text-5xl leading-none font-semibold lining-nums">
            {done}
          </span>
          <span className="text-muted-foreground text-sm">
            {done === 1 ? "attività fatta" : "attività fatte"} su {total}
          </span>
        </p>
        {/* the figures are written above and in the index: the bar needs no legend */}
        <StackedBar
          className="mt-2 [&>div:last-child]:hidden"
          total={total}
          legend={null}
          segments={[
            { value: done, tone: "yes", label: "Fatte" },
            { value: late, tone: "no", label: "In ritardo" },
          ]}
        />
      </div>
      <SideIndex
        label="Gruppi del Percorso"
        groups={[{ entries }]}
        current={current}
        onSelect={onSelect}
      />
      {children}
    </div>
  );
}
