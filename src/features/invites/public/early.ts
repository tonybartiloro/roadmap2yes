import { START_LIMIT_MS } from "./state";

/**
 * "Apri" and "Salta" before React is there (plan section 2). This small script runs right after the layer's HTML:
 * it hides the layer or remembers the tap, and shows the still card by itself if React never comes. React takes
 * over when the layer has `data-hydrated` and reads what happened from `data-early`.
 */
export const EARLY_SCRIPT = `(function(s){
var l=s&&s.previousElementSibling;if(!l)return;
function live(){return !l.hasAttribute("data-hydrated")&&l.isConnected}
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

/**
 * Without JavaScript: no layer, the open card above the answers (AC7). `container-type`: with the size containment of
 * the wide layout an automatic height is 0, and the card would be painted over the answers.
 */
export const NO_SCRIPT_CSS = `[data-invite-layer]{position:static!important;height:auto!important;overflow:visible!important;container-type:normal!important}
[data-invite-layer] [data-part="closed"],[data-invite-layer] [data-part="skip"],[data-invite-layer] [data-act],[data-invite-review]{display:none!important}
[data-invite-layer] [data-part="card"]{display:block!important}
[data-invite-layer] [data-part="foot"]{display:flex!important}`;
