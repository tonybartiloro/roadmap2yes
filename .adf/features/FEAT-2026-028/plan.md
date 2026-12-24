# FEAT-2026-028 — Save the date animato: implementation plan

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (approved 2026-12-24) | N/A: componenti e regole di FEAT-2026-026 | S | approved 2026-12-24 |

## Critical points
| Area | What changes | Cost / risk | Reversible? |
|---|---|---|---|
| New services and infrastructure | none | zero spese | — |
| New dependencies | none | — | — |
| Data model and migrations | Una tabella nuova, `sent_save_the_dates` (una riga per invio), e tre funzioni nuove. Nessuna riga, colonna o funzione esistente cambia | basso | codice sì (Instant Rollback); la tabella resta, inutilizzata |
| Security and personal data | Si conservano nomi degli sposi, data, comune, stile, testi, chi e quando. **Nessun dato di invitati**, salvo un nome scritto a mano nel messaggio. Legge chi ha `guests/read`; niente audit né Novità; `anon` e `service_role` nulla | basso | sì |
| Impact on the rest of the system | Le scene degli inviti non si toccano. Piccole aggiunte facoltative a componenti condivisi, con i valori di oggi come predefinito | basso, coperto dai test esistenti | sì |
| Irreversible operations | "Annulla" cancella la riga dell'invio (solo storico nuovo). Il messaggio partito non si ritira (BR6) | — | no, voluto |

## Current state
- **Comune.** È un campo suo: `decision_options.comune`, facoltativo, 80 caratteri (`20261201200000_decisions_timeline.sql:61`), scritto nella scheda della location (`OptionFormSheet.tsx`, "Comune"). `loadInvites` lo legge già e lo unisce al nome (`invites/data.ts`, `placeLabel`). Non si ricava nulla da un indirizzo.
- **Le sei scene leggono solo `InviteLines`** (`scene/text.ts`, `inviteLines`):

| Manca | Che cosa succede oggi |
|---|---|
| Nomi | Con `names: []` nulla si rompe, ma restano vuoti l'etichetta della busta (`envelope.ts:311`), il cartellino iniziale (`roses.ts:139`, `rings.ts:212`, `champagne.ts:227`, `lights.ts:256`) e la prima riga della carta |
| Ora | Già gestita: `lines.time` nullo, il luogo sale (`cardFlow`) |
| Link | Mai disegnato: sta solo nel messaggio |
| Comune | `placeText` vuoto non disegna nulla sul canvas (`pen.venue`). La carta ferma lascia un `<p>` vuoto (`InviteCard.tsx:114`) |

- **Video e condivisione** (`files/runner.ts`, `files/share.ts`) ricevono un `InviteContent` e un `SendMark`: non sanno nulla di link o invitati.
- **Tappa.** "Elimina" con Annulla è `remove` di `PercorsoScreen`; una tappa eliminata non viene riproposta (`domain/timeline/suggestions.ts`). Si completa con `setTaskStatusAction`.
- **Rilascio.** `migrate.yml` applica le migrazioni al merge su `main`, **in parallelo** al deploy di Vercel: nessun ordine garantito.

## Solution
**1. Cartolina: "Save the date" al posto dei nomi.** `saveTheDateContent(card)` chiama `buildInviteContent` senza persone e poi imposta `names: ["Save the date"]`, frase risolta, `timeText: null`, `placeText: comune ?? ""`. Percorre lo stesso codice di un invito con un nome solo: "Save the date" è sull'etichetta chiusa e in testa alla carta, in tutte e sei le scene. `scene/**`, `content.ts`, `texts.ts` e `layout.ts` **non si modificano**: è la garanzia che nessun pixel degli inviti cambia. Unico ritocco: `InviteCard` non rende il `<p>` del luogo se è vuoto (negli inviti non lo è mai).

**2. Regole pure** in `src/domain/invites/save-the-date.ts`:
- testi predefiniti (BR1), con la variante senza `{luogo}` e il prefisso di AC10. Controlli: `cleanInviteText` più il rifiuto di `{nomi}`, `{vi}`, `{ora}` e di un link personale `/rsvp/…`;
- testi di partenza (AC4). Se l'ultimo invio usava un testo predefinito, in qualunque variante, si riparte dal predefinito **di oggi**; altrimenti dal testo mandato, tolto il vecchio prefisso. Con l'avviso attivo si mette il prefisso, se ci sta nei 500 caratteri;
- elenco per versione (AC7), dai dati già in pagina: `guestsBesidesSpouses`, `partyOnly`, nome del gruppo.

