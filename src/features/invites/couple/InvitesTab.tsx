"use client";

import { lazy, Suspense, useCallback, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  SAMPLE_FAMILY,
  SAMPLE_COUPLE,
  buildInviteContent,
  cleanInviteText,
  coupleNames,
  defaultText,
  inviteNames,
  joinNames,
  renderTemplate,
  textValues,
  type InviteContent,
  type InviteEvent,
  type InviteInput,
  type PaletteNumber,
  type StyleId,
} from "@/domain/invites";
import type { GuestView } from "@/features/guests/data";
import { PageEntry } from "@/features/page/PageEntry";
import { ProgrammeEntry } from "@/features/programme/ProgrammeEntry";
import type { ProgrammeSummary } from "@/features/programme/types";
import type { Recipient } from "@/features/rsvp/view";
import type { EditableText, InvitesData } from "../data";
import {
  changedSentence,
  SAVE_THE_DATE_ID,
  SaveTheDateBlock,
  useSaveTheDateEntry,
  type SaveTheDateEntry,
} from "../save-the-date/SaveTheDateBlock";
import type { TestScreen } from "../test/contract";
import { TabConflict } from "./ConflictBlock";
import { COPY, emailMissingText, missingText, problemText } from "./copy";
import type { EmailService } from "./EmailOffer";
import { EventTitles } from "./EventTitles";
import { InvitesSkeleton } from "./InvitesSkeleton";
import { LookCard } from "./LookCard";
import { MessagesCard } from "./MessagesCard";
import { MusicCard } from "./MusicCard";
import { PreviewColumn, SAMPLE } from "./PreviewColumn";
import { sendChoices } from "./SendMenu";
import { SummaryCard } from "./SummaryCard";
import { missingItems, previewOptions, type InviteCounts, type PreviewOption } from "./summary";
import { shownText, toSave, type InvitesDraft, type TextFieldState } from "./use-invites-draft";
import { WordsCard } from "./WordsCard";

/** The sheet of the test (video, email) comes only when it is opened. */
const TestInviteSheet = lazy(() => import("./TestInviteSheet").then((m) => ({ default: m.TestInviteSheet })));

/** The emails in "Manda gli inviti": the state of the service, and who is left. */
export type TabEmail = Readonly<{
  /** Null = this person cannot send, or the ledger could not be read: the words are there, the commands are not. */
  service: EmailService | null;
  /** Null = nothing can leave now, and the lines above say why (no date, no couple, links over, nobody in the list). */
  toAll: Readonly<{
    left: number;
    started: boolean;
    /** Who has an invitation already and can be included if the couple asks. */
    others: number;
    onOpen: () => void;
  }> | null;
}>;

/** "Invia i link" of Persone: null = not for this person. */
export type TabQueue = Readonly<{ onOpen: () => void }> | "expired" | null;

/** Who the preview shows instead of the chosen recipient, who does not get the invitation of this event. */
function notHereText(event: InviteEvent, chosen: PreviewOption, shown: PreviewOption | null): string {
  const many = chosen.people.length > 1;
  const names = shown ? shown.label : "nomi di esempio";
  return event === "wedding"
    ? `${chosen.label} ${many ? "vengono" : "viene"} solo al party. Per il matrimonio vedete ${names}.`
    : `${chosen.label} non ${many ? "ricevono" : "riceve"} l'invito al party. Per il party vedete ${names}.`;
}

/**
 * The Inviti tab (FEAT-2026-030): Riepilogo, Matrimonio | Party, then Aspetto, Cosa c'è scritto, Messaggi and the save
 * the date, with the preview beside them. Every choice is saved at once; each text has its own "Salva". The choices of
 * the other partner are never overwritten without the conflict dialog. Its state is `draft`, held above the tab.
 */
