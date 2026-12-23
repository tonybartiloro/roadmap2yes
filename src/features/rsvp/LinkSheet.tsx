"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatLongDate } from "@/components/format";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";
import { PanelContent } from "@/features/timeline/PanelContent";
import type { PlainDate } from "@/lib/dates/plain-date";
import {
  createLinksAction,
  getLinkUrlAction,
  markSharedAction,
  revokeLinkAction,
  rotateLinkAction,
  unmarkSharedAction,
} from "./actions";
import { LINK_ERROR, RSVP_STALE_CODES, SHARE_ERROR, STALE_MESSAGE } from "./constants";
import {
  COPY_COUNTS,
  askMark,
  inviteMessage,
  MARK_UNSURE,
  planSend,
  type MarkReply,
  type InviteSendSource,
  type SharedWhole,
} from "./invite-send";
import { SendNotes, SendPreview } from "./SendPanel";
import {
  ANSWERS_CLOSED,
  DATE_NOT_CHOSEN,
  deadlineLine,
  ShareActions,
  type SendHandle,
} from "./ShareActions";
import {
  formatSharedDay,
  linkStateText,
  linkTargetOf,
  whatsappText,
  type LinkState,
  type Recipient,
  type RsvpLink,
} from "./view";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";

type UrlResult = {
  linkId: string;
  url: string | null;
  error: string | null;
  kind: "generic" | "hash" | "refresh";
};
type Confirm = "rotate" | "revoke";
type Undo = { linkId: string; previous: SharedWhole; how: string; day: string; until: number };

/** The mark of an invitation did not get written: the link still opens the page of today (BR16). */
const INVITE_MARK_ERROR =
  "Non sono riuscito a segnare l'invito come mandato: il link apre ancora la pagina di prima. Riprova.";
const NOT_RESTORED =
  "Non sono riuscito a rimettere le cose come prima: il link potrebbe già aprire l'invito. Riprova da qui.";

/**
 * The title keeps the id Radix gave it (the dialog's `aria-labelledby` points to it, DES-59), so
 * it is found by its slot, inside the open dialog.
 */
const focusTitle = () =>
  document.querySelector<HTMLElement>('[role="dialog"] [data-slot="sheet-title"]')?.focus();

/**
 * "Link di {destinatario}" (design §1.2). The URL loads when the sheet opens, so Copia, Condividi
 * and WhatsApp work with one tap. "Condiviso il" is written only after a copy, a completed share
 * or the WhatsApp tap (never on AbortError or a refused clipboard). With `invite` (the choices, the texts
 * and the people) a send is an INVITATION (AC19): the exact preview first, the couple's message with the
 * link added by the app, and the mark written in the same tap BEFORE the share opens (BR16), taken back
 * if the share is cancelled. Without a partner's name, or without `invite`, it is today's send. While the sheet is open its
 * "Annulla" is a line INSIDE the sheet (a modal sheet blocks the toaster, DES-45); if the sheet
 * closes inside the window the same Annulla moves to a toast. Mount it when open (with a `key`);
 * the lists refresh through `router.refresh()`.
 *
 * `recipient`/`link`/`state` come from `view.ts`; `hadLink` = a revoked link exists for the
 * recipient (label "Crea un nuovo link", also when the sheet is reopened); `firstNames` = first
 * names of the people it covers (WhatsApp greeting, max 3); `couple` = the partners' first names;
 * `expiresOn` = last working day (null while the date is not chosen); `dateChosen` = the date is
 * chosen (BR8 warning, date only); `resendNames` = who "Da rimandare" is about.
 */
