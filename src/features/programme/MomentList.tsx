"use client";

import { Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { isAfterMidnight, type Audience } from "@/domain/programme";
import { AUDIENCE_LABELS } from "./field-labels";
import type { Moment } from "./types";

/** What a suggestion of the first visit puts in the sheet. */
export interface MomentStart {
  title: string;
  audience: Audience;
  starts: string;
}

export const rowButtonId = (id: string) => `moment-${id}`;

/**
 * Hour, text, pencil; from 32rem of the card's own width the audience has its own column. The card, not the
 * window, decides: the left column of a narrow computer is as narrow as a phone.
 */
const COLUMNS = {
  write:
    "grid-cols-[4rem_minmax(0,1fr)_2.75rem] @[32rem]:grid-cols-[4rem_minmax(0,1fr)_10rem_2.75rem]",
  read: "grid-cols-[4rem_minmax(0,1fr)] @[32rem]:grid-cols-[4rem_minmax(0,1fr)_10rem]",
};

/** The moments as the couple reads them; the whole row opens the sheet. */
export function MomentList({
  moments,
  canWrite,
  onEdit,
}: {
  moments: readonly Moment[];
  canWrite: boolean;
  onEdit: (moment: Moment) => void;
}) {
  const firstAfter = moments.findIndex((m) => isAfterMidnight(m.starts));
  const columns = canWrite ? COLUMNS.write : COLUMNS.read;
  return (
    <div className="bg-card shadow-card @container rounded-lg lg:rounded-xl">
      <ul className="divide-border divide-y" data-testid="moment-list">
        {moments.map((moment, index) => {
          const time = moment.starts.replace(":", ".");
          return (
            <li key={moment.id} className="px-4 xl:px-5">
              {index === firstAfter ? (
                <p className="text-muted-foreground border-border -mx-4 border-b px-4 py-2 text-sm xl:-mx-5 xl:px-5">
                  <span className="block pl-[4.75rem]">Dopo mezzanotte</span>
                </p>
              ) : null}
              <div
                data-testid="moment-row"
                className={`has-focus-visible:ring-ring relative -mx-2 grid items-start gap-x-3 rounded-md px-2 py-3.5 has-focus-visible:ring-2 ${columns}`}
              >
                <time
                  dateTime={moment.starts}
                  className="font-heading text-primary col-start-1 row-start-1 text-right text-lg leading-6 tabular-nums"
                >
                  {time}
                </time>
                <div className="col-start-2 row-start-1 min-w-0 wrap-anywhere">
                  <p className="text-base leading-6 font-semibold">{moment.title}</p>
                  {moment.place ? (
                    <p className="text-muted-foreground text-sm leading-5">{moment.place}</p>
                  ) : null}
                </div>
                <div className="col-start-2 row-start-2 mt-2 flex h-6 items-center @[32rem]:col-start-3 @[32rem]:row-start-1 @[32rem]:mt-0">
                  <Badge variant="secondary" className="whitespace-nowrap">
                    {AUDIENCE_LABELS[moment.audience]}
                  </Badge>
                </div>
                {canWrite ? (
                  <button
                    type="button"
                    id={rowButtonId(moment.id)}
                    aria-label={`Modifica ${moment.title}, ${time}`}
                    onClick={() => onEdit(moment)}
                    className="hover:bg-muted col-start-3 row-start-1 -my-2.5 inline-flex size-11 items-center justify-center rounded-full outline-none after:absolute after:inset-0 after:content-[''] @[32rem]:col-start-4"
                  >
                    <Pencil aria-hidden className="size-5" />
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The suggestions of the first visit (BR6: the times of the invitations, when they are written). */
function suggestions(times: {
  ceremony: string | null;
  party: string | null;
}): readonly MomentStart[] {
  return [
    { title: "Cerimonia", audience: "wedding", starts: times.ceremony ?? "" },
    { title: "Aperitivo", audience: "wedding", starts: "" },
    { title: "Cena", audience: "wedding", starts: "" },
    { title: "Taglio della torta", audience: "wedding", starts: "" },
    { title: "Party", audience: "all", starts: times.party ?? "" },
  ];
}

/** Nothing written yet. */
export function FirstMoments({
  times,
  canWrite,
  onStart,
}: {
  times: { ceremony: string | null; party: string | null };
  canWrite: boolean;
  onStart: (start: MomentStart) => void;
}) {
  return (
    <div
      className="bg-card shadow-card flex flex-col gap-3 rounded-lg p-4 lg:rounded-xl xl:p-5"
      data-testid="first-moments"
    >
      <h2 className="text-section">Che cosa succede, e quando?</h2>
      <p className="text-muted-foreground text-base">
        Scrivete i momenti della giornata: chi dice sì li trova nel suo link, quando decidete voi.
      </p>
      {canWrite ? (
        <>
          <p className="text-base font-semibold">Partite da qui:</p>
          <div className="flex flex-wrap gap-2">
            {suggestions(times).map((start) => (
              <Button
                key={start.title}
                type="button"
                variant="outline"
                onClick={() => onStart(start)}
              >
                {start.title}
              </Button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
