"use client";

import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  guestLinkText,
  LINK_ONLY,
  MAX_MESSAGE,
  messageOf,
  planPrepared,
  STILL_OPEN,
  type PreparedInvite,
} from "@/features/invites/couple/send-invite";
import { useInviteSend, type Sent } from "@/features/invites/couple/use-invite-send";
import { prepareInviteAction } from "@/features/invites/send-actions";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";
import type { PlainDate } from "@/lib/dates/plain-date";
import { getLinkUrlAction } from "./actions";
import { LINK_ERROR, RSVP_STALE_CODES, STALE_MESSAGE } from "./constants";
import { COPY_COUNTS, inviteMessage, planSend, type InviteSendSource } from "./invite-send";
import { SendNotes, SendPreview } from "./SendPanel";
import { ShareActions, type SendHandle } from "./ShareActions";
import { formatSharedDay, whatsappText } from "./view";

/** The invitation's fonts and card come only with it. */
const SendInviteSheet = lazy(() =>
  import("@/features/invites/couple/SendInviteSheet").then((m) => ({ default: m.SendInviteSheet })),
);

type Loaded =
  | Readonly<{ kind: "ready"; url: string; prepared: PreparedInvite | null }>
  | Readonly<{ kind: "generic" | "hash" | "refresh"; error: string }>;

/** What "Annulla" is about when the sheet closes: it goes on in a toast for the time left. */
type Leaving = { sent: Sent; text: string; until: number; undo: () => void };

/**
 * The sends of the sheet of a link that works: Copia link, Condividi, WhatsApp and "Manda l'invito". Mount it with
 * `key={linkId}`. An invitation (AC19) goes through `useInviteSend`, as in "Manda l'invito": what is drawn comes from
 * `invite_prepare`, the mark leaves in the tap BEFORE the share (BR16) and each send leaves its copy in "Inviti
 * mandati" (AC18). Without the couple's names, or without `invite`, it is the send of before; on a database that has
 * no archive (`invite.archive` false) the mark is written without a copy, and there is no video.
 */
