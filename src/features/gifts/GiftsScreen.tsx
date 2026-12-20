"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ErrorState } from "@/components/ErrorState";
import { HelpLink } from "@/components/HelpLink";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  giftsSummary,
  liveReservations,
  MAX_ITEMS,
  MAX_RECEIVED,
  type GiftItem,
  type GiftReceived,
} from "@/domain/gifts";
import { todayInRome } from "@/lib/dates/plain-date";
import { GiftsSummary } from "./GiftsSummary";
import { ItemsPanel } from "./ItemsPanel";
import { ReceivedPanel } from "./ReceivedPanel";
import { ReceivedSheet } from "./ReceivedSheet";
import type { ReservationsSnapshot } from "./types";
import { VisibilitySwitch } from "./VisibilitySwitch";

const NO_RESERVATIONS: ReservationsSnapshot = { ready: false, visible: false, rows: [] };

type Section = "items" | "received";

const HEADING = "text-2xl leading-8 font-semibold";
/** Active tab: bold + bar (like the nav bar); the inactive ones are regular and muted. */
const TAB =
  "h-11 flex-1 md:flex-none rounded-none border-b-2 border-transparent font-normal data-[state=active]:border-primary data-[state=active]:bg-background data-[state=active]:font-bold";
const HIDE_INACTIVE = "data-[state=inactive]:hidden lg:data-[state=inactive]:block";

function Header() {
  return (
    <div className="flex items-center justify-between gap-2">
      <h1 className={HEADING}>Lista nozze</h1>
      <HelpLink route="/regali" />
    </div>
  );
}

/** The gifts failed to load (also: schema not migrated yet): the error card with "Riprova". */
export function GiftsLoadFailure({ notMigrated = false }: { notMigrated?: boolean }) {
  const router = useRouter();
  return (
    <div className="flex flex-col gap-4" data-testid="gifts-error">
      <Header />
      <ErrorState
        title="Non riesco a caricare la lista nozze"
        description={
          notMigrated
            ? "La lista nozze non è ancora disponibile. Riprova tra qualche minuto."
            : "Quello che avevi salvato non è andato perso. Riprova."
        }
        onRetry={() => router.refresh()}
      />
    </div>
  );
}

/**
 * Lista nozze (design): header with "Aiuto", the summary, then "Lista" and "Ricevuti" as tabs on
 * mobile and two columns from 1024 px. Both panels stay mounted (the hidden one is only not shown).
 */
export function GiftsScreen({
  items,
  received,
  canWrite,
  suggestions,
  now,
  reservations = NO_RESERVATIONS,
}: {
  items: readonly GiftItem[];
  received: readonly GiftReceived[];
  canWrite: boolean;
  suggestions: readonly string[];
  /** ISO instant of the request: one `now` for server and client (no hydration drift). */
  now: string;
  /** The guests' choices and the switch (R-15); `ready: false` on the old schema (no switch). */
  reservations?: ReservationsSnapshot;
}) {
  const today = useMemo(() => todayInRome(new Date(now)), [now]);
  const summary = useMemo(() => giftsSummary(items, received), [items, received]);
  // Choices of deleted items stay in the rows (they come back with the item): never shown or counted
  const choices = useMemo(() => liveReservations(items, reservations.rows), [items, reservations]);
  const [tab, setTab] = useState<Section>("items");
  const [filter, setFilter] = useState(false);
  const [markFor, setMarkFor] = useState<{ itemId: string | null; n: number } | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [titleAsked, setTitleAsked] = useState(0);
  const receivedTitle = useRef<HTMLHeadingElement>(null);

  const liveItems = items.filter((i) => i.deletedAt === null).length;
  const liveReceived = summary.receivedCount;
  const empty = liveItems === 0 && liveReceived === 0;

  // The summary link: the tab is shown first, then the focus goes to its title (the filter's
  // announcement, "Mostro i regali da ringraziare: N", comes from ReceivedPanel).
  useEffect(() => {
    if (titleAsked > 0) receivedTitle.current?.focus();
  }, [titleAsked]);

  function showToThank() {
    setFilter(true);
    setTab("received");
    setTitleAsked((n) => n + 1);
  }

  function markReceived(itemId: string) {
    if (liveReceived >= MAX_RECEIVED) {
      toast.error("Hai raggiunto il massimo di 1.000 regali ricevuti.");
      return;
    }
    setMarkFor({ itemId, n: (markFor?.n ?? 0) + 1 });
  }

  function showReceived(receivedId: string) {
    setMarkFor(null);
    setFilter(false);
    setTab("received");
    setFocusId(receivedId);
  }

  return (
    <div className="flex flex-col gap-4 pb-12" data-testid="gifts-screen">
      <Header />
      {empty ? (
        <p className="text-muted-foreground text-lg">
          Qui tieni i regali che desiderate e quelli che arrivano: cosa è promesso, cosa è arrivato,
          da chi, e chi devi ancora ringraziare.
        </p>
      ) : (
        <GiftsSummary summary={summary} onShowToThank={showToThank} />
      )}

      {reservations.ready ? (
        <VisibilitySwitch
          visible={reservations.visible}
          canWrite={canWrite}
          liveCount={liveItems}
        />
      ) : null}

      <Tabs
        value={tab}
        onValueChange={(next) => setTab(next === "received" ? "received" : "items")}
        className="gap-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8"
      >
        <TabsList aria-label="Sezioni" className="h-14 w-full md:w-fit lg:hidden">
          <TabsTrigger value="items" className={TAB}>
            Lista
          </TabsTrigger>
          <TabsTrigger value="received" className={TAB}>
            Ricevuti
          </TabsTrigger>
        </TabsList>
        <TabsContent value="items" forceMount className={HIDE_INACTIVE}>
          <ItemsPanel
            items={items}
            received={received}
            reservations={choices}
            canWrite={canWrite}
            atLimit={liveItems >= MAX_ITEMS}
            receivedAtLimit={liveReceived >= MAX_RECEIVED}
            onMarkReceived={markReceived}
            onShowReceived={showReceived}
          />
        </TabsContent>
        <TabsContent value="received" forceMount className={HIDE_INACTIVE}>
          <section aria-labelledby="received-title" className="flex flex-col gap-3">
            <h2
              id="received-title"
              ref={receivedTitle}
              tabIndex={-1}
              className="text-xl font-semibold focus-visible:outline-none"
            >
              Ricevuti
            </h2>
            <ReceivedPanel
              items={items}
              received={received}
              canWrite={canWrite}
              suggestions={suggestions}
              today={today}
              partnerName="Il partner"
              filter={filter}
              onFilterChange={setFilter}
              focusReceivedId={focusId}
              onFocusHandled={() => setFocusId(null)}
            />
          </section>
        </TabsContent>
      </Tabs>

      {canWrite && markFor ? (
        <ReceivedSheet
          key={markFor.n}
          open
          onOpenChange={(open) => {
            if (!open) setMarkFor(null);
          }}
          initialItemId={markFor.itemId}
          items={items}
          received={received}
          reservations={choices}
          suggestions={suggestions}
          today={today}
          partnerName="Il partner"
          onView={showReceived}
        />
      ) : null}
    </div>
  );
}
