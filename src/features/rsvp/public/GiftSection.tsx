"use client";

import {
  useActionState,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { MouseEvent } from "react";
import { CheckCircle2, ExternalLink, Gift, Loader2, Lock, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GiftClosedContext, useReportUnavailable } from "./UnavailableBoundary";
import { coupleNameList } from "./format";
import { CARD_TITLE } from "./styles";
import {
  GIFT_IDLE,
  GIFT_LIMIT,
  arrangeGifts,
  chosenCount,
  countLine,
  esitoText,
  esitoTone,
  giftHost,
  giftPrice,
  layoutGifts,
  nothingToChoose,
  type Esito,
  type GiftFormState,
  type PublicGiftItem,
  type PublicGifts,
} from "./gifts";

export type GiftAction = (previous: GiftFormState, formData: FormData) => Promise<GiftFormState>;

const noop = () => () => {};
const SECTION_ID = "lista-nozze";
/** After these the focus goes to the section title: there is no item to go back to. */
const HEADING_FOCUS: readonly Esito[] = ["sparita", "spenta", "troppi", "riprova"];
const LIMIT_REASON = `Puoi prenotare al massimo ${GIFT_LIMIT} regali`;

const sposi = (couple: [string | null, string | null]) => {
  const list = coupleNameList(couple);
  return list.length === 2 ? `${list[0]} e ${list[1]}` : "gli sposi";
};

/**
 * The guests' gift list (design.md section 1), OUTSIDE the RSVP form. One small form per item: it
 * posts (303) without JS and goes through `useActionState` with JS. The order is fixed at the first
 * render; the status line is always mounted; the section stays mounted with only the message when
 * the list goes off or the last item is gone.
 */
export function GiftSection({
  action,
  couple,
  gifts: initial,
  esito: esitoFromUrl,
  closed: closedOnLoad,
  warnUnsaved,
  preview = false,
}: {
  action: GiftAction;
  couple: [string | null, string | null];
  gifts: PublicGifts | null;
  /** From the query string (no-JS outcome), already validated against the closed list. */
  esito: Esito | null;
  closed: boolean;
  /** The RSVP form is there and editable: without JS a choice reloads the page. */
  warnUnsaved: boolean;
  /** The couple's preview (`/regali/anteprima`): same look, commands off. */
  preview?: boolean;
}) {
  const [state, formAction, isPending] = useActionState(action, GIFT_IDLE);
  const [view, setView] = useState<{ state: GiftFormState; gifts: PublicGifts | null }>({
    state: GIFT_IDLE,
    gifts: initial,
  });
  const [layout] = useState(() => layoutGifts(initial?.items ?? []));
  const [activeId, setActiveId] = useState<string | null>(null);
  const hydrated = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const statusBox = useRef<HTMLDivElement>(null);
  const alertBox = useRef<HTMLDivElement>(null);
  const reportUnavailable = useReportUnavailable();
  const closedNow = useContext(GiftClosedContext);
  const closed = closedOnLoad || closedNow;

  // The newest answer wins; `gifts` missing from it means "unchanged".
  if (state !== view.state) {
    setView({
      state,
      gifts: state.status === "result" && state.gifts !== undefined ? state.gifts : view.gifts,
    });
  }
  const gifts = view.gifts;
  const result = state.status === "result" ? state : null;
  const esito = result ? result.esito : esitoFromUrl;
  const unavailable = state.status === "unavailable";

  useEffect(() => {
    if (unavailable) reportUnavailable();
  }, [unavailable, reportUnavailable]);

  useEffect(() => {
    if (!result) return;
    const row = result.itemId ? document.getElementById(`voce-${result.itemId}`) : null;
    const target = HEADING_FOCUS.includes(result.esito) ? null : row;
    const focused = target ?? heading.current;
    focused?.focus();
    // The outcome box floats over the list: the focused row must end up fully below it (WCAG 2.4.11).
    const box = statusBox.current?.textContent ? statusBox.current : alertBox.current;
    if (!focused || !box || focused === heading.current) return;
    const boxRect = box.getBoundingClientRect();
    const rowTop = focused.getBoundingClientRect().top;
    if (boxRect.height > 0 && rowTop < boxRect.bottom + 8) {
      // Once the page has scrolled, the wrapper sticks at the top: the box then spans 0..height.
      window.scrollBy({ top: rowTop - boxRect.height - 8 });
    }
  }, [result]);

  if (unavailable) return null;
  const messageOnly = gifts === null;
  if (messageOnly && esito !== "spenta" && esito !== "sparita") return null;

  const chosen = chosenCount(gifts);
  const message = esito ? esitoText(esito, chosen) : "";
  const tone = esito ? esitoTone(esito) : null;
  // With a list, both regions live in one zero-height sticky wrapper and the filled box floats over
  // the content: an outcome never moves the cards (design.md section 1). With only the message
  // (list off) there is nothing to cover, so the box stays in flow.
  const box = "bg-background border-border rounded-lg border p-3 font-medium";
  const floating = messageOnly ? "" : "absolute inset-x-0 top-0";
  const sticky = `${box} ${floating}`;
  const arranged = gifts ? arrangeGifts(layout, gifts.items) : { main: [], taken: [] };
  const rowProps = {
    formAction,
    hydrated,
    pendingId: isPending ? activeId : null,
    anyPending: isPending,
    limitReached: gifts?.limit_reached ?? false,
    preview,
    names: sposi(couple),
    onStart: setActiveId,
  };

  return (
    <section
      id={SECTION_ID}
      aria-labelledby="lista-nozze-titolo"
      className="@container flex scroll-mt-10 flex-col gap-4"
      data-testid="gift-section"
      data-hydrated={hydrated ? "true" : undefined}
    >
      <h2
        id="lista-nozze-titolo"
        ref={heading}
        tabIndex={-1}
        className={`${CARD_TITLE} focus:outline-none`}
      >
        Lista nozze
      </h2>
      {/* Right after the title: the floating box covers the intro text, never a card. */}
      <div
        className={
          messageOnly ? "sticky top-0 z-10" : "sticky top-0 z-10 -mb-4 h-0 overflow-visible"
        }
        data-testid="gift-outcome"
      >
        <div
          role="status"
          aria-live="polite"
          ref={statusBox}
          className={tone === "status" ? sticky : undefined}
          data-testid="gift-status"
        >
          {tone === "status" ? message : null}
        </div>
        <div
          role="alert"
          ref={alertBox}
          className={tone === "alert" ? `${sticky} text-destructive` : undefined}
          data-testid="gift-alert"
        >
          {tone === "alert" ? message : null}
        </div>
      </div>
      {!messageOnly ? (
        <>
          <p>
            {`${closed ? "Le risposte si sono chiuse, ma puoi ancora scegliere un regalo. " : ""}Le tue scelte le vedono solo ${sposi(couple)}, non gli altri invitati. Valgono per chiunque abbia questo link.`}
          </p>
          {warnUnsaved && !closed ? (
            <noscript>
              <p className="font-medium">
                Hai risposte non salvate? Salvale prima: scegliere un regalo ricarica la pagina.
              </p>
            </noscript>
          ) : null}
          {/* reserved, so the first choice moves no card; pulled into the gaps so it is not a hole */}
          <p className="-my-3 min-h-7 font-medium">{chosen > 0 ? countLine(chosen) : null}</p>
        </>
      ) : null}
      {gifts ? (
        <>
          {nothingToChoose(gifts.items) ? (
            <p className="font-medium">Tutto già preso. Grazie!</p>
          ) : null}
          <ul className={LIST}>
            {arranged.main.map((item) => (
              <GiftRow key={item.id} item={item} {...rowProps} />
            ))}
          </ul>
          {arranged.taken.length > 0 ? (
            <details open={esito === "preso-da-altri" ? true : undefined}>
              <summary className="border-input text-foreground focus-visible:ring-ring flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full border px-4 font-semibold focus-visible:ring-2 focus-visible:outline-none">
                <Lock className="size-5 shrink-0" aria-hidden="true" />
                {`Già presi (${layout.taken.length})`}
              </summary>
              <ul className={`${LIST} pt-2`}>
                {arranged.taken.map((item) => (
                  <GiftRow key={item.id} item={item} {...rowProps} />
                ))}
              </ul>
            </details>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

/** Rows divided by a hairline; two side by side where the card is wide. */
// side by side: both columns start at the same height, and the last line of rows has no hairline in either
const LIST =
  "grid grid-cols-1 gap-x-12 [&>li:first-child]:pt-0 @[46rem]:grid-cols-2 @[46rem]:[&>li:nth-child(2)]:pt-0 @[46rem]:[&>li:nth-child(odd):nth-last-child(2)]:border-b-0";

type RowProps = {
  item: PublicGiftItem;
  formAction: (formData: FormData) => void;
  hydrated: boolean;
  pendingId: string | null;
  anyPending: boolean;
  limitReached: boolean;
  preview: boolean;
  names: string;
  onStart: (id: string) => void;
};

function GiftRow({
  item,
  formAction,
  hydrated,
  pendingId,
  anyPending,
  limitReached,
  preview,
  names,
  onStart,
}: RowProps) {
  const isFund = item.kind === "fund";
  const mine = item.state === "mine" || item.state === "joined";
  const taken = item.state === "taken";
  const price = giftPrice(item.price_cents);
  const host = taken || !item.url ? null : giftHost(item.url);
  const busy = pendingId === item.id;
  const blocked = limitReached && item.state === "available";
  const reasonId = `limite-${item.id}`;
  const label = isFund
    ? mine
      ? "Non partecipo più"
      : "Partecipo alla quota"
    : mine
      ? "Non lo regalo più"
      : "Lo regalo io";

  function onClick(event: MouseEvent<HTMLButtonElement>) {
    if (hydrated && (anyPending || blocked)) event.preventDefault();
  }

  let StatusIcon = Gift;
  let status = "Disponibile";
  if (taken) {
    StatusIcon = Lock;
    status = "Già preso";
  } else if (mine) {
    StatusIcon = CheckCircle2;
    status = isFund ? "Partecipi" : "Lo regali tu";
  }

  return (
    <li
      id={`voce-${item.id}`}
      tabIndex={-1}
      className="border-border focus-visible:ring-ring target:ring-ring @container min-w-0 scroll-mt-28 border-b py-3 last:border-b-0 target:rounded-md target:ring-2 focus:rounded-md focus:outline-none focus-visible:ring-2"
    >
      {/* the button under the words in a narrow row, beside the name in a wide one: the same for every gift */}
      <div className="grid gap-x-4 gap-y-2 @[26rem]:grid-cols-[minmax(0,1fr)_auto] @[26rem]:items-start">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="min-w-0 text-[17px] leading-[26px] font-semibold wrap-anywhere">
            {item.name}
          </h3>
          <p className="text-muted-foreground flex items-center gap-2 text-[15px] tabular-nums">
            {isFund ? <Users className="size-5 shrink-0" aria-hidden="true" /> : null}
            {isFund ? "Quota" : price ? `Regalo · ${price}` : "Regalo"}
          </p>
          {isFund && !mine ? (
            <p className="text-[15px] leading-[22px]">{`Dillo a ${names} con il pulsante. L'importo lo concordi con loro.`}</p>
          ) : null}
          {isFund && mine ? (
            <p className="text-[15px] leading-[22px]">{`Segnalo agli sposi che partecipi. Per l'importo mettiti d'accordo con ${names}.`}</p>
          ) : null}
          {!isFund || mine ? (
            <p className="flex items-center gap-2 font-medium">
              <StatusIcon className="size-5 shrink-0" aria-hidden="true" />
              {status}
            </p>
          ) : null}
          {host && item.url ? (
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-foreground focus-visible:ring-ring inline-flex min-h-11 items-center gap-2 underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              <ExternalLink className="size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-all">{`Vedi su ${host}`}</span>
              <span className="sr-only"> (si apre in una nuova scheda)</span>
            </a>
          ) : null}
        </div>
        {taken ? null : (
          <form
            action={formAction}
            onSubmit={() => onStart(item.id)}
            className="flex max-w-full flex-col items-end gap-1 justify-self-end @[26rem]:-mt-2"
          >
            <input type="hidden" name="item" value={item.id} />
            <input type="hidden" name="op" value={mine ? "cancel" : "reserve"} />
            <input type="hidden" name="kind" value={item.kind} />
            <input type="hidden" name="js" value={hydrated ? "1" : "0"} />
            <Button
              // Not a submit in the preview: it works (does nothing) without JavaScript too.
              type={preview ? "button" : "submit"}
              variant="outline"
              // a light pill, as the picture; with a border when it is taken back or cannot be pressed
              className={`h-auto min-h-11 py-2 text-[15px] whitespace-normal ${
                mine || blocked ? "" : "bg-pill shadow-card border-transparent"
              }`}
              aria-label={`${label}: ${item.name}`}
              aria-disabled={busy || blocked || preview ? "true" : undefined}
              aria-describedby={blocked ? reasonId : undefined}
              onClick={onClick}
            >
              {busy ? (
                <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : null}
              {label}
            </Button>
            {blocked ? (
              <p id={reasonId} className="text-foreground text-right text-[15px]">
                {LIMIT_REASON}
              </p>
            ) : null}
          </form>
        )}
      </div>
    </li>
  );
}
