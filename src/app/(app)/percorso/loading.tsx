import { Arrive } from "@/components/motion/PageMotion";
import { PageHeader } from "@/components/PageHeader";
import { Skeleton } from "@/components/Skeleton";

/** The Percorso while it loads: the same band and columns as the page. */
export default function Loading() {
  return (
    <div
      className="flex flex-col gap-4"
      aria-busy="true"
      aria-live="polite"
      data-testid="percorso-loading"
      data-wide=""
    >
      <div>
        <PageHeader
          title="Percorso"
          help="/percorso"
          action={<Skeleton className="size-11 rounded-full md:w-[126px]" />}
        />
        <Skeleton className="h-24 w-full rounded-lg lg:h-[66px] lg:rounded-xl" />
        <Skeleton className="mt-3 h-12 rounded-full lg:hidden" />
      </div>
      <p className="sr-only">Sto caricando il Percorso…</p>
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_350px] lg:items-start xl:grid-cols-[230px_minmax(0,1fr)_350px] min-[105rem]:grid-cols-[280px_minmax(0,1fr)_440px]">
        <Skeleton className="hidden h-72 rounded-xl xl:block" />
        <div className="flex flex-col gap-4">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="ml-8 h-48 rounded-xl" />
          <Skeleton className="h-6 w-40" />
          <Skeleton className="ml-8 h-32 rounded-xl" />
        </div>
        <Skeleton className="hidden h-96 rounded-xl lg:block" />
      </div>
      <Arrive />
    </div>
  );
}
