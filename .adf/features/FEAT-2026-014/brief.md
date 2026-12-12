# FEAT-2026-014 — Logo e favicon (R-12): requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "in roadmap metti anche un logo e la favicon (il logo devi farmi diverse proposte)" (sviluppatore, 2026-11-29) | roadmap R-12 | S (al limite: ora tocca anche area loggata, invitati ed email) | in discussion |

## Goal
L'app ha un'identità riconoscibile: il logo scelto dalla coppia ("Le fedi") in tutte le pagine, nella pagina degli invitati e nelle email, più favicon e icona coerenti nella scheda del browser e sulla home del telefono.

## Scope
- **In:**
  - Logo (SVG) in: intestazione di `PublicShell` (accesso, su invito, invito, conferma, servizio, errore, onboarding); nuova piccola intestazione in cima a ogni pagina dell'area loggata (Percorso, Invitati, Budget, Scelte, Regali, Altro e sottopagine); intestazione della pagina di risposta degli invitati (`RsvpHeader`); pagine HTML statiche "disattiva email" e "risposte bloccate" (SVG inline, D8).
  - Logo nelle email (invito, promemoria, avvisi di sicurezza, layout comune) come immagine servita dal dominio dell'app.
  - Favicon (ICO + SVG), apple-touch-icon, icone del manifest (192, 512, 512 maskable), generate dal logo.
- **Out:** materiale stampabile, sito pubblico, nuova palette o nuovi font, cambio del nome dell'app, attivazione delle email in produzione (servono dominio e Resend, R-01), email di autenticazione inviate da Supabase (`recovery.html`, template nella dashboard: non si toccano, nessun passo manuale); tutte le email gestite dall'app con template modificabili dalla coppia → R-16.

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| Sviluppatore | scegliere la proposta e i ritocchi | — |
| Coppia, invitati, visitatori | vedere logo e icone | — (nessun dato, nessun permesso nuovo) |

## User stories
- Come sviluppatore, voglio scegliere il logo tra più proposte così l'app ha un'identità che ci piace.
- Come membro della coppia, voglio riconoscere l'app ovunque (pagine, scheda, icona sul telefono) così la trovo al volo.
- Come invitato, voglio vedere lo stesso segno nella email e nella pagina di risposta così capisco che vengono dagli sposi.

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | Logo e icone corrispondono alla **Proposta 4 "Le fedi"** (due fedi intrecciate con un diamante + scritta "roadmap2yes") con il ritocco approvato: scritta più spessa (tratto ≥ 2.2). Il logo è un SVG nel repository. |
| AC2 | Quando apro una pagina con `PublicShell` (es. `/accesso`) o una pagina HTML statica (disattiva email, risposte bloccate), allora in alto vedo il logo al posto del nome in testo, leggibile da 320 px a desktop; per lo screen reader il nome è "roadmap2yes", una sola volta. |
| AC3 | Quando apro una qualsiasi pagina dell'area loggata, allora in cima c'è una piccola intestazione con il logo (altezza ≤ 48 px, non fissa) che a 320 px non copre né taglia il contenuto; il logo non è un titolo, l'`h1` della pagina resta quello di oggi (es. "Percorso"); Altro → Info mostra ancora il nome "roadmap2yes". |
| AC4 | Quando un invitato apre la pagina di risposta, allora sopra i nomi della coppia vede il logo, più piccolo del titolo e non un titolo; nomi, data e luogo restano l'`h1` e le righe di oggi; il nome accessibile del logo è "roadmap2yes". |
| AC5 | Quando arriva un'email (invito, promemoria, avviso di sicurezza), allora in alto c'è il logo come immagine con URL assoluto dal dominio configurato dell'app e `alt="roadmap2yes"`, nella versione del tema del matrimonio (un PNG per ognuno dei 12 temi, colore primario su fondo chiaro, scelto all'invio); con le immagini bloccate il nome "roadmap2yes" resta leggibile. Vale anche se oggi in produzione le email sono spente. |
| AC6 | In ognuno dei 12 temi, chiaro e scuro, il logo dell'app (AC2-AC4) si vede: le parti che lo rendono riconoscibile hanno contrasto ≥ 3:1 con lo sfondo. |
| AC7 | La scheda del browser mostra la favicon (SVG dove supportato, ICO altrimenti), leggibile su barra chiara e scura; "Aggiungi a Home" su iPhone usa l'apple-touch-icon 180×180; il manifest elenca icone 192, 512 e 512 maskable con il simbolo dentro la zona sicura. |
| AC8 | Logo, icone e font arrivano solo dal dominio dell'app (nessuna richiesta verso altri domini); l'SVG è un lavoro originale, testo in tracciati, nessun font incorporato o scaricato. |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Il nome resta "roadmap2yes" ovunque (titolo pagina, manifest, email, Info). | sviluppatore, D1 |
| BR2 | Nell'app il logo usa i colori del tema attivo (variabili CSS); nelle email segue il tema del matrimonio (PNG per tema, D9); favicon e icone hanno colori fissi sul tema predefinito "Giardino". Se il tema non si legge all'invio, si usa "Giardino". | sviluppatore D3, D9; necessità tecnica (`manifest.ts` statico) |
| BR3 | Pagina degli invitati: il logo accompagna ma non compete con i nomi della coppia (più piccolo, sopra, mai titolo). Email: il nome in testo resta anche nel piè di pagina. | sviluppatore D2, D4 |
| BR4 | Se l'SVG o l'immagine non si caricano, resta leggibile "roadmap2yes" (testo alternativo). | NFR accessibilità |
| BR5 | Sotto i 32 px (favicon) si usa solo il simbolo delle fedi, senza scritta. | designer, Proposta 4 |
| BR6 | L'intestazione loggata non è fissa: scorre via con la pagina, così su telefono non ruba spazio. | sviluppatore D7 |

