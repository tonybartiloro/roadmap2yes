import { Arrive } from "@/components/motion/PageMotion";
import { Skeleton } from "@/components/Skeleton";
import { PageHeaderSkeleton } from "@/components/PageHeader";
import { TRAILS } from "@/components/trails";

/** The shape of Fornitori while it loads: header, summary, list and the supplier beside it. */
export default function SuppliersLoading() {
  return (
    <div
      data-wide
      className="flex flex-col gap-4"
      role="status"
      aria-label="Sto caricando la pagina Fornitori"
    >
      <PageHeaderSkeleton trail={TRAILS["/budget/fornitori"]} className="mb-0 md:mb-0" />
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px] min-[90rem]:grid-cols-[minmax(0,1fr)_420px]">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-36 rounded-xl" />
          <Skeleton className="h-96 rounded-xl" />
        </div>
        <Skeleton className="hidden h-[34rem] rounded-xl lg:block" />
      </div>
      <Arrive />
    </div>
  );
}
