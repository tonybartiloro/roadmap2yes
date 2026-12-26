"use client";

import {
  CircleCheck,
  Clock,
  ImagePlus,
  Info,
  Lock,
  Pause,
  TriangleAlert,
  WifiOff,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type ReactNode,
} from "react";
import { Logo } from "@/components/brand/Logo";
import { useHydrated } from "@/components/use-hydrated";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { coupleNames, formatDateIt } from "@/domain/invites";
import { sizeText, stateText } from "@/domain/photos";
import { closedGalleryText } from "@/domain/photos/gallery";
import { useOnline } from "@/lib/hooks/use-online";
import type { PhotoPage, RemoveResponse } from "../contract";
import { PersonForm } from "../link/PersonForm";
import { browserDeps, callCarico, callGalleria, pendingList } from "./browser";
import { Cover, CoverBar, coverActionClass, type CoverLook } from "./Cover";
import { Gallery } from "./gallery/Gallery";
import { Information, NameForm } from "./NameForm";
import { OwnFiles } from "./OwnFiles";
import { createUploadEngine, isActive, type UploadItem } from "./upload-engine";
import { UploadList } from "./UploadList";

const INPUT_ID = "foto-scelta";
const NONE: readonly UploadItem[] = [];

const limitsOf = (page: PhotoPage) => ({
  allowVideos: page.allowVideos,
  maxPhotoBytes: page.maxPhotoBytes,
  maxVideoBytes: page.maxVideoBytes,
  spaceLeft: page.spaceLeft,
  own: page.me?.files ?? [],
});

/** Keeps the screen on while files go, where the phone allows it. */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const hold = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then(
        (got) => (over ? void got.release() : (lock = got)),
        () => undefined,
      );
    };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
}

function Box({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Info;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="bg-card shadow-card flex flex-col items-center rounded-xl px-6 py-8 text-center">
      <span className="bg-muted text-primary mb-4 flex size-16 items-center justify-center rounded-full">
        <Icon className="size-7" aria-hidden="true" />
      </span>
      <h2 className="font-heading mb-2 text-[28px] leading-8 text-balance">{title}</h2>
      <p className="text-pretty">{children}</p>
    </section>
  );
}

