import { LOAD_LIMIT_MS, START_LIMIT_MS } from "./state";

/**
 * "Salta" and "Apri" before React is there (plan section 2). This small script runs right after the layer's HTML,
 * that shows a loading: it hides the layer or remembers the tap. With data saving, or if React has not come in
 * time, it puts the flat envelope (`data-flat`) with a working "Apri" in place of the loading, and shows the still
 * card by itself after the tap. React takes over when the layer has `data-hydrated` and reads what happened.
 */
export const EARLY_SCRIPT = `(function(s){
var l=s&&s.previousElementSibling;if(!l)return;
function live(){return !l.hasAttribute("data-hydrated")&&l.isConnected}
function flat(){if(live())l.setAttribute("data-flat","")}
l.setAttribute("data-wait-at",String(performance.now()));
if(navigator.connection&&navigator.connection.saveData)flat();else setTimeout(flat,${LOAD_LIMIT_MS});
function leave(){l.setAttribute("data-early","leave");l.style.display="none";
var h=document.querySelector("h1");if(h){h.setAttribute("tabindex","-1");h.focus()}}
l.addEventListener("click",function(e){if(!live())return;
var a=e.target.closest&&e.target.closest("[data-act]");if(!a)return;
var act=a.getAttribute("data-act");
if(act==="leave"){e.preventDefault();leave()}
if(act==="open"&&!l.hasAttribute("data-early")){
l.setAttribute("data-early","open");l.setAttribute("data-early-at",String(performance.now()));
setTimeout(function(){if(live()&&l.getAttribute("data-early")==="open")l.setAttribute("data-phase","still")},${START_LIMIT_MS})}});
document.addEventListener("keydown",function(e){if(e.key==="Escape"&&live()&&l.getAttribute("data-early")!=="leave")leave()});
})(document.currentScript)`;

export type Early = { act: "leave" } | { act: "open"; at: number } | null;

export function readEarly(layer: HTMLElement): Early {
  const act = layer.getAttribute("data-early");
  if (act === "leave") return { act };
  const at = Number(layer.getAttribute("data-early-at"));
  return act === "open" ? { act, at: Number.isFinite(at) ? at : performance.now() } : null;
}

/** When the loading appeared (on the clock of `performance.now()`), and whether the flat envelope replaced it. */
export function readWait(layer: HTMLElement): { since: number; flat: boolean } {
  const at = Number(layer.getAttribute("data-wait-at") ?? Number.NaN);
  return { since: Number.isFinite(at) ? at : performance.now(), flat: layer.hasAttribute("data-flat") };
}

/**
 * Without JavaScript: no layer, the open card above the answers (AC7). `container-type`: with the size containment of
 * the wide layout an automatic height is 0, and the card would be painted over the answers.
 */
export const NO_SCRIPT_CSS = `[data-invite-layer]{position:static!important;height:auto!important;overflow:visible!important;container-type:normal!important}
[data-invite-layer] [data-part="loading"],[data-invite-layer] [data-part="closed"],[data-invite-layer] [data-part="skip"],[data-invite-layer] [data-act],[data-invite-review]{display:none!important}
[data-invite-layer] [data-part="card"]{display:block!important}
[data-invite-layer] [data-part="foot"]{display:flex!important}`;
