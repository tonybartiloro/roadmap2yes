import { useEffect, useRef, useState } from "react";
import { TriangleAlert, UsersRound, X } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { Chip } from "@/components/Chip";
import { SideColumn, useWide } from "@/components/SideColumn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { activeFilterCount, isEmptyList, NO_FILTERS, partyCount } from "@/domain/guests";
import { SendMenu } from "@/features/invites/couple/SendMenu";
import { DateNotice } from "@/features/rsvp/DateNotice";
import { DietSummary } from "@/features/rsvp/DietSummary";
import { DeadlineRow, PresenceCard, YesDetail } from "@/features/rsvp/PresenceCard";
import { PanelContent } from "@/features/timeline/PanelContent";
import { cn } from "@/lib/utils";
import { FilterChips, FiltersSheet } from "./FiltersSheet";
import { ActionMenu } from "./GroupHeader";
import { FlatList, GroupedList } from "./GuestList";
import { PERSON_TITLE_ID, PersonPanel } from "./PersonPanel";
import type { PeoplePaneProps } from "./screen-types";
import { PeopleNumber, PeopleTotals, SideSummary } from "./Summary";
import { COLLAPSE_ABOVE, fullName } from "./view";

/** The "Altro" button: `GuestsScreen` sends the focus back to it when a selection ends. */
export const MENU_ID = "guests-menu";

const CARD = "bg-card shadow-card rounded-[24px]";

