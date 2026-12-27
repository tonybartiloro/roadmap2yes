"use client";

import {
  useActionState,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { FormEvent, ReactNode, Ref } from "react";
import { GiftClosedContext, useReportUnavailable } from "./UnavailableBoundary";
import { ChevronDown } from "lucide-react";
import { PhotosSection } from "@/features/photos/link/PhotosSection";
import type { PhotosCard } from "@/features/photos/link/card";
import { useReportAnswered } from "@/features/invites/public/answered";
import { Button, buttonVariants } from "@/components/ui/button";
import { useHydrating } from "@/lib/hooks/use-early-input";
import { LinkUnavailable } from "./LinkUnavailable";
import { RsvpPersonCard } from "./RsvpPersonCard";
import { RsvpSummary } from "./RsvpSummary";
import { ClosedBanner } from "./RsvpClosed";
import { RsvpFooter } from "./RsvpFooter";
import { PageHero, type HeroExtras } from "./PageHero";
import { PageLayout, type PageSections } from "./PageLayout";
import { dietRows, inviteLines, programmeLines } from "./columns";
import { parseAnswers } from "./answers";
import { DATE_TBC, LOCATION_TBC, coupleNames, deadlineDayText, withArticle } from "./format";
import { ProgrammeSection } from "./ProgrammeSection";
import { CARD } from "./styles";
import { someoneComes, type PublicProgramme } from "./programme";
import {
  IDLE,
  MESSAGES,
  hasAnswers,
  valuesFromPeople,
  type FormValues,
  type Person,
  type RsvpFormState,
} from "./state";

export type RsvpAction = (previous: RsvpFormState, formData: FormData) => Promise<RsvpFormState>;

const noop = () => () => {};
const ERROR_ID = "rsvp-error";

/**
 * The guest page body (design §1.1). Without JavaScript the `<form action>` posts to the server
 * action and the server renders the result (`useActionState` carries it); the summary and the form
 * sit in a native `<details>` ("Modifica" = its summary). With JavaScript the submit is intercepted:
 * the action is awaited inside a `try/catch` (a network error keeps the choices and shows an alert),
 * and "Vengono tutti", the counter and the preferences that appear only after "Sì" are added.
 * Nothing is kept on the device (AC11): the choices live in memory only.
 */
export function RsvpForm({
  action,
  couple,
  dateLabel,
  locationLabel,
  deadlineOn = null,
  people: initialPeople,
  hero,
  sections,
  after,
  partyLine = null,
  past = false,
  savedTitle,
  testLink = false,
  programme: programmeOnLoad = null,
  photos,
}: {
  /** "Foto e video" (FEAT-2026-035); absent = no card. */
  photos?: PhotosCard | undefined;
  /** The programme of the day as the page was read (FEAT-2026-037); a saved answer brings a newer one. */
  programme?: PublicProgramme | null;
  /** Heading of the confirmation; absent = the usual thanks (the test page says nothing was saved). */
  savedTitle?: string | undefined;
  /** The test page: the foot does not say to keep the link. */
  testLink?: boolean;
  /** BR7: the party's time and place for the people invited to the party only. */
  partyLine?: string | null;
  /** From the day after the wedding the cards await nobody. */
  past?: boolean;
  /** What the header shows besides names, day and place (FEAT-2026-039). */
  hero?: HeroExtras | undefined;
  /** Place, story and dress, drawn on the server. */
  sections?: PageSections | undefined;
  /** The gift list (FEAT-2026-016). */
  after?: ReactNode;
  action: RsvpAction;
  couple: [string | null, string | null];
  dateLabel: string;
  locationLabel: string;
  /** "YYYY-MM-DD" of the last open day, or null: shows "Rispondi entro il ..." */
  deadlineOn?: string | null;
  people: Person[];
}) {
  const reportAnswered = useReportAnswered();
  const [serverState, formAction] = useActionState(action, IDLE);
  const [live, setLive] = useState<RsvpFormState | null>(null);
  const [pending, setPending] = useState(false);
  const [networkError, setNetworkError] = useState(false);
  const [saves, setSaves] = useState(0);
  const [saved, setSaved] = useState<{ people: Person[]; changed: string[] } | null>(null);
  // The programme that came with the last answer able to read it; undefined = none did yet.
  const [programmeRead, setProgrammeRead] = useState<PublicProgramme | null | undefined>(undefined);
  const enhanced = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  const panel = useRef<HTMLDivElement>(null);
  const errorLine = useRef<HTMLParagraphElement>(null);

  const state = live ?? serverState;
  // The last SAVED snapshot is kept apart from the last result: a failed re-submit must not bring
  // back the page-load answers (REV-19). `serverState` carries the no-JS POST result.
  const snapshot = saved ?? (serverState.status === "saved" ? serverState : null);
  const people = snapshot ? snapshot.people : initialPeople;
  const known = snapshot !== null || hasAnswers(people);
  const one = initialPeople.length === 1;
  const allParty = initialPeople.length > 0 && initialPeople.every((p) => p.party_only === true);
  const errorKind = networkError ? "save" : state.status === "error" ? state.kind : null;
  const sentValues: FormValues | null = state.status === "error" ? state.values : null;

  // Focus moves to the confirmation after a save, to the error line on a failure (design §5).
  useEffect(() => {
    if (live?.status !== "saved") return;
    panel.current?.focus();
    if (!testLink) return;
    // The test page has a fixed band on top: bringing the confirmation up must not put the names under it.
    const names = document.querySelector("h1");
    const margin = names ? parseFloat(getComputedStyle(names).scrollMarginTop) || 0 : 0;
    if (names && names.getBoundingClientRect().top < margin)
      names.scrollIntoView({ block: "start" });
  }, [live, testLink]);
  useEffect(() => {
    if (errorKind) errorLine.current?.focus();
  }, [errorKind, live]);

  // A dead link also takes the gift section away (it sits outside this component).
  const reportUnavailable = useReportUnavailable();
  const unavailable = state.status === "unavailable";
  useEffect(() => {
    if (unavailable) reportUnavailable();
  }, [unavailable, reportUnavailable]);
  if (unavailable) {
    return (
      <div className="mx-auto w-full max-w-xl px-5 py-8 sm:px-6 sm:py-12">
        <LinkUnavailable moveFocus />
      </div>
    );
  }
  // Closed while the form was open: nothing was saved, the whole page becomes the read-only view.
  // The layout, the gift slot and the footer stay the same in both views, so the gift section is
  // not remounted (it would lose this visit's choices).
  const closed = state.status === "closed" ? state : null;

  /** Who said yes, as one comparable value. */
  const yesOf = (list: readonly Person[]) =>
    list
      .filter((person) => person.status === "yes")
      .map((person) => person.id)
      .sort()
      .join();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    setPending(true);
    setNetworkError(false);
    try {
      const next = await action(state, data);
      if (next.status === "saved") {
        reportAnswered();
        setSaved({ people: next.people, changed: next.changed });
        setSaves((n) => n + 1);
        // Not read: the drawing stays only while the same people say yes (BR3).
        if (next.programme !== undefined) setProgrammeRead(next.programme);
        else if (yesOf(next.people) !== yesOf(people)) setProgrammeRead(null);
      }
      setLive(next);
    } catch {
      setNetworkError(true);
    } finally {
      setPending(false);
    }
  }

  // `serverState` = the answer of a form posted without JavaScript.
  const posted = serverState.status === "saved" ? serverState.programme : undefined;
  const programme =
    programmeRead !== undefined ? programmeRead : posted !== undefined ? posted : programmeOnLoad;
  const shownPeople = state.status === "closed" ? state.people : people;
  const timeline =
    programme && someoneComes(shownPeople) ? (
      <ProgrammeSection
        programme={programme}
        dayLabel={dateLabel === DATE_TBC ? null : dateLabel}
        people={shownPeople}
      />
    ) : null;

  const label = coupleNames(couple);
  const toBeSet = dateLabel === DATE_TBC || locationLabel === LOCATION_TBC;
  const deadline = deadlineOn ? withArticle(deadlineDayText(deadlineOn)) : null;
  const form = (
    <PeopleForm
      // A new key after each save: the cards restart from the saved state.
      key={saves}
      people={people}
      initial={sentValues ?? valuesFromPeople(people)}
      enhanced={enhanced}
      coupleLabel={label}
      partyLine={partyLine}
      allParty={allParty}
      past={past}
      // with answers the deadline stands under "Modifica", not twice
      deadline={known ? null : deadline}
      errorKind={errorKind}
      pending={pending}
      formAction={formAction}
      onSubmit={onSubmit}
      errorRef={errorLine}
    />
  );

  const hint = toBeSet ? (
    <p className="text-muted-foreground mb-3">Puoi rispondere adesso e cambiare quando vuoi.</p>
  ) : null;

  const answers = closed ? (
    <div id="risposte" className={CARD}>
      <RsvpSummary people={closed.people} thanks={false} changed={[]} readOnly />
    </div>
  ) : known ? (
    <div id="risposte" className={CARD}>
      <RsvpSummary
        people={people}
        thanks={state.status === "saved"}
        title={savedTitle}
        changed={state.status === "saved" ? state.changed : []}
        panelRef={panel}
        programme={timeline !== null}
      />
      <details key={saves} open={errorKind !== null} className="group mt-3">
        <summary
          className={buttonVariants({
            variant: "outline",
            size: "lg",
            className:
              "relative w-full cursor-pointer list-none [&::-webkit-details-marker]:hidden",
          })}
        >
          Modifica
          <ChevronDown
            className="absolute right-4 hidden rotate-180 group-open:block"
            aria-hidden="true"
          />
        </summary>
        <div className="pt-5">{form}</div>
      </details>
      {deadline ? (
        <p
          className="text-muted-foreground mt-2.5 text-center text-[15px]"
          data-testid="rsvp-deadline"
        >
          Puoi cambiare entro {deadline}.
        </p>
      ) : null}
      {toBeSet ? <div className="mt-3 text-center text-[15px]">{hint}</div> : null}
    </div>
  ) : (
    <div id="risposte" className={CARD}>
      <h2 className="sr-only">{one ? "La tua risposta" : "Le vostre risposte"}</h2>
      {hint}
      {form}
    </div>
  );

  const card = photos && someoneComes(shownPeople) ? <PhotosSection card={photos} /> : null;

  return (
    <PageLayout
      banner={closed ? <ClosedBanner deadlineOn={closed.deadlineOn} refused /> : null}
      hero={
        <PageHero {...hero} couple={couple} dateLabel={dateLabel} locationLabel={locationLabel} />
      }
      // Before anybody answers the form comes first: no jump links yet.
      jumps={
        closed || known
          ? {
              answers: one ? "Risposta" : "Risposte",
              programme: timeline !== null,
              gifts: Boolean(after),
              photos: card !== null,
            }
          : null
      }
      answers={answers}
      programme={timeline}
      photos={card}
      gifts={
        after ? (
          <div className={CARD}>
            <GiftClosedContext.Provider value={closed !== null}>{after}</GiftClosedContext.Provider>
          </div>
        ) : null
      }
      sections={sections}
      shape={{
        answers: {
          people: shownPeople.length,
          known: Boolean(closed) || known,
          diets: dietRows(shownPeople),
          closed: closed !== null,
          inviteLines: inviteLines(shownPeople, partyLine),
        },
        programme: timeline ? programme!.moments.length : 0,
        programmeLines: timeline ? programmeLines(programme, shownPeople) : 0,
        photos: card !== null,
        photosButton: card !== null && Boolean(photos?.button),
      }}
      footer={<RsvpFooter couple={couple} one={one} party={allParty} test={testLink} />}
    />
  );
}

