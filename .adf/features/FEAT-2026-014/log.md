# FEAT-2026-014 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-11
- Request: `/adf:feature R-12` — logo e favicon, con più proposte di logo tra cui scegliere (roadmap → R-12, approvata 2026-12-05).
- Housekeeping: FEAT-2026-013 (R-11) chiusa su questo branch (cherry-pick dei fatti di produzione, phase done, R-11 done).
- Context: nessun logo, nessuna favicon né icona (`src/app/manifest.ts` senza `icons`, niente `public/`); il nome è testo `APP_NAME` (`src/components/app-name.ts:2`) in `PublicShell.tsx:18` (accesso e pagine pubbliche), `layout.tsx` metadata, `altro/info`, template email. L'area loggata non ha un'intestazione con il nome (`PercorsoHeader`, barra in basso). 12 temi chiari/scuri (`src/themes/approved`): il logo deve reggere tutti i temi. Pagina pubblica degli invitati: `RsvpHeader.tsx`.
- Size: S — solo UI e asset statici, nessun dato, schema o permesso; il lavoro grosso è di design (proposte e scelta).
- Team: product-owner, designer (proposte di logo già in F1, così la scelta arriva allo stop A+B), architect (piano in F2), developer, qa-engineer, reviewer.

## F1 — 2026-12-11/12
- PO: brief.md 6 AC, BR1-BR5, D1-D5 proposte (nome invariato; niente logo nella pagina degli invitati; colore che segue il tema nell'app, icone fisse sul tema Giardino; niente logo nelle email; area loggata solo Altro → Info).
- Designer: 4 proposte (1 Il sentiero, 2 Il monogramma, 3 La scritta con il cuore, 4 Le fedi) in `proposte/` + `index.html`; consiglia la 1. Il designer si è fermato per un limite d'uso ed è ripartito; file controllati (nessuno script esterno o risorsa remota). S: niente challenge F1; stop A+B unico dopo F2, con la scelta del logo.

## F2 — 2026-12-12
- Architect: plan.md (~15 KB) valido per tutte le proposte; un solo step S1, T1-T8. Nessun servizio, dipendenza, dato o permesso nuovo; icone generate una volta con Playwright (già devDependency) e committate. Coordinatore: copertura AC1-AC6 verificata sul piano (S, niente challenge F2). Incoerenze interne risolte senza chiedere: intestazione senza link come oggi; niente segno nella pagina RSVP (BR3/D2), T1 corregge design.md.
- Stop A+B presentato: D1-D5, scelta della proposta, ritocchi per la 2 o la 4, script con Playwright.

## Stop A+B, risposte dello sviluppatore — 2026-12-12
- Proposta scelta: **4 "Le fedi"** (ritocco: scritta più spessa, ≥ 2.2). D1: il nome resta. D3: il logo segue il tema. Cambiano rispetto alle proposte: **logo nell'header della pagina degli invitati** (D2), **logo nelle email** (D4), **intestazione con il logo in cima a ogni pagina dell'area loggata** (D5). Requisiti e architettura non ancora approvati: PO, designer e architect aggiornano, poi si mostra solo ciò che cambia.

## Aggiornamento dopo le risposte — 2026-12-12
- PO: brief 8 AC (AC3 intestazione loggata, AC4 RSVP, AC5 email), D7-D9 proposte. Designer: proposta 4 finale (scritta 2.6) e posizioni in design.md + index.html. Architect: plan riscritto, **size M** (sei superfici, layout di ogni pagina loggata, passo manuale sul template di recupero), due step S1 T1-T5, S2 T6-T12; nessuna dipendenza nuova; immagine email remota = IP e ora nei log Vercel, URL statico senza token. Challenge QA sul piano in parallelo allo stop (riguarda il test plan, non l'approvazione).

## Seconde risposte — 2026-12-12
- D7, D8 confermate. D9: il logo nelle email segue il tema del matrimonio (12 PNG ~94 KB, ripiego Giardino). Email di accesso Supabase fuori: lo sviluppatore vuole tutte le email gestite dall'app con modelli modificabili dagli sposi → **R-16 aggiunta in roadmap** (L, dopo), con il suo sì. Niente passo manuale. R-12 portata a M anche in roadmap. QA-plan: 7 obiezioni accolte dall'architect (plan 16,7 KB, poco sopra il limite: ok, motivo = proposta 4 + sei superfici).

## Gate A+B — 2026-12-12
- Sviluppatore: "Sì, confermo". Gate A via roadmap R-12, Gate B approvato (copre commit, push, PR, correzioni CI; repo pubblico). D11: la palette delle email resta Giardino fino a R-16, solo il logo segue il tema. F3 avviata.

## F3 step S1 — 2026-12-12
- T1 78abaa2, T2 3c52679, T3 91e3db1 (+ e953c8e ICO RGBA: la build falliva; loghi email in `public/brand/email/`; 5d16083 SVG standalone, colori dal catalogo, test), T4 37c8323, T5 9a4bd70 (+ bd453dd riga Info a 320 px, logo 24 px). QA T10 61d3dff/25f30d2. Review code-1: 1 blocking (percorso loghi email) + 3 should, corretti; REV-6 accettato: nomi file come implementati (`icon-512-maskable.png` ecc.), il piano va letto con questi nomi.
- Step S1 chiuso — 2026-12-12: code-1 approvata al round 2; e2e S1 18/18 + spec esistenti con "roadmap2yes" 129/129; adf verify pass. Avvio S2: T6, T7, T8 in parallelo, poi T9a e T9b.
- T6 158f4e8: AppHeader nel layout loggato (unico banner; PercorsoHeader è dentro main). `viewport-fit=cover` non aggiunto, come da piano: attiverebbe tutti gli `env(safe-area-*)` dell'app; il padding safe-area dell'header resta 0 finché non si decide altrimenti.

## F3 step S2, integrazione e F4 — 2026-12-12
- S2: T6 158f4e8, T7 47e3395, T8 5f3d6f9 (+b2cfb94 28 px), T9a 1cd59a0 (+24a56e6, 74db5b3 alt 15 px), T9b 4e4ea0f (+b78dcbb, 1ee0adc tema letto solo con email accese, test cron). code-2 approvata al round 2 (REV-8..13). e2e S2 13 ok, RSVP 2/2, email in Mailpit 2/2; suite completa mobile+desktop 625 ok/19 skip/1 flaky Invitati (QA-8, non della feature) stabilizzato (attesa animazioni prima di axe, 50/50).
- design-1 approvato: DES-V1 Info solo simbolo 32 px (12de589), DES-V2 alt email 15 px (74db5b3); note V3-V6 accettate (V3 palette email Giardino fino a R-16). Rerun dopo design-1: 51 ok + a11y 8/8. Docs T11 be318c9 + 0ecb022 (anche panoramica; nessun controllo CI sulle icone: PNG non riproducibili byte per byte).
- F5 2026-12-12: PR #20 aperta, CI verde, Gate C esplicito, merge 3971a53 (fatto dal coordinatore: il release manager non aveva il permesso), deploy dpl_3tY7eUTHvgsTCuFaKt5NhA1Qyj8e READY, controlli post-deploy ok.
