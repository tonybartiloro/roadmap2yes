# FEAT-2026-014 — Logo e favicon (R-12): piano di implementazione

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (8 AC; D7, D8 confermate; D9 cambiata: logo email col tema) | design.md (Proposta 4 "Le fedi") | **M** (era S, vedi Change log) | draft |

## Critical points
| Area | Cosa cambia | Costo / rischio | Reversibile? |
|---|---|---|---|
| Nuovi servizi e infrastruttura | nessuno | — | — |
| Nuove dipendenze | **nessuna.** PNG e ICO li genera una volta uno script con Chromium di Playwright (già devDependency, Apache-2.0); 12 PNG per le email (circa 94 KB) | Chromium serve solo a chi rigenera | sì |
| Modello dati e migrazioni | nessuno | — | — |
| Configurazione | nessuna variabile nuova: l'URL del PNG viene da `readSiteUrl()` (`src/lib/app-config.ts:177-195`), come i link delle email (preview `VERCEL_BRANCH_URL`, locale `localhost:3000`) | in preview e in locale l'immagine può mancare: resta l'`alt` | — |
| Sicurezza e dati personali | nessun dato. Immagine remota nelle email: IP e ora di chi apre finiscono nei log di Vercel, ma l'URL è statico per tema, senza token, e non identifica nessuno. Il proxy non intercetta `.svg/.png/.ico` (`src/proxy.ts:259`); CSP invariata | basso | sì |
| Impatto sul resto del sistema | **intestazione su ogni pagina loggata** (`(app)/layout.tsx`): l'`h1` scende di circa 16 px, nessun titolo in più, un `banner`. Cambiano RSVP, 2 HTML statiche ed email; il job legge in più `weddings.theme_id` (nessuno schema o RLS nuovi). `recovery.html` invariato (R-16). La pagina neutra RSVP resta senza nome. Niente `viewport-fit=cover` (`layout.tsx:19-22`), che attiverebbe tutti gli `env(safe-area-*)` | da aggiornare: `rsvp.public.spec.ts:175-177` e i `not.toContain("<img")` di `templates.test.ts` | sì (revert) |
| Operazioni irreversibili | nessuna; nessun passo manuale | — | — |

## Current state
- Pagine pubbliche: `APP_NAME` (`src/components/app-name.ts:2`) in un `<p>` senza link (`PublicShell.tsx:17-19`), in 7 pagine (anche `error.tsx`, che è client).
- Area loggata: "Vai al contenuto", `AppNav`, `<main … px-4 pt-6 md:px-8>` (`(app)/layout.tsx:28-41`), nessuna intestazione. Con `(app)/loading.tsx` lo streaming lascia una copia nascosta `S:n` del contenuto (`e2e/a11y.spec.ts:295-296`); il layout sta fuori dal confine di Suspense e non viene duplicato.
- Info: `<dd data-testid="info-app-name">` (`altro/info/page.tsx:35`). `/` è la Home (`(app)/page.tsx:9`). RSVP: `<header>` con l'`h1` dei nomi (`RsvpHeader.tsx:21-22`).
- HTML statiche (palette propria, niente React): `<header>${APP_NAME}</header>` in `src/features/rsvp/blocked-html.ts:35` (429, dal proxy) e `src/app/(public)/email/disattiva/html.ts:53`.
- Email: `renderLayout` (`src/lib/email/templates/layout.ts:38-58`, "no images"), usata dai 3 template, ha `palette?` ma nessuno la passa: oggi tutte le email sono Giardino. Chiamanti: `jobs/run-daily-job.ts:209,268`, `invitations/service.ts:169,338`, `auth/actions.ts:306`. Il tema sta in `weddings.theme_id`; `getActiveThemeId()` lo legge per l'utente collegato (`src/themes/server.ts:36-61`).
- Icone: nessuna (`manifest.ts:8-18` senza `icons`). In Next 16 `favicon.ico` non si genera da codice (file in `app/`, con il suo `<link sizes="any">`); `icon.svg` e `apple-icon.png` in `app/` producono da soli i `<link>` (doc `next/dist/docs/…/01-metadata/app-icons.md`).
- Contrasto: `primary` e `mutedForeground` su `background`/`card` ≥ 4.5 in 12 temi × 2 (`src/themes/contrast.ts:40`, `contrast.test.ts:67-78`).

