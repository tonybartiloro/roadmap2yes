import { Arrive } from "@/components/motion/PageMotion";
import { Skeleton } from "@/components/Skeleton";
import { PageHeaderSkeleton } from "@/components/PageHeader";
import { TRAILS } from "@/components/trails";

/** The columns of the finished page while the payments load. */
export default function PaymentsLoading() {
  return (
    <div
      data-wide
      className="flex w-full flex-col gap-4"
      role="status"
      aria-label="Sto caricando i pagamenti"
    >
      <PageHeaderSkeleton trail={TRAILS["/budget/pagamenti"]} className="mb-0 md:mb-0" />
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start xl:grid-cols-[300px_minmax(0,1fr)]">
        <Skeleton className="h-44" />
        <div className="flex flex-col gap-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      </div>
      <Arrive />
    </div>
  );
}
