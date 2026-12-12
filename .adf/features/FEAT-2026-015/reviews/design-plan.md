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

## Round 2 (cambio di ambito: lista operatori nei fornitori)
DES-P2 e DES-P4 superate (niente numero condiviso né campo nel dialogo); DES-P1, P3, P5 restano.
| # | Gravità | Punto | Proposta |
|---|---|---|---|
| DES-P6 | should | Le azioni sugli operatori sono immediate e versionate, ma stanno dentro un foglio con "Salva": chi aggiunge un operatore e poi preme "Annulla" del foglio può credere di averlo annullato. | Nota fissa "Gli operatori si salvano subito, senza «Salva»." e sezione separata da titolo (`design.md` punto 1). T5: test. |
| DES-P7 | should | Il piano dice "solo per un costo già salvato" ma non cosa vede chi crea un costo. | Aiuto "Salva il costo per aggiungere gli operatori." nel foglio di creazione. |
| DES-P8 | should | Il limite 99 è per matrimonio ma il foglio mostra un fornitore: perché "Aggiungi" è disattivato può non essere chiaro. | Motivo in testo accanto al bottone ("Hai già 99 operatori: il massimo…"), bottone `aria-disabled` focalizzabile. |
| DES-P9 | should | Chi ha `decisions/read` ma non `budget/read` vede "· 5 operatori" senza sapere da dove vengono. | Accettato: solo il numero, senza elenco né link (AC5); nessun testo di errore. |
| DES-P10 | info | P4: un ripristino può portare i vivi oltre 99, e il bottone resta disattivato con "99" mentre il conteggio è 101. | Testo del limite "almeno 99" non serve; usare "Hai già {n} operatori: il massimo è 99." |
| DES-P11 | info | Elenco lungo nella riga del costo. | Primi 3 ruoli e "e altri N" (punto 2). |

Nessuna obiezione bloccante.