**3. Dati (una migrazione).** `20261226100000_save_the_date.sql`: il numero deve superare `20261225100000`, già in produzione.
- `sent_save_the_dates`: `id`, `wedding_id`, `channel` (`video | message`), `event`, `style`, `palette`, `couple text[]`, `date not null`, `town` (nullo o 1-80), `phrase` (≤ 90) e `message` (≤ 500) come modelli con i segnaposto, `sent_at`, `sent_by`. Stessi check di `sent_invites` per stile ed evento, colori e sposi.
- `save_the_date_mark_sent(p_id uuid, p_card jsonb) → { id, sent_at }`: DEFINER, `guests/write`, matrimonio del chiamante. Riusa `private.invite_text_clean`. L'`id` nasce sul telefono: `on conflict (id) do nothing`, quindi riprovare dopo una risposta persa non raddoppia. Tetto 500 per matrimonio, sotto lock. Errori: `forbidden`, `invalid_card`, `too_many_sent`.
- `save_the_date_unmark_sent(p_id) → { removed }`: cancella quell'invio. Una funzione privata fa i controlli della cartolina.
- RLS attiva; `revoke all` da `public, anon, authenticated, service_role`, poi solo `select` ed `execute` ad `authenticated`. Nessun trigger di audit.
- **"Stessa identica cartolina" (AC9)** è una regola di lettura: ogni invio è una riga, e l'app raggruppa quelle uguali in canale, versione, stile, colori, sposi, data, comune e testi, mostrando "dal 3 al 5 marzo". In SQL non serve nessun `update`. **"Annulla" toglie l'ultimo invio del gruppo**: "dal 3 al 5 marzo" torna "3 marzo", poi la riga sparisce.

**4. Segno dopo la condivisione.** Negli inviti si scrive prima, perché il link deve aprirsi subito. Qui non c'è link: `done()` scrive (condivisione completata o incerta), `cancel()` non fa nulla, `cancelLate()` toglie. Se la scrittura fallisce: messaggio e "Riprova" con lo stesso `id`.

**5. Confronto di AC10.** Per ogni versione conta l'ultimo invio, di qualunque canale. Avviso se la data è diversa o non più fissata, oppure se la cartolina aveva un comune e oggi è diverso o manca. Comuni ripuliti con `cleanName`, come in `resendReasons`. Se la cartolina **non aveva** il comune, sceglierlo dopo non è un cambio. Il testo dice il dato cambiato ("diceva 12 giugno 2027", "diceva Fiesole"). Stile, testi e ordine degli sposi non contano.

**6. Foglio** (`src/features/invites/save-the-date/`), aperto dal Riepilogo degli Inviti ("Prepara il save the date", "Facoltativo") o dalla tappa, con `/invitati?scheda=save-the-date` (il parametro si toglie alla chiusura).
- Riusa `StylePicker`, `EventSwitch`, `PhraseField`, `InvitePreview`, `shareVideo`, `shareText`, `downloadVideo`. Da `SendInviteSheet` si **estrae** in `couple/VideoBlock.tsx` il blocco del video (`useVideo`, avanzamento), usato da entrambi: niente foglio duplicato.
- Il video parte con "Prepara il video": mentre si scelgono stile e frase l'anteprima resta viva. Cambiare stile o frase lo scarta; il messaggio no. Il file si chiama `save-the-date.mp4`.
- **BR4:** i dati si rileggono all'apertura, quando la pagina torna in vista e ogni 30 secondi; se cambiano, il file si scarta e si rifà. La condivisione deve partire nel tocco, senza attese: resta una finestra di 30 secondi al massimo, in cui l'archivio registra ciò che è partito davvero e l'avviso di AC10 compare alla rilettura.
- Chi ha solo lettura vede anteprima e cartoline mandate. Senza permesso sulle tappe la proposta di AC11 non c'è.

**7. Tappa.** In `TaskSheet`, solo per `save-the-date`: link "Prepara il save the date" e, se è da fare e non in anteprima, "Non lo mandiamo", che chiama lo stesso `onDelete` di Elimina.

**8. Codice e schema non allineati.** Codice nuovo su schema vecchio: la lettura risponde "non migrato" e la scheda Inviti resta quella di oggi. Codice vecchio, o una pagina rimasta aperta, su schema nuovo: ignora la tabella.

