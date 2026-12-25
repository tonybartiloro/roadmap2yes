"use client";

import { useState } from "react";
import { Segmented } from "@/components/Segmented";
import { momentsFor, type ProgrammeView } from "@/domain/programme";
import { dateText } from "@/features/rsvp/public/format";
import { ProgrammeSection } from "@/features/rsvp/public/ProgrammeSection";
import type { Moment } from "./types";

const VIEWS = [
  { value: "everything", label: "Chi viene a tutto" },
  { value: "party", label: "Chi viene solo al party" },
] as const;

const NOTHING: Readonly<Record<ProgrammeView, string>> = {
  everything: "Chi viene a tutto per ora non vede nessun programma.",
  party: "Chi viene solo al party per ora non vede nessun programma.",
};

/**
 * What the guests see, with their own drawing (AC4). On a computer it stays still beside the list and, when it
 * is longer than the window, scrolls by itself.
 */
export function PreviewCard({
  moments,
  day,
  visible,
}: {
  moments: readonly Moment[];
  /** `YYYY-MM-DD`, or null. */
  day: string | null;
  visible: boolean;
}) {
  const [view, setView] = useState<ProgrammeView>("everything");
  // what a guest receives: no id, no audience, no "Per …"
  const shown = momentsFor(moments, view).map(({ starts, title, place, note }) => ({
    starts,
    title,
    place,
    note,
    for: null,
  }));
  return (
    <div
      className="flex min-w-0 flex-col gap-3 lg:max-h-[calc(100dvh-3rem)]"
      data-testid="programme-preview"
    >
      <Segmented
        label="Anteprima per"
        value={view}
        onChange={setView}
        options={VIEWS}
        className="w-full shrink-0"
      />
      {visible ? null : (
        <p className="text-muted-foreground shrink-0 text-sm">
          Anteprima: gli invitati non lo vedono ancora.
        </p>
      )}
      {/* the padding keeps the card's shadow inside the scrolling box */}
      <div
        role="group"
        aria-label="Anteprima del programma"
        tabIndex={0}
        className="focus-visible:ring-ring rounded-xl focus-visible:ring-2 focus-visible:outline-none lg:-mx-6 lg:min-h-0 lg:overflow-y-auto lg:px-6 lg:pt-1 lg:pb-8"
      >
        {shown.length > 0 ? (
          <ProgrammeSection
            programme={{ moments: shown }}
            dayLabel={day ? dateText(day) : null}
            id="anteprima"
          />
        ) : (
          <p className="bg-card shadow-card text-muted-foreground rounded-lg p-5 text-base lg:rounded-xl">
            {NOTHING[view]}
          </p>
        )}
      </div>
    </div>
  );
}
