"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { PanelContent } from "@/features/timeline/PanelContent";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";
import {
  createLinksAction,
  getLinkUrlAction,
  markSharedAction,
  unmarkSharedAction,
} from "./actions";
import { RSVP_STALE_CODES, SHARE_ERROR } from "./constants";
import {
  askMark,
  COPY_COUNTS,
  inviteMessage,
  MARK_UNSURE,
  planSend,
  type InviteSendSource,
  type MarkReply,
  type SharedWhole,
} from "./invite-send";
import {
  initialQueue,
  queueInput,
  reduceQueue,
  remaining,
  skippedCount,
  upcoming,
  type QueueState,
} from "./queue";
import { SendNotes, SendPreview } from "./SendPanel";
import {
  ANSWERS_CLOSED,
  DATE_NOT_CHOSEN,
  deadlineLine,
  ShareActions,
  type SendHandle,
} from "./ShareActions";
import {
  effectiveDeadline,
  linkOf,
  linkState,
  linkTargetOf,
  whatsappText,
  type Recipient,
  type RsvpSnapshot,
} from "./view";

const CREATE_FAILED = "Non sono riuscito a crearli tutti.";
const EXPIRED_TEXT = "I link sono scaduti: sposta la data per riattivarli.";
/** The mark of an invitation did not get written: the link still opens the page of today (BR16). */
const INVITE_MARK_ERROR =
  "Non sono riuscito a segnare l'invito come mandato: il link apre ancora la pagina di prima. Riprova.";
const NOT_RESTORED =
  "Non sono riuscito a rimettere le cose come prima: il link potrebbe già aprire l'invito. Riprova da qui.";

/** What "Annulla" needs to take a mark back. */
interface Undo {
  linkId: string;
  previous: SharedWhole;
  name: string;
}
type UrlEntry = { url: string } | { error: string; kind: "generic" | "refresh" };
type Q = QueueState<Undo>;

const reducer = reduceQueue<Undo>;

