import type { ReactNode } from "react";
import { Gift, MailX, UserPlus } from "lucide-react";
import { NoticeRow } from "@/components/NoticeRow";
import { plural } from "@/components/format";
import { HomeDayCopy } from "@/features/day/HomeDayCopy";
import { PhotosCard } from "@/features/photos/home/PhotosCard";
import { PhotosNotices } from "@/features/photos/home/PhotosNotices";
import { Hero } from "./Hero";
import { heroView, showWelcome, type HeroState } from "./model";
import { NewsRow } from "./NewsRow";
import { Rise } from "./Rise";
import { SectionError } from "./SectionError";
import { PaymentsCard } from "./Tiles";
import { AutoDoneRow, TodoCard } from "./TodoCard";
import type { HomeData } from "./types";
import { WelcomeCard } from "./WelcomeCard";

/** What the app says about its emails (`loadEmailState`). */
export type EmailNotice = "off" | "fault" | null;

/**
 * The boxes that load on their own, each already wrapped in its `Suspense` by the page. `null` or
 * absent = not for this viewer (no permission): the others widen.
 */
export interface HomeSlots {
  readonly rings?: ReactNode;
  readonly tiles?: ReactNode;
  readonly day?: ReactNode;
  readonly thanks?: ReactNode;
  /** "Volete sapere subito chi risponde?" (FEAT-2026-039): it decides by itself whether to show. */
  readonly alerts?: ReactNode;
}

/**
 * The Home (design §6). One column on the phone; from 768 px the header beside "Da fare adesso";
 * on a computer 12 columns. The order in the page is the reading order of the phone.
 */
export function HomeScreen({
  data,
  email = null,
  slots = {},
}: {
  data: HomeData;
  email?: EmailNotice;
  slots?: HomeSlots;
}) {
  const view = data.reference.ok ? heroView(data.reference.data) : undefined;
  const state: HeroState | undefined = view?.state;
  const special = state === "today" || state === "after";
  const noDate = state === "none";
  const welcome = !special && showWelcome(data.visit, data.mySlot);
  const payments = data.payments.ok ? data.payments.data : null;
  const invite = !data.partnerJoined && data.access.invite && !special;
  const photos = data.photos?.card ?? null;
  // on the day, with the photos beside the header, "La giornata" goes under it
  const dayBelow = state === "today" && photos !== null;

  return (
    <Rise className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2 md:gap-3.5 lg:grid-cols-12 lg:gap-4">
      {/* before the day the photos card makes the column tall: the header keeps its own height */}
      <div className={`grid min-w-0 lg:col-span-7 ${photos && !special ? "md:self-start" : ""}`}>
        <Hero names={data.coupleName} {...(view ? { view } : {})} />
      </div>

      {email && state !== "today" ? (
        <div role="status" className="col-span-full min-w-0 md:-order-1">
          {email === "fault" ? (
            <NoticeRow
              tone="fault"
              icon={<MailX />}
              title="Le email non partono."
              href="/altro/servizio-email"
              actionLabel="Controlla"
            />
          ) : (
            <NoticeRow
              icon={<MailX />}
              title="Le email sono spente"
              detail="I promemoria li trovi solo qui nell'app."
            />
          )}
        </div>
      ) : null}

      <PhotosNotices notices={data.photos?.notices ?? []} />

      {/* keeps the copy of the wedding day fresh and, near the day, offers it */}
      <HomeDayCopy daysLeft={daysToTheDay(data)} className="col-span-full" />

      {special ? null : slots.alerts}

      {/* on the day and after, what is beside the header takes its height */}
      <div
        className={`flex min-w-0 flex-col gap-3 md:gap-3.5 lg:col-span-5 lg:gap-4 ${dayBelow ? "lg:row-span-2 lg:self-start" : special && !photos ? "lg:*:flex-1" : state === "after" ? "lg:*:last:flex-1" : ""}`}
      >
        {view ? null : <SectionError title="Non riesco a mostrarti il conto alla rovescia" />}
        {welcome ? (
          <WelcomeCard userId={data.userId} name={data.myName} partnerName={data.partnerName} />
        ) : null}
        {photos ? <PhotosCard card={photos} /> : null}
        {state === "today" ? (
          dayBelow ? null : (
            slots.day
          )
        ) : state === "after" ? (
          <>
            {slots.thanks}
            <OpenPayments data={data} />
          </>
        ) : !data.access.readTasks ? null : data.steps.ok ? (
          <div className="grid flex-1">
            <TodoCard
              steps={data.steps.data}
              partnerName={data.partnerName}
              today={data.today}
              canWrite={data.access.writeTasks}
            />
          </div>
        ) : (
          <SectionError title="Non riesco a mostrarti il prossimo passo" />
        )}
      </div>

      {dayBelow ? <div className="grid min-w-0 lg:col-span-7">{slots.day}</div> : null}

      {special ? null : (
        <>
          {slots.rings ? (
            <div
              className={`col-span-full grid min-w-0 auto-cols-fr grid-flow-col gap-2.5 max-[319px]:grid-flow-row ${noDate ? "lg:gap-4" : "lg:hidden"}`}
            >
              {slots.rings}
            </div>
          ) : null}
          {slots.tiles && !noDate ? (
            <div className="col-span-full hidden min-w-0 auto-cols-fr grid-flow-col gap-4 lg:grid">
              {slots.tiles}
            </div>
          ) : null}

          {invite ? (
            <NoticeRow
              className="col-span-full"
              icon={<UserPlus />}
              title={`Invita ${data.partnerName}`}
              detail="Così vedete insieme date, invitati e spese"
              href="/altro/invito"
            />
          ) : null}
          {data.access.readTasks && data.steps.ok ? (
            <AutoDoneRow userId={data.userId} ids={data.steps.data.closedByApp} />
          ) : null}
          {welcome ? null : data.news.ok ? (
            data.news.data === null || (invite && data.news.data.length === 0) ? null : (
              <NewsRow className="col-span-full" items={data.news.data} />
            )
          ) : (
            <div className="col-span-full">
              <SectionError title="Non riesco a mostrarti le novità" />
            </div>
          )}

          {!data.access.readBudget ? null : !data.payments.ok ? (
            <div className="col-span-full">
              <SectionError title="Non riesco a mostrarti i pagamenti" />
            </div>
          ) : payments && payments.upcoming.length > 0 ? (
            // on a computer they are inside "Soldi"
            <PaymentsCard
              className={`col-span-full ${noDate ? "" : "lg:hidden"}`}
              title="Pagamenti vicini"
              payments={payments.upcoming}
            />
          ) : null}
        </>
      )}
    </Rise>
  );
}

/** Days to a chosen date; `null` otherwise. */
function daysToTheDay(data: HomeData): number | null {
  const value = data.reference.ok ? data.reference.data.value : null;
  return value && value.kind === "definitive" ? value.days : null;
}

/** After the wedding: only what is still to pay. */
function OpenPayments({ data }: { data: HomeData }) {
  if (!data.access.readBudget) return null;
  if (!data.payments.ok) return <SectionError title="Non riesco a mostrarti i pagamenti" />;
  const { open } = data.payments.data;
  return open.length > 0 ? <PaymentsCard title="Ancora da pagare" payments={open} /> : null;
}

/** "Da ringraziare: 3 regali", after the wedding. */
export function ThanksRow({ count }: { count: number }) {
  return (
    <NoticeRow
      icon={<Gift />}
      title={
        count > 0
          ? `Da ringraziare: ${plural(count, "regalo", "regali")}`
          : "Regali: avete ringraziato tutti"
      }
      href="/regali"
    />
  );
}
