"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { ErrorState } from "@/components/ErrorState";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TRAILS } from "@/components/trails";
import {
  giftsSummary,
  liveReservations,
  MAX_ITEMS,
  MAX_RECEIVED,
  type GiftItem,
  type GiftReceived,
} from "@/domain/gifts";
import { todayInRome } from "@/lib/dates/plain-date";
import { cn } from "@/lib/utils";
import { GiftsSummary } from "./GiftsSummary";
import { ItemsPanel, type ItemsPanelHandle } from "./ItemsPanel";
import { ReceivedPanel } from "./ReceivedPanel";
import { ReceivedSheet } from "./ReceivedSheet";
import type { ReservationsSnapshot } from "./types";
import { VisibilitySwitch } from "./VisibilitySwitch";

const NO_RESERVATIONS: ReservationsSnapshot = { ready: false, visible: false, rows: [] };

type Section = "items" | "received";

const TAB = "flex-1 md:min-w-32";
const HIDE_INACTIVE = "min-w-0 data-[state=inactive]:hidden lg:data-[state=inactive]:block";
/** The header of the three states of the page: no margin of its own, the page spaces its blocks. */
const HEADER = "mb-0 md:mb-0";
/** As `AddButton`: a circle on phones, a pill with words from 768 px. */
const ADD = "shrink-0 md:w-auto md:px-[18px]";

function Header({ action }: { action?: React.ReactNode }) {
  return (
    <PageHeader
      title="Lista nozze"
      trail={TRAILS["/regali"]}
      help="/regali"
      action={action}
      className={HEADER}
    />
  );
}

/**
 * The "+" of the header: below 1024 px it adds what the open tab shows, from there a gift of the
 * list ("Ricevuti" has its own button in its column).
 */
function HeaderAdd({
  section,
  itemsAtLimit,
  receivedAtLimit,
  onAddItem,
  onAddReceived,
}: {
  section: Section;
  itemsAtLimit: boolean;
  receivedAtLimit: boolean;
  onAddItem: () => void;
  onAddReceived: () => void;
}) {
  return (
    <>
      <Button
        type="button"
        size="icon"
        aria-label="Aggiungi un regalo"
        aria-disabled={itemsAtLimit ? true : undefined}
        aria-describedby={itemsAtLimit ? "items-limit" : undefined}
        className={cn(ADD, itemsAtLimit && "opacity-50", section === "received" && "max-lg:hidden")}
        onClick={itemsAtLimit ? undefined : onAddItem}
      >
        <Plus aria-hidden className="size-6! md:size-5!" />
        <span className="hidden md:inline">Aggiungi</span>
      </Button>
      {section === "received" ? (
        <Button
          type="button"
          size="icon"
          aria-label="Segna un regalo ricevuto"
          disabled={receivedAtLimit}
          aria-describedby={receivedAtLimit ? "received-limit" : undefined}
          className={cn(ADD, "lg:hidden")}
          onClick={onAddReceived}
        >
          <Plus aria-hidden className="size-6! md:size-5!" />
          <span className="hidden md:inline">Segna un regalo ricevuto</span>
        </Button>
      ) : null}
    </>
  );
}

/** The gifts failed to load (also: schema not migrated yet): the error card with "Riprova". */
export function GiftsLoadFailure({ notMigrated = false }: { notMigrated?: boolean }) {
  const router = useRouter();
  return (
    <div data-wide className="flex flex-col gap-4" data-testid="gifts-error">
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
 * Lista nozze (design §5): header with "Aiuto" and "+", the numbers and the switch, then "Lista" and
 * "Ricevuti" as tabs below 1024 px and two columns from there; from 1280 px the numbers and the
 * switch are a third column at the left. Both panels stay mounted (the hidden one is only not shown).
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
  const itemsPanel = useRef<ItemsPanelHandle>(null);

  const liveItems = items.filter((i) => i.deletedAt === null).length;
  const liveReceived = summary.receivedCount;
  const empty = liveItems === 0 && liveReceived === 0;
  const hasSide = !empty || reservations.ready;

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

  /** `null`: from the header, no item chosen yet. */
  function markReceived(itemId: string | null) {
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
    <div data-wide className="flex flex-col gap-4 pb-12" data-testid="gifts-screen">
      <Header
        action={
          canWrite ? (
            <HeaderAdd
              section={tab}
              itemsAtLimit={liveItems >= MAX_ITEMS}
              receivedAtLimit={liveReceived >= MAX_RECEIVED}
              onAddItem={() => itemsPanel.current?.openNew()}
              onAddReceived={() => markReceived(null)}
            />
          ) : undefined
        }
      />
      {empty ? (
        <p className="text-muted-foreground text-lg">
          Qui tieni i regali che desiderate e quelli che arrivano: cosa è promesso, cosa è arrivato,
          da chi, e chi devi ancora ringraziare.
        </p>
      ) : null}

      <div
        className={cn(
          "flex flex-col gap-4 xl:grid xl:items-start xl:gap-6",
          hasSide &&
            "xl:grid-cols-[250px_minmax(0,1fr)_minmax(0,1fr)] min-[105rem]:grid-cols-[300px_minmax(0,1.6fr)_minmax(0,1fr)]",
        )}
      >
        {hasSide ? (
          <div className="flex min-w-0 flex-col gap-4">
            {empty ? null : <GiftsSummary summary={summary} onShowToThank={showToThank} />}
            {reservations.ready ? (
              <VisibilitySwitch
                visible={reservations.visible}
                canWrite={canWrite}
                liveCount={liveItems}
              />
            ) : null}
          </div>
        ) : null}

        <Tabs
          value={tab}
          onValueChange={(next) => setTab(next === "received" ? "received" : "items")}
          className={cn(
            "min-w-0 gap-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6",
            hasSide && "xl:col-span-2 min-[105rem]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]",
          )}
        >
          <TabsList aria-label="Sezioni" className="w-full md:w-fit lg:hidden">
            <TabsTrigger value="items" className={TAB}>
              Lista
            </TabsTrigger>
            <TabsTrigger value="received" className={TAB}>
              Ricevuti
            </TabsTrigger>
          </TabsList>
          <TabsContent value="items" forceMount className={HIDE_INACTIVE}>
            <ItemsPanel
              ref={itemsPanel}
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
              <ReceivedPanel
                title={
                  <h2
                    id="received-title"
                    ref={receivedTitle}
                    tabIndex={-1}
                    className="text-section lg:focus-visible:outline-none"
                  >
                    Ricevuti
                  </h2>
                }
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
      </div>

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
