/**
 * Style of the page of the wedding day. It travels inside the document (no file of the app is asked for), so it
 * repeats the glass of `globals.css` on the colours of the theme. Text sits on the denser glass: it is read in
 * the sun and in a dark room.
 */

/** Soft lights of the theme behind the glass, as in the app. */
const GLOW = (variable: string, at: string, size: string) =>
  `radial-gradient(${size} at ${at},var(${variable}),color-mix(in srgb,var(${variable}) 72%,transparent) 25%,color-mix(in srgb,var(${variable}) 34%,transparent) 50%,color-mix(in srgb,var(${variable}) 8%,transparent) 78%,transparent)`;

/** The cross that empties the search, drawn so it takes the colour of the theme. */
const CROSS = `url('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M5 5l10 10M15 5L5 15" stroke="black" stroke-width="2.4" stroke-linecap="round"/></svg>')`;

export const DAY_STYLE = `
html[data-theme]{--font-heading:"R2Y Heading",Georgia,serif;--font-body:"R2Y Body",ui-sans-serif,system-ui,sans-serif;--pad:16px;--dock:80px;
--rim:rgb(255 255 255/.9);--shade:0 14px 34px -14px color-mix(in srgb,var(--primary) 34%,transparent)}
html[data-mode="dark"]{--rim:rgb(255 255 255/.16);--shade:0 18px 40px -18px rgb(0 0 0/.6)}
*{box-sizing:border-box}
html{background:var(--background);-webkit-text-size-adjust:100%;scroll-padding-top:12px;scroll-padding-bottom:calc(var(--dock) + env(safe-area-inset-bottom,0px))}
body{margin:0;color:var(--foreground);font:17px/1.45 var(--font-body);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
body::before{content:"";position:fixed;z-index:-1;inset:0;height:100lvh;pointer-events:none;background:${GLOW("--glow-a", "10% 10%", "62% 50%")},${GLOW("--glow-b", "94% 22%", "58% 48%")},${GLOW("--glow-a", "82% 90%", "64% 50%")},${GLOW("--glow-c", "8% 80%", "60% 46%")}}
h1,h2,h3,p,ol,ul{margin:0;padding:0}
ol,ul{list-style:none}
h1,h2,.big{font-family:var(--font-heading);font-weight:600;font-feature-settings:"lnum" 1}
h1{font-size:2rem;line-height:1.15}
h2{font-size:1.625rem;line-height:1.2}
h3{font-size:1.0625rem}
[hidden]{display:none!important}
html.offline .net-only{display:none!important}
a{color:var(--primary);text-underline-offset:3px}
:focus-visible{outline:3px solid var(--ring);outline-offset:2px}
.num{font-variant-numeric:tabular-nums}
.muted{color:var(--muted-foreground)}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.wrap{max-width:1180px;margin:0 auto;padding:max(var(--pad),env(safe-area-inset-top,0px)) max(var(--pad),env(safe-area-inset-right,0px)) calc(var(--dock) + var(--pad) + env(safe-area-inset-bottom,0px)) max(var(--pad),env(safe-area-inset-left,0px));display:flex;flex-direction:column;gap:14px}
header{display:flex;flex-direction:column;gap:2px;min-width:0}
.brand{display:flex;align-self:flex-start;align-items:center;min-height:44px;margin-bottom:-8px;color:var(--primary);border-radius:8px}
.brand svg{height:22px;width:auto}
.kicker{font-size:.8125rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted-foreground)}
.date{font-weight:600}
.tag{align-self:flex-start;margin-top:6px;padding:2px 10px;border-radius:999px;background:var(--gold-soft);color:var(--gold-text);font-size:.875rem;font-weight:700}
.card{background:var(--glass-float);border-radius:20px;padding:var(--pad);box-shadow:inset 0 1px 0 var(--rim),inset 0 0 0 1px color-mix(in srgb,var(--rim) 55%,transparent),var(--shade)}
.age{font-size:.9375rem;color:var(--muted-foreground)}
.age.stale{align-self:flex-start;padding:6px 12px;border-radius:12px;background:var(--gold-soft);color:var(--gold-text);font-weight:700}
/* the four tools: a quieter row under what matters now */
.buttons{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.btn{display:flex;align-items:center;justify-content:center;min-height:44px;padding:4px 10px;border:1px solid var(--border);border-radius:999px;background:var(--glass-float);color:var(--foreground);font:inherit;font-size:.9375rem;font-weight:600;line-height:1.2;text-align:center;text-decoration:none;cursor:pointer}
.btn[aria-pressed="true"]{background:var(--primary);border-color:var(--primary);color:var(--primary-foreground)}
.now{text-align:left}
.now .kicker{color:var(--primary)}
.big{font-size:2.5rem;line-height:1.1;margin-top:2px}
.now .detail{font-size:1.25rem;font-weight:600;margin-top:4px}
.then{margin-top:12px;padding-top:12px;border-top:1px solid var(--border);font-size:1.125rem}
.then b{display:block}
.now>p+p{margin-top:8px}
.cols{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}
.cols>section{display:flex;flex-direction:column;gap:12px}
.moment{display:grid;grid-template-columns:3.5rem minmax(0,1fr);gap:12px;padding:10px 0;border-top:1px solid var(--border)}
.moment:first-child{border-top:0;padding-top:0}
.moment time{font-weight:700;font-size:1.125rem;font-variant-numeric:tabular-nums}
.moment h3{font-size:1.125rem;line-height:1.45}
.moment p{font-size:1rem;color:var(--muted-foreground)}
.moment .note{color:var(--foreground);white-space:pre-line}
.moment.past,.moment.past .note{color:var(--muted-foreground)}
.moment.past h3,.moment.past time{font-weight:400}
.moment.now-on time,.moment.now-on h3{color:var(--primary)}
/* the running moment is told by a bar too, not by colour alone */
.moment.now-on{position:relative}
.moment.now-on::before{content:"";position:absolute;left:-10px;top:10px;bottom:10px;width:4px;border-radius:4px;background:var(--primary)}
.moment.now-on:first-child::before{top:0}
.chip{display:inline-block;margin-left:8px;padding:0 8px;border-radius:999px;background:var(--soft);color:var(--foreground);font-size:.8125rem;font-weight:700;vertical-align:2px;white-space:nowrap}
.sub{font-size:.8125rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted-foreground);padding-top:8px;border-top:1px solid var(--border)}
.contact{display:flex;flex-direction:column;gap:8px;padding-top:12px;border-top:1px solid var(--border)}
.contact:first-child{border-top:0;padding-top:0}
.contact+.contact{margin-top:12px}
.contact h3{font-size:1.125rem}
.call{display:flex;gap:8px}
.call a{display:flex;align-items:center;justify-content:center;min-height:56px;padding:6px 12px;border-radius:999px;font-weight:700;font-size:1.0625rem;text-decoration:none}
.tel{flex:2 1 0;background:var(--primary);color:var(--primary-foreground)}
.wa{flex:1 1 0;border:1px solid var(--input);color:var(--foreground)}
label{display:block;font-weight:700;margin-bottom:6px}
input{width:100%;min-height:52px;padding:8px 16px;border:1px solid var(--input);border-radius:14px;background:var(--card);color:var(--foreground);font:inherit;font-size:1.125rem}
input[type="search"]::-webkit-search-cancel-button{-webkit-appearance:none;width:20px;height:20px;margin-left:8px;cursor:pointer;background:var(--primary);-webkit-mask:${CROSS} center/contain no-repeat;mask:${CROSS} center/contain no-repeat}
.found li{padding:10px 0;border-bottom:1px solid var(--border);font-size:1.125rem}
.found li span{display:block}
.found .where{font-weight:700;color:var(--primary)}
details{border-top:1px solid var(--border)}
details:first-of-type{border-top:0}
summary{display:flex;align-items:center;gap:12px;min-height:52px;cursor:pointer;list-style:none}
summary::-webkit-details-marker{display:none}
summary b{flex:1 1 auto;min-width:0}
summary span{white-space:nowrap;color:var(--muted-foreground)}
summary::after{content:"";flex:none;width:9px;height:9px;margin-right:4px;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(45deg) translate(-2px,-2px)}
details[open]>summary::after{transform:rotate(225deg) translate(-2px,-2px)}
.seats{padding-bottom:12px}
.seats li{display:grid;grid-template-columns:2rem minmax(0,1fr) auto;gap:8px;padding:5px 0}
.seats .seat{text-align:right;color:var(--muted-foreground);font-variant-numeric:tabular-nums}
.wait{font-size:.875rem;color:var(--gold-text);font-weight:700;white-space:nowrap}
.dock{position:fixed;left:12px;right:12px;bottom:calc(10px + env(safe-area-inset-bottom,0px));display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);max-width:520px;margin:0 auto;padding:6px 18px;border-radius:999px;background:var(--card);box-shadow:inset 0 1px 0 var(--rim),0 2px 6px rgb(0 0 0/.08),0 16px 40px -10px rgb(0 0 0/.3)}
.dock a{display:flex;align-items:center;justify-content:center;min-height:52px;border-radius:999px;color:var(--foreground);font-weight:700;text-decoration:none}
.dock a:active{background:var(--muted)}
@media(max-width:360px){html[data-theme]{--pad:12px}.btn{padding:4px 6px}.big{font-size:2.125rem}.dock{left:8px;right:8px;padding:6px 12px}.dock a{font-size:.9375rem}}
@media(min-width:900px){
html[data-theme]{--pad:24px;--dock:0px}
.dock{display:none}
header h1{font-size:2.75rem}
/* two columns for one row only: the tools at the top right, level with the title */
.wrap{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:24px}
.wrap>*{grid-column:1/-1}
.brand{grid-row:1;justify-self:start}
.brand svg{height:28px}
.wrap>header{grid-column:1;grid-row:2}
.buttons{grid-column:2;grid-row:2;align-self:start;display:flex;margin-top:22px}
.btn{min-height:48px;min-width:8.5rem}
.big{font-size:3.25rem}
.now>div:not([hidden]):has(.then){display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:var(--pad)}
.now>div>:not(.then){grid-column:1}
.now>div>.then{grid-column:2;grid-row:1/span 3;align-self:stretch;display:flex;flex-direction:column;justify-content:center;margin:0;padding:0 0 0 var(--pad);border-top:0;border-left:1px solid var(--border);font-size:1.25rem}
.cols{grid-template-columns:repeat(3,minmax(0,1fr))}
}
@media(prefers-reduced-transparency:reduce),(prefers-contrast:more),(forced-colors:active){
html[data-theme][data-theme]{--glass-float:var(--card)}
body::before{display:none}
}
`;