function Note({
  icon: Icon,
  title,
  text,
  tone = "bg-gold-soft",
  iconTone = "text-gold-text",
  children,
  onClose,
}: {
  icon: typeof Info;
  title: string;
  text?: string;
  tone?: string;
  iconTone?: string;
  children?: ReactNode;
  onClose?: () => void;
}) {
  return (
    <div className={`flex gap-3 rounded-xl px-4 py-3.5 ${tone}`}>
      <Icon className={`mt-1 size-5 flex-none ${iconTone}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        {text ? <p className="text-base">{text}</p> : null}
        {children}
      </div>
      {onClose ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onClose}
          aria-label="Chiudi l'avviso"
          className="-my-2 -mr-2 flex-none"
        >
          <X aria-hidden="true" />
        </Button>
      ) : null}
    </div>
  );
}

/** True once `node` is off the screen: then "Aggiungi foto" floats within reach. */
function useOffScreen(node: Element | null) {
  const [off, setOff] = useState(false);
  useEffect(() => {
    if (!node || typeof IntersectionObserver === "undefined") return;
    const watcher = new IntersectionObserver((entries) =>
      setOff(!entries[entries.length - 1]!.isIntersecting),
    );
    watcher.observe(node);
    return () => watcher.disconnect();
  }, [node]);
  return off;
}

export function GuestPhotos({ token, page }: { token: string; page: PhotoPage }) {
  const router = useRouter();
  const online = useOnline();
  const hydrated = useHydrated();
  // The name just given, before the server page comes back with it.
  const [joined, setJoined] = useState<string | null>(null);
  const [info, setInfo] = useState(false);
  const [deleted, setDeleted] = useState<ReadonlySet<string>>(new Set());
  const [engine] = useState(() =>
    createUploadEngine(
      browserDeps(token, () => router.refresh()),
      limitsOf(page),
    ),
  );
  const items = useSyncExternalStore(engine.subscribe, engine.items, () => NONE);
  const active = items.some(isActive);
  // "Voglio solo guardare": the gallery without a name.
  const [looking, setLooking] = useState(false);
  // "Cambia persona": "Chi sei?" again (personal link).
  const [changing, setChanging] = useState(false);
  const [thanked, setThanked] = useState<ReadonlySet<number>>(new Set());
  const [addButton, setAddButton] = useState<HTMLElement | null>(null);
  const floating = useOffScreen(addButton);
  // Grows each time the uploads end: the gallery is read again.
  const [uploads, setUploads] = useState({ active: false, ended: 0 });
  if (uploads.active !== active) {
    setUploads({ active, ended: uploads.ended + (active ? 0 : 1) });
  }

  useEffect(() => engine.setLimits(limitsOf(page)), [engine, page]);

  // With nothing left in flight, the page's figures and "Le tue foto" are asked again.
  const wasActive = useRef(false);
  useEffect(() => {
    if (wasActive.current && !active) router.refresh();
    wasActive.current = active;
  }, [active, router]);

  useEffect(() => {
    const offline = () => engine.offline();
    const wake = () => {
      if (document.visibilityState === "visible") engine.wake();
    };
    window.addEventListener("offline", offline);
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [engine]);

  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active]);
  useWakeLock(active);

  const names = coupleNames(page.couple[0], page.couple[1]);
  const couple = names.join(" e ");
  const look: CoverLook = {
    style: page.style,
    palette: page.palette,
    names,
    date: formatDateIt(page.date),
  };
  const name = joined ?? (page.me?.notice ? page.me.name : null);
  const files = (page.me?.files ?? []).filter((f) => f.state === "ready" && !deleted.has(f.id));
  // The couple's total is used up (BR12): said so, with nothing to delete. What this phone is sending or
  // has half sent keeps its room, so it can still be picked and finished.
  const half = (page.me?.files ?? []).some((f) => f.state === "uploading");
  const full = page.full && page.state === "unavailable";
  const state = full && (active || half) ? "open" : page.state;
  const open = state === "open";
  const blocked = page.me?.blocked === true;
  const canAdd = open && !blocked && name !== null;
  // Before the collection opens there is nothing to look at: the page of release 1.
  const galleryOn = Boolean(page.gallery) && state !== "not_open";
  // Who only looks is offered "Aggiungi foto" too: it asks the name first.
  const offer = canAdd || (galleryOn && open && !blocked);
  // A personal link knows who can be here: nobody types a name.
  const linked = page.via === "link";
  const people = page.people ?? [];
  const trial = page.trial ? (
    <p className="bg-gold-soft rounded-xl px-4 py-2.5 text-center text-base font-semibold">
      È una prova: gli ospiti non la vedono
    </p>
  ) : null;

  const shell = (children: ReactNode, wide: boolean, right?: ReactNode) => (
    <div className="flex min-h-dvh flex-col text-lg">
      <main
        id="contenuto"
        className={`mx-auto flex w-full max-w-xl flex-col gap-5 px-4 pt-4 pb-10 sm:px-6 sm:pt-6 ${wide ? (galleryOn ? "lg:max-w-[1216px] lg:px-8" : "lg:max-w-5xl lg:px-8") : ""} ${wide && galleryOn && offer ? "max-lg:pb-28" : ""}`}
      >
        <div className="flex min-h-11 items-center justify-between gap-3">
          <Logo size={26} className="text-muted-foreground" />
          {right}
        </div>
        {trial}
        {children}
        {/* in the server's HTML: it is read also where the page does not start (NFR) */}
        {page.state === "open" ? (
          <p className="text-muted-foreground mt-auto pt-2 text-center text-base text-balance">
            Se i pulsanti non rispondono o non riesci a scegliere le foto, apri questa pagina in
            Safari o Chrome.
          </p>
        ) : null}
      </main>
    </div>
  );

  // First visit: the name and the information, before anything else (AC3).
  if (open && !blocked && (changing || (name === null && !(galleryOn && looking)))) {
    const joinedAs = (given: string) => {
      setJoined(given);
      if (changing) {
        setChanging(false);
        // What went as the other person is not thanked for again; "Le mie" is read again.
        setThanked(new Set(items.filter((i) => i.status !== "refused").map((i) => i.key)));
        setUploads((before) => ({ ...before, ended: before.ended + 1 }));
      }
      router.refresh();
      window.scrollTo(0, 0);
    };
    const onlyLook = galleryOn ? (
      <Button
        type="button"
        variant="ghost"
        size="lg"
        disabled={!hydrated}
        className="w-full"
        onClick={() => {
          setChanging(false);
          setLooking(true);
          window.scrollTo(0, 0);
        }}
      >
        Voglio solo guardare
      </Button>
    ) : null;
    const information = (
      <section className="bg-card shadow-card rounded-xl p-5">
        <h3 className="mb-3 font-semibold">Prima di caricare</h3>
        <Information couple={couple} closesOn={page.closesOn} lastDay={page.gallery?.lastDay} />
      </section>
    );
    return shell(
      <>
        <Cover {...look} />
        {linked ? (
          <>
            <h2 className="font-heading text-center text-[2rem] leading-9 text-balance wrap-anywhere">
              {people.length > 1 ? "Chi sei?" : `Ciao ${people[0]?.name ?? ""}`}
            </h2>
            <PersonForm
              token={token}
              people={people}
              onDone={joinedAs}
              onStale={() => router.refresh()}
              secondary={onlyLook}
            >
              {information}
            </PersonForm>
          </>
        ) : (
          <>
            <div className="text-center">
              <h2 className="font-heading text-[2rem] leading-9 text-balance">
                Mandaci le tue foto e i video
              </h2>
              <p className="text-muted-foreground mt-1">
                Bastano il tuo nome e un minuto. Senza iscriverti.
              </p>
            </div>
            <NameForm
              token={token}
              initial={page.me?.name ?? ""}
              submitLabel="Ho capito, continua"
              onDone={joinedAs}
              secondary={onlyLook}
            >
              {information}
            </NameForm>
          </>
        )}
      </>,
      false,
    );
  }

  const closedText =
    state === "open"
      ? null
      : full
        ? { title: "La raccolta è piena", text: "Non c'è posto per altre foto e video." }
        : stateText(state, { opensOn: page.opensOn, couple });
  const paused = state === "stopped" || state === "unavailable";
  const waitingBox = state === "not_open" || state === "closed";

  // Nothing to show of this guest and nothing to do: the cover and one box.
  if (!galleryOn && !canAdd && files.length === 0 && items.length === 0) {
    return shell(
      <>
        <Cover {...look} />
        {blocked ? (
          <Box icon={Lock} title="Da questo telefono non si può caricare.">
            Se pensi che sia un errore, chiedi a {couple || "gli sposi"}.
          </Box>
        ) : closedText ? (
          <Box icon={state === "not_open" ? Clock : paused ? Pause : Lock} title={closedText.title}>
            {closedText.text}
          </Box>
        ) : null}
        {state === "not_open" ? (
          <p className="text-muted-foreground text-center text-base text-balance">
            Foto fino a {sizeText(page.maxPhotoBytes, "down")}
            {page.allowVideos ? `, video fino a ${sizeText(page.maxVideoBytes, "down")}` : ""},{" "}
            {sizeText(page.maxGuestBytes, "down")} a testa.
          </p>
        ) : null}
      </>,
      false,
    );
  }

  const space = engine.spaceLeft();
  const spaceNow = hydrated ? space : page.spaceLeft;
  const used = (page.me?.files ?? []).reduce((sum, f) => sum + f.bytes, 0);
  // "80 di 200 MB" only when the guest's own allowance is the limit, not the couple's total.
  const ownLimit = Math.abs(page.maxGuestBytes - used - page.spaceLeft) < 1;
  // Those already thanked for and put away are not counted again.
  const counted = items.filter((i) => !thanked.has(i.key));
  const arrived = counted.filter((i) => i.status === "done" || i.status === "already").length;
  const sendable = counted.filter((i) => i.status !== "refused").length;
  const already = counted.filter((i) => i.status === "already").length;
  const fresh = arrived - already;
  const rows = active
    ? counted
    : items.filter((i) => i.status !== "done" && i.status !== "already");
  const thanks = !active && arrived > 0;
  const titled = !galleryOn || rows.length > 0;

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    engine.add([...(event.target.files ?? [])]);
    // So that the same file can be chosen again.
    event.target.value = "";
  };
  const choose = () => document.getElementById(INPUT_ID)?.click();
  const add = () => {
    if (name !== null) return choose();
    setLooking(false);
    window.scrollTo(0, 0);
  };
  const addLabel = `Aggiungi foto${page.allowVideos ? " e video" : ""}`;

  async function removeOwn(id: string) {
    const answer = await callCarico<RemoveResponse>({ op: "delete", token, id });
    if (!answer?.ok) return false;
    engine.forget(id);
    router.refresh();
    return true;
  }

  const announce = !online
    ? "Aspetto la connessione"
    : active
      ? `${arrived} di ${sendable} arrivate`
      : arrived
        ? "Caricamento finito"
        : "";

  return shell(
    <>
      <CoverBar
        {...look}
        info={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setInfo(true)}
            aria-label="Informazioni e nome"
          >
            <Info aria-hidden="true" className="size-6!" style={{ color: "var(--inv-accent)" }} />
          </Button>
        }
        action={
          offer ? (
            <div className="flex flex-col items-center gap-2">
              <Button
                type="button"
                size="lg"
                onClick={add}
                className={`h-14 px-7 ${coverActionClass}`}
              >
                <ImagePlus aria-hidden="true" />
                {addLabel}
              </Button>
              {canAdd ? (
                <p className="text-base tabular-nums">Ti restano {sizeText(spaceNow, "down")}</p>
              ) : null}
            </div>
          ) : null
        }
      />

      {canAdd ? (
        <input
          id={INPUT_ID}
          type="file"
          multiple
          accept={page.allowVideos ? "image/*,video/*" : "image/*"}
          onChange={pick}
          disabled={!hydrated}
          className="peer sr-only"
          tabIndex={-1}
          aria-hidden="true"
        />
      ) : null}

      {blocked ? <Note icon={Lock} title="Da questo telefono non si può caricare." /> : null}
      {closedText && (paused || waitingBox) ? (
        <Note
          icon={paused ? Pause : state === "closed" ? Lock : Clock}
          title={closedText.title}
          text={
            galleryOn && state === "closed" && page.gallery?.lastDay
              ? closedGalleryText(page.gallery.lastDay)
              : closedText.text
          }
        />
      ) : null}

      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>

      {hydrated && canAdd ? (
        <Unfinished
          token={token}
          items={items}
          halfIds={(page.me?.files ?? []).filter((f) => f.state === "uploading").map((f) => f.id)}
          onChoose={choose}
          onDismissed={() => router.refresh()}
        />
      ) : null}

      {offer || items.length > 0 ? (
        <section
          className={`flex flex-col ${galleryOn ? "gap-3" : "gap-4"} ${rows.length || thanks ? "" : "lg:hidden"}`}
          aria-labelledby={titled ? "carico" : undefined}
          aria-label={titled ? undefined : "Carico"}
        >
          {titled ? (
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 id="carico" className="font-heading text-[28px] leading-8">
                {active ? "Sto caricando" : "Le tue foto e i video"}
              </h2>
              {active ? (
                <p className="text-muted-foreground text-base tabular-nums">
                  {arrived} di {sendable} arrivate
                </p>
              ) : null}
            </div>
          ) : null}

          {active && !online ? (
            <Note
              icon={WifiOff}
              title="Aspetto la connessione"
              text="Riparto da solo. Tieni aperta questa pagina."
            />
          ) : active ? (
            <p className="text-muted-foreground text-base">
              Tieni aperta questa pagina finché hai finito.
            </p>
          ) : null}
          {thanks ? (
            <Note
              onClose={
                galleryOn
                  ? () =>
                      setThanked(
                        new Set(
                          items
                            .filter((i) => i.status === "done" || i.status === "already")
                            .map((i) => i.key),
                        ),
                      )
                  : undefined
              }
              icon={CircleCheck}
              tone="bg-muted"
              iconTone="text-success"
              title={
                fresh === 0
                  ? already === 1
                    ? "Era già caricata"
                    : "Erano già caricate"
                  : fresh === 1
                    ? "1 file arrivato. Grazie!"
                    : `${fresh} file arrivati. Grazie!`
              }
              text={fresh > 0 && already > 0 ? `Già caricate prima: ${already}.` : undefined}
            />
          ) : null}

          {rows.length ? (
            <UploadList
              items={rows}
              online={online}
              onRemove={engine.remove}
              onRetry={engine.retry}
            />
          ) : null}

          {active && galleryOn ? (
            <Button
              type="button"
              variant="ghost"
              className="self-center"
              onClick={() =>
                document.getElementById("galleria")?.scrollIntoView({ block: "start" })
              }
            >
              Guarda le foto di tutti
            </Button>
          ) : null}

          {offer ? (
            <div ref={setAddButton} className="flex flex-col gap-2 lg:hidden">
              <Button
                type="button"
                size="lg"
                variant={items.length ? "outline" : "default"}
                onClick={add}
                disabled={!hydrated}
                className="h-16 w-full text-lg"
              >
                <ImagePlus aria-hidden="true" />
                {items.length
                  ? "Aggiungi altre"
                  : galleryOn
                    ? addLabel
                    : `Scegli foto${page.allowVideos ? " e video" : ""}`}
              </Button>
              {galleryOn ? (
                canAdd ? (
                  <p className="text-muted-foreground text-center text-base tabular-nums">
                    Ti restano {sizeText(spaceNow, "down")}
                  </p>
                ) : null
              ) : items.length ? null : (
                <p className="text-muted-foreground text-center text-base">
                  Puoi sceglierne tante insieme.
                </p>
              )}
            </div>
          ) : null}

          {canAdd && !galleryOn ? (
            <div className="bg-card shadow-card rounded-xl px-4 py-3.5 lg:hidden">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                <b className="tabular-nums">Ti restano {sizeText(spaceNow, "down")}</b>
                {ownLimit ? (
                  <span className="text-muted-foreground text-base tabular-nums">
                    {sizeText(page.maxGuestBytes - spaceNow, "down")} di{" "}
                    {sizeText(page.maxGuestBytes, "down")}
                  </span>
                ) : null}
              </p>
              {ownLimit ? (
                <div className="bg-muted mt-2 h-2 overflow-hidden rounded-full" aria-hidden="true">
                  <div
                    className="bg-primary h-full"
                    style={{
                      width: `${Math.min(100, 100 - (spaceNow / page.maxGuestBytes) * 100)}%`,
                    }}
                  />
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {galleryOn ? (
        <Gallery
          token={token}
          call={callGalleria}
          remove={removeOwn}
          closed={state === "closed"}
          reloadKey={uploads.ended}
          onGone={() => router.refresh()}
          mineNote={
            name !== null && !linked
              ? `Hai mandato foto da un altro telefono? Per vederle o toglierle chiedi a ${couple || "gli sposi"}.`
              : null
          }
        />
      ) : null}

      {galleryOn && offer && floating ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 lg:hidden">
          <Button
            type="button"
            size="lg"
            onClick={add}
            disabled={!hydrated}
            className="pointer-events-auto h-14 rounded-full px-7 text-lg shadow-lg"
          >
            <ImagePlus aria-hidden="true" />
            Aggiungi foto
          </Button>
        </div>
      ) : null}

      {!galleryOn && name !== null && (files.length > 0 || (canAdd && items.length === 0)) ? (
        <section className="flex flex-col gap-3" aria-labelledby="le-tue">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h2 id="le-tue" className="font-heading text-[28px] leading-8">
              Quelle che hai mandato
            </h2>
            {files.length ? (
              <p className="text-muted-foreground text-base">Tocca per vederla o eliminarla</p>
            ) : null}
          </div>
          {files.length ? (
            <OwnFiles
              token={token}
              name={name}
              files={files}
              onDeleted={(id) => {
                setDeleted((before) => new Set(before).add(id));
                engine.forget(id);
                router.refresh();
              }}
            />
          ) : (
            <p className="text-muted-foreground">Non hai ancora caricato niente.</p>
          )}
          {linked ? null : (
            <p className="text-muted-foreground text-base">
              Hai mandato foto da un altro telefono? Per vederle o toglierle chiedi a{" "}
              {couple || "gli sposi"}.
            </p>
          )}
        </section>
      ) : null}

      <Dialog open={info} onOpenChange={setInfo}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Le tue foto, in breve</DialogTitle>
            <DialogDescription className="sr-only">
              {linked ? "Chi le vede e con quale nome carichi" : "Chi le vede e come cambiare nome"}
            </DialogDescription>
          </DialogHeader>
          <Information couple={couple} closesOn={page.closesOn} lastDay={page.gallery?.lastDay} />
          {name !== null && linked ? (
            <div className="border-border flex flex-wrap items-center justify-between gap-x-3 border-t pt-4">
              <p className="min-w-0 text-base wrap-anywhere">
                Carichi come <b>{name}</b>
              </p>
              {/* not while files are going: they are the other person's */}
              {canAdd && people.length > 1 && !active ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setInfo(false);
                    setChanging(true);
                    window.scrollTo(0, 0);
                  }}
                >
                  Cambia persona
                </Button>
              ) : null}
            </div>
          ) : null}
          {name !== null && canAdd && !linked ? (
            <div className="border-border border-t pt-4">
              <NameForm
                token={token}
                initial={name}
                submitLabel="Cambia nome"
                onDone={(given) => {
                  setJoined(given);
                  setInfo(false);
                  router.refresh();
                }}
              />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>,
    true,
    name !== null ? (
      <p className="hidden items-center gap-3 text-base lg:flex">
        <span>
          Ciao, <b>{name}</b>
        </span>
        <button
          type="button"
          onClick={() => setInfo(true)}
          // -mr-5 takes back the padding: the words end on the edge of the cards below
          className={buttonVariants({ variant: "ghost", className: "-mr-5" })}
        >
          {!canAdd || (linked && people.length < 2)
            ? "Informazioni"
            : linked
              ? "Cambia persona e informazioni"
              : "Cambia nome e informazioni"}
        </button>
      </p>
    ) : galleryOn && looking ? (
      <Button
        type="button"
        variant="ghost"
        className="hidden lg:inline-flex"
        onClick={() => setInfo(true)}
      >
        Informazioni
      </Button>
    ) : null,
  );
}

/** AC5: what was chosen before the page was closed and has not arrived is said, never forgotten. */
function Unfinished({
  token,
  items,
  halfIds,
  onChoose,
  onDismissed,
}: {
  token: string;
  items: readonly UploadItem[];
  halfIds: string[];
  onChoose: () => void;
  onDismissed: () => void;
}) {
  const [list] = useState(() => pendingList(token));
  const [left, setLeft] = useState(() => list.read());
  const [dismissed, setDismissed] = useState(false);
  // Chosen again, matched by size (a phone may rename it on the way): it is no longer "not finished".
  const missing = left.filter((f) => !items.some((i) => i.bytes === f.bytes));
  if (missing.length !== left.length) setLeft(missing);
  useEffect(() => {
    for (const item of items) {
      for (const f of list.read()) {
        if (f.bytes === item.bytes && f.name !== item.name) list.remove(f);
      }
    }
  }, [items, list]);
  // A phone that forgot its list still knows what the server holds half.
  const count = missing.length || (items.length === 0 && !dismissed ? halfIds.length : 0);
  if (!count) return null;
  return (
    <Note
      icon={TriangleAlert}
      title={
        count === 1
          ? "1 file non è finito: sceglilo di nuovo"
          : `${count} file non sono finiti: sceglili di nuovo`
      }
      text={
        missing.length
          ? missing
              .slice(0, 4)
              .map((f) => `${f.name} (${sizeText(f.bytes)})`)
              .join(", ") + (missing.length > 4 ? "…" : "")
          : undefined
      }
    >
      <div className="mt-2.5 flex flex-wrap gap-2">
        <Button type="button" onClick={onChoose}>
          Scegli di nuovo
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            // Asked for: the files go, and so does the room kept for them.
            list.clear();
            setLeft([]);
            setDismissed(true);
            await Promise.all(
              halfIds.map((id) => callCarico<RemoveResponse>({ op: "cancel", token, id })),
            );
            onDismissed();
          }}
        >
          Lascia stare
        </Button>
      </div>
    </Note>
  );
}
