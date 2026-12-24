import { useRef } from "react";
import { TriangleAlert, UsersRound } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isEmptyList, NO_FILTERS, partyCount } from "@/domain/guests";
import { DateNotice } from "@/features/rsvp/DateNotice";
import { DietSummary } from "@/features/rsvp/DietSummary";
import { PresenceCard } from "@/features/rsvp/PresenceCard";
import { FilterChips, FiltersSheet } from "./FiltersSheet";
import { ActionMenu } from "./GroupHeader";
import { FlatList, GroupedList } from "./GuestList";
import type { PeoplePaneProps } from "./screen-types";
import { Summary } from "./Summary";
import { COLLAPSE_ABOVE } from "./view";

/** The "Altro" button: `GuestsScreen` sends the focus back to it when a selection ends. */
export const MENU_ID = "guests-menu";

/** "Persone": summary, search, filters and the list. Wrapped by the screen in `InviteListContext`. */
export function PeoplePane({
  model,
  partners,
  rsvp,
  filters,
  onFilters,
  list,
  handlers,
  menu,
  selection,
  openSheet,
  emptyExtra,
}: PeoplePaneProps) {
  const filtersButton = useRef<HTMLButtonElement>(null);
  const presenceTitleRef = useRef<HTMLHeadingElement>(null);
  const {
    groups,
    live,
    liveTables,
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
  } = model;

  return (
    <>
      {isEmptyList(live) ? (
        <EmptyState
          icon={<UsersRound className="size-8" />}
          title="Ancora nessun invitato"
          description="Aggiungili uno alla volta."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                type="button"
                onClick={() => openSheet({ kind: "guest", guest: null, groupId: null })}
              >
                Aggiungi invitato
              </Button>
              {emptyExtra}
            </div>
          }
        />
      ) : (
        <>
          <Summary
            total={total}
            shown={shownCounts}
            bySide={bySide}
            partners={partners}
            partyOnly={shownParty}
            extra={
              overLine ? (
                <p className="text-destructive flex items-center gap-1.5 text-base font-semibold">
                  <TriangleAlert aria-hidden className="size-4 shrink-0" />
                  {overLine}
                </p>
              ) : null
            }
          />
          {counts && rsvp ? (
            <PresenceCard
              counts={counts}
              hasLinks={rsvp.snapshot.links.some((l) => l.revokedAt === null)}
              presence={visible.presence}
              onPresenceChange={(presence) => onFilters({ ...filters, presence })}
              {...(rsvp.canWrite ? { onSendLinks: () => openSheet({ kind: "queue" }) } : {})}
              {...(deadlineRow ? { deadline: deadlineRow } : {})}
              titleRef={presenceTitleRef}
              {...(canSetDeadline ? { onDeadline: () => openSheet({ kind: "deadline" }) } : {})}
            />
          ) : null}
          {rsvp ? (
            <DateNotice
              count={noticeCount}
              chosenAt={rsvp.snapshot.dateChosenAt ?? null}
              canWrite={canWriteRsvp}
              onFocusTarget={() => presenceTitleRef.current?.focus()}
            />
          ) : null}
          {diet ? (
            <DietSummary
              summary={diet}
              onShowInList={() => onFilters({ ...filters, withDiet: true })}
              inList={filters.withDiet}
            />
          ) : null}
          {rsvp && !rsvp.canWrite ? (
            <p className="text-muted-foreground text-base">Serve il permesso di modifica.</p>
          ) : null}
          <div className="flex items-center gap-2">
            <div role="search" className="min-w-0 flex-1">
              <Label htmlFor="guest-search" className="sr-only">
                Cerca per nome
              </Label>
              <Input
                id="guest-search"
                type="search"
                placeholder="Cerca"
                autoComplete="off"
                value={filters.query}
                onChange={(event) => onFilters({ ...filters, query: event.target.value })}
              />
            </div>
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
            <ActionMenu id={MENU_ID} title="Altro" triggerLabel="Altro" actions={menu} />
          </div>
          <FilterChips
            filters={visible}
            groups={groups}
            tables={liveTables}
            partners={partners}
            onChange={onFilters}
            returnFocus={filtersButton}
          />

          {partyNoTable > 0 ? (
            <p className="text-muted-foreground text-base" data-testid="party-no-table">
              {partyNoTable === 1
                ? "1 persona solo al party non ha tavolo."
                : `${partyNoTable} persone solo al party non hanno tavolo.`}
            </p>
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
              handlers={handlers}
            />
          ) : (
            <GroupedList
              sections={sections}
              collapsed={live.length > COLLAPSE_ABOVE && !byRecipient}
              state={list}
              partners={partners}
              handlers={handlers}
            />
          )}
        </>
      )}
      {selection}
    </>
  );
}
