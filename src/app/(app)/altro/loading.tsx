import { Arrive } from "@/components/motion/PageMotion";
import { Skeleton } from "@/components/Skeleton";

/** Skeleton of the Altro index (the shared `(app)/loading.tsx` is the Home's). */
export default function AltroLoading() {
  return (
    <div data-wide className="flex flex-col gap-4" role="status" aria-label="Sto caricando">
      <Skeleton className="h-12 w-40" />
      <div className="grid grid-cols-2 gap-3 lg:hidden">
        <Skeleton className="h-28 rounded-lg" />
        <Skeleton className="h-28 rounded-lg" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-64 rounded-lg lg:rounded-xl" />
        <Skeleton className="hidden h-64 rounded-xl lg:block" />
        <Skeleton className="hidden h-64 rounded-xl lg:block" />
      </div>
      <Arrive />
    </div>
  );
}
