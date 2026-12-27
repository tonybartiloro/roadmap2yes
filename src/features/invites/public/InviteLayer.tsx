"use client";

import {
  Component,
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Volume2, VolumeX } from "lucide-react";
import type { InviteContent } from "@/domain/invites";
import { inviteFonts } from "../fonts";
import { createSound, type Sound, type SoundState } from "../music/sound";
import { Answered, useReportAnswered } from "./answered";
import { InviteCard, InviteClosed } from "./InviteCard";
import { EARLY_SCRIPT, NO_SCRIPT_CSS, readEarly, readWait } from "./early";
import { loadingLine } from "./line";
import type { QualityStep } from "../scene/quality";
import { createInvitePlayer, motionChoice, type InvitePlayer } from "./player";
import {
  LOADING_FADE_MS,
  LOAD_LIMIT_MS,
  MIN_LOADING_MS,
  START_LIMIT_MS,
  initialState,
  layerReducer,
  waitOf,
  type LayerEvent,
  type LayerState,
} from "./state";
import { toneCssVariables } from "./tones";
import styles from "./invite.module.css";

/**
 * The invitation over the answers page (design 2.6). It wraps the WHOLE page (shell and "skip to content" link
 * included): what is inside becomes `inert` while the invitation is shown. If the layer breaks, the page stays.
 */
export type InviteStageProps = Readonly<{
  /** The invitations of this link, the one to show first at index 0. Two = mixed group. */
  invitations: readonly [InviteContent] | readonly [InviteContent, InviteContent];
  /** `invite` = shown on arrival; `page` = the page as today, the invitation only from `ReviewInviteButton`. */
  arrival: "invite" | "page";
  /** "Risposte entro il 12 giugno.", or null when there is no deadline or it has passed. */
  deadlineLine: string | null;
  /** Someone has already answered, or answers are closed: the last button says "Torna alla pagina", not "Rispondi". */
  answered: boolean;
  /** Server only decides it: `isTestClockAllowed()`. Puts `window.r2yInvite` there for the e2e tests. */
  testHooks?: boolean;
  /** The themed loading of each invitation, drawn by the server (`InviteStage`). */
  loadings: readonly ReactNode[];
  children: ReactNode;
}>;

/** What the e2e tests can use, only with `testHooks`. */
export type InviteTestHooks = Pick<InvitePlayer, "freeze" | "stats">;

const Review = createContext<((opener: HTMLElement) => void) | null>(null);
export { useReportAnswered };

/** "Rivedi l'invito", at the top of the page. Nothing without an `InviteStage` around it. */
export function ReviewInviteButton({ className }: { className?: string }) {
  const review = useContext(Review);
  if (!review) return null;
  return (
    <button
      type="button"
      data-invite-review=""
      onClick={(event) => review(event.currentTarget)}
      className={
        className ??
        "border-border bg-card text-foreground inline-flex min-h-11 items-center self-start rounded-md border px-4 font-semibold"
      }
    >
      Rivedi l&apos;invito
    </button>
  );
}

export function InviteLayer({ invitations, arrival, deadlineLine, answered, testHooks = false, loadings, children }: InviteStageProps) {
  const [state, dispatch] = useReducer(layerReducer, arrival, initialState);
  const [answeredNow, reportAnswered] = useReducer(() => true, false);
  const hydrated = useHydrated();
  const page = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const wasShown = useRef(false);
  /** The layer is really in the page: only then the page below may be `inert` (SEC2-3). */
  const [mounted, setMounted] = useState(false);
  /** How many times the layer broke: after the first "Rivedi" shows the still card, after the second it goes away. */
  const [failures, setFailures] = useState(0);
  const open = state.shown && mounted;

  const review = useMemo(
    () =>
      failures > 1
        ? null
        : (from: HTMLElement) => {
            opener.current = from;
            dispatch({ type: "review", motion: failures > 0 ? "no" : motionChoice() });
          },
    [failures],
  );
  const onBroken = () => {
    setFailures((count) => count + 1);
    setMounted(false);
    dispatch({ type: "close" });
  };

  // After the page is no longer `inert`: before that it cannot take the focus.
  useEffect(() => {
    if (open) {
      wasShown.current = true;
      const root = document.documentElement;
      const before = root.style.overflow;
      root.style.overflow = "hidden";
      return () => {
        root.style.overflow = before;
      };
    }
    // broken before it was in the page: the focus is moved only if it got lost
    const lost = failures > 0 && document.activeElement === document.body;
    if (!wasShown.current && !lost) return;
    wasShown.current = false;
    if (state.review && opener.current?.isConnected) {
      opener.current.focus();
      return;
    }
    const title = page.current?.querySelector<HTMLElement>("h1") ?? page.current?.querySelector<HTMLElement>("main");
    if (!title) return;
    if (!title.hasAttribute("tabindex")) title.tabIndex = -1;
    title.focus();
  }, [open, state.review, failures]);

  return (
    <Review.Provider value={review}>
      <noscript>
        <style dangerouslySetInnerHTML={{ __html: NO_SCRIPT_CSS }} />
      </noscript>
      <LayerBoundary key={failures} onError={onBroken}>
        {state.shown ? (
          <Layer
            state={state}
            dispatch={dispatch}
            invitations={invitations}
            deadlineLine={deadlineLine}
            answered={answered || answeredNow}
            testHooks={testHooks}
            loadings={loadings}
            hydrated={hydrated}
            onMounted={setMounted}
          />
        ) : null}
      </LayerBoundary>
      <div ref={page} inert={open} data-invite-page="">
        <Answered.Provider value={reportAnswered}>{children}</Answered.Provider>
      </div>
    </Review.Provider>
  );
}

