# Difetti di layout su telefono e computer: plan

## Critical points
Nessuno: niente database, dipendenze o permessi. Solo interfaccia.

## Root causes
| AC | Causa | Correzione |
|---|---|---|
| AC1 | `inline-flex` senza larghezza massima e testo senza punti di rottura | `max-w-full`, `wrap-anywhere` in `SafeLink` |
| AC2 | menu laterale fisso alto 448 px, senza scorrimento, da 768 px di larghezza | voci più vicine sotto 500 px di altezza e scorrimento se non basta |
| AC3 | pulsante fisso sopra la pagina in quattro schermate | `AddButton` nell'intestazione |
| AC4 | quando il server risponde a pezzi la pagina arriva con il segno, il browser lo toglie e React non lo sa. Riprodotto in locale solo con il database rallentato e nel browser dell'app Claude, non in Playwright: il meccanismo esatto non è provato, la correzione sì, nello stesso ambiente | il segno si rimette al montaggio; il colore segue lo stato, non `:checked` |
| AC5-AC8 | spazi, colonne, spazio dopo "€", testo che non entra | `DecisionDetail`, `rowColumns`, `formatEuroNb`, `shortMark` |

## Test plan
`e2e/layout.spec.ts` (telefono e computer), provato anche sul codice di prima, dove fallisce; unit per `shortMark` e colonne; giro completo e2e.

## Release
Un deploy, nessuna migrazione. Si torna indietro ripubblicando la versione precedente.
