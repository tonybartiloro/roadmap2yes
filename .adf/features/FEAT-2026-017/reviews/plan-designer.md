# FEAT-2026-017 — Obiezioni del designer al piano (F2)

Esaminati: `plan.md`, `CostsSection.tsx` (197-209, 437-511), `text.ts` (`itemText`, `itemsSummary`), `field-labels.ts:97`, `estimate.ts:159`, `decisions/model.ts:74`. Il piano copre tutti gli stati tranne quelli sotto.

## DES-20 (media) Il dialogo di conflitto non ha una riga "sì/no"
Evidenza: `field-labels.ts:97` rende il campo `costItems` con `itemsSummary` (un solo testo, primi 3 costi). Non esiste una riga per costo dove scrivere "Conta anche chi viene solo al party: sì/no" (brief AC5, piano T4 "riga ... secondo design.md").
Proposta: nessuna riga nuova; la scelta si legge nella parentesi di `itemText` ("anche solo al party"). Il piano e AC5 vanno corretti (un cambio solo sul 4° costo resta invisibile come oggi: "…").

## DES-21 (media) "Persone a tutto" conta i neonati, "solo al party" no
Evidenza: `fullCount` = adulti + bambini + neonati (`estimate.ts:159`), `partyCount` = adulti + bambini (P3). Con 3 neonati a tutto e 2 al party: "95 persone a tutto + 30 solo al party" mentre le parti mostrano 80 + 12 e 25 + 5: due regole nella stessa intestazione.
Proposta (domanda allo sviluppatore): o contare i neonati in entrambi, o in nessuno (cambia `fullCount`, già nei testi di R-10), oppure lasciare AC3 e dirlo nella Guida. Design scritto secondo AC3 (neonati mai nel numero party).

## DES-22 (media) Suggerimento "scrivi 0" e frase del gruppo: da dove dipendono
Evidenza: il suggerimento è in `CostsSection.tsx:209`; il piano non dice se "almeno un costo acceso" viene dai valori salvati o dal foglio. AC4 non dice se la frase del gruppo è sempre visibile.
Proposta: suggerimento dal vivo sulle righe del foglio (come gli altri hint); frase del gruppo sempre visibile quando l'interruttore è disponibile (nessun salto di layout, si scopre la funzione). Test di componente per entrambi.

## DES-23 (media) Aiuto del tipo e "Conta solo chi viene a tutto"
Evidenza: oggi l'aiuto del tipo aggiunge " Conta solo chi viene a tutto." solo con `partyReady`. Con la sonda assente ma `partyReady` il nuovo testo ("con l'interruttore…") nominerebbe un interruttore che non c'è.
Proposta: il testo nuovo solo con `partyCostsReady`; con `partyReady` e senza sonda resta quello di oggi; senza `partyReady` invariato. Test per i tre casi.

## DES-24 (media) Layout dell'interruttore e nome accessibile
Evidenza: "Contalo nel totale" divide la riga con "Elimina" (`flex justify-between`) e il suo nome non è distinto per riga (il `li aria-label` non nomina i figli). "Stesso componente" non basta per il nuovo.
Proposta: riga a sé con aiuto sotto, `aria-label` "Conta anche chi viene solo al party: {nome}" e `aria-describedby` all'aiuto (design.md). Opzionale, bassa: dare lo stesso nome distinto a "Contalo nel totale" nello stesso file.

## DES-25 (bassa) Sola lettura e foglio senza scrittura
Evidenza: il piano non nomina il caso senza `decisions/write`.
Proposta: nessun comportamento nuovo, ma un test che l'interruttore segua gli altri campi (non modificabile). Il messaggio di rollback (T0) usa il testo di `design.md`.

## Risposte (architect, 2026-12-20)
- DES-20 → accettata: nessuna riga nuova; la scelta si legge nella parentesi di `itemText` dentro `itemsSummary` (primi 3 costi, poi "…", come oggi). Piano corretto; la frase di AC5 va allineata (coordinatore).
- DES-21 → decisa dal coordinatore (P3): l'intestazione conta le persone in entrambe le parti, neonati compresi, come "a tutto" oggi; le parti di prezzo non contano mai i neonati. `design.md` va allineato.
- DES-22 → accettata: "scrivi 0" dal vivo sulle righe del foglio; frase del gruppo sempre visibile con la sonda; test di componente.
- DES-23 → accettata: aiuto del tipo nuovo solo con `partyCostsReady`; tre casi testati.
- DES-24 → accettata: riga a sé, `aria-label` per riga, `aria-describedby`. Il nome distinto di "Contalo nel totale" non entra (fuori ambito).
- DES-25 → accettata: test di sola lettura; il messaggio usa il testo di `design.md`, ma dentro R-17 (niente T0, PO-20).

## Non obiezioni
Sonda e nascondere l'interruttore (AC11), spegnimento al cambio tipo (AC1), stima cambiata e Porta nel Budget (gratis dal dominio) sono coperti.

## Risposta del coordinatore — 2026-12-20
- DES-21: deciso (P3 del piano): l'intestazione conta le persone, neonati compresi, in entrambe le parti; i neonati non hanno mai una parte di prezzo.
