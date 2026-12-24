"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  SAMPLE_FAMILY,
  SAMPLE_COUPLE,
  TEXT_FIELDS,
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
import { NativeSelect } from "@/features/decisions/form-bits";
import type { GuestView } from "@/features/guests/data";
import type { Recipient } from "@/features/rsvp/view";
import type { EditableText, InviteTexts, InvitesData } from "../data";
import { SaveTheDateBlock, type SaveTheDateEntry } from "../save-the-date/SaveTheDateBlock";
import { FirstPartnerField, SummaryBlock, TimeField } from "./Blocks";
import { TabConflict } from "./ConflictBlock";
import { COPY, emailMissingText, missingText, problemText, TEXT_NAMES } from "./copy";
import { EmailServiceNote, type EmailService } from "./EmailOffer";
import { InvitePreview } from "./InvitePreview";
import { PhraseField } from "./PhraseField";
import { EventSwitch, StylePicker } from "./StylePicker";
import { missingItems, previewOptions, type InviteCounts } from "./summary";
import { useInvitesSave } from "./useInvitesSave";

const SAMPLE = "sample";

/** What goes in the text field of one text: the saved text, or the default one when nothing is saved. */
const shown = (saved: InviteTexts, event: InviteEvent, field: EditableText, coupleCount: number): string =>
  saved[event][field].value ?? defaultText(event, field, coupleCount);

type Drafts = Record<`${InviteEvent}.${EditableText}`, string>;

function draftsOf(texts: InviteTexts, coupleCount: number): Drafts {
  const out = {} as Drafts;
  for (const event of ["wedding", "party"] as const) {
    for (const field of TEXT_FIELDS) out[`${event}.${field}`] = shown(texts, event, field, coupleCount);
  }
  return out;
}

/** The text to save for a draft: null (= the default) when empty or equal to it; `undefined` when it cannot be saved. */
function toSave(event: InviteEvent, field: EditableText, draft: string, coupleCount: number): string | null | undefined {
  const cleaned = cleanInviteText(field, draft);
  if (!cleaned.ok) return undefined;
  return cleaned.value === null || cleaned.value === defaultText(event, field, coupleCount) ? null : cleaned.value;
}

/** "Manda a tutti" of the summary: the state of the service, and who is left. */
export type TabEmail = Readonly<{
  /** Null = this person cannot send, or the ledger could not be read: the words are there, the commands are not. */
  service: EmailService | null;
  /** Null = nothing can leave now, and the lines above say why (no date, no couple, links over, nobody in the list). */
  toAll: Readonly<{ left: number; started: boolean; onOpen: () => void }> | null;
}>;

/**
 * The Inviti tab (design 2.1): Riepilogo, Aspetto, Messaggi. Every choice is saved at once; the two texts have their
 * own "Salva". The choices of the other partner are never overwritten without the conflict dialog.
 */
