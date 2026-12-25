import { Skeleton } from "@/components/Skeleton";
import { OptionPage } from "../OptionPage";

export default function AccountLoading() {
  return (
    <OptionPage title="Il tuo accesso" loading="Sto caricando il tuo accesso">
      <Skeleton className="h-72 rounded-lg lg:rounded-xl" />
      <Skeleton className="h-96 rounded-lg lg:rounded-xl" />
    </OptionPage>
  );
}