## Solution
**1. Fonte unica del disegno.** `src/components/brand/geometry.ts`: `LOGO` (206×48) e `MARK` (64×64), da `proposte/{logo,mark}-4-finale.svg`, nella forma `{ viewBox, width, height, shapes: Shape[] }` (`path`/`circle`, `currentColor`). Tre rese:
- `Logo`/`Mark` (SVG inline, React): `({ className?, decorative? })`. Con nome: `role="img"` + `aria-label="roadmap2yes"`; con `decorative`: `aria-hidden`. Senza id e senza API server, quindi vanno anche nei componenti client.
- `svgString(art, { label?, color?, style? })` (`brand/svg.ts`) per le HTML statiche e per lo script, senza `react-dom/server` nel proxy.
- PNG e ICO, generati dallo script.

Il colore è sempre `currentColor`: segue il tema (D3) e in alto contrasto diventa `CanvasText`.

**2. Dove va.**
| Posto | Resa | Colore | Nome accessibile |
|---|---|---|---|
| `PublicShell` | `Logo` 28 px al posto del `<p>`, senza link | `text-primary` | "roadmap2yes" (img) |
| Area loggata: nuovo `src/components/AppHeader.tsx` in `(app)/layout.tsx`, sopra `<main>` | `<header>` di 44 px nella colonna di `main` (stessi `md:pl-20 lg:pl-56`, `max-w`, `px`); `Link` a `/` ≥ 44 px con focus del tema; `Logo` 24 px decorativo; non fisso; `pt-[env(safe-area-inset-top)]` (0 senza `cover`); `print:hidden`; `main` da `pt-6` a `pt-3` | `text-primary` | link "roadmap2yes, home" (D7) |
| `RsvpHeader` (vista aperta e chiusa) | `Logo` 24 px sopra l'`h1`, `mb-4`, senza link | `text-muted-foreground` | "roadmap2yes" (img) |
| HTML statiche (D8) | `svgString(LOGO, { label })` alto 28 px nel `<header>` esistente; `--primary` Giardino chiaro e scuro nel loro CSS | Giardino `primary` | "roadmap2yes" |
| Info | `Logo` 32 px decorativo sopra la `dl`; il nome resta nel `dd` | `text-primary` | niente: lo dà il `dd` |
| Email (D9 rivista) | riga in cima alla card: `<img src="{siteUrl}/brand/email/logo-{themeId}.png" width="140" height="33" alt="roadmap2yes" style="…Georgia 700 15px {primary}; display:block">`; il nome in fondo resta. `LayoutInput` acquista `siteUrl?` (default `readSiteUrl()`, come `unsubscribe-token.ts:75`) e `themeId?`, che i 3 template passano come già fanno con `palette`; tema assente o non approvato → `giardino`. La palette delle email resta Giardino | `primary` chiaro del tema del matrimonio | `alt` |

**Da dove arriva il tema (modifica minima).** Job giornaliero: `WeddingJobData.themeId?` letto da `loadWeddingData` con una query in più in parallelo (`weddings.theme_id`, `supabase-job-db.ts:188`). Azioni con utente collegato (invito del partner, codice temporaneo, cambio email): `await getActiveThemeId()`, passato a `invitations/service.ts` tramite `deps.themeId` e direttamente in `auth/actions.ts`.

**3. Icone.** `scripts/gen-icons.ts` (`npm run gen:icons`, sullo schema di `gen:themes`) usa `svgString`, i colori di `getTheme(DEFAULT_THEME_ID)` e Chromium (`setContent` + `screenshot`). Scrive i file statici, che si committano:
- `src/app/icon.svg`: segno trasparente; `primary` chiaro, e scuro con `@media (prefers-color-scheme: dark)`.
- `src/app/favicon.ico`: 16, 32 e 48 px, PNG dentro un ICO. È una piastrella piena: fondo `primary`, segno `primaryForeground`.
- `src/app/apple-icon.png`: 180 px, fondo pieno.
- `public/icons/icon-192.png`, `icon-512.png` e `icon-maskable-512.png`: segno al 60% del lato, dentro il cerchio dell'80%.
- `public/brand/logo.svg`, `mark.svg` (AC1) e `public/brand/email/logo-{themeId}.png`: 12 file 280×66, trasparenti, nel `primary` chiaro di ogni tema approvato. Misurati con Chromium il 2026-12-12: circa 8 KB l'uno, 94 KB in tutto.

Le funzioni pure stanno in `scripts/icons.ts`: `buildIconSvg`, `tileLayout`, `packIco`.

