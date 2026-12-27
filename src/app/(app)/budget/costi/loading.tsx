import { Arrive } from "@/components/motion/PageMotion";
import { Skeleton } from "@/components/Skeleton";

/** The columns of the finished page while the costs load. */
export default function OtherCostsLoading() {
  return (
    <div
      data-wide
      className="flex w-full flex-col gap-4 lg:max-w-[1200px]"
      role="status"
      aria-label="Sto caricando i costi stimati"
    >
      <Skeleton className="h-12 w-60" />
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:items-start">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-48" />
          <Skeleton className="h-24" />
        </div>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      </div>
      <Arrive />
    </div>
  );
}