## Non-functional requirements
- Accessibilità: nome accessibile "roadmap2yes"; parti decorative nascoste allo screen reader; ordine dei titoli invariato; axe senza violazioni nelle pagine toccate.
- Prestazioni: SVG leggero (indicativo ≤ 10 KB), PNG email leggera (indicativo ≤ 20 KB), nessun layout shift nelle intestazioni.
- Licenza e costi: solo asset originali nel repo pubblico, nessun servizio a pagamento; testo da font a licenza libera (es. OFL) e già in tracciati.

## Decisions
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Il nome dell'app cambia? | No, resta "roadmap2yes". | 2026-12-12 |
| D2 | Logo nella pagina degli invitati? | Sì, nell'header ("il logo serve nell'header"): piccolo, sopra i nomi, non titolo. | 2026-12-12 |
| D3 | Colore del logo nell'app? | Segue il tema; icone fisse su "Giardino" (necessità tecnica). | 2026-12-12 |
| D4 | Logo nelle email? | Sì: immagine dal dominio dell'app, alt "roadmap2yes", nome leggibile con immagini bloccate; si rilascia anche con email spente. | 2026-12-12 |
| D5 | Intestazione nell'area loggata? | Sì, piccola, con il logo, in cima a ogni pagina; Info tiene il nome. | 2026-12-12 |
| D6 | Quale proposta? | Proposta 4 "Le fedi", ritocco: scritta più spessa (≥ 2.2). | 2026-12-12 |
| D7 | Intestazione loggata fissa o no? Logo cliccabile? | Non fissa; il logo porta alla Home (link "roadmap2yes, home"). Nella pagina invitati non è un link. | 2026-12-12 |
| D8 | Logo nelle pagine HTML statiche? | Sì, SVG inline. | 2026-12-12 |
| D9 | Colori del logo nelle email? | Seguono il tema del matrimonio: un PNG per tema (primario su chiaro), scelto all'invio. | 2026-12-12 |
| D10 | Email di autenticazione di Supabase? | Fuori da R-12, non si toccano; email tutte gestite dall'app con template modificabili → R-16. | 2026-12-12 |

## Open questions
Nessuna.
