"use client";

import { useEffect, useRef, type RefObject } from "react";
import { Plus } from "lucide-react";
import { plural } from "@/components/format";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { liveTableOf, seatsMissing, type GuestCategory, type SeatProposal } from "@/domain/guests";
import type { GuestView } from "./data";
import { ProposalTable, type ProposalCard } from "./ProposalTable";
import { orderTables } from "./TableOrder";
import type { ProposalData, useSeatProposal } from "./use-seat-proposal";
import { fullName, tableLabel } from "./view";

/** "Marta", "Marta e Luca", "Marta, Luca e Anna". */
const listed = (names: readonly string[]): string =>
  names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;

const childWord = (category: GuestCategory): string =>
  category === "infant" ? "neonato" : category === "child" ? "bambino" : "";

/** The cards in the order of the Elenco, with their rows and notes. */
export function proposalCards(data: ProposalData, proposal: SeatProposal): ProposalCard[] {
  const { guests, groups, tables, presence } = data;
  const byId = new Map(guests.map((g) => [g.id, g]));
  const groupName = new Map(groups.filter((g) => !g.deletedAt).map((g) => [g.id, g.name]));
  const proposed = new Map(proposal.tables.map((t) => [t.tableId, t.people]));
  const ordered = orderTables(tables);
  const nameOf = new Map(ordered.map((t) => [t.id, tableLabel(t.name)]));
  const largest = Math.max(0, ...ordered.filter((t) => !t.spouses).map((t) => t.capacity ?? 0));
  const groupOf = (id: string) => {
    const groupId = byId.get(id)?.groupId;
    return groupId && groupName.has(groupId) ? groupId : null;
  };

  function notes(tableId: string, groupIds: readonly string[]): string[] {
    const lines: string[] = [];
    for (const groupId of groupIds) {
      const divided = proposal.divided.find((d) => d.groupId === groupId);
      if (divided?.tableIds.includes(tableId)) {
        const size = proposal.tables
          .flatMap((t) => t.people)
          .filter((id) => groupOf(id) === groupId).length;
        lines.push(
          `${groupName.get(groupId)} è diviso fra ${listed(divided.tableIds.map((id) => nameOf.get(id)!))}: sono ${size}, il tavolo più grande ne tiene ${largest}.`,
        );
      }
      for (const mateTable of proposal.apart.find((a) => a.groupId === groupId)?.tableIds ?? []) {
        const mates = guests
          .filter((g) => g.groupId === groupId && g.tableId === mateTable)
          .map((g) => g.firstName)
          .sort((a, b) => a.localeCompare(b, "it"));
        const who =
          mates.length > 3
            ? `${mates.slice(0, 2).join(", ")} e altri ${mates.length - 2}`
            : listed(mates);
        lines.push(
          `${who}, dello stesso gruppo, ${mates.length === 1 ? "è" : "sono"} già al ${nameOf.get(mateTable)}.`,
        );
      }
    }
    return lines;
  }

  return ordered.flatMap((table) => {
    const people = proposed.get(table.id);
    if (!people) return [];
    const rows: ProposalCard["groups"] = [];
    let last: string | null | undefined;
    for (const id of people) {
      const person = byId.get(id)!;
      const groupId = groupOf(id);
      if (groupId !== last) {
        last = groupId;
        rows.push({
          key: groupId ?? "none",
          name: groupId ? groupName.get(groupId)! : "Senza gruppo",
          people: [],
        });
      }
      const waiting = (presence?.get(id)?.presence ?? "pending") === "pending";
      rows.at(-1)!.people.push({
        id,
        name: fullName(person),
        firstName: person.firstName,
        tags: [childWord(person.category), waiting ? "in attesa" : ""].filter(Boolean).join(" · "),
      });
    }
    return [
      {
        tableId: table.id,
        name: table.name,
        label: nameOf.get(table.id)!,
        capacity: table.capacity!,
        here: guests
          .filter((g) => !g.deletedAt && !g.partyOnly && g.tableId === table.id)
          .map(fullName)
          .sort((a, b) => a.localeCompare(b, "it")),
        groups: rows,
        notes: notes(
          table.id,
          rows.flatMap((r) => (r.key === "none" ? [] : [r.key])),
        ),
      },
    ];
  });
}