**4. Manifest.** `manifest.ts` acquista `icons`: le 3 voci di `/icons/`, con `purpose` `any` e `maskable`.

## Alternatives considered
| Opzione | Pro | Contro / perché no |
|---|---|---|
| `ImageResponse` | nessun binario nel repo | ICO e PNG delle email richiedono comunque uno script: due meccanismi |
| `sharp`/`resvg` + `png-to-ico` | niente browser | dipendenze nuove; Playwright basta |
| Logo come `<img>` | markup minimo | niente colore del tema, possibile errore di caricamento (D3, BR4) |
| Email con SVG, data URI o CID | nessuna richiesta remota | Gmail e Outlook non li mostrano bene; AC5 chiede un URL assoluto |
| PNG per email generato a richiesta per colore | 1 route, nessun file | una funzione serverless, input nell'URL; 12 file statici costano meno |

## Impacts
Dati, API, permessi: nessuno. Prestazioni: circa 2 KB di SVG inline. Accessibilità: un `banner` e un link in più dopo "Vai al contenuto". Nasce `public/`.

## Risks
| Rischio | Prob. | Impatto | Mitigazione |
|---|---|---|---|
| I test XSS `not.toContain("<img")` perdono significato | alta | basso | helper `onlyLogoImg` più il caso `EVIL` (Test plan) |
| Chrome sceglie l'ICO invece dell'SVG | media | basso | l'ICO è una piastrella leggibile; al limite va in `public/` |
| Email in modalità scura forzata | media | basso | accettato nel design; `alt` stilizzato |

## Steps
| Step | Tasks | Cosa può vedere o controllare lo sviluppatore alla fine |
|---|---|---|
| S1 | T1-T5 | logo su `/accesso`, onboarding e Info; favicon nella scheda; manifest e "Aggiungi a Home" (preview) |
| S2 | T6-T12 | intestazione su ogni pagina loggata (320 px e desktop); logo nella pagina RSVP e nelle due HTML statiche; email in Mailpit con logo e `alt` |

## Tasks
| # | Task | Owner | File (posseduti) | Dipende da | AC |
|---|---|---|---|---|---|
| T1 | Allineare design.md: link "roadmap2yes, home" verso `/` (Home, non Percorso); intestazione 44 px; Info con logo decorativo; sezione sulle HTML statiche | designer | `design.md` | — | AC1, AC3 |
| T2 | `geometry.ts`, `Logo`/`Mark`, `svgString`; unit | developer | `src/components/brand/{geometry.ts,Logo.tsx,svg.ts,brand.test.tsx}` (nuovi) | T1 | AC1, AC6, AC8 |
| T3 | Script delle icone, file generati, `gen:icons`; unit | developer | `scripts/{icons.ts,gen-icons.ts,icons.test.ts}` (nuovi), `package.json`, `src/app/{icon.svg,favicon.ico,apple-icon.png}`, `public/icons/*`, `public/brand/*` | T2 | AC1, AC5, AC7, AC8 |
| T4 | `icons` nel manifest; unit | developer | `src/app/manifest.ts`, `manifest.test.ts` (nuovo) | T3 | AC7 |
| T5 | `PublicShell` e Info; unit | developer | `src/components/PublicShell.tsx`, `PublicShell.test.tsx` (nuovo), `src/app/(app)/altro/info/page.tsx` | T2 | AC2, AC3 |
| T6 | `AppHeader` e layout loggato; unit | developer | `src/components/AppHeader.tsx`, `AppHeader.test.tsx` (nuovi), `src/app/(app)/layout.tsx` | T2 | AC3, AC6 |
| T7 | Logo in `RsvpHeader`; unit | developer | `src/features/rsvp/public/RsvpHeader.tsx`, `RsvpHeader.test.tsx` (nuovo) | T2 | AC4, AC6 |
| T8 | HTML statiche; unit | developer | `src/features/rsvp/blocked-html.ts`, `blocked-html.test.ts` (nuovo), `src/app/(public)/email/disattiva/{html.ts,html.test.ts}` | T2 | AC2, AC8 |
| T9a | Logo nelle email: `layout.ts` (`siteUrl?`, `themeId?`, fallback Giardino), inoltro di `themeId` nei template, asserzioni XSS | developer | `src/lib/email/templates/{layout,invite,reminders,security-notices,templates.test}.ts` | T3 | AC5 |
| T9b | Il tema arriva ai template: job (`themeId` in `WeddingJobData`), azioni con `getActiveThemeId()`; test | developer | `src/features/jobs/{types,supabase-job-db,run-daily-job,run-daily-job.test}.ts`, `src/features/invitations/{actions,service}.ts` e i loro test, `src/features/auth/actions.ts` | T9a | AC5 |
| T10 | e2e e axe (vedi Test plan) | qa-engineer | `e2e/brand.spec.ts` (nuovo), `e2e/{a11y,altro,rsvp.public}.spec.ts` | T4-T9b | AC2-AC8 |
| T11 | Documentazione | technical-writer | vedi Documentation plan | T3, T9b | tutti (testi) |
| T12 | Controllo visivo (checklist F3 di design.md) | designer | `design.md` (spunte) | T5-T9b | AC1, AC6, AC7 |

