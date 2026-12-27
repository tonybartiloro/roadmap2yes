"use client";

/** "Foto in alto", "La nostra storia" and "Come vestirsi". */
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { useWrites } from "@/components/use-writes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PAGE_LIMITS, type DressColour, type ImageSlot } from "@/domain/page/contract";
import { Field, Textarea } from "@/features/decisions/form-bits";
import { SheetForm } from "@/features/suppliers/SheetFrame";
import { removePhotoAction, saveDressAction, savePhotoAction, saveStoryAction } from "./actions";
import { useDraft } from "./drafts";
import { EditorFooter, PARTY_HINT, useSave, type EditorProps } from "./editor";
import type { ReadyPhoto } from "./photo";
import { PhotoField } from "./PhotoField";
import { schemas } from "./schemas";
import type { PartView, PhotoView, VersionedResult } from "./types";

/** A photo of a form: the saved one, the one just chosen, and how to send or remove it. */
function usePhoto(slot: ImageSlot, initial: PhotoView | null) {
  const [saved, setSaved] = useState(initial);
  const [picked, setPicked] = useDraft<ReadyPhoto | null>(slot, "photo", null);
  const { run, ask } = useWrites();
  /** The version of a photo somebody else saved meanwhile: the next "Salva" replaces it knowingly. */
  const [theirs, setTheirs] = useState<number | null>(null);

  function pick(photo: ReadyPhoto | null) {
    if (picked) URL.revokeObjectURL(picked.url);
    setPicked(photo);
  }

  /** The answer also says which photo is there now. */
  async function send(version: number) {
    const form = new FormData();
    form.set("slot", slot);
    form.set("version", String(version));
    form.set("large", picked!.large);
    form.set("small", picked!.small);
    return savePhotoAction(form);
  }

  function sent(data: unknown) {
    setSaved(data as PhotoView);
    setTheirs(null);
    pick(null);
  }

  /** The photo after the text of the same form: null = saved; else why not, and it stays chosen. */
  async function sendAlong(): Promise<string | null> {
    const result = await ask(
      "la foto",
      () => send(theirs ?? saved?.version ?? 0),
      () => true,
    );
    if (result.ok) {
      sent((result as { data: PhotoView }).data);
      return null;
    }
    const current = "conflict" in result ? result.conflict.current?.["version"] : undefined;
    if (typeof current !== "number") return `Il testo è salvato, la foto no. ${result.message}`;
    setTheirs(current);
    return "Il testo è salvato, la foto no: l'ha appena cambiata qualcun altro. Premete di nuovo Salva per mettere la vostra.";
  }

  async function remove() {
    if (!saved) return;
    const done = await run("l'eliminazione della foto", () =>
      removePhotoAction({ slot, version: saved.version }),
    );
    if (done) {
      setSaved(null);
      toast("Foto tolta.");
    }
  }

  return { saved, picked, pick, send, sent, sendAlong, remove };
}

export function CoverEditor({
  photo,
  canWrite,
  visible,
  ...editor
}: EditorProps & { photo: PhotoView | null; canWrite: boolean; visible: boolean }) {
  const cover = usePhoto("cover", photo);
  const { pending, formError, save, dialog } = useSave(editor, "cover", visible);

  function submit() {
    if (!cover.picked) return editor.onDone();
    void save(
      "la foto in alto",
      { photo: "la foto scelta ora" },
      cover.saved?.version ?? 0,
      (version) => cover.send(version) as Promise<VersionedResult>,
      (_, data) => cover.sent(data),
      true,
    );
  }

  return (
    <>
      <SheetForm
        onSubmit={submit}
        footer={
          <EditorFooter
            canWrite={canWrite}
            label="Salva"
            pending={pending}
            error={formError}
            onCancel={editor.onCancel}
          />
        }
      >
        <p className="text-muted-foreground text-base">
          Apre la pagina degli ospiti. Viene ritagliata al centro, come qui sotto.
        </p>
        <PhotoField
          slot="cover"
          saved={cover.saved}
          picked={cover.picked}
          canWrite={canWrite}
          busy={pending}
          onPick={cover.pick}
          onRemove={() => void cover.remove()}
        />
      </SheetForm>
      {dialog}
    </>
  );
}