export function LinkSheet({
  recipient,
  link,
  hadLink = false,
  state,
  expiresOn,
  dateChosen,
  firstNames,
  couple,
  resendNames = [],
  deadline = null,
  closed = false,
  now: nowProp,
  canWrite,
  invite,
  onMoveNames,
  onOpenChange,
}: {
  /** "Sposta i nomi" of the invitation (two or more people); the caller swaps this sheet for it. */
  onMoveNames?: () => void;
  /** The invitation's choices and the live people; absent while the schema has no invitations. */
  invite?: InviteSendSource;
  recipient: Recipient;
  link: RsvpLink | null;
  hadLink?: boolean;
  state: LinkState;
  expiresOn: PlainDate | null;
  dateChosen: boolean;
  firstNames: readonly string[];
  couple: readonly string[];
  resendNames?: readonly string[];
  /** `effectiveDeadline(snapshot)?.on`: the day answers close (null = no deadline, or closed). */
  deadline?: PlainDate | null;
  /** `snapshot.deadlineClosed`: answers are closed, the D9 note is shown. */
  closed?: boolean;
  /** The instant the deadline is judged at (T15 passes the server's); default: when it opens. Test seam: the instant the deadline is judged at (default: when the sheet opens). */
  now?: Date;
  canWrite: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [now] = useState(() => nowProp ?? new Date());
  const returnFocus = useFocusReturn(true, [`Invia il link di ${recipient.name}`, "Altro"]);
  const confirmOpener = useRef<Element | null>(null);
  const [fetched, setFetched] = useState<UrlResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>("rotate");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [edited, setEdited] = useState<string | null>(null);
  const [revokedId, setRevokedId] = useState<string | null>(null);
  const [retiredId, setRetiredId] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [undo, setUndo] = useState<Undo | null>(null);
  const undoRef = useRef<Undo | null>(null);
  const sending = useRef(false);
  /** The answer of the mark of an invitation is lost (SEC2-4): the link may already open it. */
  const [uncertain, setUncertain] = useState<{ linkId: string; how: string } | null>(null);
  const plan = useMemo(
    () => (invite ? planSend(invite, recipient.memberIds) : null),
    [invite, recipient.memberIds],
  );

  const expired = state.kind === "expired";
  // A link we just revoked or replaced is dead: never offered, even before the refresh arrives.
  const retiring = link !== null && link.id === retiredId;
  const linkId = link && link.id !== revokedId && link.id !== retiredId ? link.id : null;
  const working = (state.kind === "shared" || state.kind === "to_share") && linkId !== null;
  const showActions = working && canWrite;

  useEffect(() => {
    if (!showActions || !linkId) return;
    let live = true;
    getLinkUrlAction({ linkId })
      .catch(() => ({ ok: false as const, code: "network", message: LINK_ERROR }))
      .then((result) => {
        if (!live) return;
        if (result.ok) {
          setFetched({ linkId, url: result.data.url, error: null, kind: "generic" });
          return;
        }
        // "stale" = hash mismatch or rotated secret: "va rigenerato" (Nuovo link fixes it). The
        // other stale codes mean the screen is out of date: reload it, no retry (REV-24).
        const refresh = RSVP_STALE_CODES.has(result.code);
        const kind = result.code === "stale" ? "hash" : refresh ? "refresh" : "generic";
        setFetched({ linkId, url: null, error: result.message, kind });
        if (refresh) router.refresh();
      });
    return () => {
      live = false;
    };
  }, [showActions, linkId, reload, router]);

  // "Annulla" lives for the toast window; closing the sheet inside it hands it over to a toast.
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(
      () => {
        undoRef.current = null;
        setUndo(null);
      },
      Math.max(0, undo.until - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [undo]);
  useEffect(
    () => () => {
      const open = undoRef.current;
      if (!open || open.until <= Date.now()) return;
      toast(`${open.how} · Condiviso il ${open.day}`, {
        duration: open.until - Date.now(),
        action: { label: "Annulla", onClick: () => void takeBack(open) },
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs on unmount only
    [],
  );

  const current = fetched && fetched.linkId === linkId ? fetched : null;
  const loading = (showActions && current === null) || (retiring && canWrite);
  const url = current?.url ?? null;
  const sendsInvite = plan?.kind === "invite";
  // The text of an invitation starts from Messaggi and may be edited for this send; the link is always the app's.
  const body = plan?.kind === "invite" ? (edited ?? plan.chat) : "";
  const message = !url
    ? ""
    : plan?.kind === "invite"
      ? inviteMessage(body, url, deadline, now)
      : (edited ?? whatsappText({ firstNames, couple, url, deadline, now }));

  function failed(result: { code: string; message: string }) {
    setError(result.code === "invalid" ? LINK_ERROR : result.message);
    if (RSVP_STALE_CODES.has(result.code)) router.refresh();
  }

  async function takeBack(open: Undo) {
    if (undoRef.current === open) {
      undoRef.current = null;
      setUndo(null);
    }
    try {
      const back = await unmarkSharedAction({ linkId: open.linkId, previous: open.previous });
      if (!back.ok) toast.error(back.message);
    } catch {
      toast.error(SHARE_ERROR);
    }
    router.refresh();
  }

  /** One request of the mark; `null` = it did not get written (a lost answer counts as refused). */
  function request(
    id: string,
    withInvite: boolean,
    onLate: (previous: SharedWhole) => void = () => router.refresh(),
  ): Promise<MarkReply> {
    return askMark(
      () => markSharedAction(withInvite ? { linkId: id, invite: true } : { linkId: id }),
      (code) => RSVP_STALE_CODES.has(code),
      onLate,
    ).then((reply) => {
      if (reply.kind === "refused" && reply.gone) router.refresh();
      return reply;
    });
  }

  /** The send counts: "Condiviso il …" with its Annulla (also when the answer came late). */
  function countSend(id: string, previous: SharedWhole, how: string) {
    setError(null);
    setUncertain(null);
    const open: Undo = {
      linkId: id,
      previous,
      how,
      day: formatSharedDay(new Date().toISOString()),
      until: Date.now() + UNDO_TOAST_MS,
    };
    undoRef.current = open;
    setUndo(open);
    router.refresh();
  }

  /** "Riprova" after a lost answer: ask for the mark again. */
  async function retryMark() {
    if (!uncertain || sending.current) return;
    sending.current = true;
    const { linkId: id, how } = uncertain;
    const reply = await request(id, true, (previous) => countSend(id, previous, how));
    sending.current = false;
    if (reply.kind === "ok") countSend(id, reply.previous, how);
    else if (reply.kind === "refused") {
      setUncertain(null);
      setError(INVITE_MARK_ERROR);
      router.refresh();
    } else router.refresh();
  }

  /**
   * Starts a send from the tap (`ShareActions`). An invitation writes its mark NOW, in the same tap and without
   * waiting, so the guest who opens the link right away already sees it (BR16): the share goes out next to it and
   * its outcome decides (`done` keeps the mark, `cancel` takes it back). Today's send marks only in `done`.
   * A second tap while one runs is ignored, so a double tap writes one mark.
   */
  function begin(how: string): SendHandle | null {
    if (!linkId || sending.current) return null;
    sending.current = true;
    setUncertain(null);
    const id = linkId;
    let cancelled = false;
    const undoMark = async (previous: SharedWhole) => {
      try {
        return (await unmarkSharedAction({ linkId: id, previous })).ok;
      } catch {
        return false;
      }
    };
    // an answer that comes after the wait: kept if the send went through, taken back if it was cancelled
    const late = (previous: SharedWhole) => {
      if (cancelled) void undoMark(previous).then(() => router.refresh());
      else countSend(id, previous, how);
    };
    const early = sendsInvite ? request(id, true, late) : null;
    return {
      async done() {
        let reply = await (early ?? request(id, false));
        // the mark of an invitation that did not come is tried once more now that the share is closed (plan §4)
        if (reply.kind !== "ok" && !(reply.kind === "refused" && reply.gone) && early) {
          reply = await request(id, true, late);
        }
        sending.current = false;
        if (reply.kind === "ok") {
          countSend(id, reply.previous, how);
        } else if (reply.kind === "lost" && early) {
          // the mark may be written: say it, offer Riprova, and let the row show the real state
          setError(null);
          setUncertain({ linkId: id, how });
          router.refresh();
        } else {
          setError(early ? INVITE_MARK_ERROR : SHARE_ERROR);
        }
      },
      async cancel() {
        cancelled = true;
        const reply = early ? await early : null;
        if (reply?.kind === "ok") {
          if (!(await undoMark(reply.previous))) setError(NOT_RESTORED);
          router.refresh();
        } else if (reply?.kind === "lost") {
          setError(NOT_RESTORED); // it may be written and nobody can take it back from here
          router.refresh();
        }
        sending.current = false;
      },
    };
  }

  async function run(work: () => Promise<{ ok: boolean; code?: string; message?: string }>) {
    setError(null);
    setBusy(true);
    let result: { ok: boolean; code?: string; message?: string };
    try {
      result = await work();
    } catch {
      result = { ok: false, code: "network", message: LINK_ERROR };
    }
    setBusy(false);
    if (!result.ok) failed({ code: result.code ?? "", message: result.message ?? LINK_ERROR });
    return result.ok;
  }

  async function create() {
    const target = linkTargetOf(recipient);
    if (await run(() => createLinksAction({ targets: [target] }))) {
      setRevokedId(null);
      router.refresh();
    }
  }

  function ask(kind: Confirm) {
    confirmOpener.current = document.activeElement;
    setConfirm(kind);
    setConfirmOpen(true);
  }

  async function confirmed() {
    if (!linkId) return;
    const ok = await run(() =>
      confirm === "rotate" ? rotateLinkAction({ linkId }) : revokeLinkAction({ linkId }),
    );
    setConfirmOpen(false);
    if (!ok) return;
    // The pending "Annulla" belongs to a link that no longer works: drop it (DES-60).
    undoRef.current = null;
    setUndo(null);
    if (confirm === "revoke") setRevokedId(linkId);
    else setRetiredId(linkId);
    setEdited(null);
    toast(confirm === "rotate" ? "Ho creato un nuovo link." : "Link revocato.");
    router.refresh();
  }

  const deadlineText = deadlineLine(deadline, now);
  const canCreate = canWrite && !expired && !working && !retiring;
  const canManage = canWrite && !expired && linkId !== null;

  return (
    <>
      <Sheet open onOpenChange={(next) => (busy ? undefined : onOpenChange(next))}>
        <PanelContent
          aria-describedby="link-hint"
          onOpenAutoFocus={(event) => {
            // Not on "Nuovo link" (first control before the URL loads): start at the title.
            event.preventDefault();
            focusTitle();
          }}
          onCloseAutoFocus={returnFocus}
        >
          <SheetHeader>
            <SheetTitle tabIndex={-1} className="outline-none">
              {`Link di ${recipient.name}`}
            </SheetTitle>
            <SheetDescription id="link-hint">
              {expired
                ? `${linkStateText(state)}. Se sposti la data, i link tornano a funzionare da soli.`
                : `${linkStateText(state)}. ${
                    expiresOn
                      ? `Scade il ${formatLongDate(expiresOn)}.`
                      : "Non scade finché non scegli la data."
                  }`}
            </SheetDescription>
          </SheetHeader>

          {canWrite && onMoveNames && recipient.memberIds.length > 1 ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 self-start"
              onClick={onMoveNames}
            >
              Sposta i nomi
            </Button>
          ) : null}
          {closed ? (
            <p role="note" className="border-border rounded-md border p-3 text-base">
              {ANSWERS_CLOSED}
            </p>
          ) : deadlineText ? (
            <p className="text-base">{deadlineText}</p>
          ) : null}
          {!dateChosen ? (
            <p role="note" className="border-border rounded-md border p-3 text-base">
              {DATE_NOT_CHOSEN}
            </p>
          ) : null}
          {showActions && plan ? (
            <SendNotes
              plan={plan}
              oldLink={state.kind === "shared" && state.withoutInvite === true}
            />
          ) : null}
          {state.kind === "resend" ? (
            <p className="text-base">
              Il link che avevi mandato non funziona più: mandane uno nuovo.
              {resendNames.length > 0 ? ` Riguarda ${resendNames.join(", ")}.` : ""}
            </p>
          ) : null}
          {!canWrite ? (
            <p className="text-muted-foreground text-base">Serve il permesso di modifica.</p>
          ) : null}

          {undo ? (
            <div
              role="status"
              className="bg-muted flex items-center justify-between gap-2 rounded-md p-2 pl-3"
            >
              <span className="min-w-0 text-base">{`${undo.how} · Condiviso il ${undo.day}`}</span>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 shrink-0"
                onClick={() => void takeBack(undo)}
              >
                Annulla
              </Button>
            </div>
          ) : null}

          {canCreate ? (
            <Button type="button" disabled={busy} onClick={() => void create()}>
              {busy
                ? "Un attimo…"
                : hadLink || revokedId !== null
                  ? "Crea un nuovo link"
                  : "Crea link"}
            </Button>
          ) : null}

          {loading ? (
            <div role="status" aria-label="Carico il link" className="flex flex-col gap-3">
              <div className="bg-muted h-24 animate-pulse rounded-md" />
              <div className="bg-muted h-11 animate-pulse rounded-md" />
            </div>
          ) : null}

          {showActions && current?.error ? (
            <div className="flex flex-col gap-3">
              <p role="alert" className="text-destructive text-base">
                {current.kind === "hash"
                  ? `${STALE_MESSAGE} Crea un nuovo link qui sotto.`
                  : current.error}
              </p>
              {current.kind === "generic" ? (
                <Button type="button" variant="outline" onClick={() => setReload((n) => n + 1)}>
                  Riprova
                </Button>
              ) : null}
            </div>
          ) : null}

          {showActions && plan ? <SendPreview plan={plan} /> : null}

          {showActions && url && plan?.kind !== "blocked" ? (
            <div className="flex flex-col gap-3">
              {sendsInvite ? (
                <>
                  <label htmlFor="link-message" className="text-base font-medium">
                    Messaggio
                  </label>
                  <textarea
                    id="link-message"
                    aria-describedby="link-message-help"
                    value={body}
                    rows={4}
                    spellCheck={false}
                    autoComplete="off"
                    onChange={(event) => setEdited(event.target.value)}
                    className="border-input bg-background min-h-24 w-full rounded-md border p-3 text-base"
                  />
                  <p
                    data-testid="invite-link-line"
                    className="text-muted-foreground text-sm break-all"
                  >
                    {`Dopo il testo l'app aggiunge il link: ${url}`}
                  </p>
                  <p id="link-message-help" className="text-muted-foreground text-sm">
                    {`Qui lo cambi solo per questo invio; il testo di tutti si cambia in Messaggi. ${COPY_COUNTS}`}
                  </p>
                </>
              ) : (
                <>
                  <label htmlFor="link-message" className="text-base font-medium">
                    Messaggio
                  </label>
                  <textarea
                    id="link-message"
                    aria-describedby="link-message-help"
                    value={message}
                    rows={4}
                    spellCheck={false}
                    autoComplete="off"
                    onChange={(event) => setEdited(event.target.value)}
                    className="border-input bg-background min-h-24 w-full rounded-md border p-3 text-base"
                  />
                  <p id="link-message-help" className="text-muted-foreground text-sm">
                    Copia link copia solo il link. Il messaggio parte con Condividi e WhatsApp.
                  </p>
                </>
              )}
              <ShareActions
                url={url}
                message={message}
                onSend={begin}
                onError={setError}
                copyFirst={sendsInvite}
              />
            </div>
          ) : null}

          {uncertain ? (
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

          {canManage ? (
            <div className="border-border mt-2 flex flex-col gap-2 border-t pt-4">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy}
                onClick={() => ask("rotate")}
              >
                Nuovo link
              </Button>
              <Button
                type="button"
                variant="outline"
                className="text-destructive min-h-11"
                disabled={busy}
                onClick={() => ask("revoke")}
              >
                Revoca link
              </Button>
            </div>
          ) : null}
        </PanelContent>
      </Sheet>

      <AlertDialog
        open={confirmOpen}
        onOpenChange={(next) => (next ? null : setConfirmOpen(false))}
      >
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const opener = confirmOpener.current;
            if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
            else focusTitle();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm === "rotate" ? "Nuovo link" : "Revoca link"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "rotate"
                ? `Creo un nuovo link per ${recipient.name}? Quello vecchio smette di funzionare: dovrai rimandarlo.`
                : `Revoco il link di ${recipient.name}? Chi lo apre vedrà che non funziona più. Le risposte già date restano.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Annulla</AlertDialogCancel>
            <Button
              type="button"
              variant={confirm === "revoke" ? "destructive" : "default"}
              disabled={busy}
              onClick={() => void confirmed()}
            >
              {confirm === "rotate" ? "Crea nuovo link" : "Revoca"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
