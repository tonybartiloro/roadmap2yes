"use client";

import { useMemo, useTransition } from "react";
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
  type InviteInput,
  type PaletteNumber,
  type StyleId,
} from "@/domain/invites";
import type { GuestView } from "@/features/guests/data";
import type { Recipient } from "@/features/rsvp/view";
import type { EditableText, InvitesData } from "../data";
import type { SaveTheDateEntry } from "../save-the-date/SaveTheDateBlock";
import { TabConflict } from "./ConflictBlock";
import { COPY, emailMissingText, missingText, problemText } from "./copy";
import type { EmailService } from "./EmailOffer";
import { InvitesSkeleton } from "./InvitesSkeleton";
import { LookCard } from "./LookCard";
import { MessagesCard } from "./MessagesCard";
import { PreviewColumn, SAMPLE } from "./PreviewColumn";
import { EventSwitch } from "./StylePicker";
import { SummaryCard } from "./SummaryCard";
import { missingItems, previewOptions, type InviteCounts } from "./summary";
import { shownText, toSave, type InvitesDraft, type TextFieldState } from "./use-invites-draft";
import { WordsCard } from "./WordsCard";

/** "Manda a tutti" of the summary: the state of the service, and who is left. */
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

/**
 * The Inviti tab (design 2.1): Riepilogo, Aspetto, Messaggi. Every choice is saved at once; the two texts have their
 * own "Salva". The choices of the other partner are never overwritten without the conflict dialog. Its state is
 * `draft`, held above the tab.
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
  canWrite,
  saveTheDate,
}: {
  /** The save the date (optional); absent on a database without its archive. */
  saveTheDate?: SaveTheDateEntry | undefined;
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
  const { saved, failed, clearFailed, conflict, saving, changeText, resolve } = draft.save;
  const { settings } = saved;
  const readOnly = !canWrite;

  const style = (event === "wedding" ? settings.weddingStyle : settings.partyStyle) as StyleId;
  const palette = (event === "wedding" ? settings.weddingPalette : settings.partyPalette) as PaletteNumber;
  const time = event === "wedding" ? settings.ceremonyTime : settings.partyTime;

  const options = useMemo(() => previewOptions(recipients, guests, event), [recipients, guests, event]);
  const picked = chosen === SAMPLE ? null : (options.find((o) => o.id === chosen) ?? options[0] ?? null);
  const people = picked?.people ?? SAMPLE_FAMILY;
  const hasCouple = couple.length > 0;

  const textOf = (field: EditableText) => shownText(draft, event, field, couple.length);
  const phraseDraft = textOf("phrase");
  const phraseSave = toSave(event, "phrase", phraseDraft, couple.length);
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
    texts: { phrase: phraseSave ?? saved.texts[event].phrase.value },
  };
  const content: InviteContent = useMemo(
    () => buildInviteContent(input)!,
    // the input is rebuilt every render from these
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [event, people, partnerA, partnerB, hasCouple, settings, data.date, data.place, time, style, palette, phraseSave, saved.texts],
  );
  const values = textValues(input);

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

  function fieldOf(field: EditableText): TextFieldState {
    const text = textOf(field);
    return {
      value: text,
      onChange: (next) => draft.setDraft(`${event}.${field}`, next),
      ...check(field, text),
      readOnly,
      dirty: dirty.has(`${event}.${field}`),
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

  const heading = `Anteprima per ${picked ? picked.label : joinNames(inviteNames(SAMPLE_FAMILY))}`;

  return (
    <div className="flex flex-col gap-8" data-testid="invites-tab">
      <SummaryCard
        counts={counts}
        missing={missingItems({ couple, date: data.date, place: data.place })}
        canWrite={canWrite}
        onShowResend={onShowResend}
        email={email}
        saveTheDate={saveTheDate}
      />

      <section aria-labelledby="inv-look" className="flex flex-col gap-4">
        <h2 id="inv-look" className="text-xl font-semibold">
          Aspetto
        </h2>
        <p>{COPY.appliesNow}</p>
        {/* narrow: choice, then its effect; wide: choices on the left, the preview stays in view on the right */}
        <div className="grid gap-6 md:grid-cols-2 md:items-start">
          <div className="md:col-start-1">
            <EventSwitch event={event} onChange={draft.setEvent} />
          </div>
          <PreviewColumn
            options={options}
            picked={picked}
            onPick={draft.setChosen}
            hasCouple={hasCouple}
            content={content}
            heading={heading}
          />
          <LookCard draft={draft} readOnly={readOnly} />
          <WordsCard
            draft={draft}
            phrase={fieldOf("phrase")}
            names={couple.length === 2 ? [partnerA ?? "", partnerB ?? ""] : null}
            readOnly={readOnly}
          />
        </div>
      </section>

      <MessagesCard event={event} withEmail={Boolean(email)} fieldOf={fieldOf} />

      {failed ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription className="flex flex-col items-start gap-2">
            <span>{failed.message}</span>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                const retry = failed.retry;
                clearFailed();
                retry();
              }}
            >
              {COPY.retry}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      {conflict ? <TabConflict conflict={conflict} saving={saving} resolve={resolve} /> : null}
    </div>
  );
}

/** Reading the choices failed (or is going on again): the three blocks as a skeleton, or the error with "Riprova". */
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
