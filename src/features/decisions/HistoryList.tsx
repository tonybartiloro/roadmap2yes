"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { useEarlyInput } from "@/lib/hooks/use-early-input";
import { cn } from "@/lib/utils";
import { describeEvent, formatEventTime, NOTE_MAX } from "./model";
import { Textarea } from "./form-bits";
import type { ActionResult, EventView } from "./types";

/** The note field. With `draft` the text is kept by the frame, so changing choice does not lose it. */
function AddNoteForm({
  onAddNote,
  draft,
  onDraft,
  sending,
  onSending,
}: {
  sending?: boolean | undefined;
  onSending?: ((on: boolean) => void) | undefined;
  onAddNote: (note: string) => Promise<ActionResult>;
  draft?: string | undefined;
  onDraft?: ((text: string | ((current: string) => string)) => void) | undefined;
}) {
  const [own, setOwn] = useState("");
  const note = draft ?? own;
  const setNote = onDraft ?? setOwn;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = sending ?? busy;
  const setPending = onSending ?? setBusy;
  const errorId = useId();
  const counterId = useId();
  const fieldId = useId();
  useEarlyInput(fieldId, note, setNote);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (note.trim() === "") {
      setError("Scrivi qualcosa nella nota.");
      return;
    }
    const sent = note;
    setPending(true);
    setError(null);
    const result = await onAddNote(sent);
    setPending(false);
    // what was typed meanwhile stays
    if (result.ok) setNote((current) => (current === sent ? "" : current));
    else setError(result.message);
  }

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-2"
      noValidate
      data-saved={note ? undefined : true}
    >
      <label htmlFor={fieldId} className="sr-only">
        Aggiungi nota
      </label>
      <Textarea
        id={fieldId}
        value={note}
        placeholder="Scrivi una nota"
        maxLength={NOTE_MAX}
        onChange={(event) => setNote(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${counterId}${error ? ` ${errorId}` : ""}`}
      />
      <p id={counterId} className="text-muted-foreground text-sm">
        {note.length}/{NOTE_MAX} · La nota resta nello storico e non si può modificare.
      </p>
      {error ? (
        <p id={errorId} className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <div>
        <Button type="submit" variant="outline" disabled={pending}>
          Aggiungi nota
        </Button>
      </div>
    </form>
  );
}

/**
 * Chronological, read-only history of a decision (AC21, design §3.5, §3.8): nothing can be edited
 * or removed, only a note appended. `onAddNote` omitted = no form.
 */
export function HistoryList({
  events,
  onAddNote,
  draft,
  onDraft,
  sending,
  onSending,
  className,
}: {
  events: readonly EventView[];
  onAddNote?: (note: string) => Promise<ActionResult>;
  draft?: string | undefined;
  onDraft?: ((text: string | ((current: string) => string)) => void) | undefined;
  /** Kept by the frame too: the form that sent may be gone when the answer arrives. */
  sending?: boolean | undefined;
  onSending?: ((on: boolean) => void) | undefined;
  className?: string | undefined;
}) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "bg-card shadow-card flex min-w-0 flex-col gap-3 rounded-lg p-5 lg:rounded-xl",
        className,
      )}
      data-testid="history"
    >
      <h2 id={headingId} className="text-base font-semibold">
        Storico
      </h2>
      {events.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Ancora niente da raccontare: qui comparirà ogni passo.
        </p>
      ) : (
        <ol className="divide-border flex flex-col divide-y">
          {events.map((event) => {
            const { text, quote, detail } = describeEvent(event);
            return (
              <li key={event.id} className="min-w-0 py-2 text-sm first:pt-0 last:pb-0">
                <p className="font-semibold break-words">{text}</p>
                {detail ? <p className="text-muted-foreground">{detail}</p> : null}
                {quote ? (
                  <blockquote className="mt-1 break-words whitespace-pre-line">{quote}</blockquote>
                ) : null}
                <time dateTime={event.at} className="text-muted-foreground">
                  {formatEventTime(event.at)}
                </time>
              </li>
            );
          })}
        </ol>
      )}
      {onAddNote ? (
        <AddNoteForm
          onAddNote={onAddNote}
          draft={draft}
          onDraft={onDraft}
          sending={sending}
          onSending={onSending}
        />
      ) : null}
    </section>
  );
}