## Alternatives considered
| Option | Pros | Cons | Why not |
|---|---|---|---|
| Riusare `sent_invites` con un nuovo `event` | nessuna tabella | cambia vincoli e funzioni in uso; entra in "Mandati" e "Da rimandare" | viola AC8 e "solo additiva" |
| Una riga aggiornata a ogni rinvio | corrisponde alla lettera di AC9 | serve lo stato precedente per Annulla e per i due partner insieme | più SQL, stesso risultato a schermo |
| Scene con `names: []` e un titolo a parte | — | sei scene da cambiare e riprovare | rischio sugli inviti, più tempo |

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| L'estrazione di `VideoBlock` rompe "Manda l'invito" | bassa | alto | nessun cambio di comportamento; `SendInviteSheet.test.tsx` ed e2e chat verdi **senza modificarli** |
| Il telefono chiude la pagina durante la condivisione: manca la riga | bassa | basso | il messaggio è partito comunque; si può rimandare |
| Comune non compilato nella location | media | basso | la riga non c'è; il foglio lo dice con "Vai a Scelte", senza bloccare |
| Poco tempo prima della scadenza | media | medio | si toglie prima AC10 (punto 5 e prefisso), poi AC7; mai AC5, AC8, AC9 |

## Steps
| Step | Tasks | What the developer can see or check at the end |
|---|---|---|
| S1 | T1-T4 | In locale, con Jolanda e Tito: foglio, video, invio, archivio, tappa |

## Tasks
T1 e T2 in parallelo; poi T3; poi T4.

| # | Task | Owner | Files (owned) | Depends on | AC |
|---|---|---|---|---|---|
| T1 | Migrazione, pgTAP, tipi, righe nuove nelle matrici di sicurezza; pulsanti della tappa | developer | `supabase/migrations/20261226100000_save_the_date.sql`, `supabase/tests/{save_the_date,qa_catalog_matrix,qa_cross_wedding}.test.sql`, `database.types.ts`, `features/timeline/{TaskSheet.tsx,links.ts,PercorsoScreen.test.tsx}` | — | AC1 (tappa), AC8, AC9, AC13, BR5 |
| T2 | Regole pure e loro test. Aggiunte ai componenti condivisi: luogo vuoto; pulsanti dei segnaposto e "Salva" facoltativi in `PhraseField`; etichetta in `EventSwitch` e `InvitePreview`; estrazione di `VideoBlock` | developer | `domain/invites/{save-the-date.ts,save-the-date.test.ts,index.ts}`, `invites/public/{InviteCard.tsx,InviteCard.test.tsx}`, `invites/couple/{PhraseField,StylePicker,InvitePreview,SendInviteSheet,VideoBlock}.tsx` | — | AC2, AC4, AC7, AC10, BR1 |
| T3 | Lettura, azioni, foglio, archivio, punto d'ingresso e avviso; apertura dall'indirizzo; proposta di AC11 | developer | `invites/save-the-date/**`, `invites/data.ts` (solo estrarre la lettura di data e location), `invites/couple/{InvitesTab.tsx,InvitesTab.test.tsx}`, `guests/GuestsScreen.tsx`, `app/(app)/invitati/{page.tsx,page.test.tsx}` | T1, T2 | AC1, AC3-AC7, AC9-AC12, BR2-BR4 |
| T4 | E2E e controllo a vista delle sei cartoline; documentazione | qa-engineer; technical-writer per `docs/` | `e2e/save-the-date.spec.ts`, `e2e/inviti.old-schema-3.spec.ts` (una verifica in più), `docs/**` | T3 | AC5, AC6, AC8, AC12, AC13 |