function PeopleForm({
  people,
  initial,
  enhanced,
  coupleLabel,
  partyLine,
  allParty,
  past,
  deadline,
  errorKind,
  pending,
  formAction,
  onSubmit,
  errorRef,
}: {
  partyLine: string | null;
  allParty: boolean;
  past: boolean;
  /** "il 12 giugno", or null when there is none to say here. */
  deadline: string | null;
  people: readonly Person[];
  initial: FormValues;
  enhanced: boolean;
  coupleLabel: string;
  errorKind: keyof typeof MESSAGES | null;
  pending: boolean;
  formAction: (formData: FormData) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  errorRef: Ref<HTMLParagraphElement>;
}) {
  const [values, setValues] = useState<FormValues>(initial);
  const hydrating = useHydrating();
  const formRef = useRef<HTMLFormElement>(null);
  // Answers given while the scripts were still loading (a slow phone) live only in the DOM: the next
  // render would clear them. Adopt them in the hydration commit, before the preferences collapse.
  useLayoutEffect(() => {
    if (!hydrating || !formRef.current) return;
    const typed = parseAnswers(new FormData(formRef.current)).values;
    for (const answer of Object.values(typed)) {
      // Like choosing "No" by hand: it carries no preferences.
      if (answer.status === "no") Object.assign(answer, { diet: [], note: "" });
    }
    setValues((current) => ({ ...current, ...typed }));
    // Mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const many = people.length > 1;
  const chosen = people.filter((p) => values[p.id]?.status != null).length;
  const ask = many ? "Dicci chi di voi viene" : "Dicci se ci sei";

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={onSubmit}
      autoComplete="off"
      className="flex flex-col gap-4"
      noValidate
    >
      <p className="font-semibold text-pretty">
        {deadline ? (
          <>
            {ask}
            <span data-testid="rsvp-deadline">, entro {deadline}</span>.
          </>
        ) : (
          `${ask}.`
        )}
      </p>
      {enhanced && many ? (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="min-h-12"
          onClick={() =>
            setValues((current) =>
              Object.fromEntries(
                people.map((p) => [
                  p.id,
                  { ...(current[p.id] ?? { diet: [], note: "" }), status: "yes" as const },
                ]),
              ),
            )
          }
        >
          Vengono tutti
        </Button>
      ) : null}
      {people.map((person) => (
        <RsvpPersonCard
          key={person.id}
          person={person}
          value={values[person.id] ?? { status: null, diet: [], note: "" }}
          enhanced={enhanced}
          coupleLabel={coupleLabel}
          partyLine={partyLine}
          linkHasParty={people.some((p) => p.party_only === true)}
          allParty={allParty}
          past={past}
          describedBy={errorKind === "none" ? ERROR_ID : undefined}
          onChange={(next) => setValues((current) => ({ ...current, [person.id]: next }))}
        />
      ))}
      {enhanced && many ? (
        <p role="status" aria-live="polite" className="font-medium">
          Hai scelto per {chosen} di {people.length} persone
        </p>
      ) : null}
      {errorKind ? (
        <p
          id={ERROR_ID}
          ref={errorRef}
          tabIndex={-1}
          role="alert"
          className="text-destructive font-medium focus:outline-none"
          data-testid="rsvp-error"
        >
          {MESSAGES[errorKind]}
        </p>
      ) : null}
      <Button type="submit" size="lg" className="min-h-12" disabled={pending}>
        {pending ? "Invio in corso…" : many ? "Invia le risposte" : "Invia la risposta"}
      </Button>
    </form>
  );
}
