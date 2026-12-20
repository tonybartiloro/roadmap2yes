# FEAT-2026-017 — Design (BOZZA F1, da chiudere in F2)

> **Superata** dalla correzione del 2026-12-20 nel brief (D0): niente "Importo solo al party", ma un interruttore sì/no sul costo "A persona" della location, allo stesso importo. Da rifare in F2 su `brief.md`.

Brief: `brief.md`. Obiezioni: `reviews/challenge-designer.md` (DES-1..9). I testi segnati (Q7/Q8/Q9) dipendono dalle risposte dello sviluppatore.

## Posizione dei campi
- **Location** (`CostsSection.tsx`, riga di un costo "A persona"): Importo, Importo bambini, **Importo solo al party** (stessa griglia `md:grid-cols-2`, a 320 px una colonna, ordine DOM = ordine visivo). Sotto, la riga "Conta adulti e bambini, non i neonati." resta; "Conta solo chi viene a tutto." (con party) diventa "Conta chi viene a tutto; per il party scrivi l'importo solo al party."
- **Costi stimati** (`OtherCostSheet.tsx`): dopo "Importo bambini", stessi testi; `KIND_HELP.per_person` = "Adulti e bambini a tutto, non i neonati. Per il party scrivi l'importo solo al party."
- Cambio tipo: l'importo party si toglie come l'importo bambini (`rowForKind`, `valuesForKind`).
- Componente: `MoneyInput` esistente (nessun componente nuovo). Campo sempre visibile con "A persona" (Q6).

## Testi del campo
| Elemento | Testo |
|---|---|
| Etichetta | "Importo solo al party" (Q7; alternativa "Importo party") |
| Suggerimento, vuoto, solo-party > 0 | "Vuoto: i 30 solo al party non contano" |
| Suggerimento, vuoto, 0 o numero non disponibile | "Vuoto: chi viene solo al party non conta" |
| Suggerimento, scritto e 0 solo al party | "Nessuno viene solo al party: non cambia il totale" |
| Suggerimento, scritto con solo-party > 0 | nessuno |
| Aiuto (`describedby`, una riga) | "Per chi viene solo al party, adulti e bambini allo stesso importo. Neonati mai." |
| Gruppo "Prezzo party a persona" (aiuto, Q9) | "0 se il party non costa; vuoto se non lo so. Gli importi solo al party dei costi si sommano al prezzo party." |
| Hint prezzo party vuoto, con almeno un P | "Manca il prezzo party. Se è già tutto nei costi, scrivi 0." |
| Errore importo | "Scrivi un importo valido, da € 0 a € 1.000.000.000." (come oggi: `MONEY_ERROR_MESSAGE` + ".") |

## Riga di calcolo (`lineText`, `Mostra il calcolo`)
- Senza P: invariata ("Confettata · 92 persone a tutto: 80 adulti × € 5 + 12 bambini × € 3 = € 520").
- Con P, solo-party > 0: "Confettata · 92 persone a tutto + 30 solo al party: 80 adulti × € 5 + 12 bambini × € 3 + 30 solo al party × € 5 = € 586".
- P = 0: "… + 30 solo al party × gratis = …" (come "operatori × gratis").
- 0 a tutto: "Confettata · 0 persone a tutto + 30 solo al party: 30 solo al party × € 5 = € 150".
- Extra: "Fuochi · solo se lo vuoi · 92 persone a tutto + 30 solo al party: …".
- Le parti sono una sola frase di testo (nessuna tabella), `break-words`, il totale è l'ultima cosa letta.

## Confronto e conflitto (`itemText`)
- "Confettata € 5 a persona (bambini € 3, solo al party € 5)"; solo P: "(solo al party € 5)"; "(solo se lo vuoi)" in coda come oggi. Etichetta del campo nel dialogo di conflitto: "Importo solo al party".
- "Porta nel Budget": "per 92 persone + 30 solo al party" (già esistente, `forPeopleText`).

## Stati
| Stato | Comportamento |
|---|---|
| Vuoto / 0 solo al party / numero non disponibile | campo e suggerimento "Vuoto: …"; riga e totale come oggi |
| Errore di importo | testo sotto il campo, `aria-invalid`, `aria-describedby`; salvataggio fermo |
| Nessun permesso di scrittura | campo disabilitato o foglio in sola lettura come gli altri campi; si leggono i valori |
| Conflitto | dialogo esistente con una riga in più |
| Schema vecchio | campo nascosto, nessun messaggio (AC13) |
| Salvataggio | come oggi: toast di conferma, annunciato in `role=status` |

## Accessibilità e responsive
Etichetta visibile, bersaglio 44 px, tastiera: Tab in ordine Importo, Importo bambini, Importo solo al party. Suggerimento e aiuto collegati con `aria-describedby`; il suggerimento che cambia con il numero non è una live region (si legge al focus). Contrasto: `text-muted-foreground` come gli altri hint, nei 12 temi. Riga di calcolo senza scorrimento orizzontale a 320 px.

## Controlli visivi di accettazione (F3)
1. A 320 px il campo, il suggerimento e la riga lunga non scorrono in orizzontale, né nella location né nei Costi stimati.
2. Tutto da tastiera; il nome accessibile del campo è distinto per ogni costo.
3. Testi dei suggerimenti per i quattro casi (vuoto con numero, vuoto senza, 0, scritto).
4. Riga di calcolo: con P, con P = 0, con 0 a tutto, senza P.
5. "Confronta 2" e dialogo di conflitto: una sola parentesi.
6. axe pulito nei 12 temi sui due fogli.

## Da fare in F2
Wireframe ASCII, testi finali dopo Q7-Q9, `scelte.md` / `budget.md` / `esportazione.md` / Guida.
