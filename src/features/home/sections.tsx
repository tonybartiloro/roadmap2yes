import "server-only";
import type { ReactNode } from "react";
import { classifyDbError } from "@/lib/supabase/errors";
import type { Db } from "./data";
import { ThanksRow } from "./HomeScreen";
import { AnswersRing, MoneyRing } from "./Rings";
import { SectionError } from "./SectionError";
import { InvitesTile } from "./InvitesTile";
import { AnswersTile, DayCard, MoneyTile } from "./Tiles";
import {
  answersOf,
  loadDay,
  loadInvitesTile,
  loadToThank,
  type MoneyData,
  type People,
} from "./box-data";
import type { PaymentsData } from "./types";
import type { PlainDate } from "@/lib/dates/plain-date";

/**
 * Server side of the boxes that stream in: each waits for its own read and, if it fails, shows its
 * own card with "Riprova". An outage of the service is not swallowed (root boundary).
 */
async function guarded(
  title: string,
  draw: () => Promise<ReactNode>,
  compact = false,
): Promise<ReactNode> {
  try {
    return await draw();
  } catch (error) {
    const infra = classifyDbError(error instanceof Error ? (error.cause ?? error) : error);
    if (infra) throw error;
    return <SectionError title={title} compact={compact} />;
  }
}

export function AnswersRingSection({ people }: { people: Promise<People> }) {
  return guarded("Risposte", async () => <AnswersRing data={answersOf(await people)} />, true);
}

/**
 * `payments` also carries what is committed in Soldi: without it the figure could be wrong, so
 * the money boxes show their error instead.
 */
export function MoneyRingSection({
  money,
  payments,
}: {
  money: Promise<MoneyData>;
  payments: PaymentsData | null;
}) {
  if (!payments) return <SectionError title="Soldi" compact />;
  return guarded(
    "Soldi",
    async () => <MoneyRing data={await money} committed={payments.committed} />,
    true,
  );
}

export function AnswersTileSection({ people }: { people: Promise<People> }) {
  return guarded("Non riesco a mostrarti le risposte", async () => (
    <AnswersTile data={answersOf(await people)} />
  ));
}

export function MoneyTileSection({
  money,
  payments,
}: {
  money: Promise<MoneyData>;
  payments: PaymentsData | null;
}) {
  if (!payments) return <SectionError title="Non riesco a mostrarti i soldi" />;
  return guarded("Non riesco a mostrarti i soldi", async () => (
    <MoneyTile data={await money} payments={payments} />
  ));
}

export function InvitesTileSection({
  db,
  people,
  couple,
}: {
  db: Db;
  people: Promise<People>;
  couple: { first: string | null; second: string | null };
}) {
  return guarded("Non riesco a mostrarti gli inviti", async () => {
    const data = await loadInvitesTile(db, await people, couple);
    // from 1200 px only; a database without invitations has no box
    return data ? (
      <div className="hidden min-w-0 flex-col min-[1200px]:flex [&>section]:flex-1">
        <InvitesTile data={data} />
      </div>
    ) : null;
  });
}

export function DaySection({
  db,
  date,
  people,
}: {
  db: Db;
  date: PlainDate;
  people: Promise<People> | null;
}) {
  return guarded("Non riesco a mostrarti la giornata", async () => (
    <DayCard data={await loadDay(db, date, people)} />
  ));
}

export function ThanksSection({ db }: { db: Db }) {
  return guarded("Non riesco a mostrarti i regali", async () => (
    <ThanksRow count={await loadToThank(db)} />
  ));
}