export function StoryEditor({
  part,
  photo,
  canWrite,
  ...editor
}: EditorProps & { part: PartView; photo: PhotoView | null; canWrite: boolean }) {
  const [version, setVersion] = useDraft("story", "version", part.version);
  const [body, setBody] = useDraft("story", "body", part.body ?? "", version);
  const story = usePhoto("story", photo);
  const { pending, formError, setFormError, save, dialog } = useSave(editor, "story", part.visible);

  function submit() {
    const parsed = schemas.story.safeParse({ version, body });
    if (!parsed.success) return setFormError(parsed.error.issues[0]!.message);
    const values = parsed.data;
    void save(
      "la storia",
      { body: values.body },
      version,
      (at) => saveStoryAction({ ...values, version: at }),
      async (next) => {
        setVersion(next);
        if (story.picked) return (await story.sendAlong()) ?? undefined;
      },
      values.body !== null,
    );
  }

  return (
    <>
      <SheetForm
        onSubmit={submit}
        footer={
          <EditorFooter
            canWrite={canWrite}
            label="Salva"
            pending={pending}
            error={formError}
            onCancel={editor.onCancel}
          />
        }
      >
        <Field
          label="La vostra storia"
          hint={`${PARTY_HINT} Una riga vuota comincia un nuovo paragrafo. ${body.length} di ${PAGE_LIMITS.story} caratteri.`}
        >
          {(control) => (
            <Textarea
              {...control}
              rows={8}
              className="shrink-0"
              readOnly={!canWrite}
              maxLength={PAGE_LIMITS.story}
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
          )}
        </Field>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-base leading-6 font-semibold">Una foto, se volete</legend>
          <PhotoField
            slot="story"
            saved={story.saved}
            picked={story.picked}
            canWrite={canWrite}
            busy={pending}
            onPick={story.pick}
            onRemove={() => void story.remove()}
          />
        </fieldset>
      </SheetForm>
      {dialog}
    </>
  );
}

/** Proposed for a new colour: the two of the wedding palette of the invitations, then soft ones. */
const PROPOSED = ["#a62d02", "#e07a2c", "#f1b895", "#8fa07c", "#7f9cb5", "#b98bb3"];

type Colour = DressColour & { key: number };

export function DressEditor({
  part,
  canWrite,
  ...editor
}: EditorProps & { part: PartView; canWrite: boolean }) {
  const [version, setVersion] = useDraft("dress", "version", part.version);
  const [body, setBody] = useDraft("dress", "body", part.body ?? "", version);
  const [colours, setColours] = useDraft<Colour[]>(
    "dress",
    "colours",
    part.colours.map((colour, key) => ({ ...colour, key })),
    version,
  );
  const [missing, setMissing] = useState<number[]>([]);
  const { pending, formError, setFormError, save, dialog } = useSave(editor, "dress", part.visible);

  const change = (key: number, patch: Partial<DressColour>) =>
    setColours((all) => all.map((one) => (one.key === key ? { ...one, ...patch } : one)));

  function add() {
    const used = new Set(colours.map((c) => c.hex.toLowerCase()));
    const hex = PROPOSED.find((one) => !used.has(one)) ?? PROPOSED[0]!;
    const key = Math.max(-1, ...colours.map((c) => c.key)) + 1;
    setColours((all) => [...all, { name: "", hex, key }]);
  }

  function submit() {
    const unnamed = colours.filter((c) => !c.name.trim()).map((c) => c.key);
    setMissing(unnamed);
    const parsed = schemas.dress.safeParse({
      version,
      body,
      colours: colours.map(({ name, hex }) => ({ name, hex })),
    });
    if (!parsed.success) return setFormError(parsed.error.issues[0]!.message);
    const values = parsed.data;
    void save(
      "il consiglio sui vestiti",
      { body: values.body, colours: values.colours },
      version,
      (at) => saveDressAction({ ...values, version: at }),
      (at) => setVersion(at),
      values.body !== null || values.colours.length > 0,
    );
  }

  return (
    <>
      <SheetForm
        onSubmit={submit}
        footer={
          <EditorFooter
            canWrite={canWrite}
            label="Salva"
            pending={pending}
            error={formError}
            onCancel={editor.onCancel}
          />
        }
      >
        <Field label="Il consiglio" hint={PARTY_HINT}>
          {(control) => (
            <Textarea
              {...control}
              rows={4}
              className="shrink-0"
              readOnly={!canWrite}
              maxLength={PAGE_LIMITS.dress}
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
          )}
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-base leading-6 font-semibold">
            I colori della giornata (fino a {PAGE_LIMITS.colours})
          </legend>
          {colours.map((colour, index) => (
            <div key={colour.key} className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] gap-2">
              <input
                type="color"
                aria-label={`Colore ${index + 1}`}
                className="border-input bg-surface focus-visible:ring-ring size-11 cursor-pointer rounded-full border p-1 focus-visible:ring-2 focus-visible:outline-none disabled:cursor-default [&::-moz-color-swatch]:rounded-full [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
                disabled={!canWrite}
                value={colour.hex.toLowerCase()}
                onChange={(event) => change(colour.key, { hex: event.target.value })}
              />
              <Input
                aria-label={`Nome del colore ${index + 1}`}
                aria-invalid={(missing.includes(colour.key) && !colour.name.trim()) || undefined}
                placeholder="Per esempio Salvia"
                autoComplete="off"
                readOnly={!canWrite}
                maxLength={PAGE_LIMITS.colourName}
                value={colour.name}
                onChange={(event) => change(colour.key, { name: event.target.value })}
              />
              {canWrite ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Togli il colore ${index + 1}`}
                  onClick={() => setColours((all) => all.filter((one) => one.key !== colour.key))}
                >
                  <X aria-hidden />
                </Button>
              ) : null}
            </div>
          ))}
          {canWrite && colours.length < PAGE_LIMITS.colours ? (
            <Button type="button" variant="outline" className="self-start" onClick={add}>
              <Plus aria-hidden />
              Aggiungi un colore
            </Button>
          ) : null}
        </fieldset>
      </SheetForm>
      {dialog}
    </>
  );
}
