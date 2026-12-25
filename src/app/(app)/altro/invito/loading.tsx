import { Skeleton } from "@/components/Skeleton";
import { OptionPage } from "../OptionPage";

export default function InviteLoading() {
  return (
    <OptionPage title="Invito al partner" loading="Sto caricando l'invito">
      <Skeleton className="h-24 rounded-lg lg:rounded-xl" />
      <Skeleton className="h-72 rounded-lg lg:rounded-xl" />
    </OptionPage>
  );
}
