"use client";

import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Sheet, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import type { createVideoRunner } from "@/features/invites/files/runner";
import { STILL_OPEN } from "@/features/invites/couple/send-invite";
import { PanelContent } from "@/features/timeline/PanelContent";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";
import {
  createLinksAction,
  getLinkUrlAction,
  markSharedAction,
  unmarkSharedAction,
} from "./actions";
import { RSVP_STALE_CODES, SHARE_ERROR } from "./constants";
import { askMark, planSend, type InviteSendSource, type SharedWhole } from "./invite-send";
import {
  atStart,
  initialQueue,
  queueInput,
  reduceQueue,
  remaining,
  skippedCount,
  upcoming,
  type QueueState,
} from "./queue";
import { QueueMessage } from "./QueueMessage";
import type { QueueTarget } from "./QueueSlot";
import { SendNotes } from "./SendPanel";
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

/** The invitations bring the video and the fonts: only when they are sent. */
const QueueInvites = lazy(() =>
  import("./QueueInvites").then((m) => ({ default: m.QueueInvites })),
);

/** What "Annulla" needs to take a mark back; an invitation's own slot does it by itself (`invite`). */
type Undo =
  { kind: "link"; linkId: string; previous: SharedWhole; name: string } | { kind: "invite" };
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

const alreadyShared = (name: string) =>
  `${name} ha già il link segnato come condiviso: l'ho saltato.`;
const notWorking = (name: string) => `Il link di ${name} non funziona più: l'ho saltato.`;

/** Plural of "restano": the design's wording, "Ne resta 1" for one. */
const left = (n: number, of: number) => `${n === 1 ? "Ne resta" : "Ne restano"} ${n} su ${of}`;

