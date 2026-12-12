# FEAT-2026-015 — Revisione del piano (designer)

## Objections
| # | Gravità | Punto | Proposta |
|---|---|---|---|
| DES-P1 | should | `CostsSection` deve conoscere il numero di operatori (hint "Manca il prezzo operatori", avviso doppio conteggio) e `operatorsReady`, ma T3/T5 non citano la prop né chi la passa (come `partyPeople`). | Aggiungere prop `operatorsReady` e `operators` a `CostsSection`, passate dai chiamanti di `partyPeople`. |
| DES-P2 | should | AC11 parla di conflitto "location o numero", ma P3 dice che il numero è ultima-scrittura-vince senza versione: il dialogo di conflitto sul numero non può esistere. | Correggere AC11: conflitto solo sul prezzo; per il numero resta "Cambiato da {nome}". |
| DES-P3 | should | L'avviso doppio conteggio unico (AC10 + R-10 AC17) ha bisogno di 4 varianti di testo (operatori, party, entrambi, singolare); il piano non le elenca in `text.ts`. | Funzione unica in `text.ts` con i testi di `design.md`; test sulle quattro. |
| DES-P4 | should | Il numero 0-99 è un campo nuovo nel dialogo "Per quante persone?" ma "Salva" salva anche le fonti: un errore sul numero non deve bloccare silenziosamente. | Errore in `role="alert"` legato al campo; un solo salvataggio; test. |
| DES-P5 | info | Con N > 0 e 0 persone il totale di soli operatori è corretto (AC5), ma il testo "Nessuna persona nel numero scelto" può sembrare un errore. | Mostrare il totale sotto lo stato, come per i costi fissi; verificato in F3. |

Nessuna obiezione bloccante.
