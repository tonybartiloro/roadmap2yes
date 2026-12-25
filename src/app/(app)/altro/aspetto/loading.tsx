import { Skeleton } from "@/components/Skeleton";
import { OptionPage } from "../OptionPage";

export default function AspettoLoading() {
  return (
    <OptionPage title="Aspetto" loading="Sto caricando i temi">
      <Skeleton className="h-12 rounded-lg lg:rounded-xl" />
      <Skeleton className="h-64 rounded-lg lg:rounded-xl" />
    </OptionPage>
  );
}