export function InvitesTab({
  data,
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
  data: InvitesData;
  partnerA: string | null;
  partnerB: string | null;
  recipients: readonly Recipient[];
  guests: readonly GuestView[];
  counts: InviteCounts | null;
  canWrite: boolean;
}) {
  const couple = coupleNames(partnerA, partnerB, 1);
  const [event, setEvent] = useState<InviteEvent>("wedding");
  const [drafts, setDrafts] = useState<Drafts>(() => draftsOf(data.texts, couple.length));
  const [remembered, setRemembered] = useState<Partial<Record<StyleId, PaletteNumber>>>(() => ({
    [data.settings.weddingStyle as StyleId]: data.settings.weddingPalette as PaletteNumber,
    [data.settings.partyStyle as StyleId]: data.settings.partyPalette as PaletteNumber,
  }));
  const [chosen, setChosen] = useState<string>("");
  const [messagesOpen, setMessagesOpen] = useState(false);
  const { saved, failed, clearFailed, conflict, saving, changeSettings, changeText, resolve } = useInvitesSave(data, (adopted) =>
    setDrafts(draftsOf(adopted.texts, couple.length)),
  );
  const { settings } = saved;
  const readOnly = !canWrite;
  // "Da rimandare" compares the hours: once a new one is saved the page counts again, here and in Persone
  const router = useRouter();
  const newTimes =
    !saving && (settings.ceremonyTime !== data.settings.ceremonyTime || settings.partyTime !== data.settings.partyTime);
  useEffect(() => {
    if (newTimes) router.refresh();
  }, [newTimes, settings.ceremonyTime, settings.partyTime, router]);

  const style = (event === "wedding" ? settings.weddingStyle : settings.partyStyle) as StyleId;
  const palette = (event === "wedding" ? settings.weddingPalette : settings.partyPalette) as PaletteNumber;
  const time = event === "wedding" ? settings.ceremonyTime : settings.partyTime;

  const options = useMemo(() => previewOptions(recipients, guests, event), [recipients, guests, event]);
  const picked = chosen === SAMPLE ? null : (options.find((o) => o.id === chosen) ?? options[0] ?? null);
  const people = picked?.people ?? SAMPLE_FAMILY;
  const hasCouple = couple.length > 0;

  const phraseDraft = drafts[`${event}.phrase`];
  const chatDraft = drafts[`${event}.chat`];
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
  function check(field: EditableText, draft: string): { error?: string; warning?: string } {
    const cleaned = cleanInviteText(field, draft);
    if (!cleaned.ok) return { error: problemText(cleaned, field) };
    const { missing } = renderTemplate(cleaned.value ?? defaultText(event, field, couple.length), values);
    if (field === "subject" || field === "email") {
      const data = missing.filter((token) => token !== "{nomi}" && token !== "{vi}");
      return data.length > 0 ? { warning: emailMissingText(data) } : {};
    }
    const first = missing.find((token) => token !== "{nomi}" && token !== "{vi}");
    return first ? { warning: missingText(first) } : {};
  }

  function saveDraft(field: EditableText) {
    const value = toSave(event, field, drafts[`${event}.${field}`], couple.length);
    if (value !== undefined) changeText(event, field, value);
  }

  function resetDraft(field: EditableText) {
    setDrafts((d) => ({ ...d, [`${event}.${field}`]: defaultText(event, field, couple.length) }));
    changeText(event, field, null);
  }

  function pick(next: StyleId, nextPalette: PaletteNumber) {
    setRemembered((r) => ({ ...r, [next]: nextPalette }));
    changeSettings(
      event === "wedding"
        ? { wedding_style: next, wedding_palette: nextPalette }
        : { party_style: next, party_palette: nextPalette },
    );
  }

  const unsavedChat = toSave(event, "chat", chatDraft, couple.length) !== saved.texts[event].chat.value;
  const unsavedPhrase = phraseSave === undefined || phraseSave !== saved.texts[event].phrase.value;
  const eventWord = event === "wedding" ? "matrimonio" : "party";
  const heading = `Anteprima per ${picked ? picked.label : joinNames(inviteNames(SAMPLE_FAMILY))}`;

  return (
    <div className="flex flex-col gap-8" data-testid="invites-tab">
      <section aria-labelledby="inv-summary" className="flex flex-col gap-3">
        <h2 id="inv-summary" className="text-xl font-semibold">
          Riepilogo
        </h2>
        <SummaryBlock counts={counts} missing={missingItems({ couple, date: data.date, place: data.place })} canWrite={canWrite} />
        {counts && counts.resend > 0 && onShowResend ? (
          <Button type="button" variant="outline" className="min-h-11 self-start" onClick={onShowResend}>
            {`Vedi chi è da rimandare (${counts.resend})`}
          </Button>
        ) : null}
        {canWrite && email?.service ? (
          <>
            <EmailServiceNote service={email.service} />
            {email.service === "on" && email.toAll ? (
              <Button type="button" className="min-h-11 self-start" onClick={email.toAll.onOpen}>
                {email.toAll.started && email.toAll.left > 0
                  ? `Riprendi (${email.toAll.left === 1 ? "1 rimasto" : `${email.toAll.left} rimasti`})`
                  : "Manda a tutti"}
              </Button>
            ) : null}
          </>
        ) : null}
        {saveTheDate ? <SaveTheDateBlock {...saveTheDate} canWrite={canWrite} /> : null}
      </section>

      <section aria-labelledby="inv-look" className="flex flex-col gap-4">
        <h2 id="inv-look" className="text-xl font-semibold">
          Aspetto
        </h2>
        <p>{COPY.appliesNow}</p>
        {/* narrow: choice, then its effect; wide: choices on the left, the preview stays in view on the right */}
        <div className="grid gap-6 md:grid-cols-2 md:items-start">
          <div className="md:col-start-1">
            <EventSwitch event={event} onChange={setEvent} />
          </div>
          <div className="flex min-w-0 flex-col gap-3 md:sticky md:top-4 md:col-start-2 md:row-span-5 md:row-start-1">
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="inv-for">Per chi</Label>
              <NativeSelect id="inv-for" value={picked ? picked.id : SAMPLE} onChange={(e) => setChosen(e.target.value)}>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
                <option value={SAMPLE}>{COPY.sample}</option>
              </NativeSelect>
            </div>
            {picked && !hasCouple ? (
              <p className="text-sm" data-testid="sample-couple">
                Mancano i vostri nomi: qui vedi nomi di esempio.{" "}
                <Link href="/altro/profili" className="text-primary underline underline-offset-4">
                  Vai a Opzioni
                </Link>
              </p>
            ) : null}
            <InvitePreview content={content} heading={heading} {...(picked ? {} : { names: COPY.sample })} />
          </div>
          <div className="min-w-0 md:col-start-1">
            <StylePicker event={event} style={style} palette={palette} remembered={remembered} onChange={pick} disabled={readOnly} />
          </div>
          <div className="min-w-0 md:col-start-1">
            <PhraseField
              field="phrase"
              label="Frase dell'invito"
              value={phraseDraft}
              onChange={(next) => setDrafts((d) => ({ ...d, [`${event}.phrase`]: next }))}
              {...check("phrase", phraseDraft)}
              hint="{vi} diventa da solo «ti» o «vi»."
              readOnly={readOnly}
              dirty={unsavedPhrase}
              saving={saving}
              saveLabel="Salva la frase"
              onSave={() => saveDraft("phrase")}
              onReset={() => resetDraft("phrase")}
            />
          </div>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2 md:col-start-1">
            <TimeField
              label="Ora della cerimonia (facoltativa)"
              value={settings.ceremonyTime}
              disabled={readOnly}
              onCommit={(next) => changeSettings({ ceremony_time: next })}
            />
            <TimeField
              label="Ora del party (facoltativa)"
              value={settings.partyTime}
              disabled={readOnly}
              onCommit={(next) => changeSettings({ party_time: next })}
            />
          </div>
          {couple.length === 2 ? (
            <div className="min-w-0 md:col-start-1">
              <FirstPartnerField
                first={settings.firstPartner}
                names={[partnerA ?? "", partnerB ?? ""]}
                disabled={readOnly}
                onChange={(next) => changeSettings({ first_partner: next })}
              />
            </div>
          ) : null}
        </div>
      </section>

      <section aria-labelledby="inv-messages" className="flex flex-col gap-3">
        <h2 id="inv-messages" className="text-xl font-semibold">
          <button
            type="button"
            aria-expanded={messagesOpen}
            aria-controls="inv-messages-panel"
            onClick={() => setMessagesOpen((open) => !open)}
            className="focus-visible:ring-ring flex min-h-11 w-full items-center justify-between gap-2 rounded-md text-left focus-visible:ring-2 focus-visible:outline-none"
          >
            Messaggi
            <ChevronDown aria-hidden className={`size-5 shrink-0 transition-transform ${messagesOpen ? "rotate-180" : ""}`} />
          </button>
        </h2>
        <div id="inv-messages-panel" hidden={!messagesOpen} className={email ? "flex flex-col gap-6" : "flex flex-col gap-3"}>
          <p className="text-muted-foreground">
            {email
              ? `Le parole per il ${eventWord}: in chat arrivano insieme al link, per email sopra il pulsante.`
              : `Il messaggio in chat per il ${eventWord}: arriva insieme al link.`}
          </p>
          <PhraseField
            field="chat"
            label="Messaggio in chat"
            value={chatDraft}
            multiline
            onChange={(next) => setDrafts((d) => ({ ...d, [`${event}.chat`]: next }))}
            {...check("chat", chatDraft)}
            readOnly={readOnly}
            dirty={unsavedChat}
            saving={saving}
            saveLabel="Salva il messaggio"
            onSave={() => saveDraft("chat")}
            onReset={() => resetDraft("chat")}
          />
          {email
            ? (["subject", "email"] as const).map((field) => {
                const draft = drafts[`${event}.${field}`];
                return (
                  <PhraseField
                    key={field}
                    field={field}
                    label={TEXT_NAMES[field].label}
                    value={draft}
                    multiline={field === "email"}
                    onChange={(next) => setDrafts((d) => ({ ...d, [`${event}.${field}`]: next }))}
                    {...check(field, draft)}
                    {...(field === "email" ? { hint: "Il pulsante per aprire l'invito lo aggiunge l'app." } : {})}
                    readOnly={readOnly}
                    dirty={toSave(event, field, draft, couple.length) !== saved.texts[event][field].value}
                    saving={saving}
                    saveLabel={field === "email" ? "Salva il testo dell'email" : "Salva l'oggetto"}
                    onSave={() => saveDraft(field)}
                    onReset={() => resetDraft(field)}
                  />
                );
              })
            : null}
        </div>
      </section>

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
        <div className="flex flex-col gap-4" data-testid="invites-skeleton">
          {["Riepilogo", "Aspetto", "Messaggi"].map((name) => (
            <div key={name} className="bg-muted h-24 animate-pulse rounded-md" aria-hidden />
          ))}
        </div>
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
