import { Skeleton } from "@/components/Skeleton";
import { OptionPage } from "../OptionPage";

export default function ProfilesLoading() {
  return (
    <OptionPage title="Profili" loading="Sto caricando i profili">
      <Skeleton className="h-80 rounded-lg lg:rounded-xl" />
      <Skeleton className="h-80 rounded-lg lg:rounded-xl" />
    </OptionPage>
  );
}