/** "Persone": summary, search, filters and the list; on a computer the chosen person at the right. */
export function PeoplePane({
  model,
  partners,
  canWrite,
  rsvp,
  filters,
  onFilters,
  list,
  handlers,
  personId,
  keptId,
  onPerson,
  personRsvp,
  presenceOf,
  focusChosenRef,
  menu,
  send,
  selection,
  openSheet,
  askDelete,
  emptyExtra,
  searchOpen,
  onCloseSearch,
}: PeoplePaneProps) {
  const wide = useWide();
  const filtersButton = useRef<HTMLButtonElement>(null);
  const presenceTitleRef = useRef<HTMLHeadingElement>(null);
  const [openPanel, setOpenPanel] = useState<"side" | "diet" | null>(null);
  const [details, setDetails] = useState(false);
  const {
    groups,
    live,
    liveTables,
    tableLabels,
    visible,
    total,
    shownCounts,
    bySide,
    shownParty,
    overLine,
    counts,
    deadlineRow,
    canSetDeadline,
    canWriteRsvp,
    noticeCount,
    diet,
    filtered,
    partyReady,
    partyNoTable,
    filtering,
    byRecipient,
    flat,
    groupNames,
    sections,
    canFilterToSend,
  } = model;

  // The column shows the chosen person while in the list; else the one already there; else the
  // first one. After a delete, the next one. Only the choice of whoever is at this screen changes
  // it: not a person the partner adds, and not a filter that a save just emptied of them.
  const order = filtering && !byRecipient ? flat : sections.flatMap((s) => s.members);
  const [shownId, setShownId] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const chosen = order.findIndex((g) => g.id === personId);
  const found = chosen >= 0 ? chosen : order.findIndex((g) => g.id === shownId);
  const deleted = shownId !== null && !live.some((g) => g.id === shownId);
  const kept = keptId !== null && keptId === personId ? live.find((g) => g.id === keptId) : null;
  const current =
    kept ?? order[found >= 0 ? found : deleted ? Math.min(at, order.length - 1) : 0] ?? null;
  const index = current ? order.findIndex((g) => g.id === current.id) : -1;
  if (index >= 0 && index !== at) setAt(index);
  if (current && current.id !== shownId) setShownId(current.id);
  useEffect(() => {
    if (!focusChosenRef.current || !current) return;
    // wait for the list without the deleted person
    const row = document.querySelector<HTMLElement>(`button[data-guest-id="${current.id}"]`);
    if (current.id === focusChosenRef.current || !row) return;
    focusChosenRef.current = null;
    row.focus();
  }, [current, focusChosenRef]);

  if (isEmptyList(live)) {
    return (
      <>
        <EmptyState
          icon={<UsersRound className="size-8" />}
          title="Ancora nessun invitato"
          description="Aggiungili uno alla volta."
          action={
            canWrite ? (
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  type="button"
                  onClick={() => openSheet({ kind: "guest", guest: null, groupId: null })}
                >
                  Aggiungi invitato
                </Button>
                {emptyExtra}
              </div>
            ) : undefined
          }
        />
        {selection}
      </>
    );
  }

  // nothing is sent while selecting (design §6)
  const sendNow = handlers.selecting ? [] : send;
  const hasLinks = rsvp?.snapshot.links.some((l) => l.revokedAt === null) ?? false;
  const dietSummary = (inRow: boolean) =>
    diet ? (
      <DietSummary
        summary={diet}
        onShowInList={() => {
          setDetails(false);
          onFilters({ ...filters, withDiet: true });
        }}
        inList={filters.withDiet}
        {...(inRow
          ? {
              inRow: true,
              open: openPanel === "diet",
              onOpenChange: (open: boolean) => setOpenPanel(open ? "diet" : null),
            }
          : {})}
      />
    ) : null;
  const personGroup = current?.groupId ? groups.find((g) => g.id === current.groupId) : undefined;
  const seatText = () => {
    if (!current || !tableLabels) return null;
    const label = current.tableId ? tableLabels.get(current.tableId) : undefined;
    if (!label) return "Senza tavolo";
    return current.seat ? `${label}, posto ${current.seat}` : label;
  };
  const quick = [
    {
      label: "In attesa",
      show: Boolean(counts),
      on: visible.presence === "pending",
      next: { presence: filters.presence === "pending" ? null : ("pending" as const) },
    },
    {
      label: "Senza tavolo",
      show: liveTables.length > 0,
      on: visible.tableId === "none",
      next: { tableId: filters.tableId === "none" ? null : "none" },
    },
    {
      label: "Con diete",
      show: Boolean(diet),
      on: visible.withDiet,
      next: { withDiet: !filters.withDiet },
    },
    {
      label: "Inviti da mandare",
      show: canFilterToSend,
      on: visible.link === "to_send",
      next: { link: filters.link === "to_send" ? null : ("to_send" as const) },
    },
  ].filter((q) => q.show);

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px] min-[80rem]:grid-cols-[minmax(0,1fr)_380px] min-[105rem]:grid-cols-[320px_minmax(0,1fr)_380px]">
      <div
        className="min-[105rem]:bg-card min-[105rem]:shadow-card relative flex flex-col gap-4 md:gap-0 lg:col-span-2 min-[105rem]:col-span-1 min-[105rem]:rounded-[24px] min-[105rem]:[&>section]:shadow-none"
        data-testid="guests-summary"
      >
        <PresenceCard
          counts={rsvp ? counts : null}
          hasLinks={hasLinks}
          presence={visible.presence}
          onPresenceChange={(presence) => onFilters({ ...filters, presence })}
          {...(rsvp?.canWrite ? { onSendLinks: () => openSheet({ kind: "queue" }) } : {})}
          {...(deadlineRow ? { deadline: deadlineRow } : {})}
          titleRef={presenceTitleRef}
          {...(canSetDeadline ? { onDeadline: () => openSheet({ kind: "deadline" }) } : {})}
          {...(counts ? { onDetails: () => setDetails(true) } : {})}
          action={sendNow.length > 0}
          lead={<PeopleNumber total={total} shown={shownCounts} partyOnly={shownParty} />}
          extra={
            <div className={counts ? "hidden md:contents" : "contents"}>
              <SideSummary
                bySide={bySide}
                partners={partners}
                open={openPanel === "side"}
                onOpenChange={(open) => setOpenPanel(open ? "side" : null)}
              />
              {dietSummary(true)}
            </div>
          }
        />
        <SendMenu
          choices={sendNow}
          className="md:absolute md:top-[18px] md:right-5 min-[105rem]:static min-[105rem]:mx-5 min-[105rem]:mb-[18px] min-[105rem]:w-auto"
        />
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        {rsvp ? (
          <DateNotice
            count={noticeCount}
            chosenAt={rsvp.snapshot.dateChosenAt ?? null}
            canWrite={canWriteRsvp}
            onFocusTarget={() => presenceTitleRef.current?.focus()}
          />
        ) : null}
        {overLine ? (
          <p className="text-destructive flex items-center gap-1.5 text-base font-semibold">
            <TriangleAlert aria-hidden className="size-4 shrink-0" />
            {overLine}
          </p>
        ) : null}
        {rsvp && !rsvp.canWrite ? (
          <p className="text-muted-foreground text-base">Serve il permesso di modifica.</p>
        ) : null}

        <div className="md:bg-card md:shadow-card @container flex min-w-0 flex-col gap-3 md:gap-0 md:overflow-hidden md:rounded-[24px]">
          <div className="flex flex-wrap items-center gap-2 md:px-5 md:pt-[18px] md:pb-3.5">
            <div
              role="search"
              className={cn(
                "flex min-w-0 basis-full items-center gap-2 md:order-1 md:flex-1 md:basis-0",
                !searchOpen && filters.query === "" && "max-md:hidden",
              )}
            >
              <Label htmlFor="guest-search" className="sr-only">
                Cerca per nome
              </Label>
              <Input
                id="guest-search"
                type="search"
                placeholder="Cerca per nome"
                autoComplete="off"
                value={filters.query}
                onChange={(event) => onFilters({ ...filters, query: event.target.value })}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="shrink-0 md:hidden"
                aria-label="Chiudi la ricerca"
                onClick={onCloseSearch}
              >
                <X aria-hidden />
              </Button>
            </div>
            <div className="shrink-0 md:order-2 [&>button]:rounded-full max-md:[&>button]:px-3.5">
              <FiltersSheet
                filters={visible}
                onChange={onFilters}
                groups={groups}
                tables={liveTables}
                partners={partners}
                matchCount={filtered.length}
                rsvp={rsvp !== undefined}
                triggerRef={filtersButton}
                partyReady={partyReady}
              />
            </div>
            <div
              // phone: tighter chips so that a clear part of the third shows; a sliver at the edge fades away
              className="flex min-w-0 flex-1 [scrollbar-width:none] gap-1.5 overflow-x-auto p-0.5 max-md:[mask-image:linear-gradient(to_right,black_calc(100%-20px),transparent)] max-md:pr-5 md:order-4 md:basis-full md:flex-wrap md:gap-2 md:overflow-visible md:p-0 max-md:[&>button]:px-2.5"
              data-testid="quick-filters"
            >
              <Chip
                pressed={activeFilterCount(visible, rsvp !== undefined) === 0}
                onPressedChange={() => onFilters({ ...NO_FILTERS, query: filters.query })}
              >
                Tutti
              </Chip>
              {quick.map((q) => (
                <Chip
                  key={q.label}
                  pressed={q.on}
                  onPressedChange={() => onFilters({ ...filters, ...q.next })}
                >
                  {q.label}
                </Chip>
              ))}
            </div>
            <div className="shrink-0 md:order-3 [&_button]:rounded-full">
              <ActionMenu id={MENU_ID} title="Altro" triggerLabel="Altro" actions={menu} />
            </div>
          </div>
          <div className="empty:hidden md:px-5 md:pb-3 [&:not(:has(*))]:hidden">
            <FilterChips
              filters={visible}
              groups={groups}
              tables={liveTables}
              partners={partners}
              onChange={onFilters}
              returnFocus={filtersButton}
            />
          </div>

          {partyNoTable > 0 ? (
            <p
              className="text-muted-foreground text-base md:px-5 md:pb-3"
              data-testid="party-no-table"
            >
              {partyNoTable === 1
                ? "1 persona solo al party non ha tavolo."
                : `${partyNoTable} persone solo al party non hanno tavolo.`}
            </p>
          ) : null}
          {wide && current && !handlers.selecting ? (
            <button
              type="button"
              className="text-primary focus-visible:ring-ring sr-only rounded-md px-5 text-sm font-semibold focus-visible:not-sr-only focus-visible:min-h-11 focus-visible:ring-2"
              onClick={() => document.getElementById(PERSON_TITLE_ID)?.focus()}
            >
              Vai alla scheda di {fullName(current)}
            </button>
          ) : null}
          {filtered.length === 0 && visible.party === "party" && partyCount(live) === 0 ? (
            <EmptyState
              title="Nessuno viene solo al party."
              action={
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onFilters({ ...filters, party: "all" })}
                >
                  Togli il filtro
                </Button>
              }
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="Nessun invitato con questi filtri"
              action={
                <Button type="button" variant="outline" onClick={() => onFilters(NO_FILTERS)}>
                  Azzera filtri
                </Button>
              }
            />
          ) : filtering && !byRecipient ? (
            <FlatList
              guests={flat}
              groupNames={groupNames}
              state={list}
              partners={partners}
              handlers={{ ...handlers, currentId: wide ? (current?.id ?? null) : null }}
            />
          ) : (
            <GroupedList
              sections={sections}
              collapsed={live.length > COLLAPSE_ABOVE && !byRecipient}
              state={list}
              partners={partners}
              handlers={{ ...handlers, currentId: wide ? (current?.id ?? null) : null }}
            />
          )}
        </div>
        {wide ? null : selection}
      </div>

      <SideColumn
        labelledBy={PERSON_TITLE_ID}
        // its own scroll, with room around for the shadow of the card
        className="lg:top-2 lg:-mx-4 lg:-mt-2 lg:-mb-6 lg:max-h-[calc(100dvh-0.5rem)] lg:px-4 lg:pt-2 lg:pb-6"
      >
        {handlers.selecting ? (
          wide ? (
            <>
              <h2 id={PERSON_TITLE_ID} className="sr-only">
                Selezione
              </h2>
              {selection}
            </>
          ) : null
        ) : current ? (
          <PersonPanel
            key={current.id}
            person={current}
            rsvp={personRsvp(current) ?? null}
            partners={partners}
            groupName={personGroup?.name ?? null}
            tableText={current.partyOnly === true ? null : seatText()}
            withParty={partyReady}
            canWrite={canWrite}
            presenceOf={presenceOf}
            onEdit={() => {
              onPerson(current.id);
              openSheet({ kind: "guest", guest: current, groupId: null });
            }}
            onDelete={() => {
              onPerson(current.id);
              askDelete(current);
            }}
          />
        ) : (
          <p id={PERSON_TITLE_ID} className={`${CARD} text-muted-foreground p-5`}>
            Scegliete una persona dalla lista.
          </p>
        )}
      </SideColumn>

      <Sheet open={details} onOpenChange={setDetails}>
        <PanelContent className="max-h-[92dvh] overflow-y-auto" aria-describedby={undefined}>
          <SheetHeader>
            <SheetTitle>Presenze</SheetTitle>
            <SheetDescription className="sr-only">Il dettaglio delle risposte</SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-3">
            <PeopleTotals shown={shownCounts} partyOnly={shownParty} />
            {counts ? <YesDetail counts={counts} /> : null}
            {deadlineRow ? (
              <DeadlineRow
                deadline={deadlineRow}
                onDeadline={
                  canSetDeadline
                    ? () => {
                        setDetails(false);
                        openSheet({ kind: "deadline" });
                      }
                    : undefined
                }
              />
            ) : null}
            <div className="flex flex-col">
              <SideSummary bySide={bySide} partners={partners} />
            </div>
            <div className="flex flex-col">{dietSummary(true)}</div>
          </div>
        </PanelContent>
      </Sheet>
    </div>
  );
}
