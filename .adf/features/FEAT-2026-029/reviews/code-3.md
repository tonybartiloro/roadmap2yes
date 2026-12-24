# FEAT-2026-029 — revisione del codice, giro 3 (ultime correzioni)

Verdetto: **approved** (0 blocking, 0 should-fix, 5 nit)
Ambito: 61dd8e9, 1a339cf, 9e6e37f (`git diff be855c4..9e6e37f -- src e2e`), nessuna modifica non committata.

| ID | Severità | Punto | Problema | Conseguenza | Proposta | Response | Closed |
|---|---|---|---|---|---|---|---|
| REV-90 | nit | `src/features/guests/SelectionBar.tsx:54-77` | `useBarHeight` è inserita tra il commento di `SelectionBar` e la funzione. | Il commento del componente (AC7, DES-72) resta staccato e sembra di nessuno. | Spostare `useBarHeight` e il suo commento sopra quello di `SelectionBar`. | Spostata. | sì |
| REV-91 | nit | `src/app/globals.css:108` | La media query vale anche in stampa (un A4 verticale è sotto 48rem): con un messaggio a schermo il `body` stampa 5,5rem in più. Dedotto, non provato. | Possibile pagina bianca in coda (es. piano dei tavoli). | `@media screen and (width < 48rem)`. | Fatto, `screen and`. | sì |
| REV-92 | nit | `src/features/guests/SelectionBar.tsx:170,198-202`; `src/app/globals.css:108-133` | Lo spazio ora può anche diminuire. Alla prima selezione sparisce "Scegli almeno una persona…": la barra si abbassa e, in fondo alla lista, le righe scorrono sotto il dito. Lo stesso, di 5,5rem, quando il messaggio se ne va e si era scorso oltre. | Salto del contenuto, con rischio di toccare la riga o il pulsante sbagliato (solo a fine pagina). | Per la barra: tenere l'altezza massima misurata finché è montata (`Math.max`). Per il messaggio: accettabile. | Barra: resta l'altezza massima misurata. Messaggio: lasciato, come proposto. | sì |
| REV-93 | nit | `e2e/nuova-grafica.spec.ts:193-196` | L'esenzione accetta qualunque `box.top >= 0`, mentre il commento parla di un elemento allineato al margine in alto. | Un elemento alto e non portato in vista (quasi tutto sotto il menu) passerebbe. | `box.top >= 0 && box.top <= margin + 1`. | Fatto. | sì |
| REV-94 | nit | `e2e/nuova-grafica.spec.ts:345` | "the second tap sent nothing" non è provato dalla versione: un secondo salvataggio con la versione vecchia sarebbe respinto senza incrementarla. La prova non è indebolita. | Il commento promette più di quanto verifica. | Correggere il commento, o pretendere anche l'assenza del messaggio di conflitto. | Commento corretto. | sì |

## Controllato senza rilievi
- Osservatore: lo spazio non cambia la misura della barra (fissa), nessun ciclo; scollegato allo smontaggio; `aria-hidden`; spazio nascosto in stampa; su desktop segue la barra invece dei 224 px fissi.
- `--toast-space`: solo sotto 48rem, solo con messaggio in basso non rimosso (con finestra o pannello aperti i messaggi stanno in alto e non conta); `body` senza altri `padding`, `min-h-dvh` non crea scorrimento sulle pagine corte. La prova è quella esistente di `invitati.party` ("Togli il filtro" sotto il messaggio, poi "Annulla"), rossa prima secondo il registro.
- e2e: le attese con `poll` in `percorso` e `nuova-grafica` provano quanto prima o di più; il nuovo passo in `invitati.mobile` pretende la barra più alta di 30 px prima di controllare l'ultima riga. Che superi i vecchi 224 px di spazio dipende dall'altezza di partenza (stima dal codice, non misurata).

Non eseguiti: build, unit, e2e, integrazione.
