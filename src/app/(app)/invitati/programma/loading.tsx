import { Arrive } from "@/components/motion/PageMotion";
import { Skeleton } from "@/components/Skeleton";
import { PROGRAMME_COLUMNS } from "@/features/programme/columns";
import { ProgrammeHeader } from "@/features/programme/ProgrammeScreen";

/** Skeleton while the programme loads, in the columns of the finished page. */
export default function ProgrammeLoading() {
  return (
    <div className="flex flex-col" role="status" aria-label="Sto caricando il programma">
      <ProgrammeHeader />
      <div className={`flex flex-col gap-4 ${PROGRAMME_COLUMNS}`}>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-24 rounded-lg lg:rounded-xl" />
          <Skeleton className="h-72 rounded-lg lg:rounded-xl" />
        </div>
        <Skeleton className="hidden h-96 rounded-xl lg:block" />
      </div>
      <Arrive />
    </div>
  );
}
