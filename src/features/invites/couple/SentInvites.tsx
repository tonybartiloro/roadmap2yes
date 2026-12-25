"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { joinNames } from "@/domain/invites";
import {
  emailFailedText,
  LINK_PLACE,
  noCopyText,
  sentContent,
  sentMessage,
  sentNames,
  sentSubject,
  TEXT_REMOVED,
  type SentInvite,
} from "@/domain/invites/sent";
import { formatSharedDay } from "@/features/rsvp/view";
import { PanelContent } from "@/features/timeline/PanelContent";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";
import { sentInvitesAction } from "../archive-actions";
import { motionChoice } from "../public/player";
import { InvitePreview } from "./InvitePreview";

/** Words of design 2.4. */
const COPY = {
  title: "Inviti mandati",
  empty: "Non hai ancora mandato nessun invito a questa persona.",
  onlyOpen:
    "Non hai ancora mandato nessun invito a questa persona, ma il link apre già l'invito: per chiuderlo usa Nuovo link.",
  linkOnly: "Hai mandato solo il link, senza messaggio.",
  messageOnly: "Hai mandato solo il messaggio",
  loading: "Carico gli inviti mandati",
  error: "Non sono riuscito a leggere gli inviti mandati. Riprova.",
  someone: "un'altra persona",
} as const;

const clock = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
/** "14 giugno, 18.40" in Italy. */
const whenText = (sentAt: string): string =>
  `${formatSharedDay(sentAt)}, ${clock.format(new Date(sentAt)).replace(":", ".")}`;

/** Who the row is for: an email is the card of one part alone, a send in chat speaks to everybody behind the link. */
const namesOf = (copy: SentInvite): string =>
  joinNames(sentNames(copy.email ? copy.people.filter((p) => p.part === copy.event) : copy.people));
/** Where an email went; empty when who had that address was deleted for good. */
const addressOf = (copy: SentInvite): string =>
  copy.people.find((p) => p.address !== null)?.address ?? "";

const channelText = (copy: SentInvite): string =>
  copy.email ? `Email${addressOf(copy) ? ` a ${addressOf(copy)}` : ""}` : "Chat";

/** What became of an email, when it is not simply sent (AC16, AC18). */
function emailNote(copy: SentInvite): string | null {
  switch (copy.email?.status) {
    case "failed":
      return `Non partita: ${emailFailedText(copy.email.reason)}`;
    case "uncertain":
      return "Non sappiamo se è partita";
    case "claimed":
      return "Sta partendo adesso";
    default:
      return null;
  }
}

/** The first line of "Com'era". */
function bannerText(copy: SentInvite, linkOnly: boolean): string {
  const day = formatSharedDay(copy.sentAt);
  const without = linkOnly ? "Qui il link non si vede." : "Non contiene il link.";
  const note = emailNote(copy);
  return note ? `Era così il ${day}. ${note}. ${without}` : `Così è partito il ${day}. ${without}`;
}

const still = () => "reduced" as const;

type Page = Readonly<{ items: readonly SentInvite[]; next: string | null }>;

/** The pages of the archive: the first when it is wanted (again when `version` changes), the others on request. */
function useArchive(guestIds: readonly string[], wanted: boolean, version: string) {
  const ids = guestIds.join();
  const [page, setPage] = useState<Page | null>(null);
  const [busy, setBusy] = useState(false);
  /** `before`: the page that did not come, to ask for that one again. */
  const [error, setError] = useState<{ message: string; before: string | null } | null>(null);
  /** The answers of an older request are dropped. */
  const last = useRef(0);

  function read(before: string | null) {
    const mine = ++last.current;
    setBusy(true);
    setError(null);
    void sentInvitesAction({ guestIds: ids.split(","), before })
      .catch(() => ({ ok: false as const, message: COPY.error }))
      .then((result) => {
        if (mine !== last.current) return;
        setBusy(false);
        if (!result.ok) {
          setError({ message: result.message, before });
          return;
        }
        const { items, next } = result.data;
        setPage((old) => ({ items: before && old ? [...old.items, ...items] : items, next }));
      });
  }
  const first = useRef(read);
  useEffect(() => {
    first.current = read;
  });
  useEffect(() => {
    if (!wanted) return;
    first.current(null);
    return () => {
      last.current += 1;
    };
  }, [wanted, ids, version]);

  return {
    page,
    busy,
    error: error?.message ?? null,
    retry: () => read(error?.before ?? null),
    more: () => read(page?.next ?? null),
  };
}

