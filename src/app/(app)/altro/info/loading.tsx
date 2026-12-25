import { Skeleton } from "@/components/Skeleton";
import { OptionPage } from "../OptionPage";

export default function InfoLoading() {
  return (
    <OptionPage title="Info" loading="Sto caricando">
      <Skeleton className="h-44 rounded-lg lg:rounded-xl" />
    </OptionPage>
  );
}
