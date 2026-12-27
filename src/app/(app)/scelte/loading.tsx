import { Arrive } from "@/components/motion/PageMotion";
import { Skeleton } from "@/components/Skeleton";
import { PageHeaderSkeleton } from "@/components/PageHeader";
import { TRAILS } from "@/components/trails";

/** The shape of Data e location while it loads: the two choices and, on a computer, one beside them. */
export default function ScelteLoading() {
  return (
    <div
      data-wide
      className="flex flex-col gap-4 lg:grid lg:grid-cols-2 xl:grid-cols-[290px_minmax(0,1fr)]"
      role="status"
      aria-label="Sto caricando Data e location"
    >
      <PageHeaderSkeleton trail={TRAILS["/scelte"]} className="mb-0 md:mb-0 lg:col-span-full" />
      <div className="flex flex-col gap-3 lg:col-span-full lg:grid lg:grid-cols-2 lg:gap-4 xl:col-span-1 xl:flex">
        <Skeleton className="h-40 rounded-lg" />
        <Skeleton className="h-40 rounded-lg" />
      </div>
      <Skeleton className="hidden h-96 rounded-lg lg:col-span-full lg:block xl:col-span-1" />
      <Arrive />
    </div>
  );
}
