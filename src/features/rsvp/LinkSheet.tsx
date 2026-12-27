"use client";

import { useRef, useState, type ReactNode } from "react";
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
import { PanelContent } from "@/features/timeline/PanelContent";
import type { PlainDate } from "@/lib/dates/plain-date";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";
import { createLinksAction, revokeLinkAction, rotateLinkAction } from "./actions";
import { LINK_ERROR, RSVP_STALE_CODES } from "./constants";
import type { InviteSendSource } from "./invite-send";
import { LinkSend } from "./LinkSend";
import { ANSWERS_CLOSED, DATE_NOT_CHOSEN, deadlineLine } from "./ShareActions";
import {
  linkStateText,
  linkTargetOf,
  type LinkState,
  type Recipient,
  type RsvpLink,
} from "./view";

type Confirm = "rotate" | "revoke";

/**
 * The title keeps the id Radix gave it (the dialog's `aria-labelledby` points to it, DES-59), so
 * it is found by its slot, inside the open dialog.
 */
const focusTitle = () =>
  document.querySelector<HTMLElement>('[role="dialog"] [data-slot="sheet-title"]')?.focus();

/**
 * "Link di {destinatario}" (design §1.2): the state of the link, its creation, "Nuovo link" and "Revoca link"; the
 * sends are `LinkSend`. "Condiviso il" is written only for a copy, a completed share or the WhatsApp tap (never on
 * AbortError or a refused clipboard). While the sheet is open its "Annulla" is a line INSIDE the sheet (a modal sheet
 * blocks the toaster, DES-45); if the sheet closes inside the window the same Annulla moves to a toast. Mount it when
 * open (with a `key`); the lists refresh through `router.refresh()`.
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
  closedText = ANSWERS_CLOSED,
  now: nowProp,
  canWrite,
  invite,
  onMoveNames,
  onSplitGroup,
  archive,
  onOpenChange,
}: {
  /** "Inviti mandati" of the recipient, at the bottom of "Manda l'invito". */
  archive?: ReactNode;
  /** "Dividi il gruppo", offered by "Manda l'invito" over 12 names; the caller swaps this sheet for it. */
  onSplitGroup?: () => void;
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
  /** `answersClosedText(snapshot)`: the note says why they are closed. */
  closedText?: string;
  /** The instant the deadline is judged at (T15 passes the server's); default: when it opens. */
  now?: Date;
  canWrite: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [now] = useState(() => nowProp ?? new Date());
  const returnFocus = useFocusReturn(true, [`Invia il link di ${recipient.name}`, "Altro"]);
  const confirmOpener = useRef<Element | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>("rotate");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revokedId, setRevokedId] = useState<string | null>(null);
  const [retiredId, setRetiredId] = useState<string | null>(null);
  const dropped = useRef<string | null>(null);

  const expired = state.kind === "expired";
  // A link we just revoked or replaced is dead: never offered, even before the refresh arrives.
  const retiring = link !== null && link.id === retiredId;
  const linkId = link && link.id !== revokedId && link.id !== retiredId ? link.id : null;
  const working = (state.kind === "shared" || state.kind === "to_share") && linkId !== null;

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
    if (!result.ok) {
      setError(result.code === "invalid" ? LINK_ERROR : (result.message ?? LINK_ERROR));
      if (RSVP_STALE_CODES.has(result.code ?? "")) router.refresh();
    }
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
    dropped.current = linkId;
    if (confirm === "revoke") setRevokedId(linkId);
    else setRetiredId(linkId);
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
            <p role="note" className="bg-muted rounded-md p-3 text-base">
              {closedText}
            </p>
          ) : deadlineText ? (
            <p className="text-base">{deadlineText}</p>
          ) : null}
          {!dateChosen ? (
            <p role="note" className="bg-muted rounded-md p-3 text-base">
              {DATE_NOT_CHOSEN}
            </p>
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

          {canCreate ? (
            <Button type="button" disabled={busy} onClick={() => void create()}>
              {busy
                ? "Un attimo…"
                : hadLink || revokedId !== null
                  ? "Crea un nuovo link"
                  : "Crea link"}
            </Button>
          ) : null}

          {retiring && canWrite ? (
            <div role="status" aria-label="Carico il link" className="flex flex-col gap-3">
              <div className="bg-muted h-24 animate-pulse rounded-md" />
              <div className="bg-muted h-11 animate-pulse rounded-md" />
            </div>
          ) : null}

          {working && canWrite ? (
            <LinkSend
              key={linkId}
              linkId={linkId}
              memberIds={recipient.memberIds}
              firstNames={firstNames}
              couple={couple}
              invite={invite}
              deadline={deadline}
              now={now}
              withoutInvite={state.kind === "shared" && state.withoutInvite === true}
              onSplitGroup={onSplitGroup}
              archive={archive}
              dropped={dropped}
            />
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
              {busy ? "Un attimo…" : confirm === "rotate" ? "Crea nuovo link" : "Revoca"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