export function LinkSend({
  linkId,
  memberIds,
  firstNames,
  couple,
  invite,
  deadline,
  now,
  withoutInvite,
  onSplitGroup,
  archive,
  dropped,
}: {
  linkId: string;
  memberIds: readonly string[];
  firstNames: readonly string[];
  couple: readonly string[];
  invite: InviteSendSource | undefined;
  deadline: PlainDate | null;
  now: Date;
  /** Shared before the invitation existed, as the list knows it. */
  withoutInvite: boolean;
  onSplitGroup: (() => void) | undefined;
  archive: ReactNode;
  /** The link just revoked or replaced: its "Annulla" would act on a dead link (DES-60). */
  dropped: RefObject<string | null>;
}) {
  const router = useRouter();
  const archived = invite !== undefined && invite.archive !== false;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [turn, setTurn] = useState(0);
  const [edited, setEdited] = useState<{ over: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** "Link copiato": how the last send from here left. */
  const [how, setHow] = useState<string | null>(null);
  /** "Manda l'invito" is open, over this sheet. */
  const [inviting, setInviting] = useState(false);
  const again = () => setTurn((n) => n + 1);
  const send = useInviteSend({ linkId, onChanged: again });
  const { sync, undo } = send;
  const sent = send.sent;
  const latest = useRef({ sync, undo });
  const leaving = useRef<Leaving | null>(null);
  useEffect(() => {
    latest.current = { sync, undo };
    if (!sent || !send.sentHere || !how) leaving.current = null;
    else {
      const same = leaving.current?.sent === sent ? leaving.current : null;
      leaving.current = {
        sent,
        text: `${how} · Condiviso il ${formatSharedDay(sent.at)}`,
        until: same?.until ?? Date.now() + UNDO_TOAST_MS,
        undo: () => void latest.current.undo(),
      };
    }
  });
  useEffect(
    () => () => {
      const left = leaving.current;
      leaving.current = null;
      if (!left || left.until <= Date.now() || dropped.current === linkId) return;
      toast(left.text, {
        duration: left.until - Date.now(),
        action: { label: "Annulla", onClick: left.undo },
      });
    },
    [dropped, linkId],
  );

  useEffect(() => {
    let live = true;
    const read = async (): Promise<Loaded> => {
      const result = archived
        ? await prepareInviteAction({ linkId })
        : await getLinkUrlAction({ linkId });
      if (result.ok) {
        const prepared = "drawn" in result.data ? result.data : null;
        return { kind: "ready", url: result.data.url, prepared };
      }
      // "stale" = hash mismatch or rotated secret: "va rigenerato" (Nuovo link fixes it). The
      // other stale codes mean the screen is out of date: reload it, no retry (REV-24).
      const refresh = RSVP_STALE_CODES.has(result.code);
      const kind = result.code === "stale" ? "hash" : refresh ? "refresh" : "generic";
      return { kind, error: result.message };
    };
    void read()
      .catch((): Loaded => ({ kind: "generic", error: LINK_ERROR }))
      .then((next) => {
        if (!live) return;
        // a second reading that fails leaves what was there: the mark checks it anyway
        setLoaded((old) => (next.kind === "generic" && old?.kind === "ready" ? old : next));
        if (next.kind === "ready" && next.prepared) latest.current.sync(next.prepared);
        if (next.kind === "refresh") router.refresh();
      });
    return () => {
      live = false;
    };
  }, [linkId, archived, turn, router]);

  const ready = loaded?.kind === "ready" ? loaded : null;
  const prepared = ready?.prepared ?? null;
  const sheet = useMemo(() => (prepared ? planPrepared(prepared) : null), [prepared]);
  // until the answer comes, the card as the page knows it: the same one, almost always
  const plan = useMemo(
    () => sheet?.plan ?? (invite ? planSend(invite, memberIds) : null),
    [sheet, invite, memberIds],
  );
  const chat = plan?.kind === "invite" ? plan.chat : null;
  const url = ready?.url ?? "";
  // The text of an invitation starts from Messaggi and may be edited for this send; the link is always the app's.
  const starting = chat ?? whatsappText({ firstNames, couple, url, deadline, now });
  const body = edited?.over === starting ? edited.text : starting;
  const message =
    chat !== null && sheet
      ? messageOf({ chat, template: sheet.template, body, url, deadline, now })
      : null;
  const text =
    message?.text ?? (chat !== null ? inviteMessage(body, url, deadline, now) : body);
  const guestLink = chat === null ? null : guestLinkText(body, sheet?.drawn);

  /** Straight from the tap (`ShareActions`); a second one while a send runs is ignored. */
  function begin(label: string, what: "link" | "message"): SendHandle | null {
    const mark =
      chat === null
        ? send.beginPlain()
        : sheet && message
          ? send.begin({
              channel: "message",
              drawn: sheet.drawn,
              archived: what === "link" ? LINK_ONLY : message.archived,
            })
          : send.beginUnarchived();
    if (!mark) return null;
    return {
      ...mark,
      done: () => {
        setHow(label); // only now: a cancelled share leaves the words of the send before it
        return mark.done();
      },
      ...(mark.release
        ? {
            release: () => {
              const completed = mark.release!();
              return async () => {
                const counted = await completed();
                if (counted) setHow(label);
                return counted;
              };
            },
          }
        : {}),
    };
  }

  const alertClass = "text-destructive text-base";
  return (
    <>
      {plan ? (
        <SendNotes
          plan={plan}
          oldLink={prepared ? prepared.oldLink && sent === null : withoutInvite}
        />
      ) : null}
      {sent ? (
        <div
          role="status"
          className="bg-muted flex items-center justify-between gap-2 rounded-md p-2 pl-3"
        >
          <span className="min-w-0 text-base">
            {`${send.sentHere && how ? `${how} · ` : ""}Condiviso il ${formatSharedDay(sent.at)}`}
          </span>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 shrink-0"
            disabled={send.busy}
            onClick={() => void undo()}
          >
            Annulla
          </Button>
        </div>
      ) : null}
      {send.stillOpen ? (
        <p role="status" className="text-base">
          {STILL_OPEN}
        </p>
      ) : null}

      {loaded === null ? (
        <div role="status" aria-label="Carico il link" className="flex flex-col gap-3">
          <div className="bg-muted h-24 animate-pulse rounded-md" />
          <div className="bg-muted h-11 animate-pulse rounded-md" />
        </div>
      ) : null}
      {loaded && loaded.kind !== "ready" ? (
        <div className="flex flex-col gap-3">
          <p role="alert" className={alertClass}>
            {loaded.kind === "hash"
              ? `${STALE_MESSAGE} Crea un nuovo link qui sotto.`
              : loaded.error}
          </p>
          {loaded.kind === "generic" ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setLoaded(null); // reading again is in sight
                again();
              }}
            >
              Riprova
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* one live drawing at a time: the other sheet has its own */}
      {plan && !inviting ? <SendPreview plan={plan} /> : null}
      {archived && plan?.kind === "invite" ? (
        <Button
          type="button"
          className="min-h-12"
          disabled={send.busy}
          onClick={() => setInviting(true)}
        >
          Manda l&apos;invito
        </Button>
      ) : null}

      {ready && plan?.kind !== "blocked" ? (
        <div className="flex flex-col gap-3">
          <label htmlFor="link-message" className="text-base font-medium">
            Messaggio
          </label>
          <textarea
            id="link-message"
            aria-describedby="link-message-help"
            value={body}
            rows={4}
            maxLength={MAX_MESSAGE}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => setEdited({ over: starting, text: event.target.value })}
            className="border-input bg-background min-h-24 w-full rounded-md border p-3 text-base"
          />
          {chat !== null ? (
            <p data-testid="invite-link-line" className="text-muted-foreground text-sm break-all">
              {`Dopo il testo l'app aggiunge il link: ${url}`}
            </p>
          ) : null}
          <p id="link-message-help" className="text-muted-foreground text-sm">
            {chat !== null
              ? `Qui lo cambi solo per questo invio; il testo di tutti si cambia in Messaggi. ${COPY_COUNTS}`
              : "Copia link copia solo il link. Il messaggio parte con Condividi e WhatsApp."}
          </p>
          {guestLink ? (
            <p role="alert" className={alertClass}>
              {guestLink}
            </p>
          ) : (
            <ShareActions
              url={url}
              message={text}
              onSend={begin}
              onError={setError}
              busy={send.busy}
              copyFirst={chat !== null}
            />
          )}
        </div>
      ) : null}

      {send.problem ? (
        <div className="flex flex-col gap-2">
          <p role="alert" className={alertClass}>
            {send.problem.text}
          </p>
          {send.problem.retry ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 self-start"
              disabled={send.busy}
              onClick={send.problem.retry}
            >
              Riprova
            </Button>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className={alertClass}>
          {error}
        </p>
      ) : null}

      {inviting ? (
        <Suspense fallback={null}>
          <SendInviteSheet
            linkId={linkId}
            firstNames={firstNames}
            deadline={deadline}
            now={now}
            canWrite
            onSplitGroup={onSplitGroup}
            archive={archive}
            onOpenChange={(next) => {
              if (next) return;
              setInviting(false);
              setHow(null);
              again(); // what was sent or undone there shows here
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