/** One sentence per group or person left out, with why. */
export function leftOutText(
  entry: SeatProposal["leftOut"][number],
  guests: ReadonlyMap<string, GuestView>,
  groupName: string | null,
): string {
  const people = entry.ids.map((id) => guests.get(id)!);
  const n = people.length;
  const names = listed(people.map(fullName));
  const first = people[0]!;
  const who = n === 1 || !groupName ? names : `${groupName}, ${n} persone`;
  const children = people.every((g) => g.category !== "adult");
  const word = n === 1 ? childWord(first.category) : "bambini";
  switch (entry.reason) {
    case "witness":
      return `${names}, testimone: il suo posto è al Tavolo degli sposi.`;
    case "no_adult":
      if (!groupName) return `${names}: ${word} senza gruppo. Scegliete voi il posto.`;
      return n === 1
        ? `${names}, ${word}: a tavola non c'è un adulto del suo gruppo. Scegliete voi il posto.`
        : `${names}, ${word}: a tavola non c'è un adulto del loro gruppo. Scegliete voi il posto.`;
    case "few_adults":
      return `${who}: ci sono troppo pochi adulti per dividerli fra più tavoli. Scegliete voi i posti.`;
    case "too_big":
      return `${who}: anche dividendoli, i posti non bastano.`;
    case "no_room":
      // children only fit where their adults are: other tables may well have room
      if (children && first.groupId) {
        return `${names}, ${word}: al tavolo degli adulti del ${n === 1 ? "suo" : "loro"} gruppo non c'è posto. Scegliete voi il posto.`;
      }
      return n === 1
        ? `${names}: non ci sono altri posti liberi.`
        : `${who}: nessun tavolo ha ${n} posti liberi insieme.`;
  }
}

