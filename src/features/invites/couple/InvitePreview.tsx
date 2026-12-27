"use client";

import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";
import { LoaderCircle, Maximize2, RotateCcw, VolumeX, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { InviteContent } from "@/domain/invites";
import { cn } from "@/lib/utils";
import { inviteFonts } from "../fonts";
import { createSound, type Sound } from "../music/sound";
import { InviteCard } from "../public/InviteCard";
import invite from "../public/invite.module.css";
import { Loading } from "../public/Loading";
import { createInvitePlayer, motionChoice, type InvitePlayer } from "../public/player";
import { LOADING_FADE_MS, LOAD_LIMIT_MS, MIN_LOADING_MS } from "../public/state";
import { toneCssVariables } from "../public/tones";
import { COPY } from "./copy";
import { VideoBusy } from "./video-busy";

type Factory = typeof createInvitePlayer;
type Phase = "still" | "loading" | "ready" | "failed";

const pictureOf = (content: InviteContent) => JSON.stringify({ ...content, music: undefined });

/**
 * The one live drawing of the page: a phone draws one well, not two. `asked`: the person tapped "Rivedi", so a preview
 * that would start by itself stays still instead of taking its place.
 */
let live: { stop: () => void; asked: boolean } | null = null;

/** `waiting`: the themed loading stands where the animation is coming; `leaving`: it fades out. */
type Wait = "waiting" | "leaving" | null;

/**
 * Same picture the guest gets: the themed loading until the first animation is ready, the still card when the phone
 * cannot or may not play it.
 */
function Picture({
  content,
  shown,
  wait,
  host,
}: {
  content: InviteContent;
  shown: boolean;
  wait: Wait;
  host: RefObject<HTMLDivElement | null>;
}) {
  return (
    <>
      {/* once the scene is drawn the still card goes away completely: two seals on top of each other is the bug */}
      <div
        className={
          shown || wait
            ? "pointer-events-none absolute inset-0 overflow-hidden opacity-0"
            : "absolute inset-0 overflow-y-auto"
        }
      >
        <InviteCard content={content} fit />
      </div>
      {wait ? (
        // the background of the invitation stays; only the drawing fades
        <div
          className={cn(invite.frame, "absolute inset-0")}
          style={toneCssVariables(content.style, content.colors)}
          data-style={content.style}
        >
          <div className={cn("absolute inset-0", wait === "leaving" && "opacity-0 transition-opacity duration-200")}>
            <Loading content={content} />
          </div>
        </div>
      ) : null}
      {/* the animation: hidden until it is ready, so a blank canvas is never seen */}
      <div
        ref={host}
        aria-hidden="true"
        data-testid="invite-preview-canvas"
        className={shown ? "absolute inset-0" : "invisible absolute inset-0"}
      />
    </>
  );
}

/**
 * Preview of the invitation (design 2.2). The animation code is asked for only when this is on screen and the phone
 * allows motion; with "riduci movimento" (or data saving) the still card stays and "Rivedi" plays it on request.
 * Starting it stops any other one on the page, which goes back to its still card.
 * The text of the card is real DOM text, read by screen readers; the canvas is hidden from them.
 */
export function InvitePreview({
  content,
  heading,
  names,
  label = "Anteprima dell'invito",
  factory = createInvitePlayer,
  readMotion = motionChoice,
  look,
}: {
  /** "panel" = the column of the Inviti tab (FEAT-2026-030): heading for readers only. Absent = as in the sheets. */
  look?: "panel";
  content: InviteContent;
  heading: string;
  /** Accessible name of the section. */
  label?: string;
  /** "Nomi di esempio, non sono veri" when the names are samples; empty otherwise. */
  names?: string;
  factory?: Factory;
  readMotion?: typeof motionChoice;
}) {
  const host = useRef<HTMLDivElement | null>(null);
  const player = useRef<InvitePlayer | null>(null);
  const play = useRef(false);
  /** The phone allows motion: changes replay by themselves. Otherwise only "Rivedi" animates, once per tap. */
  const auto = useRef(false);
  const latest = useRef(content);
  const opener = useRef<HTMLButtonElement | null>(null);
  const closer = useRef<HTMLButtonElement | null>(null);
  const silencer = useRef<HTMLButtonElement | null>(null);
  const reviewer = useRef<HTMLButtonElement | null>(null);
  const layer = useRef<HTMLDivElement | null>(null);
  const [phase, setPhase] = useState<Phase>("still");
  const [full, setFull] = useState(false);
  const [wait, setWait] = useState<Wait>(null);
  /** The timers of the hand over from the loading to the animation. */
  const handOver = useRef<ReturnType<typeof setTimeout>[]>([]);
  const status = useId();
  // the music changes nothing of the picture
  const key = useMemo(() => pictureOf(content), [content]);
  const shownKey = useRef(key);

  useEffect(() => {
    latest.current = content;
  }, [content]);

  // The music is heard only after a tap on "Rivedi", never by itself.
  const sound = useRef<Sound | null>(null);
  const wantsSound = useRef(false);
  const [sounding, setSounding] = useState(false);
  useEffect(
    () => () => {
      sound.current?.dispose();
      sound.current = null;
    },
    [],
  );
  // another track chosen, or none: the one that plays is not the one of this invitation any more
  useEffect(() => sound.current?.stop(), [content.music]);
  const soundWith = useCallback(() => {
    if (wantsSound.current) sound.current?.play();
    wantsSound.current = false;
  }, []);

  const mineLive = useRef<typeof live>(null);
  /** Puts the player away; the still card is there. */
  const stop = useCallback(() => {
    if (live === mineLive.current) live = null;
    mineLive.current = null;
    wantsSound.current = false;
    sound.current?.stop();
    handOver.current.forEach(clearTimeout);
    setWait(null);
    player.current?.dispose();
    player.current = null;
  }, []);

  const start = useCallback(
    (asked: boolean) => {
      if (player.current || !host.current || (!asked && live?.asked)) return;
      live?.stop();
      mineLive.current = {
        asked,
        stop: () => {
          stop();
          setPhase("still");
        },
      };
      live = mineLive.current;
      play.current = true;
      setPhase("loading");
      // with reduced motion nothing may move: the still card waits instead
      const themed = readMotion() !== "reduced";
      setWait(themed ? "waiting" : null);
      const since = performance.now();
      const reveal = () => {
        // what is still waiting of the hand over must not bring the loading back
        handOver.current.forEach(clearTimeout);
        setWait(null);
        setPhase("ready");
        mine.idle();
        if (play.current) {
          mine.play();
          soundWith();
          if (!auto.current) play.current = false;
        }
      };
      let first = themed;
      // too slow, or a download that hangs: the still card again, and the animation whenever it comes
      const limit = setTimeout(() => {
        first = false;
        setWait(null);
      }, LOAD_LIMIT_MS);
      handOver.current = [limit];
      const mine: InvitePlayer = factory(host.current, {
        fonts: inviteFonts,
        onReady: () => {
          // later changes of the content show the still card, not the loading
          if (!first) return reveal();
          first = false;
          clearTimeout(limit);
          const leave = () => {
            setWait("leaving");
            handOver.current.push(setTimeout(reveal, LOADING_FADE_MS));
          };
          handOver.current.push(setTimeout(leave, Math.max(0, since + MIN_LOADING_MS - performance.now())));
        },
        onFail: () => {
          stop();
          setPhase("failed");
        },
      });
      player.current = mine;
      shownKey.current = pictureOf(latest.current);
      mine.show(latest.current);
    },
    [factory, stop, soundWith, readMotion],
  );

  // On screen: the animation starts by itself only when the phone allows motion.
  useEffect(() => {
    auto.current = readMotion() === "yes";
    if (auto.current) start(false);
    return stop;
    // once, when it appears: later changes of the content go through `show`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const busy = useContext(VideoBusy);
  useEffect(() => {
    if (busy) mineLive.current?.stop();
  }, [busy]);

  // Other style, colours, names or phrase: the same player shows the new invitation, after a pause in the typing.
  useEffect(() => {
    if (!player.current || shownKey.current === key) return;
    if (!auto.current) {
      // reduced motion: after a change the card is the still one again; "Rivedi" animates on request
      shownKey.current = key;
      stop();
      setPhase("still");
      return;
    }
    const timer = setTimeout(() => {
      if (!player.current) return;
      shownKey.current = key;
      sound.current?.stop();
      setPhase("loading");
      player.current.show(latest.current);
    }, 250);
    return () => clearTimeout(timer);
  }, [key, stop]);

  function review() {
    if (phase === "failed") return;
    if (content.music) {
      sound.current ??= createSound((state) => {
        // "Ferma la musica" goes away with the music: who was on it goes back to the button that started it
        if (state !== "playing" && document.activeElement === silencer.current)
          (closer.current ?? reviewer.current)?.focus();
        setSounding(state === "playing");
      });
      sound.current.stop();
      sound.current.load(content.music);
      sound.current.arm();
      wantsSound.current = true;
    }
    if (!player.current) {
      start(true);
      return;
    }
    if (mineLive.current) mineLive.current.asked = true;
    if (phase === "ready") {
      player.current.play();
      soundWith();
    } else play.current = true;
  }

  // Full screen lives in the browser's top layer: no z-index does it, because the sticky column and the sheets around
  // are stacking contexts and the menu would stay above. A browser without it keeps the fixed layer. Before the paint,
  // so the picture never shows for a moment in the wrong place.
  useLayoutEffect(() => {
    const node = layer.current;
    if (!full || !node || typeof node.showPopover !== "function") return;
    node.popover = "manual";
    node.showPopover();
    return () => node.removeAttribute("popover");
  }, [full]);

  useEffect(() => {
    if (!full) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation(); // closes this layer only, not the sheet it was opened from
      setFull(false);
    };
    window.addEventListener("keydown", onKey, true);
    closer.current?.focus();
    const button = opener.current;
    return () => {
      window.removeEventListener("keydown", onKey, true);
      button?.focus();
    };
  }, [full]);

  /** Full screen: the focus goes round its one or two buttons. */
  function keepInside(event: ReactKeyboardEvent) {
    if (event.key !== "Tab") return;
    event.preventDefault();
    (document.activeElement === closer.current ? silencer : closer).current?.focus();
  }

  const message = busy
    ? COPY.videoBusy
    : phase === "loading"
      ? COPY.previewing
      : phase === "failed"
        ? COPY.stillOnly
        : "";
  const panel = look === "panel";
  // In the panel nothing may move the buttons while the picture is getting ready: a tap would miss them. So "loading"
  // is a sign on the picture (its words stay for screen readers), and what stays goes under the buttons.
  const loading = panel && phase === "loading" && !busy;
  return (
    <section aria-label={label} className={cn("flex min-w-0 flex-col", panel ? "gap-3" : "gap-2")}>
      <h3 className={panel ? "sr-only" : "text-base font-medium"}>{heading}</h3>
      {names ? <p className="text-muted-foreground text-sm">{names}</p> : null}
      <div
        ref={layer}
        className={
          full
            ? "fixed inset-0 z-50 m-0 flex h-dvh max-h-none w-dvw max-w-none flex-col items-center justify-center gap-3 bg-black p-3"
            : "mx-auto w-full"
        }
        {...(full
          ? { role: "dialog", "aria-modal": true, "aria-label": "Anteprima a tutto schermo" }
          : {})}
      >
        {full ? (
          <Button
            type="button"
            variant="secondary"
            className="min-h-11 self-end"
            ref={closer}
            onKeyDown={keepInside}
            onClick={() => setFull(false)}
          >
            <X aria-hidden className="size-4" /> Chiudi
          </Button>
        ) : null}
        <div
          className={cn(
            "relative mx-auto overflow-hidden border",
            panel && !full
              ? "w-64 max-w-full rounded-[18px] lg:w-[min(100%,max(300px,calc((100dvh_-_390px)*0.8)))]"
              : "rounded-lg",
          )}
          style={{
            aspectRatio: "4 / 5",
            ...(panel && !full
              ? {}
              : { width: full ? "min(100%, calc(85dvh * 0.8))" : "min(100%, calc(60dvh * 0.8))" }),
          }}
          data-testid="invite-preview"
        >
          <Picture content={content} shown={phase === "ready"} wait={wait} host={host} />
          {sounding ? (
            <button
              type="button"
              aria-label={COPY.stopMusic}
              ref={silencer}
              onKeyDown={full ? keepInside : undefined}
              onClick={() => sound.current?.stop()}
              className="bg-surface text-foreground shadow-card focus-visible:ring-ring absolute top-3 left-3 z-10 grid size-11 cursor-pointer place-items-center rounded-full focus-visible:ring-2 focus-visible:outline-none"
            >
              <VolumeX aria-hidden className="size-5" />
            </button>
          ) : null}
          {loading && !wait ? (
            <span
              aria-hidden
              className="bg-surface text-foreground shadow-card absolute right-3 bottom-3 z-10 grid size-9 place-items-center rounded-full"
            >
              <LoaderCircle className="size-5 motion-safe:animate-spin" />
            </span>
          ) : null}
        </div>
      </div>
      <p
        id={status}
        role="status"
        className={
          !panel
            ? "text-muted-foreground min-h-5 text-sm"
            : loading || !message
              ? "sr-only"
              : "text-muted-foreground order-last text-sm"
        }
      >
        {message}
      </p>
      <div
        className={
          panel
            ? "grid grid-cols-1 gap-2 min-[22.5rem]:grid-cols-[2fr_3fr] md:grid-cols-2 lg:grid-cols-[2fr_3fr] min-[73.75rem]:grid-cols-2"
            : "flex flex-wrap gap-2"
        }
      >
        <Button
          type="button"
          variant="outline"
          className={cn("min-h-11", panel && "px-2")}
          aria-describedby={status}
          ref={reviewer}
          disabled={busy}
          onClick={review}
        >
          <RotateCcw aria-hidden className="size-4" /> Rivedi
        </Button>
        <Button
          type="button"
          variant="outline"
          className={cn("min-h-11", panel && "px-2")}
          ref={opener}
          onClick={() => setFull(true)}
        >
          <Maximize2 aria-hidden className="size-4" /> A tutto schermo
        </Button>
      </div>
    </section>
  );
}