export function InvitesTab({
  data,
  draft,
  partnerA,
  partnerB,
  recipients,
  guests,
  counts,
  onShowResend,
  email,
  queue,
  canWrite,
  saveTheDate,
  programme,
  weddingPage = false,
}: {
  /** The save the date (optional); absent on a database without its archive. */
  saveTheDate?: SaveTheDateEntry | undefined;
  /** The box of the programme of the day; absent on a database without its tables. */
  programme?: NonNullable<ProgrammeSummary> | undefined;
  /** The way into the wedding page; false on a database without its tables. */
  weddingPage?: boolean | undefined;
  /** The emails to guests; absent on a database that does not have them yet. */
  email?: TabEmail | undefined;
  /** Leads to the recipients "Da rimandare" in Persone; absent when nobody can say who they are. */
  onShowResend?: () => void;
  /** The invitations in chat, one at a time. */
  queue: TabQueue;
  data: InvitesData;
  draft: InvitesDraft;
  partnerA: string | null;
  partnerB: string | null;
  recipients: readonly Recipient[];
  guests: readonly GuestView[];
  counts: InviteCounts | null;
  canWrite: boolean;
}) {
  const couple = coupleNames(partnerA, partnerB, 1);
  const { event, chosen, dirty } = draft;
  const { saved, conflict, saving, failed, clearFailed, changeSettings, changeText, resolve } =
    draft.save;
  const { settings } = saved;
  const readOnly = !canWrite;

  const lookOf = (at: InviteEvent) => ({
    style: (at === "wedding" ? settings.weddingStyle : settings.partyStyle) as StyleId,
    palette: (at === "wedding" ? settings.weddingPalette : settings.partyPalette) as PaletteNumber,
    time: at === "wedding" ? settings.ceremonyTime : settings.partyTime,
    music: at === "wedding" ? settings.weddingMusic : settings.partyMusic,
  });
  const { style, palette, time, music } = lookOf(event);

  const options = useMemo(() => previewOptions(recipients, guests, event), [recipients, guests, event]);
  const picked = chosen === SAMPLE ? null : (options.find((o) => o.id === chosen) ?? options[0] ?? null);
  const people = picked?.people ?? SAMPLE_FAMILY;
  const hasCouple = couple.length > 0;
  // the choice stays: back on the other event it is shown again
  const elsewhere =
    chosen && chosen !== SAMPLE && !options.some((o) => o.id === chosen)
      ? previewOptions(recipients, guests, event === "wedding" ? "party" : "wedding").find((o) => o.id === chosen)
      : undefined;

  const textOf = (field: EditableText, at: InviteEvent = event) => shownText(draft, at, field, couple.length);
  /** What the screen says for a text: the draft when it could be saved, else the saved one; null = the default. */
  function customOf(field: EditableText): string | null {
    const next = toSave(event, field, textOf(field), couple.length);
    return next === undefined ? saved.texts[event][field].value : next;
  }
  const phrase = customOf("phrase");
  const input: InviteInput = {
    event,
    people,
    partner1: hasCouple ? partnerA : SAMPLE_COUPLE.partner1,
    partner2: hasCouple ? partnerB : SAMPLE_COUPLE.partner2,
    first: settings.firstPartner,
    date: data.date,
    time,
    place: data.place,
    style,
    palette,
    music,
    texts: { phrase },
  };
  const content: InviteContent = useMemo(
    () => buildInviteContent(input)!,
    // the input is rebuilt every render from these
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      event,
      people,
      partnerA,
      partnerB,
      hasCouple,
      settings,
      data.date,
      data.place,
      time,
      style,
      palette,
      music,
      phrase,
    ],
  );
  const cardOf = useCallback(
    (nextStyle: StyleId, nextPalette: PaletteNumber) =>
      buildInviteContent({ ...input, style: nextStyle, palette: nextPalette }),
    // `content` changes exactly when the input does
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [content],
  );
  const values = textValues(input);
  const finished = (field: "chat" | "subject" | "email") =>
    renderTemplate(customOf(field) ?? defaultText(event, field, couple.length), values).text;

  /** Problem or missing data of a text, with the same words as the design. */
  function check(field: EditableText, text: string): { error?: string; warning?: string } {
    const cleaned = cleanInviteText(field, text);
    if (!cleaned.ok) return { error: problemText(cleaned, field) };
    const { missing } = renderTemplate(cleaned.value ?? defaultText(event, field, couple.length), values);
    if (field === "subject" || field === "email") {
      const data = missing.filter((token) => token !== "{nomi}" && token !== "{vi}");
      return data.length > 0 ? { warning: emailMissingText(data) } : {};
    }
    const first = missing.find((token) => token !== "{nomi}" && token !== "{vi}");
    return first ? { warning: missingText(first) } : {};
  }

  function fieldOf(field: EditableText): TextFieldState & { resettable: boolean } {
    const text = textOf(field);
    return {
      value: text,
      onChange: (next) => draft.setDraft(`${event}.${field}`, next),
      ...check(field, text),
      readOnly,
      dirty: dirty.has(`${event}.${field}`),
      resettable: text !== defaultText(event, field, couple.length),
      saving,
      onSave: () => {
        const value = toSave(event, field, text, couple.length);
        if (value !== undefined) changeText(event, field, value);
      },
      onReset: () => {
        draft.setDraft(`${event}.${field}`, defaultText(event, field, couple.length));
        changeText(event, field, null);
      },
    };
  }

  const unsavedEvents = new Set([...dirty].map((key) => key.split(".")[0] as InviteEvent));

  // the summary: who has an address among the people of the invitations, and the save the date that changed
  const invited = new Set(recipients.flatMap((r) => r.memberIds));
  const withAddress = guests.filter((g) => invited.has(g.id) && g.email?.trim()).length;
  const std = useSaveTheDateEntry(saveTheDate);
  function showSaveTheDate() {
    const box = document.getElementById(SAVE_THE_DATE_ID);
    box?.focus({ preventScroll: true });
    box?.scrollIntoView?.({ block: "center" });
  }

  // "Manda una prova": what is on screen, drafts included (FEAT-2026-030)
  const [testing, setTesting] = useState(false);
  const testButton = useRef<HTMLButtonElement>(null);
  const optionsOf = (at: InviteEvent) => previewOptions(recipients, guests, at);
  function screenOf(at: InviteEvent, optionId: string): TestScreen {
    const text = (field: EditableText) => {
      const shown = textOf(field, at);
      // a text that cannot be saved goes as typed: the server refuses it and says why
      const next = toSave(at, field, shown, couple.length);
      return next === undefined ? shown : next;
    };
    return {
      event: at,
      ...lookOf(at),
      first: settings.firstPartner,
      texts: { phrase: text("phrase"), chat: text("chat"), subject: text("subject"), email: text("email") },
      guestIds: optionsOf(at).find((o) => o.id === optionId)?.guestIds ?? null,
    };
  }

  const heading = `Anteprima per ${picked ? picked.label : joinNames(inviteNames(SAMPLE_FAMILY))}`;

  return (
    <div className="flex flex-col gap-4" data-testid="invites-tab">
      <SummaryCard
        counts={counts}
        missing={missingItems({ couple, date: data.date, place: data.place })}
        onShowResend={onShowResend}
        choices={sendChoices({ canWrite, counts, email, queue, withAddress })}
        changed={std?.changed.map((line) => changedSentence(line, canWrite)) ?? []}
        onShowSaveTheDate={showSaveTheDate}
        service={canWrite ? (email?.service ?? null) : null}
        linksExpired={queue === "expired"}
      />

      <EventTitles
        event={event}
        onChange={draft.setEvent}
        unsaved={unsavedEvents}
        note={readOnly ? COPY.readOnly : COPY.appliesNow}
      />

      {/* below 1024 px the preview comes first; above, it stays in view on the right */}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start min-[73.75rem]:grid-cols-[minmax(0,1fr)_384px]">
        <PreviewColumn
          options={options}
          picked={picked}
          onPick={draft.setChosen}
          hasCouple={hasCouple}
          content={content}
          heading={heading}
          notHere={elsewhere ? notHereText(event, elsewhere, picked) : null}
          onTest={canWrite ? () => setTesting(true) : null}
          testRef={testButton}
          testing={testing}
          className="lg:sticky lg:top-4 lg:col-start-2 lg:row-start-1"
        />
        <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1">
          <LookCard draft={draft} readOnly={readOnly} cardOf={cardOf} />
          <MusicCard draft={draft} readOnly={readOnly} />
          <WordsCard
            draft={draft}
            phrase={fieldOf("phrase")}
            names={couple.length === 2 ? [partnerA ?? "", partnerB ?? ""] : null}
            readOnly={readOnly}
          />
          <MessagesCard
            draft={draft}
            content={content}
            finished={{ chat: finished("chat"), subject: finished("subject"), email: finished("email") }}
            withEmail={Boolean(email)}
            readOnly={readOnly}
            fieldOf={fieldOf}
          />
          {std ? (
            <SaveTheDateBlock
              state={std}
              canWrite={canWrite}
              music={{
                value: settings.saveTheDateMusic,
                onChange: (next) => changeSettings({ save_the_date_music: next }, false),
                failed: failed?.target === "std-music" ? failed : null,
                clearFailed,
              }}
            />
          ) : null}
          {programme ? <ProgrammeEntry summary={programme} /> : null}
          {weddingPage ? <PageEntry /> : null}
        </div>
      </div>

      {conflict ? <TabConflict conflict={conflict} saving={saving} resolve={resolve} /> : null}
      {testing ? (
        <Suspense fallback={null}>
          <TestInviteSheet
            start={{ event, optionId: picked?.id ?? SAMPLE }}
            optionsOf={optionsOf}
            screenOf={screenOf}
            unsaved={(at) => unsavedEvents.has(at)}
            service={email?.service ?? null}
            last={draft.sentTest}
            onSent={draft.setSentTest}
            onOpenChange={(open) => {
              if (open) return;
              setTesting(false);
              // the sheet goes away with its own focus: back to the button that opened it
              setTimeout(() => testButton.current?.focus(), 0);
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
}

/** Reading the choices failed (or is going on again): the page as a skeleton, or the error with "Riprova". */
export function InvitesTabError() {
  const router = useRouter();
  const [pending, retry] = useTransition();
  return (
    <div className="flex flex-col gap-4" data-testid="invites-tab-error" aria-busy={pending || undefined}>
      {pending ? (
        <InvitesSkeleton />
      ) : (
        <Alert variant="destructive" role="alert">
          <AlertDescription className="flex flex-col items-start gap-2">
            <span>{COPY.loadError}</span>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => retry(() => router.refresh())}>
              {COPY.retry}
            </Button>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
