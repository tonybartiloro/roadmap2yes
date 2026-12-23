/**
 * What the guest is looking at, as a pure state machine (design 2.6).
 *
 * closed  -> the envelope with the names, "Apri"
 * waiting -> tapped, the engine is not ready yet: the envelope stays, 5 s at most
 * opening -> the animation runs
 * open    -> every line can be read: the buttons are there, the animation goes on to its end behind them
 * still   -> the card in HTML and CSS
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
}>;

export type LayerEvent =
  /** After hydration: `motion` = the animation may be downloaded. */
  | { type: "start"; motion: "yes" | "no" | "reduced" }
  | { type: "open" }
  | { type: "ready" }
  | { type: "readable" }
  | { type: "failed" }
  | { type: "switch"; to: number }
  | { type: "close" }
  | { type: "review"; motion: "yes" | "no" | "reduced" };

/** From the tap to the still card when the animation has not started (AC7). */
export const START_LIMIT_MS = 5000;

export function initialState(arrival: "invite" | "page"): LayerState {
  return { shown: arrival === "invite", review: false, current: 0, phase: "closed", auto: false, engine: "off" };
}

export function layerReducer(state: LayerState, event: LayerEvent): LayerState {
  if (event.type === "review") {
    const plays = event.motion === "yes";
    return { shown: true, review: true, current: 0, phase: plays ? "waiting" : "still", auto: true, engine: plays ? "loading" : "off" };
  }
  if (!state.shown) return state;
  switch (event.type) {
    case "start":
      if (event.motion === "reduced") return { ...state, phase: "still", engine: "off" };
      return event.motion === "yes" && state.phase === "closed" ? { ...state, engine: "loading" } : state;
    case "open":
      if (state.phase !== "closed") return state;
      return { ...state, phase: state.engine === "off" ? "still" : state.engine === "ready" ? "opening" : "waiting" };
    case "ready":
      if (state.engine !== "loading") return state;
      return { ...state, engine: "ready", phase: state.phase === "waiting" ? "opening" : state.phase };
    case "readable":
      return state.phase === "opening" ? { ...state, phase: "open" } : state;
    case "failed":
      // still closed: nothing changes for the guest, "Apri" will show the card
      return { ...state, engine: "off", phase: state.phase === "closed" ? "closed" : "still" };
    case "switch":
      if (event.to === state.current) return state;
      return state.engine === "off"
        ? { ...state, current: event.to, phase: "still" }
        : { ...state, current: event.to, phase: "waiting", auto: true, engine: "loading" };
    case "close":
      return { ...state, shown: false, engine: "off" };
  }
}
