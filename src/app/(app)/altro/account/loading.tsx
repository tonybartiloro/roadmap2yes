"use client";

import { useSearchParams } from "next/navigation";
import { Skeleton } from "@/components/Skeleton";
import { OptionPage } from "../OptionPage";

export default function AccountLoading() {
  // A forced code change keeps the person here: no way back to offer, as in the page.
  const forced = useSearchParams().get("obbligatorio") === "1";
  return (
    <OptionPage
      title="Il tuo accesso"
      loading="Sto caricando il tuo accesso"
      {...(forced ? { trail: null } : {})}
    >
      <Skeleton className="h-72 rounded-lg lg:rounded-xl" />
      <Skeleton className="h-96 rounded-lg lg:rounded-xl" />
    </OptionPage>
  );
}