/** "Anna, Marco e altre 2 persone": the people a group's link covers (groups only). */
function subtitle(names: readonly string[]): string {
  const list = names.map((n) => n.trim()).filter(Boolean);
  if (list.length <= 3) {
    return list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} e ${list.at(-1)}`;
  }
  return `${list[0]}, ${list[1]} e altre ${list.length - 2} persone`;
}

/** Plural of "restano": the design's wording, "Ne resta 1" for one. */
const left = (n: number, of: number) => `${n === 1 ? "Ne resta" : "Ne restano"} ${n} su ${of}`;

/**
 * "Invia i link" (design §2, AC13). Mount it when open. `recipients` must be in the list's order
 * (`buildSections`); `snapshot` is the live `loadRsvp` data, so each step reads the server state of
 * the CURRENT recipient only (BR10) while the list and M stay fixed once step 1 ends. Marks refresh
 * the screen through `router.refresh()`. `firstNamesOf` = first names of the people a recipient's
 * link covers (WhatsApp greeting and the line under the title); `couple` = the partners' first names.
 * Focus returns to the opener on close (`useFocusReturn`, PR #7). With `invite` each send is an invitation
 * (AC19): the preview of THAT recipient, the couple's message, the mark written in the tap before the share
 * leaves and taken back if it is cancelled (BR16); without a partner's name it is today's send.
 */
export function QueueSheet({
  recipients,
  snapshot,
  dateChosen,
  couple,
  firstNamesOf,
  invite,
  now: nowProp,
  onOpenChange,
}: {
  /** The invitation's choices and the live people; absent while the schema has no invitations. */
  invite?: InviteSendSource;
  recipients: readonly Recipient[];
  snapshot: RsvpSnapshot;
  dateChosen: boolean;
  couple: readonly string[];
  firstNamesOf: (recipient: Recipient) => readonly string[];
  /** Test seam: the instant "expired" is judged at (default: when the sheet opens). */
  now?: Date;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const returnFocus = useFocusReturn(true, ["Invia i link", "Altro"]);
  const [now] = useState(() => nowProp ?? new Date());
  const input = useMemo(() => queueInput(recipients, snapshot, now), [recipients, snapshot, now]);
  const byId = useMemo(() => new Map(recipients.map((r) => [r.id, r])), [recipients]);

  // "intro" = step 1; "waiting" = links created, waiting for the refreshed snapshot to fix the list.
  const [phase, setPhase] = useState<"intro" | "waiting" | "queue">(
    input.missing.length > 0 && !input.expired ? "intro" : "queue",
  );
  const [state, dispatch] = useReducer(reducer, undefined, (): Q =>
    initialQueue<Undo>(
      input.expired || input.missing.length > 0 ? [] : input.ready.map((r) => r.id),
    ),
  );
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState<{ text: string; retry: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [renewed, setRenewed] = useState<ReadonlySet<string>>(new Set());
  const [notices, setNotices] = useState<Record<string, string>>({});
  const [urls, setUrls] = useState<Record<string, UrlEntry>>({});
  const [reload, setReload] = useState(0);
  const [edit, setEdit] = useState<{ id: string; text: string } | null>(null);
  const waitingFor = useRef<RsvpSnapshot | null>(null);
  const requested = useRef(new Set<string>());
  /** A send is running (the guard of a double tap), and which recipient it is for (it keeps the screen still). */
  const sending = useRef(false);
  const [pending, setPending] = useState<string | null>(null);
  /** The answer of the mark of this recipient is lost (SEC2-4): it stays on screen with Riprova. */
  const [uncertain, setUncertain] = useState<{ id: string; linkId: string; name: string } | null>(
    null,
  );
  const mounted = useRef(false);
  /** Recipients whose mark was taken back (value: the snapshot has said "Condiviso" since). */
  const undone = useRef(new Map<string, boolean>());
  const focusRef = useRef<HTMLHeadingElement>(null);

  const deadline = effectiveDeadline(snapshot);
  const closed = snapshot.deadlineClosed === true;
  const current = state.current ? (byId.get(state.current) ?? null) : null;
  const next = upcoming(state);
  const currentState = current ? linkState(current, snapshot, now) : null;
  // While its send runs, the recipient stays on screen even if the refreshed snapshot already says "Condiviso".
  const linkIdFor = (r: Recipient | null | undefined) =>
    r && (pending === r.id || linkState(r, snapshot, now).kind === "to_share")
      ? (linkOf(r, snapshot.links)?.id ?? null)
      : null;
  const plan = useMemo(
    () => (invite && current ? planSend(invite, current.memberIds) : null),
    [invite, current],
  );
  const sendsInvite = plan?.kind === "invite";
  const currentLinkId = linkIdFor(current);
  const nextLinkId = linkIdFor(next ? byId.get(next) : null);
  const entry = currentLinkId ? urls[currentLinkId] : undefined;

  const focusTarget = useCallback(() => {
    (
      focusRef.current ??
      document.querySelector<HTMLElement>('[role="dialog"] [data-slot="sheet-title"]')
    )?.focus();
  }, []);
  // Focus follows every transition (design §9): the title of the one now shown, or of the end.
  useEffect(() => focusTarget(), [phase, state.seq, focusTarget]);

  const drop = useCallback(
    (id: string, text: string, refresh: boolean) => {
      setNotices((prev) => ({ ...prev, [id]: text }));
      dispatch({ type: "drop", id });
      if (refresh) router.refresh();
    },
    [router],
  );

  // After "Crea i link mancanti": the list is fixed from the refreshed snapshot, not before.
  useEffect(() => {
    if (phase !== "waiting" || snapshot === waitingFor.current) return;
    dispatch({ type: "start", ids: input.ready.map((r) => r.id) });
    setPhase("queue");
  }, [phase, snapshot, input.ready]);

  // BR10: only the current recipient is checked against the server state.
  // A link the server says is gone (`link_not_working`...) is skipped the same way, no retry.
  const kind = currentState?.kind ?? null;
  const staleError = entry !== undefined && "error" in entry && entry.kind === "refresh";
  useEffect(() => {
    if (phase !== "queue" || !current || kind === null) return;
    // Its send is running: the mark the refresh shows is ours, not a reason to skip.
    if (pending === current.id) return;
    // After an undo the snapshot may still say "Condiviso" (a refresh of the mark can land after
    // the undo, or the one of the undo is still on its way): that is not a reason to skip.
    if (kind === "shared" && undone.current.has(current.id)) {
      undone.current.set(current.id, true);
      return;
    }
    if (kind === "to_share" && undone.current.get(current.id)) undone.current.delete(current.id);
    if (kind === "to_share" && !staleError) return;
    // Syncs the fixed list with the server state that arrives through `router.refresh()` (BR10).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    drop(
      current.id,
      kind === "shared"
        ? `${current.name} ha già il link segnato come condiviso: l'ho saltato.`
        : `Il link di ${current.name} non funziona più: l'ho saltato.`,
      staleError,
    );
  }, [phase, current, kind, staleError, pending, drop]);

  // URLs of the current and of the next recipient load ahead (ARC-9): the taps need no `await`.
  const wanted = [currentLinkId, nextLinkId].filter((id): id is string => id !== null);
  const wantedKey = wanted.join(",");
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    for (const linkId of wantedKey ? wantedKey.split(",") : []) {
      if (requested.current.has(linkId)) continue;
      requested.current.add(linkId);
      getLinkUrlAction({ linkId })
        .catch(() => ({ ok: false as const, code: "network", message: "" }))
        .then((result) => {
          if (!mounted.current) return;
          const value: UrlEntry = result.ok
            ? { url: result.data.url }
            : {
                error: result.message,
                kind: RSVP_STALE_CODES.has(result.code) ? "refresh" : "generic",
              };
          setUrls((prev) => ({ ...prev, [linkId]: value }));
        });
    }
  }, [wantedKey, reload]);

  async function create() {
    setCreateError(null);
    setBusy(true);
    let result: Awaited<ReturnType<typeof createLinksAction>>;
    try {
      result = await createLinksAction({
        targets: input.missing.map(linkTargetOf),
      });
    } catch {
      setBusy(false);
      setCreateError({ text: `${CREATE_FAILED} Controlla la connessione.`, retry: true });
      return;
    }
    setBusy(false);
    if (!result.ok) {
      setCreateError({
        text: result.code === "session" ? result.message : CREATE_FAILED,
        retry: result.code !== "session",
      });
      if (RSVP_STALE_CODES.has(result.code)) router.refresh();
      return;
    }
    setRenewed(new Set(input.resendIds));
    if (result.data.created === 0) {
      dispatch({ type: "start", ids: input.ready.map((r) => r.id) });
      setPhase("queue");
      return;
    }
    waitingFor.current = snapshot;
    setPhase("waiting");
    router.refresh();
  }

  function carryOn() {
    dispatch({ type: "start", ids: input.ready.map((r) => r.id) });
    setPhase("queue");
  }

  function request(
    linkId: string,
    withInvite: boolean,
    onLate: (previous: SharedWhole) => void = () => router.refresh(),
  ): Promise<MarkReply> {
    return askMark(
      () => markSharedAction(withInvite ? { linkId, invite: true } : { linkId }),
      (code) => RSVP_STALE_CODES.has(code),
      onLate,
    );
  }

  /** The send counts: on to the next, with "Appena segnato" and its Annulla (also when the answer came late). */
  function advance(id: string, linkId: string, name: string, previous: SharedWhole) {
    setError(null);
    setUncertain(null);
    dispatch({ type: "mark", id, undo: { linkId, previous, name } });
    sending.current = false;
    setPending(null);
    router.refresh();
  }

  /** "Riprova" after a lost answer: ask for the mark again. */
  async function retryMark() {
    if (!uncertain || sending.current) return;
    sending.current = true;
    const { id, linkId, name } = uncertain;
    const reply = await request(linkId, true, (previous) => advance(id, linkId, name, previous));
    if (reply.kind === "ok") return advance(id, linkId, name, reply.previous);
    sending.current = false;
    if (reply.kind === "refused") {
      setUncertain(null);
      setPending(null);
      if (reply.gone) drop(id, `Il link di ${name} non funziona più: l'ho saltato.`, true);
      else setError(INVITE_MARK_ERROR);
    } else router.refresh();
  }

  /**
   * Starts the send of the current recipient from the tap. An invitation writes its mark NOW, in the same tap and
   * without waiting (BR16); the share goes out next to it and its outcome decides: `done` keeps the mark and moves
   * on, `cancel` takes it back and stays. Today's send marks only in `done`. A second tap meanwhile is ignored.
   */
  function begin(): SendHandle | null {
    if (!current || !currentLinkId || sending.current) return null;
    const { id, name } = current;
    const linkId = currentLinkId;
    sending.current = true;
    setPending(id);
    setUncertain(null);
    let cancelled = false;
    let counted = false;
    const undoMark = async (previous: SharedWhole) => {
      try {
        return (await unmarkSharedAction({ linkId, previous })).ok;
      } catch {
        return false;
      }
    };
    // an answer that comes after the wait: kept if the send went through, taken back if it was cancelled
    const late = (previous: SharedWhole) => {
      if (cancelled) void undoMark(previous).then(() => router.refresh());
      else if (counted) router.refresh();
      else advance(id, linkId, name, previous);
    };
    const early = sendsInvite ? request(linkId, true, late) : null;
    const finish = () => {
      sending.current = false;
      setPending(null);
    };
    return {
      async done() {
        let reply = await (early ?? request(linkId, false));
        // the mark of an invitation that did not come is tried once more now that the share is closed (plan §4)
        if (reply.kind !== "ok" && !(reply.kind === "refused" && reply.gone) && early) {
          reply = await request(linkId, true, late);
        }
        if (reply.kind === "ok") {
          counted = true;
          advance(id, linkId, name, reply.previous);
        } else if (reply.kind === "lost" && early) {
          // the mark may be written: the recipient stays on screen (pending) with Riprova; the row shows the real state
          sending.current = false;
          setUncertain({ id, linkId, name });
          router.refresh();
        } else {
          finish();
          if (reply.kind === "refused" && reply.gone) {
            drop(id, `Il link di ${name} non funziona più: l'ho saltato.`, true);
          } else setError(early ? INVITE_MARK_ERROR : SHARE_ERROR);
        }
      },
      async cancel() {
        cancelled = true;
        const reply = early ? await early : null;
        if (reply?.kind === "ok") {
          if (await undoMark(reply.previous)) {
            // The snapshot may still say "Condiviso" until the refresh arrives: not a reason to skip.
            undone.current.set(id, false);
          } else setError(NOT_RESTORED);
          router.refresh();
        } else if (reply?.kind === "lost") {
          setError(NOT_RESTORED); // it may be written and nobody can take it back from here
          router.refresh();
        }
        finish();
      },
    };
  }

  async function takeBack(last: { id: string; undo: Undo }) {
    setError(null);
    try {
      const back = await unmarkSharedAction({
        linkId: last.undo.linkId,
        previous: last.undo.previous,
      });
      if (!back.ok) {
        setError(back.message);
        return;
      }
    } catch {
      setError(SHARE_ERROR);
      return;
    }
    // The snapshot still says "Condiviso" until the refresh arrives: that is not a reason to skip.
    undone.current.set(last.id, false);
    dispatch({ type: "undo", id: last.id });
    router.refresh();
  }

  const expired = input.expired;
  const total = state.total;
  const done = phase === "queue" && !expired && state.current === null && total > 0;
  const skipped = skippedCount(state);
  const droppedTotal = state.order.filter((id) => state.status[id] === "dropped").length;
  const shownUrl = entry && "url" in entry ? entry.url : null;
  // An invitation's text starts from Messaggi, may be edited for this recipient; the link is always the app's.
  const body =
    plan?.kind === "invite" ? (edit && edit.id === current?.id ? edit.text : plan.chat) : "";
  const message =
    current && shownUrl
      ? plan?.kind === "invite"
        ? inviteMessage(body, shownUrl, closed ? null : (deadline?.on ?? null), now)
        : edit?.id === current.id
          ? edit.text
          : whatsappText({
              firstNames: firstNamesOf(current),
              couple,
              url: shownUrl,
              deadline: deadline?.on,
              now,
            })
      : "";
  const deadlineText = closed ? null : deadlineLine(deadline?.on, now);

  return (
    <Sheet open onOpenChange={(open) => (busy ? undefined : onOpenChange(open))}>
      <PanelContent
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          focusTarget();
        }}
        onCloseAutoFocus={returnFocus}
      >
        <SheetHeader>
          <SheetTitle tabIndex={-1} className="outline-none">
            Invia i link
          </SheetTitle>
        </SheetHeader>

        {closed ? (
          <p role="note" className="border-border rounded-md border p-3 text-base">
            {ANSWERS_CLOSED}
          </p>
        ) : deadlineText ? (
          <p className="text-base">{deadlineText}</p>
        ) : null}

        {expired ? (
          <p className="text-base">{EXPIRED_TEXT}</p>
        ) : phase === "intro" ? (
          <div className="flex flex-col gap-3">
            <p className="text-base">
              {`${input.missing.length === 1 ? "1 destinatario non ha" : `${input.missing.length} destinatari non hanno`} un link che funziona.`}
              {input.resendIds.length > 0
                ? ` ${input.resendIds.length === 1 ? "1 ne aveva uno che non funziona più." : `${input.resendIds.length} ne avevano uno che non funziona più.`}`
                : ""}
            </p>
            {!dateChosen ? (
              <p role="note" className="border-border rounded-md border p-3 text-base">
                {DATE_NOT_CHOSEN}
              </p>
            ) : null}
            {createError ? (
              <p role="alert" className="text-destructive text-base">
                {createError.text}
              </p>
            ) : null}
            {createError && !createError.retry ? null : (
              <Button type="button" disabled={busy} onClick={() => void create()}>
                {busy
                  ? "Un attimo…"
                  : createError
                    ? "Riprova"
                    : `Crea i link mancanti (${input.missing.length})`}
              </Button>
            )}
            {input.ready.length > 0 ? (
              <Button type="button" variant="outline" disabled={busy} onClick={carryOn}>
                {`Continua con quelli pronti (${input.ready.length})`}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => onOpenChange(false)}
              >
                Non ora
              </Button>
            )}
          </div>
        ) : phase === "waiting" ? (
          <p role="status" className="text-base">
            Un attimo…
          </p>
        ) : total === 0 ? (
          <div className="flex flex-col gap-3">
            <h3 ref={focusRef} tabIndex={-1} className="text-lg font-semibold outline-none">
              Non c&apos;è nulla da mandare
            </h3>
            <p className="text-base">Tutti hanno già ricevuto il loro link.</p>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Chiudi
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div role="status">
              {state.last ? (
                <div className="bg-muted flex items-center justify-between gap-2 rounded-md p-2 pl-3">
                  <span className="min-w-0 text-base">{`Appena segnato: ${state.last.undo.name}`}</span>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 shrink-0"
                    onClick={() => state.last && void takeBack(state.last)}
                  >
                    Annulla
                  </Button>
                </div>
              ) : null}
            </div>
            <div role="status">
              {state.dropped && notices[state.dropped] ? (
                <p className="text-base">{notices[state.dropped]}</p>
              ) : null}
              {!done ? (
                <p key={state.seq} className="text-base">
                  {left(remaining(state), total)}
                </p>
              ) : null}
            </div>

            {done ? (
              <div className="flex flex-col gap-3">
                <h3 ref={focusRef} tabIndex={-1} className="text-lg font-semibold outline-none">
                  {skipped > 0
                    ? `${skipped === 1 ? "Ne resta" : "Ne restano"} ${skipped} che hai saltato`
                    : droppedTotal > 0
                      ? "Fatto"
                      : "Hai mandato tutti i link"}
                </h3>
                {droppedTotal > 0 ? (
                  <p className="text-base">
                    {droppedTotal === 1
                      ? "1 non si è potuto mandare: il suo link non funziona più o era già condiviso."
                      : `${droppedTotal} non si sono potuti mandare: il loro link non funziona più o era già condiviso.`}
                  </p>
                ) : null}
                {skipped > 0 ? (
                  <Button type="button" onClick={() => dispatch({ type: "restart" })}>
                    Ricomincia dai saltati
                  </Button>
                ) : null}
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                  Chiudi
                </Button>
              </div>
            ) : current ? (
              <div className="flex flex-col gap-3">
                <div>
                  <h3 ref={focusRef} tabIndex={-1} className="text-lg font-semibold outline-none">
                    {current.name}
                  </h3>
                  {current.kind === "group" ? (
                    <p className="text-muted-foreground text-base">
                      {subtitle(firstNamesOf(current))}
                    </p>
                  ) : null}
                  {renewed.has(current.id) ? (
                    <p className="text-base">Link nuovo: il vecchio non funziona più.</p>
                  ) : null}
                </div>

                {!dateChosen ? (
                  <p role="note" className="border-border rounded-md border p-3 text-base">
                    {DATE_NOT_CHOSEN}
                  </p>
                ) : null}
                {plan ? (
                  <>
                    <SendNotes plan={plan} oldLink={false} />
                    <SendPreview key={current.id} plan={plan} />
                  </>
                ) : null}

                {plan?.kind === "blocked" ? null : entry === undefined ? (
                  <div role="status" aria-label="Carico il link" className="flex flex-col gap-3">
                    <div className="bg-muted h-24 animate-pulse rounded-md" />
                    <div className="bg-muted h-11 animate-pulse rounded-md" />
                  </div>
                ) : "error" in entry ? (
                  <div className="flex flex-col gap-2">
                    <p role="alert" className="text-destructive text-base">
                      {`Non riesco a preparare il link di ${current.name}.`}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      onClick={() => {
                        if (!currentLinkId) return;
                        requested.current.delete(currentLinkId);
                        setUrls((prev) => {
                          const rest = { ...prev };
                          delete rest[currentLinkId];
                          return rest;
                        });
                        setReload((n) => n + 1);
                      }}
                    >
                      Riprova
                    </Button>
                  </div>
                ) : (
                  <>
                    <MessageEditor
                      key={current.id}
                      message={sendsInvite ? body : message}
                      onChange={(text) => setEdit({ id: current.id, text })}
                    />
                    {sendsInvite ? (
                      <>
                        <p
                          data-testid="invite-link-line"
                          className="text-muted-foreground text-sm break-all"
                        >
                          {`Dopo il testo l'app aggiunge il link: ${entry.url}`}
                        </p>
                        <p className="text-muted-foreground text-sm">
                          {`Qui lo cambi solo per questo invio; il testo di tutti si cambia in Messaggi. ${COPY_COUNTS}`}
                        </p>
                      </>
                    ) : null}
                    <ShareActions
                      url={entry.url}
                      message={message}
                      onSend={begin}
                      onError={setError}
                      whatsappFirst
                      copyFirst={sendsInvite}
                    />
                  </>
                )}
                {uncertain?.id === current.id ? (
                  <div className="flex flex-col gap-2">
                    <p role="alert" className="text-destructive text-base">
                      {MARK_UNSURE}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11 self-start"
                      onClick={() => void retryMark()}
                    >
                      Riprova
                    </Button>
                  </div>
                ) : null}
                {error ? (
                  <p role="alert" className="text-destructive text-base">
                    {error}
                  </p>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => {
                    setError(null);
                    setUncertain(null);
                    if (!sending.current) setPending(null);
                    dispatch({ type: "skip" });
                  }}
                >
                  Salta
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </PanelContent>
    </Sheet>
  );
}

/** The message of ONE recipient and "Modifica il messaggio"; remounted (key) for the next one. */
function MessageEditor({
  message,
  onChange,
}: {
  message: string;
  onChange: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-base">
        <span className="font-medium">Messaggio: </span>
        <span className="line-clamp-3">{message}</span>
      </p>
      <Button
        type="button"
        variant="ghost"
        className="min-h-11 justify-start"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? (
          <ChevronDown aria-hidden className="size-5" />
        ) : (
          <ChevronRight aria-hidden className="size-5" />
        )}
        Modifica il messaggio
      </Button>
      {open ? (
        <>
          <label htmlFor="queue-message" className="text-base font-medium">
            Messaggio
          </label>
          <textarea
            id="queue-message"
            value={message}
            rows={4}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => onChange(event.target.value)}
            className="border-input bg-background min-h-24 w-full rounded-md border p-3 text-base"
          />
        </>
      ) : null}
    </div>
  );
}
