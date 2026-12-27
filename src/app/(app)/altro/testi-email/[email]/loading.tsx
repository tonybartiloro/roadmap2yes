import { Skeleton } from "@/components/Skeleton";
import { TRAILS } from "@/components/trails";
import { OptionPage } from "../../OptionPage";

export default function EmailTextLoading() {
  return (
    <OptionPage
      title="Testi delle email"
      trail={TRAILS["/altro/testi-email/[email]"]}
      loading="Sto caricando"
    >
      <Skeleton className="h-12 rounded-lg lg:rounded-xl" />
      <Skeleton className="h-96 rounded-lg lg:rounded-xl" />
    </OptionPage>
  );
}
