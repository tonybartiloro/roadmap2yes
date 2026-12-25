import { Skeleton } from "@/components/Skeleton";
import { OptionPage } from "../OptionPage";

export default function PromemoriaLoading() {
  return (
    <OptionPage title="Promemoria email" loading="Sto caricando">
      <Skeleton className="h-52 rounded-lg lg:rounded-xl" />
    </OptionPage>
  );
}
