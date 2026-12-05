# F2 challenge — product-owner — FEAT-2026-009 Lista nozze

Verdetto: il piano copre AC1-AC14 e BR1-BR9 e non porta nulla fuori dallo scope (niente Budget, Home, R-04, RPC pubbliche o eliminazione definitiva). 0 blocking · 1 should · 2 note. Q1 e P8: d'accordo con le proposte.

## PO-1 (should) — Esportazione a pagine oltre 1.000 righe
- **Evidenza:** la NFR "Dati e prestazioni" del brief chiede letture a pagine per pagina, riepilogo **ed esportazione**. Il piano dà `allPages` solo a `loadGifts` (T5); per T6 dice "lettura isolata con ripiego → `[]`", senza pagine, e il caso "oltre 1.000" del Test plan sta solo nell'integrazione di `gifts` dati e azioni. Con 1.000 ricevuti vivi più gli eliminati, JSON e CSV perderebbero righe senza dirlo, e l'esportazione è l'unico backup.
- **Proposta:** in T6 lettura con `allPages` (o con `loadGifts`) e un caso in `tests/integration/export.data.test.ts` con più di 1.000 ricevuti, eliminati compresi, tutti presenti nel JSON.

## PO-2 (note) — Modificare un ricevuto di un Regalo
- **Evidenza:** `eligibleItems(items, received)` toglie i Regali già ricevuti (BR3). Aprendo in modifica il ricevuto che rende "Ricevuto" proprio quel Regalo, la sua voce sparirebbe dalla select e il modulo di AC6/AC7 non potrebbe salvarlo senza cambiarla.
- **Proposta:** `eligibleItems` escluda il ricevuto in modifica (parametro `editingId`); un caso unit e uno di componente.

## PO-3 (note) — Panoramica: togliere "lista nozze" da "Cosa ancora non c'è"
- **Evidenza:** `docs/functional/panoramica.md:22` elenca ancora "lista nozze" tra le cose che arriveranno; il Documentation plan dice solo "Settima sezione".
- **Proposta:** in T12, nella panoramica, aggiungere la voce **Regali** all'elenco delle sezioni e togliere "lista nozze" da "Cosa ancora non c'è".

## Q1 — Nessun dato finto in produzione
D'accordo con la proposta. Con D11 una voce di prova eliminata resterebbe per sempre nel database e nel JSON, e per un ricevuto ci sarebbe anche un nome finto di chi ha regalato: meglio controllare con la prima voce vera e lasciare il flusso completo agli e2e in CI. Se lo sviluppatore vuole provare comunque, una voce di prova senza dati di terzi, poi eliminata, non fa danni: compare solo marcata `deleted` nel JSON. Va detto nella checklist (T13).

## P8 — Quota con obiettivo € 0
D'accordo: un obiettivo di zero non ha senso per la coppia, quindi si mostra come "€ X raccolti" senza barra né percentuale, e nessuna divisione per zero. Conta € 0 nel valore della lista e non va tra le voci "senza prezzo", così resta coerente con BR1 (0 è diverso da vuoto). Va confermato nei testi di T1 e scritto nella pagina della Guida.

## Risposte dell'architetto (2026-12-05)
- **PO-1 accolta:** in T6 l'esportazione legge a pagine con `allPages`. In `export.data.test.ts` c'è un caso con 1.000 ricevuti vivi più 50 eliminati, tutti nel JSON e uguali al riepilogo e al CSV.
- **PO-2 accolta:** `eligibleItems(items, received, editingId?)`, con un caso unit e uno di componente.
- **PO-3 accolta:** in T12 la sezione Regali va nell'elenco delle sezioni e "lista nozze" esce da "Cosa ancora non c'è" (`panoramica.md:22`).
- **Q1 e P8:** registrate in `plan.md` come proposte per lo sviluppatore al Gate B, con il vostro accordo. Il caso "prova comunque senza dati di terzi" va nella checklist di T13; P8 va nella Guida (T12).
