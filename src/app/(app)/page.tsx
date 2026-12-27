import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState } from "@/components/EmptyState";
import { AlertsHomeSlot } from "@/features/alerts/home/AlertsHomeSlot";
import { emailHasFault, emailNotOff } from "@/components/email-status";
import { loadHomeData } from "@/features/home/data";
import { HomeScreen } from "@/features/home/HomeScreen";
import { LoadFailed } from "@/features/home/LoadFailed";
import { pageContext } from "@/features/home/server";
import { slotsOf } from "@/features/home/slots";
import type { HomeData } from "@/features/home/types";
import { getNow } from "@/lib/clock";
import { loadEmailState } from "@/lib/email";
import { classifyDbError } from "@/lib/supabase/errors";

export const metadata: Metadata = { title: "Home" };

/**
 * Home (design §6). Dynamic server component: session and clock from the request, data with the
 * user's JWT (RLS is the only authorization). Opening it registers the visit once per session.
 * The header and "Da fare adesso" are waited for; the boxes below stream in, each on its own.
 * A paused/unreachable service goes to the root boundary; any other failure shows "Riprova".
 */
export default async function HomePage() {
  const { db, userId, today } = await pageContext();

  let data: HomeData | null;
  let service: Awaited<ReturnType<typeof loadEmailState>>;
  try {
    [data, service] = await Promise.all([loadHomeData(db, userId, { today }), loadEmailState()]);
  } catch (error) {
    if (classifyDbError(error)) throw error;
    return <LoadFailed />;
  }
  if (!data) {
    return (
      <EmptyState
        title="Il tuo spazio non è ancora pronto."
        description="Finisci prima i passi iniziali: poi qui compare la tua home."
      />
    );
  }
  const email = emailHasFault(service) ? "fault" : emailNotOff(service) ? null : "off";
  const slots = {
    ...slotsOf(db, data, await getNow()),
    alerts: (
      <Suspense>
        <AlertsHomeSlot db={db} />
      </Suspense>
    ),
  };
  return <HomeScreen data={data} email={email} slots={slots} />;
}