const noChange = () => () => {};
const useHydrated = () =>
  useSyncExternalStore(
    noChange,
    () => true,
    () => false,
  );

/** The layer breaks: nothing in its place, and the parent gives the page back with a new boundary (`key`). */
class LayerBoundary extends Component<{ onError: () => void; children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  override componentDidCatch() {
    this.props.onError();
  }
  override render() {
    return this.state.broken ? null : this.props.children;
  }
}

const SEE_ALSO = {
  wedding: { label: "Vedi anche l'invito al matrimonio", href: "?invito=matrimonio" },
  party: { label: "Vedi anche l'invito al party", href: "?invito=party" },
} as const;

type LayerProps = Readonly<{
  state: LayerState;
  dispatch: (event: LayerEvent) => void;
  invitations: InviteStageProps["invitations"];
  deadlineLine: string | null;
  answered: boolean;
  testHooks: boolean;
  loadings: InviteStageProps["loadings"];
  hydrated: boolean;
  onMounted: (mounted: boolean) => void;
}>;

function Layer({ state, dispatch, invitations, deadlineLine, answered, testHooks, loadings, hydrated, onMounted }: LayerProps) {
  const { phase, engine, current } = state;
  const content = invitations[current] ?? invitations[0];
  const other = invitations.length > 1 ? invitations[current === 0 ? 1 : 0] : undefined;
  const titleId = useId();
  const layer = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const player = useRef<InvitePlayer | null>(null);
  /** Where the focus goes as soon as the invitation can be read. */
  const focusNext = useRef<"text" | "title" | null>(state.review ? "text" : null);
  /** When the guest asked for the animation, on the clock of `performance.now()`. */
  const asked = useRef(0);
  const closed = phase === "closed";
  const sound = useRef<Sound | null>(null);
  const [heard, setHeard] = useState<SoundState>("silent");
  const [quiet, setQuiet] = useState(false);
  const wait = waitOf(state);
  /** When the loading now on screen appeared, on the clock of `performance.now()`. */
  const since = useRef(0);
  const openButton = useRef<HTMLButtonElement>(null);
  const announcer = useRef<HTMLParagraphElement>(null);
  const waited = useRef(false);

  useLayoutEffect(() => {
    onMounted(true);
    return () => onMounted(false);
  }, [onMounted]);

  // Before the paint that follows hydration: whoever has already tapped "Salta" must not see the layer again.
  useLayoutEffect(() => {
    const node = layer.current;
    if (!node) return;
    if (state.review) {
      asked.current = since.current = performance.now();
      return;
    }
    const early = readEarly(node);
    if (early?.act === "leave") {
      dispatch({ type: "close" });
      return;
    }
    const seen = readWait(node);
    since.current = seen.since;
    let motion = motionChoice();
    // The flat envelope stays unless it was tapped: a scene arriving now would take its place under the finger.
    if (seen.flat && motion === "yes" && !early) motion = "no";
    dispatch({ type: "start", motion, flat: seen.flat });
    if (early) {
      asked.current = early.at;
      focusNext.current = "text";
      dispatch({ type: "open" });
    }
    // once, on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const running = engine !== "off";
  /** The scene is what the guest sees: the loading is gone. */
  const onScreen = useRef(false);
  useEffect(() => {
    if (!running || !host.current) return;
    const mine = createInvitePlayer(host.current, {
      fonts: inviteFonts,
      quality: testHooks ? (window as { r2yInviteQuality?: QualityStep }).r2yInviteQuality : undefined,
      onReady: () => {
        dispatch({ type: "built" });
        // loaded again while already on screen: nothing to wait for, it comes alive at once
        if (onScreen.current) mine.idle();
      },
      onReadable: () => dispatch({ type: "readable" }),
      onFail: () => dispatch({ type: "failed" }),
    });
    player.current = mine;
    if (testHooks) {
      const hooks: InviteTestHooks = { freeze: mine.freeze, stats: mine.stats };
      (window as { r2yInvite?: InviteTestHooks }).r2yInvite = hooks;
    }
    return () => {
      mine.dispose();
      player.current = null;
    };
  }, [running, testHooks, dispatch]);

  useEffect(() => {
    if (running) player.current?.show(content);
  }, [running, content]);

  // Only now does the closed scene move: before, its frames would hold back the timers of the loading.
  useEffect(() => {
    onScreen.current = engine === "ready";
    if (onScreen.current) player.current?.idle();
  }, [engine]);

  // The music of the opening: only with the animation, and only after a tap ("Apri", "Rivedi", the other invitation).
  const hasMusic = invitations.some((invitation) => invitation.music);
  useEffect(() => {
    if (!running || !hasMusic) return;
    const mine = createSound((next) => {
      setHeard(next);
      // tapped before the page was ready, on a phone that asks for a tap again: the button says it is off
      if (next === "blocked") setQuiet(true);
    });
    sound.current = mine;
    return () => {
      mine.dispose();
      sound.current = null;
      setHeard("silent");
    };
  }, [running, hasMusic]);
  // what the button says is what is heard: after "blocked", and for the new element when the animation starts again
  useEffect(() => sound.current?.mute(quiet), [running, hasMusic, quiet]);
  useEffect(() => {
    sound.current?.load(content.music ?? null);
    // "Rivedi l'invito" was the tap, and this still belongs to it
    if (state.auto) sound.current?.arm();
  }, [running, content.music, state.auto]);
  const toggleMusic = () => {
    const next = !quiet;
    setQuiet(next);
    sound.current?.mute(next);
    if (!next) sound.current?.resume();
  };
  /** Once the invitation can be read, only as long as there is something to turn off. */
  const musicButton =
    running && Boolean(content.music) && (phase !== "open" || heard === "playing");
  useEffect(() => {
    if (!musicButton && document.activeElement === document.body)
      layer.current?.focus({ preventScroll: true });
  }, [musicButton]);

  useEffect(() => {
    if (phase === "opening") {
      player.current?.play();
      sound.current?.play();
    } else if (phase !== "open") sound.current?.stop();
  }, [phase, current]);

  // Too slow: 5 s from the tap, or on arrival (nothing tapped) from the moment the loading appeared.
  const arriving = phase === "closed" && wait === "loading";
  useEffect(() => {
    if (state.built || (phase !== "waiting" && !arriving)) return;
    const end = phase === "waiting" ? asked.current + START_LIMIT_MS : since.current + LOAD_LIMIT_MS;
    const timer = setTimeout(() => dispatch({ type: "failed" }), Math.max(0, end - performance.now()));
    return () => clearTimeout(timer);
  }, [phase, current, arriving, state.built, dispatch]);

  // The scene is drawn: the loading stays its minimum time, fades, and only then the scene shows.
  useEffect(() => {
    if (!state.built) return;
    if (!wait) {
      dispatch({ type: "ready" });
      return;
    }
    const left = state.leaving ? LOADING_FADE_MS : since.current + MIN_LOADING_MS - performance.now();
    const timer = setTimeout(() => dispatch({ type: state.leaving ? "ready" : "leaving" }), Math.max(0, left));
    return () => clearTimeout(timer);
  }, [state.built, state.leaving, wait, dispatch]);

  // Said once, politely: the region is there empty first, so the words are news.
  const line = wait ? loadingLine(content) : "";
  useEffect(() => {
    if (announcer.current) announcer.current.textContent = line;
  }, [line]);

  // "Apri" has just come: the focus that waited on the dialog goes to it (no ring until a key is used).
  useEffect(() => {
    if (wait) {
      waited.current = true;
      return;
    }
    if (!waited.current) return;
    waited.current = false;
    const button = openButton.current;
    if (phase !== "closed" || !button || document.activeElement !== layer.current) return;
    button.dataset["quiet"] = "";
    button.focus({ preventScroll: true });
  }, [wait, phase]);

  useEffect(() => {
    if (layer.current) layer.current.scrollTop = 0;
    // Until it can be read the focus waits on the dialog: "Apri" is gone, the text would be read too soon.
    const readable = phase === "open" || phase === "still";
    if (!readable || !focusNext.current) {
      if (!layer.current?.contains(document.activeElement) || (phase !== "closed" && !readable))
        layer.current?.focus({ preventScroll: true });
      return;
    }
    const target = focusNext.current === "text" ? text.current : title.current;
    focusNext.current = null;
    target?.focus({ preventScroll: true });
  }, [phase, current]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      openButton.current?.removeAttribute("data-quiet");
      if (event.key === "Escape") dispatch({ type: "close" });
      if (event.key !== "Tab" || !layer.current) return;
      // The page below is inert; without this the focus would go to the browser's bar.
      const stops = [...layer.current.querySelectorAll<HTMLElement>("a, button")].filter(
        // without the property, "Apri" hidden under the loading (`visibility`) would still count as a stop
        (node) => node.checkVisibility?.({ visibilityProperty: true, checkVisibilityCSS: true }) ?? true,
      );
      const edge = event.shiftKey ? stops[0] : stops.at(-1);
      const next = event.shiftKey ? stops.at(-1) : stops[0];
      // backwards from the dialog itself, where the focus waits, would leave it too
      const fromDialog = event.shiftKey && document.activeElement === layer.current;
      if (document.activeElement !== edge && !fromDialog) return;
      event.preventDefault();
      next?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [dispatch]);

  const leave = (event: MouseEvent) => {
    event.preventDefault();
    dispatch({ type: "close" });
  };
  const open = () => {
    asked.current = performance.now();
    focusNext.current = "text";
    sound.current?.arm();
    dispatch({ type: "open" });
  };
  const seeOther = (event: MouseEvent) => {
    event.preventDefault();
    asked.current = since.current = performance.now();
    focusNext.current = "title";
    // stopped first: also one the phone refused, or this tap would not open the way to the next
    sound.current?.stop();
    sound.current?.load(other?.music ?? null);
    sound.current?.arm();
    // the early script's fallback was for the first invitation: the other one has its loading
    layer.current?.removeAttribute("data-flat");
    dispatch({ type: "switch", to: current === 0 ? 1 : 0 });
  };

  return (
    <>
      <div
        ref={layer}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={styles.layer}
        style={toneCssVariables(content.style, content.colors)}
        data-invite-layer=""
        data-style={content.style}
        data-phase={phase}
        data-invite={engine}
        data-wait={wait ?? undefined}
        data-extras={deadlineLine || other ? "" : undefined}
        data-hydrated={hydrated ? "true" : undefined}
        // `data-phase` and `style` may have been changed by the early script
        suppressHydrationWarning
      >
        <div className={styles.topBar} data-part="skip">
          <a href="#contenuto" data-act="leave" onClick={leave} className={styles.skip}>
            Salta
          </a>
        </div>
        {musicButton ? (
          <button
            type="button"
            onClick={toggleMusic}
            className={styles.music}
            aria-label={quiet ? "Accendi la musica" : "Spegni la musica"}
            data-part="music"
          >
            {quiet ? <VolumeX aria-hidden size={22} /> : <Volume2 aria-hidden size={22} />}
          </button>
        ) : null}
        {wait ? loadings[current] : null}
        <p ref={announcer} role="status" className="sr-only" />
        <div className={styles.closedView} data-part="closed">
          <InviteClosed content={content} silent={!closed} />
        </div>
        <div className={styles.cardView} data-part="card">
          <InviteCard content={content} titleId={titleId} titleRef={title} textRef={text} />
        </div>
        <div ref={host} className={styles.canvas} aria-hidden="true" data-part="canvas" />
        {closed || (phase === "waiting" && !state.auto) ? (
          <div className={`${styles.foot} ${styles.openFoot}`} data-part="closed">
            <button
              ref={openButton}
              onBlur={(event) => event.currentTarget.removeAttribute("data-quiet")}
              type="button"
              data-act="open"
              onClick={open}
              className={styles.primary}
              aria-disabled={phase === "waiting" || undefined}
            >
              Apri
            </button>
          </div>
        ) : null}
        {/* always there, shown by the CSS: also without JavaScript and before hydration */}
        <div className={styles.foot} data-part="foot">
          <div className={styles.panel}>
            {deadlineLine ? <p>{deadlineLine}</p> : null}
            <button type="button" data-act="leave" onClick={leave} className={styles.primary}>
              {answered ? "Torna alla pagina" : "Rispondi"}
            </button>
            {other ? (
              <a href={SEE_ALSO[other.event].href} onClick={seeOther} className={styles.also}>
                {SEE_ALSO[other.event].label}
              </a>
            ) : null}
          </div>
        </div>
      </div>
      <EarlyScript />
    </>
  );
}

/** Runs while the browser reads the page; React never runs it again (plain text in the browser). */
function EarlyScript() {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: EARLY_SCRIPT }}
    />
  );
}
