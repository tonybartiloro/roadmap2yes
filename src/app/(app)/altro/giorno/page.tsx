import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { loadDayData } from "@/features/day/page/data";
import { PrepareScreen } from "@/features/day/prepare/PrepareScreen";
import { getNow } from "@/lib/clock";
import { createClient } from "@/lib/supabase/server";
import { OptionPage } from "../OptionPage";

export const metadata: Metadata = { title: "Il giorno del matrimonio" };

export default async function WeddingDayPage() {
  await connection();
  const now = await getNow();
  const data = await loadDayData(await createClient(), now);
  if (!data) redirect("/altro");
  return (
    <OptionPage title="Il giorno del matrimonio">
      <PrepareScreen data={data} now={now} />
    </OptionPage>
  );
}
