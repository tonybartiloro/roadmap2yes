import { Arrive } from "@/components/motion/PageMotion";
import { PageHeader } from "@/components/PageHeader";
import { Skeleton } from "@/components/Skeleton";
import { TRAILS } from "@/components/trails";

/** Skeleton while the page loads, in the columns of the finished one. */
export default function WeddingPageLoading() {
  return (
    <div className="flex flex-col" role="status" aria-label="Sto caricando la pagina" data-wide="">
      <PageHeader
        title="La pagina del matrimonio"
        trail={TRAILS["/invitati/pagina"]}
        help="/invitati/pagina"
      />
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start lg:gap-6 xl:grid-cols-[minmax(0,1fr)_440px]">
        <Skeleton className="h-[34rem] rounded-lg lg:rounded-xl" />
        <Skeleton className="hidden h-96 rounded-xl lg:block" />
      </div>
      <Arrive />
    </div>
  );
}
