import { Skeleton } from "@/components/Skeleton";
import { OptionPage } from "../OptionPage";

export default function SettingsLoading() {
  return (
    <OptionPage title="Impostazioni nozze" loading="Sto caricando le impostazioni">
      <Skeleton className="h-64 rounded-lg lg:rounded-xl" />
      <Skeleton className="h-64 rounded-lg lg:rounded-xl" />
      <Skeleton className="h-48 rounded-lg lg:rounded-xl" />
    </OptionPage>
  );
}
