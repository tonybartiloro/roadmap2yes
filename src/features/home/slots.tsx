import "server-only";
import { Suspense } from "react";
import { Skeleton } from "@/components/Skeleton";
import { loadMoney, loadPeople } from "./box-data";
import type { Db } from "./data";
import type { HomeSlots } from "./HomeScreen";
import { heroState } from "./model";
import { TasksRing } from "./Rings";
import { SectionError } from "./SectionError";
import {
  AnswersRingSection,
  AnswersTileSection,
  DaySection,
  InvitesTileSection,
  MoneyRingSection,
  MoneyTileSection,
  ThanksSection,
} from "./sections";
import type { HomeData } from "./types";

const ringSkeleton = <Skeleton className="h-[152px] rounded-lg" />;
const tileSkeleton = <Skeleton className="h-80 rounded-xl" />;
const cardSkeleton = <Skeleton className="h-56 rounded-lg" />;

/**
 * The boxes this viewer gets in this state (design §6), started now and streamed as their reads
 * arrive. What is not shown is not read.
 */
export function slotsOf(db: Db, data: HomeData, now: Date): HomeSlots {
  const { access } = data;
  const value = data.reference.ok ? data.reference.data.value : null;
  const state = value ? heroState(value) : null;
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

  if (value && value.kind !== "none" && state === "today") {
    return {
      day: (
        <Suspense fallback={cardSkeleton}>
          <DaySection db={db} date={value.date} people={access.readGuests ? people() : null} />
        </Suspense>
      ),
    };
  }
  if (state === "after") {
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
  const hasRings = access.readGuests || access.readBudget || access.readTasks;
  // with no date a computer shows the rings in place of the boxes
  const hasTiles = state !== "none" && (access.readGuests || access.readBudget);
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
                  <MoneyRingSection money={money()} payments={payments.ok ? payments.data : null} />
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
    ...(hasTiles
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
                <Suspense
                  fallback={<div className="hidden min-[1200px]:block">{tileSkeleton}</div>}
                >
                  <InvitesTileSection db={db} people={people()} couple={data.inviteNames} />
                </Suspense>
              ) : null}
            </>
          ),
        }
      : {}),
  };
}
