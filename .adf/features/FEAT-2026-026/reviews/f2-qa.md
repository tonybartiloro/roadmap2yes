# FEAT-2026-026 — F2, sfida del QA

Nessun AC è senza test; mancano sotto-clausole e il livello giusto per alcune. Le matrici (24 contrasti, 6 scene x 3 istanti) sono proporzionate.

## Bloccanti (3)

**QA-1 — Codice vecchio su schema nuovo (e il contrario) non ha una prova che giri.**
Evidenza: nel test plan "Compatibilità" è una riga. Migrazione e deploy partono insieme e M1 cambia `rsvp_cover`, i `check` di `rsvp_links` e `rsvp_mode`: il codice vecchio fa parse di `rsvp_mode` e legge `rsvp_links`, un gruppo `custom` o un link con `split_id` può farlo cadere.
Proposta:
1. Test differenziale: JSON "dorato" di `rsvp_page`, `rsvp_status`, `rsvp_cover` generato su `main` per ogni modo x bersaglio, in `tests/fixtures/`; dopo M1/M2 identico, con `invitation: null`.
2. `old-client.contract.test.ts` con query e schemi zod congelati da `main`, su dati nuovi (gruppo `custom`, link di invito, prenotazione con `split_id`): non deve lanciare.
3. Codice nuovo su schema vecchio: un passo in `e2e-full`, `supabase db reset --version <prima di M1>`, poi pagina RSVP e `/invitati` sulla build (scheda assente, pagina uguale a oggi). Circa 2 minuti per uscita.

**QA-2 — Privilegi che emergono solo in produzione: nessun test su ogni funzione e tabella nuova.**
Precedente: `service-role-grants.test.ts` (revoca come in produzione); il piano dice solo "service_role non riceve nulla". Le funzioni `SECURITY DEFINER` nuove prendono `execute` per `anon` dai default di Supabase se manca il `revoke`.
Proposta: test su catalogo in `qa_invites_security.test.sql` per tutto ciò che creano le quattro migrazioni: `anon` esegue solo `rsvp_page`; `authenticated` solo `select` (RLS `guests/read`) ed `execute` rifiutato senza `guests/write`; `service_role` nulla. Un caso in `service-role-grants` che esegue pagina pubblica e route email "come in produzione". RLS fra due matrimoni per ogni tabella, anche con `link_id` nullo.

**QA-3 — Regole del database senza caso nominato.** Su Postgres vero (pgTAP, o Vitest come `rsvp.concurrency.test.ts`):
- `rsvp_set_split`: due partner con la stessa versione; persona ripetuta o di altro gruppo, invito vuoto, invito nuovo con una persona; cestino; **solo-party in un invito misto e in uno solo-party** (la parte `wedding` di `invitation` è `null`); Insieme e ritorno; persona aggiunta dopo l'invio.
- Link già mandato su un sottoinsieme: la pagina mostra solo le sue persone, la risposta per un'altra persona del gruppo è rifiutata, regali e limite di 5 seguono l'invito.
- `invite_email_claim`: due richieste insieme = una; limite 300 al margine (299 + due richieste, `claimed` ferma conta); 24 ore al secondo esatto (con `p_now`); due matrimoni non si bloccano; `settle` dopo i 2 minuti (decidere e provare); incerto mai ritentato.
- BR12: "Elimina definitivamente" azzera nome, indirizzo e `message_text` solo di quella persona, toglie la copia rimasta vuota; stesso esito per cascata (gruppo, matrimonio).
- `sent_invites` nel piano non ha `wedding_id`: senza, RLS e cascata del matrimonio non reggono con `link_id` nullo. Verificare in T16.

## Da sistemare (6)

**QA-4 — Animazione: il piano non nomina le difese dai flaky noti.** Mettere in T14:
- Attendere un marcatore (`data-invite="ready"`: font caricati, scena disegnata) e `data-hydrated`; "Apri" solo dopo l'idratazione (prima funziona "Salta", provarlo); mai `waitForTimeout`.
- `reducedMotion` come opzione del contesto, non `emulateMedia` dopo il caricamento; niente `getAnimations()`.
- Locator dentro il contenitore (`getByRole("dialog", { name })`), non sul testo di tutta la pagina: i toast ripetono i nomi.
- Istanti fissi con `draw(t)` da un gancio attivo solo con `E2E_CLOCK`. **Il governatore di qualità (sotto 30 fps carta ferma) va fissato in e2e**: con SwiftShader e 2 worker scenderebbe e il test vedrebbe la carta invece della scena.
- "Non uniforme" dal gancio nello stesso tick, non da screenshot; WebGL perso con `WEBGL_lose_context`; un test di fumo che **fallisce** (non salta) se manca WebGL software.

