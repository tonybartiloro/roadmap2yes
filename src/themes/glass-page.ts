/**
 * The glass look for the two pages written by hand, without the shell of the app: unsubscribe (`email/disattiva`) and
 * "Troppi tentativi" (answered by the proxy, so nothing heavy is imported here). Values of Giardino, checked in
 * `glass-page.test.ts`. The text column and the logo share the same left edge.
 */
export const GLASS_PAGE_LIGHT = "--g1:#c7e0cc;--g2:#f6d5cc;--g3:#f4e2b9;--glass:rgba(255,255,255,.58);--rim:rgba(255,255,255,.9)";
export const GLASS_PAGE_DARK = "--g1:#1d4231;--g2:#45242c;--g3:#3a3019;--glass:rgba(27,36,30,.62);--rim:rgba(255,255,255,.16)";

export const GLASS_PAGE_CSS = `
body{min-height:100vh;background-image:radial-gradient(60% 420px at 0 60px,var(--g1),transparent),radial-gradient(60% 460px at 100% 320px,var(--g2),transparent),radial-gradient(80% 380px at 40% 100%,var(--g3),transparent)}
header,main{width:calc(100% - 28px);max-width:36rem;margin:0 auto}
header{padding:28px 25px 18px}
main{padding:28px 24px 14px;background:var(--glass);border:1px solid var(--rim);border-radius:28px;box-shadow:0 18px 48px -18px rgba(0,0,0,.3)}
@media(prefers-reduced-transparency:reduce),(prefers-contrast:more),(forced-colors:active){body{background-image:none}main{background:var(--bg);border-color:currentColor}}
`;
