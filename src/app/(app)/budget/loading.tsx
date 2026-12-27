import { Arrive } from "@/components/motion/PageMotion";
import { Skeleton } from "@/components/Skeleton";

/** The shape of Soldi while it loads: header, total and payments, categories and detail. */
export default function BudgetLoading() {
  return (
    <div
      data-wide
      className="flex flex-col gap-4"
      role="status"
      aria-label="Sto caricando la pagina Soldi"
    >
      <Skeleton className="h-12 w-32" />
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_284px] xl:grid-cols-[minmax(0,1fr)_340px]">
        <Skeleton className="h-[440px] rounded-xl lg:h-[408px]" />
        {/* "Fornitori", which a computer has over the categories */}
        <Skeleton className="h-14 rounded-xl lg:hidden" />
        <Skeleton className="h-40 rounded-xl lg:h-[408px]" />
      </div>
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <Skeleton className="hidden h-[76px] rounded-xl lg:block" />
          <Skeleton className="h-80 rounded-xl" />
        </div>
        <Skeleton className="hidden h-96 rounded-xl lg:block" />
      </div>
      <Arrive />
    </div>
  );
}