/**
 * "Invia i link" (design §2, AC13). Mount it when open. `recipients` must be in the list's order
 * (`buildSections`); `snapshot` is the live `loadRsvp` data, so each step reads the server state of
 * the CURRENT recipient only (BR10) while the list and M stay fixed once step 1 ends. Marks refresh
 * the screen through `router.refresh()`. `firstNamesOf` = first names of the people a recipient's
 * link covers (WhatsApp greeting and the line under the title); `couple` = the partners' first names.
 * Focus returns to the opener on close (`useFocusReturn`, PR #7). With `invite` each send is an invitation
 * (`QueueInvites`: preview, video, mark and archived copy as in "Manda l'invito", AC11); what is left here is the list,
 * and today's send for whoever has no invitation (no partner's name, BR4; an old database).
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
  onSplitGroup,
  createRunner,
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
  /** "Dividi il gruppo" of the notice over 12 names: the caller swaps this sheet for the division. */
  onSplitGroup?: (recipient: Recipient) => void;
  /** Tests only. */
  createRunner?: typeof createVideoRunner;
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
  /** Whose send is running here (the guard of a double tap). A send that never ends does not hold the others. */
  const sending = useRef<string | null>(null);
  /** The same for the eyes: its buttons wait. */
  const [sendingId, setSendingId] = useState<string | null>(null);
  /** Plain sends that counted, by person, and who waits for the open one to end: for a share completed late. */
  const counted = useRef(new Map<string, number>());
  const waiting = useRef<(() => void)[]>([]);
  /** Who is on screen now, for an answer that comes late. */
  const onScreen = useRef<string | null>(null);
  /** "Annulla" of the plain send is on its way. */
  const [undoing, setUndoing] = useState(false);
  const [withVideo, setWithVideo] = useState(true);
  const [noVideo, setNoVideo] = useState(false);
  /** Where the invitations put "Appena segnato". */
  const [strips, setStrips] = useState<HTMLElement | null>(null);
  /** Some were sent before: closed or reloaded half way, the queue starts again from who is missing. */
  const [resumed] = useState(() =>
    recipients.some((r) => linkState(r, snapshot, now).kind === "shared"),
  );
  const mounted = useRef(false);
  /** Recipients whose mark was written or taken back here (value: the snapshot has said "Condiviso" since). */
  const undone = useRef(new Map<string, boolean>());
  const focusRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    onScreen.current = state.current;
  });

  const deadline = effectiveDeadline(snapshot);
  const closed = snapshot.deadlineClosed === true;
  const current = state.current ? (byId.get(state.current) ?? null) : null;
  const next = upcoming(state);
  const currentState = current ? linkState(current, snapshot, now) : null;
  const linkIdFor = (r: Recipient | null | undefined) =>
    r && linkState(r, snapshot, now).kind === "to_share"
      ? (linkOf(r, snapshot.links)?.id ?? null)
      : null;
  const planOf = (r: Recipient | null | undefined) =>
    invite && r ? planSend(invite, r.memberIds) : null;
  const plan = planOf(current);
  /** The invitation of a recipient: also while the page already says "Condiviso", which is this queue's doing. */
  const targetOf = (r: Recipient | null | undefined): QueueTarget | null => {
    const its = planOf(r);
    if (!r || !its || its.kind === "plain") return null;
    const state = linkState(r, snapshot, now).kind;
    const link = state === "to_share" || state === "shared" ? linkOf(r, snapshot.links) : null;
    return link
      ? {
          id: r.id,
          linkId: link.id,
          name: r.name,
          isGroup: r.kind !== "guest",
          firstNames: firstNamesOf(r),
          plan: its,
        }
      : null;
  };
  const queued = phase === "queue" && !input.expired;
  const nextOne = next ? byId.get(next) : null;
  const target = queued ? targetOf(current) : null;
  const nextTarget = queued && linkIdFor(nextOne) ? targetOf(nextOne) : null;
  const withInvites = Boolean(invite && (invite.partnerA?.trim() || invite.partnerB?.trim()));
  /** The database keeps "Inviti mandati": without it, the send of release 2 and no video (REV3-5). */
  const archive = invite?.archive !== false;
  /** The send of today, drawn here. */
  const plain = current !== null && (plan === null || plan.kind === "plain");
  const currentLinkId = plain ? linkIdFor(current) : null;
  const nextLinkId = nextOne && !nextTarget && !withInvites ? linkIdFor(nextOne) : null;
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
    // Its send runs here, or was undone: the snapshot says "Condiviso" because of us (a refresh of the mark
    // can land after the undo, or the one of the undo is still on its way), and that is not a reason to skip.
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
      kind === "shared" ? alreadyShared(current.name) : notWorking(current.name),
      staleError,
    );
  }, [phase, current, kind, staleError, drop]);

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

  function free() {
    sending.current = null;
    setSendingId(null);
    for (const go of waiting.current.splice(0)) go();
  }
  function finish(id: string) {
    if (sending.current === id) free();
  }

  /** Today's send, from the tap: nothing is written before it has left. A second tap meanwhile is ignored. */
  function begin(): SendHandle | null {
    if (!current || !currentLinkId || sending.current) return null;
    const { id, name } = current;
    const linkId = currentLinkId;
    sending.current = id;
    setSendingId(id);
    undone.current.set(id, false); // from here "Condiviso" may be our own mark
    const count = () => counted.current.get(id) ?? 0;
    const before = count();
    const done = async () => {
      const reply = await askMark(
        () => markSharedAction({ linkId }),
        (code) => RSVP_STALE_CODES.has(code),
        () => router.refresh(),
      );
      finish(id);
      if (reply.kind === "ok") {
        counted.current.set(id, count() + 1);
        setError(null);
        const { previous } = reply;
        dispatch({ type: "mark", id, undo: { kind: "link", linkId, previous, name } });
        router.refresh();
      } else if (reply.kind === "refused" && reply.gone) {
        drop(id, notWorking(name), true);
      } else setError(SHARE_ERROR);
    };
    const cancel = async () => {
      finish(id);
      undone.current.delete(id);
    };
    return {
      done,
      cancel,
      release() {
        void cancel();
        return async () => {
          // another one to the same person decides first: if it leaves, this one is already said
          while (sending.current === id) {
            await new Promise<void>((go) => waiting.current.push(go));
          }
          if (count() !== before) return false;
          undone.current.set(id, false);
          if (onScreen.current === id && !sending.current) {
            sending.current = id;
            setSendingId(id);
          }
          await done();
          return true;
        };
      },
    };
  }

  async function takeBack(id: string, undo: Extract<Undo, { kind: "link" }>) {
    setError(null);
    setUndoing(true);
    try {
      const back = await unmarkSharedAction({
        linkId: undo.linkId,
        previous: undo.previous,
      });
      if (!back.ok) {
        setError(back.message);
        return;
      }
    } catch {
      setError(SHARE_ERROR);
      return;
    } finally {
      setUndoing(false);
    }
    // The snapshot still says "Condiviso" until the refresh arrives: that is not a reason to skip.
    undone.current.set(id, false);
    dispatch({ type: "undo", id });
    router.refresh();
  }

  const expired = input.expired;
  const total = state.total;
  const done = phase === "queue" && !expired && state.current === null && total > 0;
  const skipped = skippedCount(state);
  const droppedTotal = state.order.filter((id) => state.status[id] === "dropped").length;
  const shownUrl = entry && "url" in entry ? entry.url : null;
  const message =
    current && shownUrl
      ? edit?.id === current.id
        ? edit.text
        : whatsappText({
            firstNames: firstNamesOf(current),
            couple,
            url: shownUrl,
            deadline: deadline?.on,
            now,
          })
      : "";
  const lastUndo = state.last?.undo;
  const videoSwitch =
    withInvites && archive && !noVideo ? (
      <div className="flex flex-col gap-1">
        <div className="flex min-h-11 items-center justify-between gap-3">
          <label htmlFor="queue-with-video" className="grow text-base font-medium">
            Con il video
          </label>
          <Switch
            id="queue-with-video"
            aria-describedby="queue-with-video-help"
            checked={withVideo}
            onCheckedChange={setWithVideo}
          />
        </div>
        <p id="queue-with-video-help" className="text-muted-foreground text-sm">
          Spento: manda solo il messaggio con il link; conta come invito mandato.
        </p>
      </div>
    ) : null;
  const deadlineText = closed ? null : deadlineLine(deadline?.on, now);

  return (
    <Sheet open onOpenChange={(open) => (busy ? undefined : onOpenChange(open))}>
      <PanelContent
        aria-describedby={undefined}
        // the buttons that stay at the bottom never cover what has the focus
        className="scroll-pb-44"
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
            {videoSwitch}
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
            {atStart(state) ? (
              <>
                {resumed && withInvites ? (
                  <p className="text-base">{`Riparti da chi manca (${remaining(state)})`}</p>
                ) : null}
                {videoSwitch}
              </>
            ) : null}
            <div role="status">
              {withInvites ? (
                <div ref={setStrips} className="flex flex-col gap-2 empty:hidden" />
              ) : null}
              {state.last && lastUndo?.kind === "link" ? (
                <div className="bg-muted flex items-center justify-between gap-2 rounded-md p-2 pl-3">
                  <span className="min-w-0 text-base">{`Appena segnato: ${lastUndo.name}`}</span>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 shrink-0"
                    disabled={undoing}
                    onClick={() => state.last && void takeBack(state.last.id, lastUndo)}
                  >
                    {undoing ? "Un attimo…" : "Annulla"}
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

                {plain && !dateChosen ? (
                  <p role="note" className="border-border rounded-md border p-3 text-base">
                    {DATE_NOT_CHOSEN}
                  </p>
                ) : null}
                {plan?.kind === "plain" ? <SendNotes plan={plan} oldLink={false} /> : null}

                {!plain ? null : entry === undefined ? (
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
                    <QueueMessage
                      key={current.id}
                      message={message}
                      onChange={(text) => setEdit({ id: current.id, text })}
                    />
                    <ShareActions
                      key={`share-${current.id}`}
                      url={entry.url}
                      message={message}
                      onSend={begin}
                      onError={setError}
                      busy={sendingId === current.id}
                      whatsappFirst
                    />
                  </>
                )}
                {error ? (
                  <p role="alert" className="text-destructive text-base">
                    {error}
                  </p>
                ) : null}
                {plain ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    onClick={() => {
                      setError(null);
                      free(); // a share that has not answered does not hold the next one
                      dispatch({ type: "skip" });
                    }}
                  >
                    Salta
                  </Button>
                ) : null}
              </div>
            ) : null}

            {withInvites ? (
              <Suspense
                fallback={
                  target ? (
                    <div className="bg-muted h-64 animate-pulse rounded-md" aria-hidden="true" />
                  ) : null
                }
              >
                <QueueInvites
                  current={target}
                  next={nextTarget}
                  live={
                    target && plan && plan.kind !== "plain" ? JSON.stringify(plan.content) : null
                  }
                  marked={(id) => state.status[id] === "marked"}
                  last={lastUndo?.kind === "invite" ? (state.last?.id ?? null) : null}
                  strips={strips}
                  withVideo={archive && withVideo && !noVideo}
                  archive={archive}
                  dateChosen={dateChosen}
                  couple={couple}
                  deadline={closed ? null : (deadline?.on ?? null)}
                  now={now}
                  onBegin={(id) => {
                    setError(null);
                    undone.current.set(id, false);
                  }}
                  onSent={({ id }) => dispatch({ type: "mark", id, undo: { kind: "invite" } })}
                  onUndone={(id) => {
                    undone.current.set(id, false);
                    dispatch({ type: "undo", id });
                  }}
                  onUnsent={({ id, name }, stillOpen) => {
                    undone.current.set(id, false);
                    setNotices((prev) => ({
                      ...prev,
                      [id]: `A ${name} non è partito: lo ritrovi alla fine, con i saltati.${stillOpen ? ` ${STILL_OPEN}` : ""}`,
                    }));
                    dispatch({ type: "unsent", id });
                  }}
                  onShared={({ id, name }) => drop(id, alreadyShared(name), true)}
                  onStale={({ id, name }) => drop(id, notWorking(name), true)}
                  onSkip={() => dispatch({ type: "skip" })}
                  onNoVideo={() => setNoVideo(true)}
                  onSplit={
                    onSplitGroup
                      ? (id) => {
                          const group = byId.get(id);
                          if (group) onSplitGroup(group);
                        }
                      : undefined
                  }
                  createRunner={createRunner}
                />
              </Suspense>
            ) : null}
          </div>
        )}
      </PanelContent>
    </Sheet>
  );
}
