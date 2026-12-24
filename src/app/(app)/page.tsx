import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState } from "@/components/EmptyState";
import { emailHasFault, emailNotOff } from "@/components/email-status";
import { Skeleton } from "@/components/Skeleton";
import { loadHomeData, type Db } from "@/features/home/data";
import { HomeScreen, type HomeSlots } from "@/features/home/HomeScreen";
import { LoadFailed } from "@/features/home/LoadFailed";
import { TasksRing } from "@/features/home/Rings";
import { SectionError } from "@/features/home/SectionError";
import {
  AnswersRingSection,
  AnswersTileSection,
  DaySection,
  InvitesTileSection,
  MoneyRingSection,
  MoneyTileSection,
  ThanksSection,
} from "@/features/home/sections";
import { pageContext } from "@/features/home/server";
import { loadMoney, loadPeople } from "@/features/home/box-data";
import type { HomeData } from "@/features/home/types";
import { getNow } from "@/lib/clock";
import { displayName } from "@/lib/display-name";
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
  return <HomeScreen data={data} email={email} slots={await slotsOf(db, data)} />;
}

const ringSkeleton = <Skeleton className="h-[152px] rounded-lg" />;
const tileSkeleton = <Skeleton className="h-80 rounded-xl" />;
const cardSkeleton = <Skeleton className="h-56 rounded-lg" />;

/** The boxes this viewer gets, started now and streamed as their reads arrive. */
async function slotsOf(db: Db, data: HomeData): Promise<HomeSlots> {
  const { access } = data;
  const value = data.reference.ok ? data.reference.data.value : null;
  const now = await getNow();
  // Read once, shared by every box that needs it; each box reports its own failure.
  const once = <T,>(load: () => Promise<T>) => {
    let promise: Promise<T> | undefined;
    return () => {
      if (!promise) {
        promise = load();
        promise.catch(() => undefined);
      }
      return promise;
    };
  };
  const people = once(() => loadPeople(db, now));
  const money = once(() => loadMoney(db));

  if (value && value.kind !== "none" && value.phase === "today") {
    return {
      day: (
        <Suspense fallback={cardSkeleton}>
          <DaySection db={db} date={value.date} people={access.readGuests ? people() : null} />
        </Suspense>
      ),
    };
  }
  if (value && value.kind === "definitive" && value.phase === "past") {
    return access.readGifts
      ? {
          thanks: (
            <Suspense fallback={ringSkeleton}>
              <ThanksSection db={db} />
            </Suspense>
          ),
        }
      : {};
  }

  const { steps, payments } = data;
  const couple = data.coupleName?.split(" & ") ?? [];
  const names = {
    first: couple[0] ?? null,
    second: couple[1] ?? (data.partnerJoined ? displayName({ label: data.partnerName }) : null),
  };
  const hasRings = access.readGuests || access.readBudget || access.readTasks;
  return {
    ...(hasRings
      ? {
          rings: (
            <>
              {access.readGuests ? (
                <Suspense fallback={ringSkeleton}>
                  <AnswersRingSection people={people()} />
                </Suspense>
              ) : null}
              {access.readBudget ? (
                <Suspense fallback={ringSkeleton}>
                  <MoneyRingSection money={money()} />
                </Suspense>
              ) : null}
              {!access.readTasks ? null : steps.ok ? (
                <TasksRing progress={steps.data.progress} />
              ) : (
                <SectionError title="Attività" compact />
              )}
            </>
          ),
        }
      : {}),
    ...(access.readGuests || access.readBudget
      ? {
          tiles: (
            <>
              {access.readGuests ? (
                <Suspense fallback={tileSkeleton}>
                  <AnswersTileSection people={people()} />
                </Suspense>
              ) : null}
              {access.readBudget ? (
                <Suspense fallback={tileSkeleton}>
                  <MoneyTileSection money={money()} payments={payments.ok ? payments.data : null} />
                </Suspense>
              ) : null}
              {access.readGuests ? (
                <Suspense fallback={null}>
                  <InvitesTileSection db={db} people={people()} couple={names} />
                </Suspense>
              ) : null}
            </>
          ),
        }
      : {}),
  };
}