## Test plan
| Level | What | Cases (incl. edge cases) | AC covered | Owner |
|---|---|---|---|---|
| Unit | Regole pure | quattro testi predefiniti; senza comune; `{ora}` e `{nomi}` rifiutati; 90 e 500 caratteri; un solo sposo; ripartenza da testo predefinito, a mano e con prefisso; gruppo misto, cestino, sposi; raggruppamento; confronto: data tolta, comune aggiunto dopo, dato riportato com'era | AC2, AC4, AC7, AC9, AC10 | developer |
| Unit | Inviti invariati | HTML di `InviteCard` identico a prima nei sei stili (istantanea presa **prima** del ritocco); nessuna modifica in `scene/**` | AC8 | developer |
| Unit | Foglio e schede | versioni disponibili; `invite_settings` mai scritte; senza data e senza sposi; sola lettura; condivisione completata, annullata, incerta e annullata tardi; scrittura fallita e "Riprova"; tappa fatta, eliminata, conflitto; "Non lo mandiamo" con Annulla; dato cambiato a foglio aperto | AC1, AC3-AC6, AC9-AC13, BR2, BR4 | developer |
| pgTAP | Tabella e funzioni | stesso `id` due volte = una riga; annulla; cartolina non valida; tetto; altro matrimonio, sola lettura, `anon`, `service_role`; audit vuoto | AC9, BR5 | developer |
| pgTAP | **Prova di AC8** | impronta di tutte le righe di `rsvp_links`, `sent_invites` e `sent_invite_people` uguale prima e dopo invio, rinvio e annulla | AC8 | developer |
| E2E | Percorso intero, `mobile` 360 px e `desktop` 1280 px | tappa → foglio → video → condivisione → riga → "Com'era" → Annulla; "Scarica il video" e "L'ho mandato"; "riduci movimento"; axe, 320 px senza scorrimento, bersagli ≥ 44 px | AC1, AC5, AC6, AC9 | qa-engineer |
| E2E | **Prova di AC12** | senza save the date, l'invito parte con gli stessi passi e la stessa riga dei numeri; gli e2e degli inviti passano senza modifiche | AC8, AC12 | qa-engineer |
| E2E | Schema vecchio | scheda Inviti senza il punto d'ingresso, nessun errore | — | qa-engineer |
| A vista | Sei stili, matrimonio e party | primo fotogramma e cartolina finale, con e senza comune | AC2, AC5 | qa-engineer |

Tutto in locale, con Jolanda, Tito, Anna, Luca, Marta e Paolo.

## Documentation plan
| Type | Destination | What changes |
|---|---|---|
| Functional | `docs/functional/inviti.md` | Sezione "Save the date": facoltativo, le due versioni, invio, archivio, prova BR7, "l'app non sa a chi è arrivata" |
| Functional | `docs/functional/percorso.md` | I due pulsanti della tappa |
| Technical | `modello-dati.md`, `sicurezza.md`, `ambienti-e-rilascio.md` | Tabella e funzioni, accessi, lista di controllo del rilascio |
| ADR | — | Non serve: applica ADR-0012 e ADR-0013 (dati e non file, disegno sul telefono) |

## Release plan
- Path: PR → CI verde con `e2e-full` → Gate C → merge · merge deploys production: **yes**
- Order: migrazione e deploy insieme; ogni ordine va bene (Solution 8). Si segue `migrate` fino al verde. L'anteprima della PR non ha la migrazione: lì il punto d'ingresso non compare, la prova si fa in locale.
- Feature flag: none
- Rollback: Instant Rollback di Vercel, mai SQL in produzione. La tabella resta e le righe riappaiono con il codice nuovo.
- Post-deploy checks (sola lettura): Invitati si apre, numeri di "Mandati" e "Da mandare" come prima del merge, un link già mandato apre la stessa pagina, nessun errore nei log. Poi la coppia fa la prova BR7 dal proprio telefono.

## Decisions
| # | Decision | By | Date |
|---|---|---|---|
| P1 | "Annulla" toglie l'ultimo invio del gruppo, non tutta la storia della cartolina | architect, accettata dal coordinatore | 2026-12-24 |
| P2 | Un comune scelto **dopo** l'invio non fa comparire l'avviso | architect, accettata dal coordinatore | 2026-12-24 |
| P3 | Chiudere il foglio senza mandare **non** perde i testi: la bozza resta sul telefono con il meccanismo già usato da `TaskForm` (`draftKey`), per versione, e si cancella dopo un invio o "Torna al testo predefinito" | coordinatore | 2026-12-24 |

## Change log
| Date | Change | Why | Approved by |
|---|---|---|---|

## Outcome

- Online dal 2026-12-24 con la PR #44 (squash 301d6df), sì esplicito. Migrazione `20261226100000_save_the_date.sql` applicata da `migrate`, deploy riuscito, nessun errore a runtime nei primi minuti.
- Dati di produzione: conteggio e impronta di ogni tabella uguali prima e dopo; tabella nuova vuota; permessi come da piano (solo la sessione della coppia legge e chiama le funzioni).
- Scheda aperta in produzione in sola lettura: cartolina, stili e testi giusti.
- Aperto: telefono vero e WhatsApp (BR7), a cura della coppia. Città scelta dopo l'invio: nessun avviso.
