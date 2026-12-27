import { Arrive } from "@/components/motion/PageMotion";
import { Skeleton } from "@/components/Skeleton";
import { CateringHeader } from "@/features/catering/CateringScreen";

/** Skeleton while the sheet is prepared, in the columns of the finished page. */
export default function CateringLoading() {
  return (
    <div className="flex flex-col" role="status" aria-label="Sto preparando il foglio">
      <CateringHeader />
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start lg:gap-6">
        <Skeleton className="h-44 rounded-lg" />
        <Skeleton className="h-96 max-w-[794px] rounded-lg" />
      </div>
      <Arrive />
    </div>
  );
}
