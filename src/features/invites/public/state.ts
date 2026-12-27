/**
 * What the guest is looking at, as a pure state machine (design 2.6).
 *
 * closed  -> a themed loading while the engine comes, then the envelope with the names and "Apri"
 * waiting -> asked to play, the engine is not ready yet: loading (or the flat envelope), 5 s at most
 * opening -> the animation runs
 * open    -> every line can be read: the buttons are there, the animation goes on to its end behind them
 * still   -> the card in HTML and CSS
 *
 * The flat envelope is only a fallback: data saving, no engine, too slow, the page's scripts not arriving.
 */
export type Phase = "closed" | "waiting" | "opening" | "open" | "still";

export type LayerState = Readonly<{
  /** False = the answers page, as today. */
  shown: boolean;
  /** Opened with "Rivedi l'invito": closing gives the focus back to that button. */
  review: boolean;
  /** Which of the invitations behind the link. */
  current: number;
  phase: Phase;
  /** It plays by itself once ready ("Rivedi", the other invitation): no "Apri" to show while waiting. */
  auto: boolean;
  /** Animation engine: `off` = never asked for, or given up. */
  engine: "off" | "loading" | "ready";
  /** Nothing decided yet: the HTML of the server, with the loading. */
  pending: boolean;
  /** The guest has seen the flat envelope: no loading takes its place any more. */
  flat: boolean;
  /** The scene is drawn; the loading stays its minimum time and fades before the scene shows. */
  built: boolean;
  leaving: boolean;
}>;

export type LayerEvent =
  /** After hydration: `motion` = the animation may be downloaded; `flat` = the flat envelope is already on screen. */
  | { type: "start"; motion: "yes" | "no" | "reduced"; flat?: boolean }
  | { type: "open" }
  | { type: "built" }
  | { type: "leaving" }
  | { type: "ready" }
  | { type: "readable" }
  | { type: "failed" }
  | { type: "switch"; to: number }
  | { type: "close" }
  | { type: "review"; motion: "yes" | "no" | "reduced" };

/** From the tap to the still card when the animation has not started (AC7). */
export const START_LIMIT_MS = 5000;
/** On arrival, with nothing tapped: from the first picture to the flat envelope when the animation does not come. */
export const LOAD_LIMIT_MS = 10000;
/** A loading seen for less than this would only flicker. */
export const MIN_LOADING_MS = 700;
/** The loading is gone before the scene fades in: never two pictures at once. Same as the CSS transition. */
export const LOADING_FADE_MS = 300;

const clean = { built: false, leaving: false } as const;

export function initialState(arrival: "invite" | "page"): LayerState {
  return {
    shown: arrival === "invite",
    review: false,
    current: 0,
    phase: "closed",
    auto: false,
    engine: "off",
    pending: true,
    flat: false,
    ...clean,
  };
}

/** The loading over the invitation: there, fading out, or none. */
export function waitOf(state: LayerState): "loading" | "leaving" | null {
  if (!state.shown || state.flat || state.phase === "still") return null;
  if (state.pending) return "loading";
  if (state.engine !== "loading") return null;
  return state.leaving ? "leaving" : "loading";
}

export function layerReducer(state: LayerState, event: LayerEvent): LayerState {
  if (event.type === "review") {
    const plays = event.motion === "yes";
    return {
      shown: true,
      review: true,
      current: 0,
      phase: plays ? "waiting" : "still",
      auto: true,
      engine: plays ? "loading" : "off",
      pending: false,
      flat: false,
      ...clean,
    };
  }
  if (!state.shown) return state;
  switch (event.type) {
    case "start": {
      const started = { ...state, pending: false, flat: event.flat === true || event.motion === "no" };
      if (event.motion === "reduced") return { ...started, phase: "still", engine: "off" };
      return event.motion === "yes" && state.phase === "closed" ? { ...started, engine: "loading" } : started;
    }
    case "open":
      if (state.phase !== "closed") return state;
      return { ...state, phase: state.engine === "off" ? "still" : state.engine === "ready" ? "opening" : "waiting" };
    case "built":
      return state.engine === "loading" ? { ...state, built: true } : state;
    case "leaving":
      return state.built ? { ...state, leaving: true } : state;
    case "ready":
      if (state.engine !== "loading") return state;
      return { ...state, ...clean, engine: "ready", phase: state.phase === "waiting" ? "opening" : state.phase };
    case "readable":
      return state.phase === "opening" ? { ...state, phase: "open" } : state;
    case "failed":
      // still closed: the flat envelope, and "Apri" will show the card
      return { ...state, ...clean, pending: false, engine: "off", phase: state.phase === "closed" ? "closed" : "still" };
    case "switch":
      if (event.to === state.current) return state;
      return state.engine === "off"
        ? { ...state, ...clean, current: event.to, phase: "still" }
        : { ...state, ...clean, current: event.to, phase: "waiting", auto: true, engine: "loading", flat: false };
    case "close":
      return { ...state, ...clean, shown: false, engine: "off" };
  }
}
