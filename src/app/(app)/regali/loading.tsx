import { Arrive } from "@/components/motion/PageMotion";
import { PageHeader } from "@/components/PageHeader";
import { Skeleton } from "@/components/Skeleton";
import { TRAILS } from "@/components/trails";

/** Skeleton while the gifts load, in the columns of the finished page (design §5). */
export default function GiftsLoading() {
  return (
    <div
      data-wide
      className="flex flex-col gap-4"
      role="status"
      aria-label="Sto caricando la lista nozze"
    >
      <PageHeader
        title="Lista nozze"
        trail={TRAILS["/regali"]}
        help="/regali"
        className="mb-0 md:mb-0"
      />
      <div className="flex flex-col gap-4 xl:grid xl:grid-cols-[250px_minmax(0,1fr)_minmax(0,1fr)] xl:items-start xl:gap-6 min-[105rem]:grid-cols-[300px_minmax(0,1.6fr)_minmax(0,1fr)]">
        <Skeleton className="h-44 rounded-lg lg:rounded-xl xl:h-96" />
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:gap-6 xl:col-span-2 min-[105rem]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Skeleton className="h-96 rounded-lg lg:rounded-xl" />
          <Skeleton className="hidden h-96 rounded-xl lg:block" />
        </div>
      </div>
      <Arrive />
    </div>
  );
}
