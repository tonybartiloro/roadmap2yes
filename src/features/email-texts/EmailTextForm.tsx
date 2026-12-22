"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Loader2, Lock, MailX } from "lucide-react";
import { toast } from "sonner";
import { ConflictDialog } from "@/components/ConflictDialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DEFAULT_TEXTS,
  EMAIL_FIELDS,
  PLACEHOLDERS,
  isEditable,
  type EmailField,
  type EmailKind,
} from "@/domain/email-texts";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";
import { callEmailTextAction, countChars, sameTexts, settleDraft, type ActionCall } from "./client";
import {
  CONFLICT_COPY,
  ERROR_COPY,
  EMAIL_OFF_COPY,
  FIXED_BLOCKS,
  FORM_COPY,
  NOT_READY_COPY,
  PREVIEW_COPY,
  RESTORE_COPY,
  conflictValue,
  inviteUsedNotice,
  invalidSummary,
  partnerLabel,
  reasonMessage,
  FIELD_LABELS,
} from "./copy";
import { saveEmailTextAction } from "./actions";
import { EmailPreview } from "./EmailPreview";
import { FieldWithCounter } from "./FieldWithCounter";
import type { ConflictInfo } from "@/features/decisions/types";
import type { Draft, EmailTextItem, InvalidField, PreviewResult, SaveResult } from "./types";

type Mode = "save" | "restore" | "undo";
type Control = HTMLInputElement | HTMLTextAreaElement;
type Pending = { mode: Mode; values: Draft; before: Draft; draft: Draft; info: ConflictInfo };

function sameDraft(a: Draft, b: Draft): boolean {
  return EMAIL_FIELDS.every((field) => (a[field] ?? "") === (b[field] ?? ""));
}

/** The texts a conflict carries (`current`), as a draft; anything missing is the default. */
function draftOfCurrent(kind: EmailKind, current: Record<string, unknown> | null): Draft {
  const text = (field: EmailField) => {
    const value = current?.[field];
    return typeof value === "string" ? value : DEFAULT_TEXTS[kind][field];
  };
  return {
    subject: isEditable(kind, "subject") ? text("subject") : null,
    greeting: text("greeting")!,
    body: text("body")!,
  };
}

function isModified(kind: EmailKind, texts: Draft): boolean {
  return EMAIL_FIELDS.some((field) => texts[field] !== DEFAULT_TEXTS[kind][field]);
}

/**
 * The form of one editable email (FEAT-2026-020 T11): fields with the text in use, placeholders, counters,
 * errors tied to the fields, save, restore with Undo, and the conflict dialog. The state lives here, above the
 * tabs, so changing tab loses nothing. Never throws away what the user wrote: every failure keeps the draft.
 */
