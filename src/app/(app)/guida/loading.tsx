import { Arrive } from "@/components/motion/PageMotion";
import { Skeleton } from "@/components/Skeleton";
import { AddressBreadcrumbs } from "@/components/use-trail";

/** Skeleton of a page of the Guide: title and text card. Title and index stay (layout). */
export default function GuideLoading() {
  return (
    <div
      className="flex w-full max-w-[37rem] flex-col gap-4 lg:max-w-[39rem]"
      role="status"
      aria-label="Sto caricando"
    >
      <div>
        <AddressBreadcrumbs className="lg:hidden" />
        <Skeleton className="h-12 w-48" />
      </div>
      <Skeleton className="h-96 rounded-lg lg:rounded-xl" />
      <Arrive />
    </div>
  );
}