function LeftOut({ data, proposal }: { data: ProposalData; proposal: SeatProposal }) {
  const byId = new Map(data.guests.map((g) => [g.id, g]));
  const count = proposal.leftOut.reduce((n, l) => n + l.ids.length, 0);
  if (count === 0) return null;
  return (
    <section className="bg-card shadow-card border-border flex flex-col gap-2 rounded-lg border p-4">
      <h3 className="font-semibold">
        {count === 1 ? "Resta fuori 1 persona" : `Restano fuori ${count} persone`}
      </h3>
      <ul className="flex flex-col gap-2 text-sm">
        {proposal.leftOut.map((entry) => (
          <li key={entry.ids[0]} className="break-words">
            {leftOutText(
              entry,
              byId,
              data.groups.find((g) => g.id === entry.groupId && !g.deletedAt)?.name ?? null,
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Unused({ data, proposal }: { data: ProposalData; proposal: SeatProposal }) {
  const names = (ids: readonly string[]) =>
    orderTables(data.tables)
      .filter((t) => ids.includes(t.id))
      .map((t) => tableLabel(t.name))
      .join(", ");
  const { full, noCapacity } = proposal.unused;
  return (
    <section className="bg-card shadow-card border-border flex flex-col gap-2 rounded-lg border p-4">
      <h3 className="font-semibold">Tavoli non usati</h3>
      <ul className="text-muted-foreground flex flex-col gap-2 text-sm">
        {full.length > 0 ? (
          <li className="break-words">
            {full.length === 1 ? "Già pieno" : "Già pieni"}: {names(full)}.
          </li>
        ) : null}
        {noCapacity.length > 0 ? (
          <li className="break-words">
            Senza capienza: {names(noCapacity)}.{" "}
            {noCapacity.length === 1 ? "Scrivetela per usarlo." : "Scrivetela per usarli."}
          </li>
        ) : null}
        {data.tables.some((t) => t.spouses && !t.deletedAt) ? (
          <li>Il Tavolo degli sposi lo decidete voi.</li>
        ) : null}
      </ul>
    </section>
  );
}

/** Is there a table the proposal could use at all? */
function anyFreeTable({ tables, guests }: ProposalData): boolean {
  const seated = new Map<string, number>();
  for (const g of guests) {
    const table = g.deletedAt || g.partyOnly ? null : liveTableOf(g, tables);
    if (table) seated.set(table.id, (seated.get(table.id) ?? 0) + 1);
  }
  return tables.some(
    (t) =>
      !t.deletedAt && !t.spouses && t.capacity !== null && (seated.get(t.id) ?? 0) < t.capacity,
  );
}

/**
 * The preview of "Proponi i posti" (AC5, AC6): a bottom sheet (centred and wide on a computer) with
 * the tables on the left and who stays out on the right; the footer stays.
 */
export function ProposalSheet({
  seats,
  openerRef,
  onCreate,
}: {
  seats: ReturnType<typeof useSeatProposal>;
  /** "Proponi i posti": the focus goes back to it. */
  openerRef: RefObject<HTMLButtonElement | null>;
  /** "Crea tavolo": the preview closes and today's form opens. */
  onCreate: () => void;
}) {
  const { data, proposal, off, held, pending, error, remade, maybeSaved } = seats;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const creating = useRef(false);
  useEffect(() => {
    if (remade > 0) noticeRef.current?.focus();
  }, [remade]);

  const cards = data ? proposalCards(data, proposal) : [];
  const proposed = proposal.tables.flatMap((t) => t.people);
  const ticked = proposed.filter((id) => !off.has(id)).length;
  const total = proposed.length + proposal.leftOut.reduce((n, l) => n + l.ids.length, 0);
  const usedTables = proposal.tables.filter((t) => t.people.some((id) => !off.has(id))).length;
  const missing = seatsMissing(proposal);
  const unreadable = data !== null && data.presence === null;
  const noTable = data !== null && !unreadable && total > 0 && !anyFreeTable(data);
  const nobody = data !== null && !unreadable && total === 0;
  const message = unreadable
    ? "Non riesco a leggere le risposte degli invitati, quindi non so chi ha detto no. Ricaricate la pagina."
    : nobody
      ? "Sono già tutti a tavola."
      : noTable
        ? "Non c'è un tavolo con posti liberi."
        : total > 0 && proposed.length === 0
          ? "Non ho una proposta da farvi."
          : null;
  const { full, noCapacity } = proposal.unused;
  const aside =
    data !== null &&
    !unreadable &&
    !nobody &&
    (proposal.leftOut.length > 0 || full.length > 0 || noCapacity.length > 0);
  const createBlock =
    !unreadable && !nobody && (missing > 0 || noTable) ? (
      <div className="flex flex-col items-start gap-2">
        {missing > 0 ? (
          <p>
            {missing === 1 ? "Serve un altro posto" : `Servono altri ${missing} posti`}: aggiungete
            un tavolo o alzate una capienza.
          </p>
        ) : null}
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            creating.current = true;
            seats.close();
            onCreate();
          }}
        >
          <Plus aria-hidden />
          Crea tavolo
        </Button>
      </div>
    ) : null;

  return (
    <Sheet open={data !== null} onOpenChange={(open) => (open ? undefined : seats.close())}>
      <SheetContent
        side="bottom"
        className="bg-background max-h-[92dvh] gap-0 overflow-hidden p-0 lg:mx-auto lg:max-w-[960px]"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          creating.current = false;
          titleRef.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // the form that opens takes the focus itself
          if (!creating.current) openerRef.current?.focus();
        }}
      >
        <SheetHeader className="bg-card border-border border-b px-4 pt-5 pr-16 pb-3 md:px-6 md:pr-16">
          <SheetTitle ref={titleRef} tabIndex={-1} className="outline-none">
            Proposta per i tavoli
          </SheetTitle>
          <SheetDescription>
            Chi ha già un tavolo resta dov&apos;è. Finché non confermate non cambia niente.
          </SheetDescription>
        </SheetHeader>
        {data ? (
          <>
            <div
              data-testid="proposal-body"
              className="flex min-h-0 flex-col gap-3 overflow-y-auto p-4 md:px-6 lg:gap-4"
            >
              {remade > 0 ? (
                <p
                  ref={noticeRef}
                  role="status"
                  tabIndex={-1}
                  className="bg-gold-soft focus-visible:ring-ring rounded-lg p-4 focus-visible:ring-2 focus-visible:outline-none"
                >
                  {maybeSaved
                    ? "Forse erano già salvati: ricarico i tavoli."
                    : "Nel frattempo qualcosa è cambiato: non ho salvato niente e ho rifatto la proposta. Controllatela."}
                </p>
              ) : null}
              {message ? <p className="font-semibold">{message}</p> : null}
              {/* with no table to show, the way out comes before the long list of who stays out */}
              {cards.length === 0 ? createBlock : null}
              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:gap-4">
                {cards.length > 0 ? (
                  <div className="grid min-w-0 flex-1 gap-3 lg:grid-cols-2 lg:items-start lg:gap-4">
                    {cards.map((card) => (
                      <ProposalTable
                        key={card.tableId}
                        card={card}
                        off={off}
                        held={held}
                        disabled={pending}
                        onSet={seats.set}
                      />
                    ))}
                  </div>
                ) : null}
                {aside ? (
                  <div
                    className={
                      cards.length > 0
                        ? "flex flex-col gap-3 lg:w-[280px] lg:shrink-0 lg:gap-4"
                        : "flex min-w-0 flex-1 flex-col gap-3 lg:gap-4"
                    }
                  >
                    <LeftOut data={data} proposal={proposal} />
                    <Unused data={data} proposal={proposal} />
                  </div>
                ) : null}
              </div>
              {cards.length > 0 ? createBlock : null}
            </div>
            <div className="bg-card border-border flex shrink-0 flex-col gap-2.5 border-t px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] md:px-6">
              {error ? (
                <p role="alert" className="text-destructive">
                  {error}
                </p>
              ) : null}
              <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                <p aria-live="polite" className="tabular text-muted-foreground empty:hidden">
                  {proposed.length === 0
                    ? ""
                    : ticked === 0
                      ? "Nessuno scelto"
                      : `${plural(ticked, "persona", "persone")} su ${total}, in ${plural(usedTables, "tavolo", "tavoli")}`}
                </p>
                <div className="flex gap-2 lg:ml-auto">
                  {proposed.length > 0 ? (
                    <Button
                      type="button"
                      className="flex-1 px-3 sm:px-5 lg:flex-none"
                      disabled={pending || ticked === 0}
                      onClick={() => void seats.accept()}
                    >
                      {pending
                        ? "Un attimo…"
                        : ticked === 0
                          ? "Fai sedere"
                          : `Fai sedere ${plural(ticked, "persona", "persone")}`}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    className={proposed.length > 0 ? "px-3 sm:px-5" : "flex-1 lg:flex-none"}
                    disabled={pending}
                    onClick={seats.close}
                  >
                    Chiudi
                  </Button>
                </div>
              </div>
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
