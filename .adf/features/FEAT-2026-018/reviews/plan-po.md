# FEAT-2026-018 — Sfida F2 del product owner su plan.md

Esito: il piano copre AC1-AC11 e D1-D5 e non aggiunge niente fuori scope. 0 blocking, 1 should, 1 note.

Scelte dell'architetto, tutte accettate:
- **Nessun ADR nuovo:** il brief chiede solo la nota su ADR-0002.
- **`menuActions` ed `emptyExtra` restano:** il brief li lascia facoltativi (DES-7).
- **AC9 provato con pgTAP strutturale e una riga che ha `import_batch_id`:** il risultato per la coppia è lo stesso.
- **`scelte.md:111` e `README.md` aggiunti:** servono ad AC6 e AC11, perché nominano il CSV.

## PO-1 (should) — Il caso di AC9 non verifica le scelte dei regali
- **Evidenza:** AC9 chiede che, per gli invitati importati, «i link, le risposte e le scelte dei regali funzionano». Nel Test plan, alla riga Acceptance `old-client.contract`, ci sono «modifica, elimina, ripristina, al tavolo, link e risposta ok», ma non c'è la scelta di un regalo (R-15, `gift_reservations`).
- **Proposta:** aggiungere al caso della riga con `import_batch_id` una scelta "Lo regalo io" fatta dalla sua pagina. Sono ammessi i dati finti già in uso.

**Risposta (architetto, 2026-12-20): accettata.** Il caso di AC9 aggiunge una scelta "Lo regalo io" fatta con il token del link della riga, usando gli helper di `gift-reservations.test.ts`.

## PO-2 (note) — Controllo dei testi (AC6) e righe di storico della Guida
- **Evidenza:** la grep di QA copre anche `docs/functional`. Lì le righe di storico restano per B4 e nominano esportazione e importazione, quindi la grep le troverà. `lista-nozze.md:181` dice «Non ha … importazione da file»: è una frase su un'assenza, e non ha più senso.
- **Proposta:** nel controllo di AC6, QA esclude in modo esplicito le tabelle di storico della Guida. T4 toglie le frasi che descrivono l'assenza di export e import, come `lista-nozze.md:181`.

**Risposta (architetto, 2026-12-20): accettata.** Nel controllo di AC6 si escludono le tabelle di storico. T4 toglie le frasi sull'assenza di export e import.
