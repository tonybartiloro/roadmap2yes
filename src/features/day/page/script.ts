import { MODE_STORAGE_KEY } from "@/themes/approved";

/**
 * The two scripts of the page of the wedding day. Both are constants: no data of the couple is ever written into
 * them, and they only read what is already in the document. Without them the page still says everything.
 */

export const DAY_MODE_KEY = "r2y-giorno-mode";

/** Before the first paint: light or dark as in the app, unless changed on this page. */
export const HEAD_SCRIPT = `(function(){var d=document.documentElement,m=null;try{m=localStorage.getItem("${DAY_MODE_KEY}")||localStorage.getItem("${MODE_STORAGE_KEY}")}catch(e){}if(m!=="light"&&m!=="dark"){m=window.matchMedia&&matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}d.setAttribute("data-mode",m);var t=document.querySelector('meta[name="theme-color"]');if(t){t.setAttribute("content",t.getAttribute("data-"+m))}})();`;

/** Data older than this is read again when the person comes back to the page. */
export const RELOAD_AFTER_MS = 10 * 60 * 1000;

export const DAY_SCRIPT = `(function(){
var doc=document,root=doc.documentElement,view=window;
function all(s){return Array.prototype.slice.call(doc.querySelectorAll(s))}
function one(s){return doc.querySelector(s)}
function num(el,name){return Number(el.getAttribute(name))}
function words(ms){var m=Math.ceil(ms/60000),h=Math.floor(m/60),r=m%60;
var a=h?(h===1?"1 ora":h+" ore"):"",b=r?(r===1?"1 minuto":r+" minuti"):"";
return "Fra "+(a&&b?a+" e "+b:a||b)}
var frames=all("[data-from]"),age=one("#eta"),net=one("#rete"),search=one("#cerca");
var said=null,told=one("#detto");
function put(el,text){if(el.textContent!==text)el.textContent=text}
function tick(){
var now=Date.now(),shown=0;
frames.forEach(function(f,i){if(num(f,"data-from")<=now)shown=i});
frames.forEach(function(f,i){f.hidden=i!==shown});
var title=frames[shown]&&frames[shown].querySelector(".big");
if(title){if(said!==null&&said!==title.textContent&&told)told.textContent=title.textContent;said=title.textContent}
all("[data-at]").forEach(function(el){var left=num(el,"data-at")-now;
put(el,left>0?words(left):"Ora")});
all("[data-past-from]").forEach(function(el){var from=num(el,"data-past-from");
var start=num(el,"data-start"),past=from<=now;
var on=!past&&start<=now;
el.classList.toggle("past",past);el.classList.toggle("now-on",on);
if(on)el.setAttribute("aria-current","step");else el.removeAttribute("aria-current")});
if(age){var at=num(age,"data-made"),min=Math.floor((now-at)/60000),h=Math.floor(min/60),d=Math.floor(h/24);
var ago=min<1?"adesso":min<60?(min===1?"1 minuto fa":min+" minuti fa"):h<24?(h===1?"1 ora fa":h+" ore fa"):(d===1?"1 giorno fa":d+" giorni fa");
var stale=h>=24;
age.classList.toggle("stale",stale);
put(age,(stale?"Dati del "+age.getAttribute("data-day")+" alle ":"Dati delle ")+age.getAttribute("data-time")+", "+ago)}
}
function online(){var off=view.navigator.onLine===false;root.classList.toggle("offline",off);if(!off&&net)net.hidden=true}
function again(){
if(view.navigator.onLine===false){if(net)net.hidden=false;return}
view.location.reload()}
var reload=one("#aggiorna");
if(reload){reload.hidden=false;reload.addEventListener("click",again)}
var mode=one("#modo");
function label(){mode.textContent=root.getAttribute("data-mode")==="dark"?"Chiaro":"Scuro"}
if(mode){mode.hidden=false;label();mode.addEventListener("click",function(){
var next=root.getAttribute("data-mode")==="dark"?"light":"dark";
root.setAttribute("data-mode",next);label();
var t=one('meta[name="theme-color"]');if(t)t.setAttribute("content",t.getAttribute("data-"+next));
try{view.localStorage.setItem("${DAY_MODE_KEY}",next)}catch(e){}})}
var awake=one("#sveglia"),lock=null,wanted=false;
function hold(){
if(!wanted||lock)return;
view.navigator.wakeLock.request("screen").then(function(l){lock=l;
awake.setAttribute("aria-pressed","true");
l.addEventListener("release",function(){lock=null;awake.setAttribute("aria-pressed","false")})
}).catch(function(){awake.setAttribute("aria-pressed","false")})}
if(awake&&view.navigator.wakeLock){awake.hidden=false;awake.addEventListener("click",function(){
wanted=!lock;if(lock){lock.release()}else{hold()}})}
function plain(t){return t.normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase()}
if(search){
var people=all("[data-who]"),found=one("#trovati"),lists=one("#elenco"),count=one("#quanti");
one("#ricerca").hidden=false;
search.addEventListener("input",function(){
var words_=plain(search.value).split(/\\s+/).filter(Boolean);
found.textContent="";
lists.hidden=words_.length>0;
if(!words_.length){count.textContent="";return}
var hits=people.filter(function(p){var n=plain(p.getAttribute("data-who"));
return words_.every(function(w){return n.indexOf(w)>=0})});
hits.slice(0,30).forEach(function(p){
var li=doc.createElement("li"),who=doc.createElement("span"),where=doc.createElement("span");
who.textContent=p.getAttribute("data-who");
where.className="where";where.textContent=p.getAttribute("data-where");
li.appendChild(who);li.appendChild(where);found.appendChild(li)});
count.textContent=hits.length?(hits.length===1?"1 persona":hits.length+" persone"):"Nessuno con questo nome";
})}
all(".dock a").forEach(function(a){a.addEventListener("click",function(e){
var to=doc.getElementById(a.getAttribute("href").slice(1));
if(!to||!to.scrollIntoView)return;e.preventDefault();to.scrollIntoView({block:"start"});
to.focus({preventScroll:true})})});
/* a reload nobody asked for must not end on an error page: first see that the page really answers
   (the page, a refusal or the sign in; not an error nor the pause page) */
var checking=false;
function fresh(){
if(checking||!view.fetch)return;checking=true;
var stop=new view.AbortController(),timer=view.setTimeout(function(){stop.abort()},5000);
view.fetch("/giorno",{method:"HEAD",cache:"no-store",signal:stop.signal}).then(function(r){
if(r.status<500&&(r.redirected||r.headers.get("X-R2Y-Giorno"))&&doc.visibilityState==="visible"&&!(search&&search.value))view.location.reload()
}).catch(function(){}).then(function(){checking=false;view.clearTimeout(timer)})}
function back(){
if(doc.visibilityState!=="visible")return;
tick();online();hold();
if(age&&Date.now()-num(age,"data-made")>${RELOAD_AFTER_MS}&&view.navigator.onLine!==false&&!(search&&search.value))fresh()}
doc.addEventListener("visibilitychange",back);
view.addEventListener("online",online);
view.addEventListener("offline",online);
tick();online();
view.setInterval(tick,15000);
})();`;
