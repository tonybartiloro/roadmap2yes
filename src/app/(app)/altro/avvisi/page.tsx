import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AlertsScreen } from "@/features/alerts/settings/AlertsScreen";
import { loadAlerts } from "@/features/alerts/settings/data";
import { createClient } from "@/lib/supabase/server";
import { OptionPage } from "../OptionPage";

export const metadata: Metadata = { title: "Avvisi sul telefono" };

/** A test alert waits at most 5 seconds for the push service; the page stays well within this. */
export const maxDuration = 30;

export default async function AlertsPage() {
  await connection();
  const data = await loadAlerts(await createClient());
  if (data.status === "hidden") redirect("/altro");
  return (
    <OptionPage title="Avvisi sul telefono" help="/altro/avvisi">
      {data.status === "ready" ? (
        <AlertsScreen publicKey={data.publicKey} devices={data.devices} />
      ) : (
        <section className="bg-card shadow-card rounded-lg p-4 lg:rounded-xl lg:p-5">
          <p className="font-semibold">Non è ancora disponibile</p>
          <p className="text-muted-foreground text-sm">Riprovate tra qualche minuto.</p>
        </section>
      )}
    </OptionPage>
  );
}
