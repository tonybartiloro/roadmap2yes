"use client";

import { useState } from "react";
import { STYLES, type InviteContent } from "@/domain/invites";
import { whatsappHref } from "@/features/rsvp/view";
import {
  BOX,
  ChannelTiles,
  ChatText,
  CopyByHand,
  LABEL,
  Outcome,
  SendButton,
  SendLink,
  TestCard,
  TestOnly,
  TestSheetFrame,
} from "../couple/test-sheet-parts";
import { NO_MARK } from "../couple/use-test-invite";
import { VideoBlock } from "../couple/VideoBlock";
import type { VideoState } from "../files/runner";
import { canShareVideo, copyInTap, downloadVideo, SHARE_STILL_OPEN, shareVideo } from "../files/share";
import { failedNote, SHARE_NOT_OPEN, UNSURE_SHARE, WORDS, type Note } from "../test/copy";
import { EVENT_NAME, TEST_CHANNELS, TEST_NOTES, TEST_VIDEO, TEST_WORDS, type TestChannelId } from "./copy";

export type SaveTheDateTestSheetProps = Readonly<{
  /** The card and the message on screen, texts being written included. */
  content: InviteContent;
  text: string;
  /** The video of the sheet behind: one only, so what was tried is what is sent afterwards. */
  video: Readonly<{ state: VideoState; file: File | null; again: () => void; cancel: () => void }>;
  /** The video is needed: the sheet behind makes it. */
  onVideo: () => void;
  onOpenChange: (open: boolean) => void;
}>;

/**
 * "Manda una prova" of the save the date (FEAT-2026-033): the card to oneself, before the others. It calls no server
 * and marks nothing: no row among the sent ones, the step and the texts stay as they are. Mount it when open.
 */
export function SaveTheDateTestSheet({ content, text, video, onVideo, onOpenChange }: SaveTheDateTestSheetProps) {
  const [channel, setChannel] = useState<TestChannelId>("video");
  /** What was said, about the card it was said of: another card is another test. */
  const [said, setSaid] = useState<{ of: string; note: Note } | null>(null);
  const [byHand, setByHand] = useState(false);
  const key = JSON.stringify([content, text]);
  const say = (note: Note) => setSaid({ of: key, note });
  const note = said?.of === key ? said.note : null;
  const { state, file } = video;
  const shareable = canShareVideo(...(file ? [file] : []));
  const palette = STYLES[content.style].palettes[content.palette - 1]?.name;

  function clear() {
    setSaid(null);
    setByHand(false);
  }

  /** In the tap: no `await` before the share. */
  function share(ready: File) {
    clear();
    const sharing = shareVideo({ file: ready, text, begin: () => NO_MARK });
    if (!sharing) return say(failedNote(SHARE_STILL_OPEN));
    void sharing.outcome.then((outcome) => {
      if (outcome === "shared") say(TEST_NOTES.shared(sharing.copied));
      else if (outcome === "failed") say(failedNote(SHARE_NOT_OPEN));
      else if (outcome === "uncertain") say(UNSURE_SHARE);
    });
  }

  function download(ready: File) {
    clear();
    say(TEST_NOTES.downloaded(downloadVideo(ready, text)));
  }

  async function copy() {
    clear();
    if (copyInTap(text)) return say(TEST_NOTES.copied);
    try {
      await navigator.clipboard.writeText(text);
      say(TEST_NOTES.copied);
    } catch {
      setByHand(true);
    }
  }

  return (
    <TestSheetFrame
      testId="std-test"
      onOpenChange={onOpenChange}
      footer={
        <>
          {/* always there: what is announced must be in the page before its words */}
          <div data-testid="std-test-result">
            {channel === "video" && !file ? (
              <VideoBlock video={state} words={TEST_VIDEO} onCancel={video.cancel} onAgain={video.again} />
            ) : null}
            <div role="status">
              {channel === "video" && file ? <p className="sr-only">Video pronto</p> : null}
              {note && note.tone !== "bad" ? <Outcome note={note} /> : null}
            </div>
            {note?.tone === "bad" ? (
              <div role="alert">
                <Outcome note={note} />
              </div>
            ) : null}
          </div>
          {note?.tone === "ok" ? null : <TestOnly>{TEST_WORDS.testOnlyRest}</TestOnly>}
          {channel === "video" ? (
            <SendButton
              label={shareable ? WORDS.share : WORDS.download}
              onClick={file ? () => (shareable ? share(file) : download(file)) : undefined}
            />
          ) : channel === "whatsapp" ? (
            <SendLink href={whatsappHref(text)} label={WORDS.openWhatsApp} onClick={() => say(TEST_NOTES.opened)} />
          ) : (
            <SendButton label={TEST_WORDS.copy} onClick={() => void copy()} />
          )}
        </>
      }
    >
      <div className="grid grid-cols-[72px_minmax(0,1fr)] items-start gap-3 md:grid-cols-[96px_minmax(0,1fr)] md:gap-4">
        <TestCard content={content} />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-base font-semibold">{`Save the date: ${EVENT_NAME[content.event]}`}</p>
          <p className="text-muted-foreground text-sm leading-5">{`${STYLES[content.style].name}, ${palette}`}</p>
          <p className="text-sm leading-5">{TEST_WORDS.asOnScreen}</p>
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <ChannelTiles
          channels={TEST_CHANNELS}
          wide="video"
          value={channel}
          onChange={(next) => {
            clear();
            setChannel(next);
            if (next === "video") onVideo();
          }}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className={LABEL}>{WORDS.arrives}</span>
        <div className={BOX} data-testid="std-test-arrives">
          <ChatText
            text={text}
            note={
              channel === "video"
                ? shareable
                  ? WORDS.videoShare
                  : WORDS.videoDownload
                : channel === "copy"
                  ? TEST_WORDS.copyNote
                  : TEST_WORDS.whatsappNote
            }
          />
        </div>
      </div>
      {byHand ? <CopyByHand text={text} /> : null}
    </TestSheetFrame>
  );
}
