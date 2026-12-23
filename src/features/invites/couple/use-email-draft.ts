"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { EmailBlocked, EmailCard } from "../email/answer";
import { previewDocument, type EmailPreview } from "../email/preview";
import { previewInviteEmailAction } from "../email/preview-action";
import { createGifRunner, type VideoRunner } from "../files/runner";
import { inviteFonts } from "../fonts";
import { prepareInviteAction } from "../send-actions";
import { withLinks } from "./email-links";
import type { EmailJob } from "./email-plan";
import { drawnCard, prepareTrouble, type CardTrouble } from "./email-run";
import { DROPPED, GIF_TROUBLE, skipText, stopTrouble, type Trouble } from "./email-words";

export type EmailDraft =
  | Readonly<{ phase: "loading" }>
  /** `percent` of the animation. */
  | Readonly<{ phase: "making"; percent: number }>
  /** `wordless`: the words lack a datum, so nothing of this event can leave as it is (BR5). */
  | Readonly<{ phase: "blocked"; trouble: Trouble; wordless: boolean }>
  | Readonly<{ phase: "ready"; card: EmailCard; gif: File; names: number; mail: EmailPreview; document: string }>;

const LOADING: EmailDraft = { phase: "loading" };
const whyNot = (result: CardTrouble): Trouble =>
  "stop" in result ? result.stop : "event" in result ? result.trouble : { text: `${result.skip}.` };
const blockedBy = (answer: EmailBlocked): Trouble =>
  answer.kind === "skip" ? { text: `${skipText(answer.why)}.` } : stopTrouble(answer);

/**
 * The exact email of one job (AC13, AC19): card, animation and the message as the server composes it. What is shown is
 * what `card` and `gif` send. `again` prepares it from the start, also after the data changed.
 */
export function useEmailDraft(
  job: EmailJob | null,
  createRunner: typeof createGifRunner = createGifRunner,
): { draft: EmailDraft; again: () => void } {
  const key = job?.key ?? null;
  const [turn, setTurn] = useState(0);
  const [shown, setShown] = useState<{ key: string | null; turn: number; draft: EmailDraft }>({ key, turn, draft: LOADING });
  const latest = useRef(job);
  useEffect(() => {
    latest.current = job;
  });

  useEffect(() => {
    const mine = latest.current;
    if (key === null || !mine) return;
    let live = true;
    let runner: VideoRunner | null = null;
    const show = (draft: EmailDraft) => {
      if (live) setShown({ key, turn, draft });
    };
    const block = (trouble: Trouble, wordless = false) => show({ phase: "blocked", trouble, wordless });

    void (async () => {
      const linked = await withLinks([mine]);
      if (!live) return;
      if (!linked.ok) return block(linked.trouble);
      const { linkId } = linked.jobs[0]!;
      if (linkId === null) return block({ text: `${skipText("changed")}.` });
      const prepared = await prepareInviteAction({ linkId });
      const result = prepared.ok ? drawnCard(prepared.data, mine.guestId, linkId) : prepareTrouble(prepared);
      if (!live) return;
      if (!result.ok) return block(whyNot(result), "event" in result);
      const { card, content } = result.drawn;

      const mail = previewInviteEmailAction(card);
      runner = createRunner({ fonts: inviteFonts });
      const making = runner;
      const file = new Promise<File | null>((resolve) => {
        const look = () => {
          const state = making.state();
          if (state.phase === "preparing") show({ phase: "making", percent: state.percent });
          else if (state.phase === "failed") {
            block({ text: GIF_TROUBLE[state.reason] });
            resolve(null);
          } else if (state.phase === "ready") resolve(state.file);
        };
        making.subscribe(look);
        making.open(content);
        look();
      });
      const reply = await mail;
      if (!live) return;
      if (!reply.ok) {
        making.dispose();
        return block(blockedBy(reply.answer), reply.answer.kind === "stop" && reply.answer.why === "text");
      }
      const gif = await file;
      if (!gif || !live) return;
      const document = await previewDocument(reply.data.html, gif);
      show({ phase: "ready", card, gif, names: content.names.length, mail: reply.data, document });
    })().catch(() => block(DROPPED));

    return () => {
      live = false;
      runner?.dispose();
    };
  }, [key, turn, createRunner]);

  const again = useCallback(() => setTurn((n) => n + 1), []);
  return { draft: shown.key === key && shown.turn === turn ? shown.draft : LOADING, again };
}