In parallelo dopo T2: T3, T5, T6, T7 e T8 (file disgiunti); T4 e T9a dopo T3, T9b dopo T9a; T10 ∥ T11.

## Test plan
| Livello | Cosa | Casi (compresi i casi limite) | AC | Owner |
|---|---|---|---|---|
| Unit | brand | `Logo`/`Mark`: nome una volta; `decorative` → `aria-hidden` senza ruolo; solo `currentColor`/`none`, niente `opacity`, `<text>`, `<image>`, `href` o id; tratto della scritta ≥ 2.2 (AC1); JSX (`renderToStaticMarkup`) e `svgString` con le stesse forme | AC1, AC6, AC8 | developer |
| Unit | posizionamenti | `PublicShell`: un img "roadmap2yes", `text-primary`. `AppHeader`: link "roadmap2yes, home" a `/`, nessun heading, `print:hidden`. `RsvpHeader`: img prima dell'`h1`, `h1` invariato, `text-muted-foreground`. HTML statiche: un SVG con `aria-label`, niente risorse esterne, colori fissi (fg, `--primary` su bg, chiaro e scuro) ≥ 4.5 calcolati con `contrast.ts` (QA-4); `neutralHtml` invariata | AC2-AC4, AC6, AC8 | developer |
| Unit | email | helper `onlyLogoImg(html)`: un solo `<img>`, `src` https = `{siteUrl}/brand/email/logo-{themeId}.png`, `alt="roadmap2yes"`, 140×33, stile dell'`alt` (QA-7); un tema non predefinito → il suo file; `themeId` assente, sconosciuto o malevolo → `giardino` (nessun input nell'URL); il `primary` chiaro di ogni tema ha contrasto ≥ 3:1 con la card Giardino delle email (`contrast.ts`); nome nel piè di pagina; `siteUrl` esplicito e di default con `NEXT_PUBLIC_SITE_URL` impostato nel test; con `EVIL` né `alt` né `src` riflettono l'input | AC5 | developer |
| Unit/Integr. | chiamanti delle email | job: il `themeId` del matrimonio arriva a promemoria e riepilogo (fake db); invito, codice temporaneo e cambio email passano il tema dell'utente | AC5 | developer |
| Unit | icone e manifest | `icon.svg` = `buildIconSvg()`; IHDR 180, 192, 512, 512 e 12 × 280×66, un file per ogni tema approvato; ICO 16/32/48; `tileLayout` dentro il cerchio dell'80% e ≤ 60%; ogni `src` del manifest esiste | AC5, AC7 | developer |
| E2E | `brand.spec.ts`, anonimo | `<link>` icon (ico + svg) e apple-touch letti dall'HTML di `/accesso`, senza indovinare gli `href` (QA-6); ognuno, le icone del manifest e `/brand/email/logo-giardino.png` → 200 con il content-type giusto; richieste same-origin. `/email/disattiva`: un img "roadmap2yes" e axe in chiaro e scuro (QA-4; la 429 è coperta da unit e da `tests/acceptance/rsvp.test.ts:371`) | AC2, AC7, AC8 | qa-engineer |
| E2E | `brand.spec.ts`, loggato | solo mobile, 320 px (QA-5): rotte di primo livello e una sotto-pagina, dopo il caricamento `getByRole("banner").filter({ visible: true })` = 1, link a `/`, nessun heading "roadmap2yes", `h1` invariato, niente scroll orizzontale né contenuto coperto (QA-1). Desktop: una rotta, bordo sinistro allineato a `main`. QA-3: tema non predefinito, chiaro e scuro, `getComputedStyle(logo).color` = `--primary` (loggata e `/accesso`) | AC2, AC3, AC6 | qa-engineer |
| E2E | specs esistenti | `rsvp.public.spec.ts`: commento di riga 8 e righe 175-177 riscritti: img "roadmap2yes" = 1 e prima dell'`h1` (`compareDocumentPosition`); restano navigation = 0 (178) e solo same-origin (185) (QA-2); colore = `--muted-foreground` nello stesso test (QA-3). axe su `/accesso`, una pagina loggata, `/altro/info` e RSVP, in chiaro e scuro | AC2-AC4, AC6 | qa-engineer |
| Visivo | designer (T12) | 3 temi × chiaro/scuro a 320 e 1280 px; scheda a 16 px; maskable senza ritagli; email in Mailpit con immagini sì e no | AC1, AC5-AC7 | designer |

