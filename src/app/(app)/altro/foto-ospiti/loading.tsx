import { Skeleton } from "@/components/Skeleton";
import { OptionPage } from "../OptionPage";

export default function PhotoOptionsLoading() {
  return (
    <OptionPage title="Foto degli ospiti" loading="Sto caricando">
      <Skeleton className="h-40 rounded-lg lg:rounded-xl" />
      <Skeleton className="h-96 rounded-lg lg:rounded-xl" />
    </OptionPage>
  );
}