export function EmailTextForm({
  kind,
  item,
  ready,
  partnerJoined,
  partnerName,
  emailEnabled,
}: {
  kind: EmailKind;
  item: EmailTextItem;
  ready: boolean;
  partnerJoined: boolean;
  partnerName: string | null;
  emailEnabled: boolean;
}) {
  const [saved, setSaved] = useState<{ version: number | null; texts: Draft; modified: boolean }>({
    version: item.version,
    texts: item.texts,
    modified: item.modified,
  });
  const [draft, setDraft] = useState<Draft>(item.texts);
  const [errors, setErrors] = useState<InvalidField[]>([]);
  const [summary, setSummary] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [sessionLost, setSessionLost] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [forcing, setForcing] = useState(false);
  const [lostDraft, setLostDraft] = useState<Draft | null>(null);
  const [tab, setTab] = useState("text");
  const refs = useRef<Partial<Record<EmailField, Control | null>>>({});
  const latest = useRef(draft);
  // Layout effect: runs before the preview's own effects, which ask for the draft.
  useLayoutEffect(() => {
    latest.current = draft;
  });
  // Text typed (or restored by the browser on Back/reload) before hydration lives only in the DOM: the state still
  // holds the server texts, so the preview, the tab change and Salva would not see it. Adopt it in the hydration
  // commit, before any input event (same approach as `LoginForm`). It then shows as an unsaved change; the version
  // used to save stays the loaded one.
  useLayoutEffect(() => {
    const typed: Partial<Record<EmailField, string>> = {};
    for (const field of EMAIL_FIELDS) {
      const value = refs.current[field]?.value;
      if (value !== undefined && value !== (draft[field] ?? "")) typed[field] = value;
    }
    // The DOM is the external system being read here, once, in the hydration commit.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (Object.keys(typed).length > 0) setDraft((current) => ({ ...current, ...typed }));
    // Mount only: `draft` is the initial state here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const undoToast = useRef<string | number | null>(null);
  // Undo is a toast action that can outlive the form: its answer must still be told (R3-3).
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const summaryRef = useRef<HTMLElement>(null);
  const [draftOpen, setDraftOpen] = useState(false);
  const [focusNext, setFocusNext] = useState<EmailField | null>(null);

  const allowed = PLACEHOLDERS[kind];
  const fields = EMAIL_FIELDS.filter((field) => isEditable(kind, field));
  const dirty = fields.some((field) => (draft[field] ?? "") !== (saved.texts[field] ?? ""));
  const block = FIXED_BLOCKS[kind];

  function focusField(field: EmailField | undefined) {
    if (field) refs.current[field]?.focus();
  }

  function firstOf(invalid: readonly InvalidField[]): EmailField | undefined {
    return EMAIL_FIELDS.find((field) => invalid.some((entry) => entry.field === field));
  }

  function change(field: EmailField, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => current.filter((entry) => entry.field !== field));
  }

  function send(values: Draft, version: number | null) {
    return callEmailTextAction(() =>
      saveEmailTextAction({
        kind,
        version,
        subject: isEditable(kind, "subject") ? (values.subject ?? "") : null,
        greeting: values.greeting,
        body: values.body,
      }),
    );
  }

  function applySaved(
    mode: Mode,
    data: { version: number | null; written: boolean; texts: Draft },
    before: Draft,
    startedWith: Draft,
  ) {
    if (undoToast.current !== null) toast.dismiss(undoToast.current);
    undoToast.current = null;
    setSaved({ version: data.version, texts: data.texts, modified: isModified(kind, data.texts) });
    // Text typed while the call was running is not thrown away: it stays in the field as an unsaved change (R3-1).
    const typedMeanwhile = !sameDraft(latest.current, startedWith);
    if (!typedMeanwhile) {
      setDraft(data.texts);
      setErrors([]);
    }
    setSummary(null);
    setSessionLost(false);
    setLostDraft(null);
    if (mode === "save") {
      toast(FORM_COPY.savedToast);
    } else if (mode === "undo") {
      toast(RESTORE_COPY.undone);
    } else if (data.written) {
      undoToast.current = toast(RESTORE_COPY.done, {
        duration: UNDO_TOAST_MS,
        action: {
          label: RESTORE_COPY.undo,
          onClick: () => void run("undo", before, data.version, before),
        },
      });
    } else {
      toast(RESTORE_COPY.done);
    }
    if (mode === "restore" && !typedMeanwhile) setFocusNext(fields[0] ?? null);
  }

  function handle(
    mode: Mode,
    values: Draft,
    before: Draft,
    atStart: Draft,
    call: ActionCall<SaveResult>,
  ) {
    // Away from the page the alert and the dialog are not there: say it with a toast instead.
    const away = !mounted.current;
    const lostSession = () => (away ? toast.error(ERROR_COPY.session) : setSessionLost(true));
    if (!call.ok) {
      const reason: string = call.reason;
      if (reason === "session") lostSession();
      else toast.error(reason === "network" ? ERROR_COPY.network : ERROR_COPY.generic);
      return;
    }
    const result = call.result;
    if (result.ok) return applySaved(mode, result.data, before, atStart);
    if (result.code === "invalid" && "invalid" in result) {
      setErrors(result.invalid);
      setSummary(result.invalid.length);
      focusField(firstOf(result.invalid));
      return;
    }
    if (result.code === "conflict" && "conflict" in result) {
      if (away) toast.error(ERROR_COPY.undoConflict);
      else setPending({ mode, values, before, draft: atStart, info: result.conflict });
      return;
    }
    if (result.code === "session") return lostSession();
    toast.error(result.message);
  }

  async function run(mode: Mode, values: Draft, version: number | null, before: Draft) {
    const atStart = latest.current;
    setBusy(true);
    const call = await send(values, version);
    setBusy(false);
    handle(mode, values, before, atStart, call);
  }

  function save() {
    if (!ready || busy) return;
    const { texts, invalid } = settleDraft(kind, draft);
    if (invalid.length > 0) {
      setErrors(invalid);
      setSummary(invalid.length);
      focusField(firstOf(invalid));
      return;
    }
    setSummary(null);
    if (sameTexts(texts, saved.texts)) {
      setDraft(texts);
      toast(FORM_COPY.nothingToSave);
      return;
    }
    void run("save", draft, saved.version, saved.texts);
  }

  function restore() {
    if (!ready || busy) return;
    const defaults: Draft = { subject: null, greeting: "", body: "" };
    void run("restore", defaults, saved.version, saved.texts);
  }

  async function forceSave(current: Pending) {
    const version = current.info.current?.["version"];
    if (typeof version !== "number") return cancelConflict(current);
    setForcing(true);
    const call = await send(current.values, version);
    setForcing(false);
    setPending(null);
    // After "Salva comunque" on a restore, Undo puts back what the other partner had written.
    const before =
      current.mode === "restore" ? draftOfCurrent(kind, current.info.current) : current.before;
    handle(current.mode, current.values, before, current.draft, call);
  }

  function cancelConflict(current: Pending) {
    setPending(null);
    const theirs = draftOfCurrent(kind, current.info.current);
    const version = current.info.current?.["version"];
    setSaved({
      version: typeof version === "number" ? version : null,
      texts: theirs,
      modified: isModified(kind, theirs),
    });
    setDraft(theirs);
    setErrors([]);
    // What the user wanted stays copyable: the draft, or for an Undo the texts it would have put back.
    const wanted = current.mode === "undo" ? current.values : current.draft;
    if (!sameTexts(settleDraft(kind, wanted).texts, theirs)) {
      setLostDraft(wanted);
      setDraftOpen(true);
      toast(CONFLICT_COPY.reloaded(current.info.changedByName ?? partnerLabel(partnerName)));
      // Radix gives the focus back to the button after the dialog closes: wait for it, then move to the draft.
      window.setTimeout(() => summaryRef.current?.focus(), 100);
    }
  }

  function onPreview(result: PreviewResult) {
    if (!result.ok) return;
    setErrors(result.invalid);
  }

  function goToFields() {
    setTab("text");
    setFocusNext(firstOf(errors) ?? fields[0] ?? null);
  }

  function focusRef(field: EmailField) {
    return (el: Control | null) => {
      refs.current[field] = el;
      if (el && focusNext === field) {
        setFocusNext(null);
        el.focus();
      }
    };
  }

  const reason = !ready ? NOT_READY_COPY.saveReason : null;
  const mine = pending ? settleDraft(kind, pending.values).texts : {};

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {!emailEnabled ? (
        <Alert role="status">
          <MailX aria-hidden className="size-5" />
          <AlertDescription>{EMAIL_OFF_COPY.short}</AlertDescription>
        </Alert>
      ) : null}
      {kind === "invite" && partnerJoined ? (
        <Alert role="status">
          <AlertDescription>{inviteUsedNotice(partnerName)}</AlertDescription>
        </Alert>
      ) : null}

      {sessionLost ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>
            {ERROR_COPY.session}{" "}
            <a href="/accesso" target="_blank" rel="noopener" className="font-semibold underline">
              {PREVIEW_COPY.sessionLink}
              <span className="sr-only"> {PREVIEW_COPY.newTab}</span>
            </a>
          </AlertDescription>
        </Alert>
      ) : null}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="text">{FORM_COPY.tabText}</TabsTrigger>
          <TabsTrigger value="preview">{FORM_COPY.tabPreview}</TabsTrigger>
        </TabsList>

        <TabsContent value="text" className="mt-2 flex min-w-0 flex-col gap-4 p-1">
          {summary !== null && errors.length > 0 ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{invalidSummary(errors.length)}</AlertTitle>
            </Alert>
          ) : null}

          {!isEditable(kind, "subject") ? (
            <div className="bg-muted flex items-start gap-2 rounded-md p-3 text-base">
              <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
              <p>{FORM_COPY.reminderSubjectFixed}</p>
            </div>
          ) : null}

          {fields.map((field) => (
            <FieldWithCounter
              key={field}
              field={field}
              value={draft[field] ?? ""}
              onChange={(value) => change(field, value)}
              placeholders={allowed}
              multiline={field === "body"}
              inputRef={focusRef(field)}
              error={(() => {
                const entry = errors.find((invalid) => invalid.field === field);
                return entry
                  ? reasonMessage(entry.reason, {
                      kind,
                      field,
                      used: countChars(draft[field] ?? ""),
                      ...(entry.token !== undefined ? { token: entry.token } : {}),
                    })
                  : undefined;
              })()}
            />
          ))}

          <section className="bg-muted flex min-w-0 flex-col gap-2 rounded-md p-3 text-base">
            <p className="flex items-center gap-2 font-semibold">
              <Lock aria-hidden className="size-4 shrink-0" />
              {block.title}
            </p>
            {block.lines.map((line) => (
              <p key={line} className="break-words">
                {line}
              </p>
            ))}
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {ready && dirty ? (
              <p className="text-muted-foreground text-base">{FORM_COPY.unsavedChanges}</p>
            ) : (
              <span />
            )}
            <div className="flex flex-col items-end gap-1">
              <Button
                type="button"
                aria-disabled={busy || !ready}
                aria-describedby={reason ? "email-text-save-reason" : undefined}
                onClick={save}
              >
                {busy ? (
                  <Loader2 aria-hidden className="animate-spin motion-reduce:animate-none" />
                ) : null}
                {busy ? FORM_COPY.saving : FORM_COPY.save}
              </Button>
              {reason ? (
                <p id="email-text-save-reason" className="text-base">
                  {reason}
                </p>
              ) : null}
            </div>
          </div>

          {ready && saved.modified ? (
            <div className="flex flex-col gap-1">
              <Button
                type="button"
                variant="outline"
                aria-disabled={busy}
                aria-describedby="email-text-restore-help"
                onClick={restore}
                className="self-start"
              >
                {RESTORE_COPY.button}
              </Button>
              <p id="email-text-restore-help" className="text-muted-foreground text-sm">
                {RESTORE_COPY.help}
              </p>
            </div>
          ) : null}

          {lostDraft ? (
            <details
              open={draftOpen}
              onToggle={(event) => setDraftOpen(event.currentTarget.open)}
              className="border-border rounded-md border p-3"
            >
              <summary ref={summaryRef} className="cursor-pointer font-semibold">
                {CONFLICT_COPY.draftSummary}
              </summary>
              <div className="mt-3 flex flex-col gap-3">
                {fields.map((field) => (
                  <label key={field} className="flex flex-col gap-1 text-base">
                    <span className="font-semibold">{FIELD_LABELS[field]}</span>
                    <textarea
                      readOnly
                      aria-label={CONFLICT_COPY.draftAria(field)}
                      value={lostDraft[field] ?? ""}
                      rows={field === "body" ? 6 : 2}
                      className="border-input bg-background w-full min-w-0 rounded-md border px-3 py-2 text-base"
                    />
                  </label>
                ))}
              </div>
            </details>
          ) : null}
        </TabsContent>

        <TabsContent value="preview" className="mt-2 p-1">
          <EmailPreview
            kind={kind}
            getDraft={() => latest.current}
            onResult={onPreview}
            onGoToFields={goToFields}
          />
        </TabsContent>
      </Tabs>

      {pending ? (
        <ConflictDialog
          open
          layout="stacked"
          subject={CONFLICT_COPY.thing}
          partnerName={pending.info.changedByName ?? partnerLabel(partnerName, true)}
          changedAt={pending.info.changedAt ? new Date(pending.info.changedAt) : new Date()}
          labels={FIELD_LABELS}
          mine={mine}
          theirs={pending.info.current ?? {}}
          formatValue={conflictValue}
          saving={forcing}
          onForceSave={() => void forceSave(pending)}
          onCancel={() => cancelConflict(pending)}
        />
      ) : null}
    </div>
  );
}
