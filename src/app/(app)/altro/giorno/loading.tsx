import { Skeleton } from "@/components/Skeleton";
import { OptionPage } from "../OptionPage";

export default function WeddingDayLoading() {
  return (
    <OptionPage title="Il giorno del matrimonio" loading="Sto caricando">
      <Skeleton className="h-44 rounded-lg lg:rounded-xl" />
    </OptionPage>
  );
}
