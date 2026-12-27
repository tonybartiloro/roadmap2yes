import { Skeleton } from "@/components/Skeleton";
import { OptionPage } from "../OptionPage";

export default function AlertsLoading() {
  return (
    <OptionPage title="Avvisi sul telefono" loading="Sto caricando">
      <Skeleton className="h-44 rounded-lg lg:rounded-xl" />
    </OptionPage>
  );
}
