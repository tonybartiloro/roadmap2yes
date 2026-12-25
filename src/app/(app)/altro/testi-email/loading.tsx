import { Skeleton } from "@/components/Skeleton";
import { OptionPage } from "../OptionPage";

export default function EmailTextsLoading() {
  return (
    <OptionPage title="Testi delle email" loading="Sto caricando">
      <Skeleton className="h-80 rounded-lg lg:rounded-xl" />
      <Skeleton className="h-40 rounded-lg lg:rounded-xl" />
    </OptionPage>
  );
}
