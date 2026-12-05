# FEAT-2026-009 — Lista nozze: UX/UI design (BOZZA F1, da completare in F2)

Riferimenti: `brief.md` (AC1-AC14), `reviews/f1-designer.md` (DES-1..8). Stile e componenti come Invitati e Budget.

## Screens and flows
### Pagina "Lista nozze" (`/regali`, voce "Regali" nella barra)
1. Barra: 7ª voce "Regali" (icona regalo), solo con `gifts/read`. Misura a 320/360 px prima di chiudere (DES-1).
2. In cima: titolo, link Aiuto, riepilogo AC9 (4 dati; "Da ringraziare" apre il filtro).
3. Mobile e tablet: schede "Lista" e "Ricevuti". Da 1024 px: due colonne affiancate (DES-7).
4. Lista: voci con stato (Regalo) o barra (Quota); azioni Segna promesso / Segna ricevuto / Modifica / Elimina (con scrittura).
5. Ricevuti: elenco dal più recente, filtro "Da ringraziare (N)", Segna ringraziato con un tocco (DES-4).
6. Moduli in dialogo/sheet: Voce (AC3), Ricevuto (AC6, campi condizionali, DES-3), Ringraziato (data).

## States
| Screen / component | Loading | Empty | Error | Success | Permission denied |
|---|---|---|---|---|---|
| Pagina | scheletro come Invitati | spiegazione + 2 pulsanti (AC2) | messaggio, riprova | riepilogo | voce non in barra; sola lettura senza comandi |
| Lista / Ricevuti | scheletro | testi dedicati per ogni caso (DES-5) | errore per campo; conflitto = dialogo esistente | Annulla >= 8 s | comandi nascosti |
| Filtro "Da ringraziare" | — | "Hai ringraziato tutti" | — | — | — |

## Components
| Need | Reuse | New? |
|---|---|---|
| Barra | `src/components/AppNav.tsx` | no (7ª voce, `GIFTS_HREF`, filtro permessi) |
| Moduli, dialogo conflitto, Annulla, importi € | `src/features/guests/*`, `src/features/budget/*` | da elencare in F2 |
| Barra di avanzamento Quota | — | sì, piccola, `progressbar` + testo % |

## Copy
Italiano, frasi brevi, come brief (AC2, AC4, AC10). Etichette: "Da regalare", "Promesso", "Ricevuto", "Da ringraziare", "Ringraziato il {data}", "Fuori lista".

## Accessibility
Stato sempre testo + icona; progressbar con valore e testo; focus su aggiunta/eliminazione/Annulla e dopo il filtro; live region per i filtri; bersagli >= 44 px; errori per campo con focus sul primo.

## Responsive behaviour
320 px senza scroll orizzontale, importi che vanno a capo; 768-1023 schede; >= 1024 due colonne (DES-7).

## Mockup
(F2)

## Visual acceptance checks
- [ ] Barra a 7 voci a 320 e 360 px: etichette intere, bersagli >= 44 px.
- [ ] Tutti gli stati vuoti e parziali (DES-5) a 320 e 1280 px.
- [ ] Flusso voce → promesso → ricevuto → ringraziato, focus e Annulla.
- [ ] Quota: sotto, a, oltre l'obiettivo; senza obiettivo.
- [ ] Sola lettura, conflitto, limite 200/1.000.
- [ ] Contrasto e axe nei 12 temi.
