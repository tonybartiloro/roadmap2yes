# FEAT-2026-021 — decision log

## F0 intake — 2026-12-22
- Richiesta: seguito di FEAT-2026-020 (QA-3). Lo sviluppatore, alla domanda se cominciare dai moduli o dal controllo settimanale: "Entrambi". Il controllo settimanale è un lavoro a parte.
- Tipo bugfix, taglia S: nessuna migrazione, nessuna dipendenza, nessuna scelta di prodotto. Team: coordinatore (sviluppo), revisore.

## Causa e misura
- Prova temporanea su 28 aperture di pagina con gli script trattenuti: per ogni campo dell'HTML del server, confronto fra testo scritto e stato di React.
- Colpiti: RSVP (scelte, preferenze e nota sparivano del tutto), accesso del partner e inviti, `/invito/[token]`, `/auth/conferma`, account, nota nello storico di una scelta, ricerca invitati, e la textarea dei testi delle email (la correzione di FEAT-2026-020 non bastava: React riporta al testo del server una `<textarea>` che ne ha uno).
- Non colpiti, montati dopo il caricamento: `SettingsForm`, `PersonForm` e onboarding (`Drafted`), `TaskForm`, `LinkSheet` e gli altri fogli e dialoghi.
- Lasciato: un tocco su "Elenco/Sala" prima del caricamento torna indietro. Non si perde nessun dato.

## F3 build — 2026-12-22
- Hook comune `useEarlyInput`; `PeopleForm` riusa `parseAnswers`. Tolte le due copie locali in `LoginForm` ed `EmailTextForm`.
- Regressioni e2e rosse 5/5 sulla build precedente, verdi 15/15 con la correzione.
- Review code-1 approvata (0 bloccanti). Corretti: `autoComplete="off"` sui testi delle email (un ripristino del browser poteva coprire il testo più recente del partner), copia anticipata solo per le textarea (mai un codice di accesso), attesa di tutti i campi in `beforeHydration`. Non aggiunti i test per confini Suspense in ritardo ed errore senza JavaScript: casi rari, nessun difetto trovato.

- Verifica: e2e completa 709 pass e 36 saltati prima delle correzioni di review; dopo, rilanciati i file toccati (62) e WebKit (13), `adf verify` pass su cf9242f. PR e merge in attesa del sì dello sviluppatore.

## F5 — 2026-12-22
- Gate C: lo sviluppatore approva PR e merge in produzione a CI verde ("Si entrambe").
- CI 1 (run 50999950532): `checks` rosso senza test falliti: un timer di sonner (200 ms) scattava dopo la chiusura di jsdom in `form.test.tsx`. Riprodotto; `waitForToastTimers` nei 7 file con `<Toaster />`.
- CI 1, e2e-full: un test di R-16 (sessione scaduta) cercava un testo presente in due avvisi e in locale passava senza vedere quello dell'anteprima; ora cerca quello giusto.
- CI 2 (run 51006774369) tutta verde. Merge cceb522 (PR #31), deploy dpl_2SnybYeXpm2AAjPdRtGNqhcYosh5.
