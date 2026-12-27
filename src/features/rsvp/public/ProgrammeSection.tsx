import { isAfterMidnight } from "@/domain/programme";
import { namesFor, type PublicProgramme } from "./programme";
import type { Person } from "./state";
import { CARD, CARD_TITLE } from "./styles";

/** Three fixed columns: hour, line with its dot, text. Every row of the list uses the same ones. */
const COLUMNS = "grid grid-cols-[3.5rem_1.5625rem_minmax(0,1fr)]";

/**
 * One piece of the line in the middle column: from the first dot, through, to the last one. The centre of a
 * dot is at 14px (`3.5`), half of the first line of the text (leading-7).
 */
function Line({ above, below }: { above: boolean; below: boolean }) {
  if (!above && !below) return null;
  const span = above && below ? "inset-y-0" : above ? "top-0 h-3.5" : "top-3.5 bottom-0";
  return (
    <span
      className={`bg-border absolute left-1/2 w-px -translate-x-1/2 ${span}`}
      data-testid="programme-line"
    />
  );
}

/**
 * "Il programma": the vertical timeline of the day (design.md). The ONE drawing of it, for the guests' page and
 * for the couple's preview. No command inside, no server import; the sizes are explicit so it looks the same
 * wherever it stands.
 */
export function ProgrammeSection({
  programme,
  dayLabel,
  people = [],
  id = "programma",
}: {
  programme: PublicProgramme;
  /** "sabato 12 giugno 2027"; null when no date is chosen (BR4). */
  dayLabel: string | null;
  /** The people of the link: only to name who a moment is for. */
  people?: readonly Person[];
  id?: string;
}) {
  const { moments } = programme;
  const firstAfter = moments.findIndex((m) => isAfterMidnight(m.starts));
  const titleId = `${id}-titolo`;
  return (
    <section id={id} aria-labelledby={titleId} className={CARD} data-testid="programme">
      <h2 id={titleId} className={CARD_TITLE}>
        Il programma
      </h2>
      {dayLabel ? <p className="text-muted-foreground mt-1 text-base">{dayLabel}</p> : null}
      <ol className="mt-4">
        {moments.map((moment, index) => {
          const above = index > 0;
          const below = index < moments.length - 1;
          const names = namesFor(moment, people);
          return (
            <li key={index}>
              {index === firstAfter ? (
                <div className={COLUMNS}>
                  <span aria-hidden="true" className="relative col-start-2">
                    {above ? <Line above below /> : null}
                  </span>
                  <p className="text-muted-foreground col-start-3 pb-3 pl-1 text-sm leading-5">
                    Dopo mezzanotte
                  </p>
                </div>
              ) : null}
              <div className={`${COLUMNS} items-baseline`}>
                <time
                  dateTime={moment.starts}
                  className="font-heading text-primary text-right text-[22px] leading-7 font-semibold tabular-nums"
                >
                  {moment.starts.replace(":", ".")}
                </time>
                <span aria-hidden="true" className="relative self-stretch">
                  <Line above={above} below={below} />
                  <span className="bg-primary absolute top-[10px] left-1/2 size-[9px] -translate-x-1/2 rounded-full" />
                </span>
                <div className={`min-w-0 pl-1 wrap-anywhere ${below ? "pb-[18px]" : ""}`}>
                  <h3 className="text-[17px] leading-7 font-semibold">{moment.title}</h3>
                  {moment.place ? (
                    <p className="text-muted-foreground text-[15px] leading-[21px]">
                      {moment.place}
                    </p>
                  ) : null}
                  {moment.note ? (
                    <p className="text-muted-foreground text-[15px] leading-[21px] whitespace-pre-line">
                      {moment.note}
                    </p>
                  ) : null}
                  {names ? (
                    <p className="text-muted-foreground text-[15px] leading-[21px]">{names}</p>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
