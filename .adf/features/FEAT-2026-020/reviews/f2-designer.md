# FEAT-2026-020 — design review, F2 (challenge del piano)

Verdict: changes requested (nessuna bloccante: il piano è costruibile; le modifiche sotto evitano ambiguità tra T9, T10 e T11)
Scope reviewed: `plan.md` §3, §4, §5, "Cosa serve dal design", Tasks T9-T11; `brief.md` aggiornato; `src/features/auth/messages.ts`, `src/features/auth/actions.ts:305`, `src/features/invitations/service.ts:339`.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response | Closed |
|---|---|---|---|---|---|---|---|
| PD-1 | should | plan §4 (`after()`), `messages.ts:20` `RECOVERY_SENT` | Il messaggio dice "ti abbiamo mandato un link", ma ora l'email parte dopo la risposta e può fallire o tardare, senza che chi la chiede lo sappia. | Chi non vede l'email riprova subito e consuma i 5 tentativi per indirizzo. | Cambiare la frase (uguale per tutti i casi, AC13): "Se questo indirizzo può entrare, ti scriviamo a breve un link per scegliere un nuovo codice. Può metterci qualche minuto: guarda anche tra la posta indesiderata." Aggiornare i test che la citano. | | ❌ |
| PD-2 | should | plan §5 anteprima `invalid[]`; T9 `preview.ts` | `previewEmailText(kind, draft)` copre solo le 4 email e non dice la forma di `invalid[]` né l'esito "sessione scaduta". | T10 (anteprima) e T11 (errori sotto i campi) lavorano in parallelo e leggono lo stesso risultato. | Fissare in T9 `type PreviewResult = { ok:true; subject; html; invalid: {field; reason; token?}[] } \| { ok:false; reason:"session"\|"error" }`; `kind` accetta anche `temp_code` ed `email_changed` (senza `draft`, dati di esempio). I messaggi per motivo stanno in `src/features/email-texts/copy.ts` (T9), non nei componenti. | | ❌ |
| PD-3 | should | plan §5, `ConflictDialog.tsx:128` | Il dialogo di conflitto ha una tabella a 3 colonne: con un Testo da 1000 caratteri a 320 px è illeggibile, e il piano non assegna la modifica. `src/components/ConflictDialog.tsx` non è tra i file di nessun task. | AC15 (320 px) e AC10. | Aggiungere a T11 la modifica di `ConflictDialog.tsx` con prop opzionale `layout="stacked"` (default invariato, altri usi intatti) e il suo test in `src/components/interactive.test.tsx`. | | ❌ |
| PD-4 | should | plan §5 "Annulla = salvare i testi di prima"; `ConflictDialog` "la tua bozza resta copiabile" | Dopo "Annulla" del conflitto il modulo ricarica la versione dell'altro: la bozza dell'utente sparirebbe, contro quello che il dialogo promette. | Si perde testo scritto. | Tenere la bozza in `<details>` "La tua bozza" con campi `readOnly` sotto il modulo (design §1.10). Stato nel componente `EmailTextForm` (T11), niente nel server. | | ❌ |
| PD-5 | should | plan "Cosa serve dal design" 4, AC9 | "Se i testi sono già i predefiniti il comando non c'è": non è chiaro se conta il salvato o la bozza. | Un partner che ha cambiato solo la bozza non vedrebbe il comando (e un `modified` calcolato sulla bozza lo mostrerebbe senza nulla da ripristinare sul server). | Decisione: conta solo il salvato (`modified` di `loadEmailTexts`), e lo stesso valore dell'elenco. Il test di componente copre i due casi. | | ❌ |
| PD-6 | should | brief B11, plan §5 | L'altezza dell'iframe non è definita: con `sandbox="allow-same-origin"` e senza script la si può misurare dal genitore, ma senza misura si ha scorrimento annidato su telefono. | AC15. | T10: altezza = `contentDocument.documentElement.scrollHeight` con `ResizeObserver`, minimo 320 px; test: nessuna barra interna. Se la CSP lo vieta, la prova di T10 torna all'architetto (già nel piano). | | ❌ |
| PD-7 | should | plan §5 `loadEmailTexts` → `{ ready, allowed, items, partnerJoined }` | Mancano `partnerName` (per "Modificato da {partner}" e l'avviso B4) e, per ogni voce, `updatedByIsMe`. | L'elenco dice "da te" o "da {partner}" (AC1). | Aggiungere ai dati `partnerName: string \| null` (ripiego "il tuo partner") e `updatedBy: "me" \| "partner" \| null`, `updatedAt`. | | ❌ |
| PD-8 | should | plan §5 permesso | `allowed` falso: il piano non dice cosa si vede. | Stato richiesto dal coordinatore. | Pannello "Questo spazio è su invito" come `/regali` (design §1.7), `data-testid="email-texts-invite-only"`; vale per elenco, modulo e sicurezza; le azioni rispondono 42501 con il toast del design. Ordine: dati prima (schema vecchio), poi permesso, come `regali/page.tsx`. | | ❌ |
| PD-9 | nit | plan §5, T10 `preview-view.test.tsx` | Le tabs smontano la scheda inattiva (Radix): `EmailPreview` si rimonta ad ogni cambio di scheda e rifà la richiesta. | Richieste inutili; ultimo risultato perso. | Va bene rifarla all'apertura (semplice); nessuna cache. Dichiararlo nel test. | | ❌ |
| PD-10 | nit | Documentation plan | La Guida `opzioni.md` dovrebbe usare gli stessi nomi dei gruppi ("Le puoi riscrivere", "Restano come sono") e dire che anteprima e salvataggio sono separati ("Aggiorna anteprima", "Salva"). | Coerenza Guida/app. | Aggiungere a T13. | | ❌ |

## Più del necessario per due persone
Niente di nuovo: lo stesso layout a schede ovunque, niente tempo reale, niente dialog di conferma sul ripristino. L'unico costo extra è `layout="stacked"` del dialogo (PD-3), necessario per i 320 px.

## Questions for the developer
Nessuna bloccante. Una conferma, risposta proposta: PD-1, cambiare la frase del recupero ("ti scriviamo a breve… posta indesiderata") perché ora l'invio avviene dopo. Il resto lo decide il design.

## Risposte F2 (architect, 2026-12-21)
| ID | Esito | Motivo / dove |
|---|---|---|
| PD-1 | accettata come proposta | È un testo che si vede: domanda D-1 al Gate B, con la tua frase. Se approvata la applica T7. |
| PD-2 | accettata | `PreviewResult`, `kind` di sicurezza e `copy.ts` fissati da T9. |
| PD-3 | accettata | `layout="stacked"` in T11, con `ConflictDialog.tsx` e il suo test. |
| PD-4 | accettata | Bozza copiabile, solo nel client (T11). |
| PD-5 | accettata | Conta solo il salvato. |
| PD-6 | accettata | Altezza misurata, minimo 320 px (T10). |
| PD-7 | accettata | `partnerName`, `updatedBy`, `updatedAt`. |
| PD-8 | accettata | Pannello "su invito", dati prima del permesso. |
| PD-9 | accettata | Nessuna cache. |
| PD-10 | accettata | Riga di `opzioni.md` nel piano della documentazione. |

**Due note su `design.md`, senza modifiche richieste:**
- §1.5, sessione scaduta: il proxy manda a `/accesso` anche il POST dell'azione, quindi nel browser arriva di solito un errore e non `reason: "session"`. T9 prova a distinguerlo; se non si può, il messaggio della sessione vale anche per gli errori di rete.
- §1.5, "Vai ai campi": `EmailPreview` riceve anche `onGoToFields?`.