## Documentation plan
| Tipo | Destinazione | Cosa cambia |
|---|---|---|
| Funzionale | `docs/functional/{temi-e-aspetto,conferme-di-presenza,promemoria-email}.md` | il logo segue il tema; intestazione nell'area loggata; logo nella pagina degli invitati e nelle email (colore fisso) |
| Tecnica | `docs/technical/{sviluppo-locale-e-test,email-e-job}.md` | `npm run gen:icons`; logo delle email per tema (`themeId`, fallback Giardino) e `readSiteUrl`; template Auth senza logo fino a R-16 |
| ADR | — | non serve: nessuna decisione che faccia precedente (file generati come `gen:themes`) |

## Release plan
- Percorso: PR → preview Vercel → merge su main = **produzione** (`merge_deploys_production: true`). Migrazioni e feature flag: nessuno.
- Ordine: nessun vincolo (PNG e template nello stesso deploy; email spente in produzione).
- Rollback: revert della PR.
- Controlli post-deploy: `/accesso` e una pagina loggata con il logo; favicon (ricarica forzata); `/manifest.webmanifest`, le icone e un `/brand/email/logo-*.png` → 200; "Aggiungi a Home" su iPhone (sviluppatore).

## Decisions
| # | Decisione | Da | Data |
|---|---|---|---|
| A1-A5 | vedi Solution (geometria unica, file generati, 44 px, `readSiteUrl`, neutra senza logo) | architect | 2026-12-12 |

## Change log
| Data | Modifica | Perché | Approvata da |
|---|---|---|---|
| 2026-12-12 | Proposta 4; aggiunti intestazione loggata, RSVP, HTML statiche ed email; S → M, 2 step | stop A+B | in attesa |
| 2026-12-12 | Accettate QA-1…7 e il tratto ≥ 2.2; 429 coperta da unit e acceptance | sfida QA | in attesa |
| 2026-12-12 | D9 rivista: un PNG per ogni tema (12 file, circa 94 KB) scelto con `themeId` (job: `weddings.theme_id`; azioni: `getActiveThemeId()`), fallback Giardino; T9 diviso in T9a/T9b; `recovery.html` e il passo manuale tolti (R-16) | risposte dello sviluppatore | sviluppatore (D9) |

## Outcome
Prima del merge (2026-12-12). Consegnato in due step: S1 logo (Proposta 4 "Le fedi"), componenti `Logo`/`Mark`, favicon/icon.svg/apple-icon, icone del manifest, loghi email per tema (script `gen:icons` con Playwright, file committati), logo nelle pagine pubbliche e in Info; S2 barra con il logo in ogni pagina loggata, logo nella pagina degli invitati, nelle pagine statiche e nelle email (colore del tema del matrimonio). Nessuna migrazione, dipendenza o flag. Revisioni: code-1 e code-2 approvate, design-1 approvato, qa pass (e2e 625 + rerun 51, a11y, unit 2756). R-16 aggiunta in roadmap per le email gestite dall'app. PR su `main`; il merge pubblica la produzione (Gate C).
In produzione il 2026-12-12: PR #20 squash 3971a53, deploy dpl_3tY7eUTHvgsTCuFaKt5NhA1Qyj8e READY (rollback dpl_FFAo5VR5ccCzuoWBYSn8T7AUx5BL). Gate C esplicito. Controlli in sola lettura ok (logo su /accesso, icone, manifest, loghi email), nessun errore runtime. "Aggiungi a Home" su iPhone lasciato allo sviluppatore.
