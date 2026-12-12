# FEAT-2026-015 — F2: obiezioni del PO sul piano

Verdetto: il piano copre AC1-AC15 e BR1-BR4 con task e test, niente fuori ambito, decisioni coerenti con D1-D11; P1-P4 coerenti con le proposte D12-D15 aggiunte al brief. 0 blocking, 2 should, 3 note.

- **PO-1 (should)** — AC9: "La stima della location è cambiata" deve scattare anche quando il numero contato cambia per lo stato del fornitore (eliminato, ripristinato, reso facoltativo o contato) o per operatori aggiunti/tolti, non solo per il prezzo. Evidenza: il test plan cita `EstimateChangedHint (QA-3)` e `bringToBudget` senza questi casi; l'e2e si ferma a "totale aggiornato". Proposta: casi espliciti in unit (`EstimateChangedHint`) e un passo e2e "fornitore facoltativo → la voce del Budget mostra la stima cambiata".
- **PO-2 (should)** — D12 e D15: mancano i test. Evidenza: pgTAP ha "100° vivo" e "ripristino su un fornitore eliminato", non "ripristino del fornitore con 99 vivi passa e il successivo inserimento è rifiutato" né "operatore su un costo in una categoria eliminata: inserimento e modifica ammessi". Proposta: aggiungere i due casi in `operators.test.sql`.
- **PO-3 (note)** — AC2 e AC5: nei test dei componenti aggiungere i suggerimenti del ruolo (Fotografo, Aiuto fotografo, DJ, Videomaker), la sezione su ogni tipo di costo, la riga di Scelte assente senza operatori contati (anche con soli "non contati") e il link ai "Costi stimati".
- **PO-4 (note)** — AC14: "due operatori aggiunti insieme restano entrambi" non ha un caso; aggiungerlo in integration o pgTAP.
- **PO-5 (note)** — D13: la modifica di un operatore cambia solo il ruolo; il modulo non mostra il fornitore come campo modificabile (coerente con `other_cost_id` immutabile, P1). Il riepilogo del piano deve citare D12-D15 del brief.
