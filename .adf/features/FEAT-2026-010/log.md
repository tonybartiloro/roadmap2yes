# FEAT-2026-010 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-08
- Request: {sentence or ticket link}
- Size: {XS|S|M|L} — {reason}
- Team: {roles}

## F0 intake — 2026-12-08
- Request: roadmap R-06 "Sala: disposizione visuale dei tavoli". Sviluppatore, 2026-12-08: "Procedi con r 06".
- Housekeeping: FEAT-2026-009 chiusa (done) e R-05 done, dal branch locale `chore/close-FEAT-2026-009` (c42f207) nel primo commit di questo branch.
- Size: M — una nuova vista interattiva (mappa della sala con trascinamento e alternativa da tastiera) sui tavoli già esistenti di R-03; il modello ha già `shape`, `pos_x`, `pos_y` (`supabase/migrations/20261202100000_guests.sql:54-71`), mai usati (`src/features/guests/tables-data.ts:11`). Al massimo una migrazione additiva (es. rotazione, dimensioni della sala). Nessun servizio nuovo.
- Team: product-owner, architect, designer, qa-engineer, developer, reviewer, technical-writer, release-manager.
- Evidenze: tavoli in `src/features/guests/{TablesTab,TableCard,TableSheet,TableAddPeople}.tsx`, `tables-data.ts`, `tables-actions.ts`; Guida `docs/functional/invitati.md:114-125`; grant di colonna su `guest_tables` (`20261202100000_guests.sql:250-251`).
- Nessuna autorizzazione permanente: Gate A (via roadmap, con domande), Gate B e Gate C si chiedono allo sviluppatore.

## F1 definizione — 2026-12-08
- product-owner: brief con AC1-AC14, BR1-BR9, decisioni proposte D1-D14.
- Sfida: architect (f1-architect, 3 bloccanti: ARC-1 spostare non deve alzare `version`; ARC-2 una colonna nuova romperebbe il codice nuovo sullo schema vecchio, quindi niente colonna e `shape` allargato a `rect_v`; ARC-3 pannello affiancato senza spazio a 1024 px, quindi pannello di oggi più barra "Sposta") e designer (f1-designer, DES-1..12: focus da tastiera, vista nell'URL, scroll trap sul telefono, target 24 px, stampa). Accolte tranne il pannello affiancato (DES-3) e un Tab per ogni tavolo (QD-1).
- Domande per lo sviluppatore: 14 (D1-D14), con risposte proposte, in una sola fermata (voce di roadmap).
- Risposte dello sviluppatore (2026-12-08) alle 14 domande: D1, D4, D5, D8, D10-D14 ok; D2 Sala anche su telefono; D3 forma e capienza alla creazione, tavolo degli sposi di default con testimoni a scelta, pista/buffet/ingresso non serviranno; D6 posti al tavolo dentro (segnaposto); D7 nomi anche sulla mappa in modo discreto; D9 i tavoli non si sovrappongono. Poi: una sola feature ("ok solo una feature", size L), gli sposi sono invitati ("pagano anche loro"), i neonati occupano un posto.
- Secondo giro di sfida: architect (ARC-13..25: compatibilità RPC RSVP con gli sposi, fallback di lettura, nomi mancanti, "vuoto" senza contare gli sposi, trigger dei posti, tre rilasci, ADR) e designer (DES-13..24: misure a 320 px, nomi e posti dove c'è spazio, sala vuota alla prima apertura). Accolte tranne lo spostamento automatico del tavolo che cresce (DES-19).
- Domande aperte per lo sviluppatore: D22-D26.
- Risposte finali (2026-12-08): "si, siamo tony e jessica" (D23) → collegamento automatico per nome, regola generica senza nomi nel codice; "no tutto uno" (D24) → un solo rilascio; "il resto confermo" (D22, D25, D26). Poi "puoi gia farlo tu perche ti ho detto che siamo tony e jessica" → nessun passaggio manuale se il nome corrisponde a una sola persona.
- Gate A (via roadmap R-06): brief con AC1-AC28, nessuna domanda aperta. Size L.
- Correzione dello sviluppatore (2026-12-08): "non fare nulla in automatico [...] non deve essere una 'feature' dell'app.. era una cosa oneshoot". Il collegamento automatico è stato tolto. I matrimoni esistenti non ricevono sposi in automatico (AC28, BR15). Il matrimonio dello sviluppatore viene sistemato con un'operazione una tantum in produzione subito dopo la migrazione, con il suo ok in quel momento e uno script fuori dal repo.