export type SentInvitesProps = {
  /** The people of the recipient: every send with at least one of them, whatever link it left on (AC18). */
  guestIds: readonly string[];
  /** "Condiviso il" of the link in use when the invitation left on it: an empty archive is then a send of release 2. */
  sentAt: string | null;
  /** The link in use opens the invitation, sent or not ("Scarica il video" without "L'ho mandato"). */
  open: boolean;
  /** First names by user id, for "da Jolanda". */
  senders: Readonly<Record<string, string>>;
  /** Changes when something was sent or undone: the list is read again. */
  version: string;
};

/**
 * "Inviti mandati" of a recipient (design 2.4): one row per send and, on a tap, the invitation as it left, drawn again
 * from the copy. `disclosure`: closed until it is opened, inside the sending sheet, which has a live drawing of its
 * own; so there the old invitation starts still and moves only with "Rivedi".
 */
export function SentInvites({
  guestIds,
  sentAt,
  open: linkOpen,
  senders,
  version,
  disclosure = false,
}: SentInvitesProps & { disclosure?: boolean }) {
  const [open, setOpen] = useState(!disclosure);
  const [chosen, setChosen] = useState<SentInvite | null>(null);
  const panel = useId();
  const list = useRef<HTMLUListElement | null>(null);
  /** The row to go back to, or the first one of a new page. */
  const focusRow = useRef<{ id: string } | { index: number } | null>(null);
  const { page, busy, error, retry, more } = useArchive(guestIds, open, version);
  const items = page?.items ?? [];

  useEffect(() => {
    const wanted = focusRow.current;
    if (!wanted || chosen || !list.current) return;
    const rows = [...list.current.querySelectorAll<HTMLElement>("button")];
    const row =
      "id" in wanted ? rows.find((r) => r.dataset.sentId === wanted.id) : rows[wanted.index];
    if (!row) return;
    focusRow.current = null;
    row.focus();
  });

  // no "(0)": a send of release 2 has no copy to count, and the line below says what there is
  const count = page && items.length > 0 ? ` (${items.length}${page.next ? "+" : ""})` : "";
  const body = chosen ? (
    <AsItWas
      copy={chosen}
      still={disclosure}
      onBack={() => {
        focusRow.current = { id: chosen.id };
        setChosen(null);
      }}
    />
  ) : (
    <>
      {busy && !page ? (
        <div
          role="status"
          aria-label={COPY.loading}
          className="bg-muted h-11 animate-pulse rounded-md"
        />
      ) : null}
      {page && items.length === 0 && !error ? (
        <p className="text-base">
          {sentAt ? noCopyText(sentAt) : linkOpen ? COPY.onlyOpen : COPY.empty}
        </p>
      ) : null}
      {items.length > 0 ? (
        <ul
          ref={list}
          className="bg-card shadow-card divide-border dark:border-border flex flex-col divide-y overflow-hidden rounded-lg dark:border"
        >
          {items.map((copy) => (
            <li key={copy.id}>
              <button
                type="button"
                data-sent-id={copy.id}
                onClick={() => setChosen(copy)}
                className="hover:bg-muted focus-visible:ring-ring flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-base focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
              >
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  {`${whenText(copy.sentAt)} · ${channelText(copy)} · per ${namesOf(copy)} · da ${senders[copy.sentBy] ?? COPY.someone}`}
                  {emailNote(copy) ? (
                    <span className="block font-medium">{emailNote(copy)}</span>
                  ) : null}
                </span>
                <ChevronRight aria-hidden className="size-4 shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className="text-destructive text-base">
            {error}
          </p>
          <Button type="button" variant="outline" className="min-h-11" onClick={retry}>
            Riprova
          </Button>
        </div>
      ) : page?.next ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11 self-start"
          disabled={busy}
          onClick={() => {
            focusRow.current = { index: items.length };
            more();
          }}
        >
          {busy ? "Un attimo…" : "Mostra altri"}
        </Button>
      ) : null}
    </>
  );

  if (!disclosure) {
    return (
      <div className="flex min-w-0 flex-col gap-3" data-testid="sent-invites">
        {body}
      </div>
    );
  }
  return (
    <div
      className="border-border flex min-w-0 flex-col gap-3 border-t pt-2"
      data-testid="sent-invites"
    >
      <h3 className="text-base font-medium">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => {
            setOpen(!open);
            setChosen(null);
          }}
          className="focus-visible:ring-ring flex min-h-11 w-full items-center gap-2 rounded-md text-left focus-visible:ring-2 focus-visible:outline-none"
        >
          {open ? (
            <ChevronDown aria-hidden className="size-5 shrink-0" />
          ) : (
            <ChevronRight aria-hidden className="size-5 shrink-0" />
          )}
          {`${COPY.title}${count}`}
        </button>
      </h3>
      <div id={panel} hidden={!open} className="flex min-w-0 flex-col gap-3">
        {open ? body : null}
      </div>
    </div>
  );
}

/** "Com'era": the banner, the invitation with the data of then, its text. Read only, and without the link (BR12). */
function AsItWas({
  copy,
  still: startsStill,
  onBack,
}: {
  copy: SentInvite;
  still: boolean;
  onBack: () => void;
}) {
  const title = useRef<HTMLHeadingElement | null>(null);
  const content = useMemo(() => sentContent(copy), [copy]);
  const message = useMemo(() => sentMessage(copy), [copy]);
  /** "Copia link" of the sheet of the link: the address alone left. */
  const linkOnly = copy.channel === "message" && message?.trim() === LINK_PLACE;
  useEffect(() => {
    title.current?.focus();
    title.current?.scrollIntoView?.({ block: "start" }); // at the bottom of a long sheet the rest would stay below
  }, []);
  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="sent-invite">
      <Button type="button" variant="outline" className="min-h-11 self-start" onClick={onBack}>
        <ArrowLeft aria-hidden className="size-4" /> Torna all&apos;elenco
      </Button>
      <h3 ref={title} tabIndex={-1} className="text-base font-semibold outline-none">
        Com&apos;era
      </h3>
      <p className="bg-muted rounded-md p-3 text-base">{bannerText(copy, linkOnly)}</p>
      {copy.email ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-base [&>dd]:min-w-0 [&>dd]:[overflow-wrap:anywhere] [&>dt]:font-medium">
          <dt>A</dt>
          <dd>{addressOf(copy) || "1 persona eliminata"}</dd>
          <dt>Oggetto</dt>
          <dd>{sentSubject(copy)}</dd>
        </dl>
      ) : null}
      {linkOnly ? (
        <p className="text-base font-medium">{COPY.linkOnly}</p>
      ) : copy.channel === "message" ? (
        <p className="text-base font-medium">{COPY.messageOnly}</p>
      ) : content ? (
        <InvitePreview
          content={content}
          heading={`Invito per ${content.namesText}`}
          readMotion={startsStill ? still : motionChoice}
        />
      ) : null}
      {linkOnly ? null : (
        <div className="flex flex-col gap-1">
          <h3 className="text-base font-medium">{copy.email ? "Testo dell'email" : "Messaggio"}</h3>
          <p className="text-base [overflow-wrap:anywhere] whitespace-pre-line">
            {message ?? TEXT_REMOVED}
          </p>
        </div>
      )}
    </div>
  );
}

/** "Inviti mandati" on its own: for who can only read, and for a recipient whose link does not work any more. */
export function SentInvitesSheet({
  firstNames,
  returnLabels,
  onOpenChange,
  ...archive
}: SentInvitesProps & {
  firstNames: readonly string[];
  /** Labels to look for when the button that opened it is gone (`useFocusReturn`). */
  returnLabels: readonly string[];
  onOpenChange: (open: boolean) => void;
}) {
  const title = useRef<HTMLHeadingElement | null>(null);
  const returnFocus = useFocusReturn(true, returnLabels);
  return (
    <Sheet open onOpenChange={onOpenChange}>
      <PanelContent
        aria-describedby="sent-invites-names"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          title.current?.focus();
        }}
        onCloseAutoFocus={returnFocus}
      >
        <SheetHeader>
          <SheetTitle ref={title} tabIndex={-1} className="outline-none">
            {COPY.title}
          </SheetTitle>
          <SheetDescription id="sent-invites-names">{joinNames([...firstNames])}</SheetDescription>
        </SheetHeader>
        <SentInvites {...archive} />
      </PanelContent>
    </Sheet>
  );
}