**QA-5 — Tempo di CI non dichiarato.** Gli spec senza suffisso girano in `mobile` e `desktop`. Scene e GIF in `*.desktop.spec.ts`, in serie; pagina e coppia in `*.mobile`; axe a 320/390 con `setViewportSize`. Tetto nel piano: +5 min `e2e-mobile`, +8 `e2e-full`, +3 `db`. Aggiungere `src/domain/invites` a `test:tz` (date, "ore 16.30", scadenza, 24 ore).

**QA-6 — GIF in CI.** La GIF non vuole H.264 ma il piano la rimanda al Mac (T23/T30). Un e2e desktop crea le 6 GIF con nomi lunghi: ≤ 3 MB, 360x450, terminatore, gira una volta, **primo fotogramma con i nomi e diverso dall'ultimo**. L'H.264 resta fuori da CI (Chromium di Playwright non lo ha): in CI i rami "encoder assente" e "encoder finto senza fotogrammi", anche su `webkit-smoke`. Facoltativo: passo `channel: "chrome"` per un MP4, non bloccante.

**QA-7 — Il non testabile non ha proprietario né data.** Creare `manual-checks.md`: AC, dispositivo, passa se, chi, quando, esito. Voci: video + testo copiato in WhatsApp e Telegram su iPhone e Android veri; Annulla della condivisione; `isConfigSupported` falso positivo in Safari; GIF e primo fotogramma in Gmail, Apple Mail, Outlook; pagina in Safari iOS e nei browser interni; 30 fps; 2 s su 4G. Gate: prima di accendere l'interruttore e prima di "Manda a tutti", esito in `log.md`. Il merge a interruttore spento è accettabile (D-C).

**QA-8 — Sotto-clausole senza test nominato.**
- AC6: risposta già data (anche della coppia), risposte chiuse, `?esito`, ritorno dalla lista nozze, Indietro, focus sul titolo.
- AC8: `headers.test.ts` esteso (noindex, no-store, titolo senza nomi) e nessuna richiesta fuori origine; chiavi esatte anche per link-persona.
- AC4: fuori dall'app l'ordine cambia, dentro no.
- AC9: rotta "prova" senza sessione = neutra; "Mandami una prova" non scrive righe; 60 s con orologio finto.
- AC13: funzione pura degli esclusi (5 motivi, conteggi) con tabella; "Manda N email" = ciò che parte.
- AC14: MIME vero in Mailpit (testo, html, `cid`, un solo destinatario, nessun `Cc`, indirizzo doppio = una, "Aggiornato: ", riga fissa).
- NFR: lampeggi ≤ 3/s (calcolo puro sulle scene), 320 px senza scroll orizzontale.

**QA-9 — Log.** Estendere `rsvp.logs.test.ts`: nessun nome, indirizzo o token in log e audit.

## Casi limite per invitati veri (aggiungere a `layoutNames`, `rsvp_cover`, "Da rimandare")
- "Marco e Marco"; nome senza spazi molto lungo a 320 px; "Łukasz", "Zoë", "D'Amico" nella GIF (Italiana senza "Ł").
- Gruppo con tutte le persone nel cestino o tutte "No"; link revocato o "Nuovo link" dopo l'email (pagina neutra).
- `?invito=party` senza solo-party; doppio tocco su "Manda l'invito" (una condivisione, un "Condiviso").
- Stesso indirizzo in due inviti (due email) e con maiuscole diverse (una).
- Data a mezzanotte, UTC contro Roma, scadenza "oggi"; WebView senza WebGL: carta ferma con "Rispondi".

## Riepilogo
Bloccanti 3, da sistemare 6, note 0. AC senza test: nessuno; sotto-clausole scoperte in AC4, AC6, AC8, AC9, AC13, AC14.

## Risposte F2 (architect, 2026-12-22)
- QA-1: accettata. T0 prende i risultati da `main` prima di M1; client vecchio congelato e schema vecchio in T13, quest'ultimo in `e2e-full`.
- QA-2: accettata, con una correzione: `anon` non esegue nulla, nemmeno `rsvp_page` (è solo di `service_role`). Test da catalogo e "come in produzione" in T13.
- QA-3: accettata. `wedding_id` in ogni tabella nuova; casi nel test plan. L'esito dopo i 2 minuti è ammesso: vince quello vero. La cascata del matrimonio non esiste nell'app (nessuna FK la prevede); cancellare un gruppo non tocca le copie, perché le persone restano.
- QA-4: accettata (Test plan, Scene; ganci in T9).
- QA-5: accettata, con i tetti proposti e la regola "se si supera, alla notturna".
- QA-6: accettata in parte: due GIF per PR in `e2e-full` e tutte e 6 nella notturna, per restare nel tetto di QA-5. Il passo facoltativo con Chrome non c'è: i video veri si provano su Mac.
- QA-7: accettata: `manual-checks.md` in T14, obbligatorio prima di accendere e prima di "Manda a tutti".
- QA-8: accettata, tranne "prova senza sessione = neutra": la pagina di prova è pubblica e contiene solo dati di esempio (P9); si prova che non legga né scriva nulla.
- QA-9: accettata (T13, Integration). Casi limite: aggiunti al test plan.
