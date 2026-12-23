# FEAT-2026-026 — Inviti digitali animati: piano di implementazione

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (corretto al Gate B) | design.md (F2) | L | corretto con la configurazione delle email nell'app, 2026-12-22 |

## Critical points

**In breve.** Quattro uscite, ognuna con il suo rilascio: servizio email, pagina, chat, email agli invitati. L'invito si disegna nel telefono o nel computer di chi lo apre o lo manda: nessun file con i nomi sul server. Un invitato vede l'invito animato **solo da quando glielo mandate**; i link mandati prima aprono la pagina di oggi.

| Area | Cosa cambia | Costo / rischio | Reversibile? |
|---|---|---|---|
| Servizi | Nessuno obbligatorio. Gmail oppure Resend con un dominio vostro: si sceglie **nell'app**, in Opzioni → Servizio email, e si cambia quando volete. Su Vercel non c'è niente da fare | Gmail e Resend gratuito: 0 €. Il dominio si paga | sì |
| Password delle email | La password per le app di Google o la chiave di Resend si scrive nell'app e resta nel database **cifrata**, con una chiave ricavata da un segreto che sta solo su Vercel e c'è già (`RSVP_LINK_SECRET`). Nessuno la rivede, neanche voi; per cambiarla serve il vostro codice d'accesso | Una copia del database non basta a leggerla; con anche i segreti di Vercel sì, e si revoca da Google o Resend. Se quel segreto cambia, la riscrivete | sì |
| Email accese dall'uscita 1 | Con un servizio acceso partono anche promemoria, riepilogo, invito al partner e "Hai dimenticato il codice?" | Se si guasta, il recupero non arriva: l'app avvisa e resta il codice temporaneo dato dall'altro partner | sì |
| Programmi di terzi nuovi (gratuiti, licenza MIT) | uscita 2: `three` per l'animazione (circa 200 KB, scaricati solo da chi la vede) · uscita 3: `mp4-muxer` per il video · uscita 4: `gifenc` per l'animazione nell'email · solo per lo sviluppo: `@types/three` | `mp4-muxer` non è più aggiornato e `gifenc` è fermo dal 2022: versione fissa, provata in Chrome e Safari | sì |
| Dati | Cinque aggiornamenti del database che aggiungono e basta. I link già mandati restano validi | Un aggiornamento applicato si corregge solo con uno nuovo | codice sì, database solo in avanti |
| Dati personali | Per ogni invito mandato si conservano nomi di battesimo, indirizzo usato, testi, stile, data, ora, luogo. Nessuna scadenza | "Elimina definitivamente" toglie nome e indirizzo da ogni copia | cancellazione: **no** |
| Copie fuori dall'app | Video ed email restano nelle chat e nelle caselle; l'email anche nella posta inviata di Gmail, oppure 30 giorni negli archivi di Resend | L'app non può ritirarle | **no** |
| Limiti | Email agli invitati in 24 ore: 300 con Gmail, 80 con Resend gratuito (100 al giorno, promemoria compresi). Il numero si cambia nella pagina, fino a 400 con Gmail e a 1000 con Resend a pagamento | Troppi messaggi simili, o a indirizzi sbagliati, possono finire nello spam o far sospendere gli invii: prima pochi | sì |
| Resto dell'app | Cambiano pagina delle risposte, elenco Invitati, regali prenotati (seguono il singolo invito) e invio delle email | Viene riscritta la regola che decide a chi vale un link | sì |
| Rilascio e freno d'emergenza | Ogni merge va in produzione, **senza interruttore**: dall'uscita 2 ogni link che mandate apre l'invito | Se l'invito ha un problema la pagina mostra la carta ferma o torna da sola a quella di oggi; per un guasto serio si torna alla versione precedente del sito | sì |

**Domande aperte:** nessuna.

## Current state
- **Link.** Vale per un gruppo oppure per una persona (`20261203100000_rsvp.sql:31-59`). Chi copre lo decide solo `private.rsvp_cover` (ultima versione `20261208200000_sposi_testimoni.sql:630`). Stessa regola in TypeScript: `recipientsOf` (`src/features/rsvp/view.ts:105`).
- **Ordine delle persone.** La pagina usa `created_at, id`, ma una famiglia inserita insieme ha lo stesso `created_at` (`20261210100000_party_only.sql:426-449`): ordine casuale.
- **Pagina.** `rsvp_page` restituisce un insieme chiuso di chiavi (`20261219100000_gift_reservations.sql:249-290`); `pickPage` ignora le sconosciute (`src/features/rsvp/public-rpc.ts:145`).
- **Invio.** Messaggio modificabile; "Condiviso" si scrive **dopo** l'azione (`ShareActions.tsx:63-74`).
- **Email.** Servizio e credenziali solo da variabili (`src/lib/app-config.ts:58`); `emailEnabled()` e `getEmailSender()` sono sincrone (`src/lib/email/index.ts:21,45`) e cinque pagine leggono `readEmailConfig()` da sole. In produzione sono spente. Niente allegati (`types.ts:6`); ogni 5xx di Gmail è uguale (`gmail.ts:66-71`); un errore di rete di Resend è "riprovabile" (`resend.ts:50`).
- **Caratteri.** Il controllo somma tutti i file di una famiglia (`scripts/check-font-budget.ts:78`) e Cormorant Garamond è già di un tema.

## Solution

### 0. Servizio email (uscita 1)
**M0 `20261222200000_email_service.sql`**
- `email_services (id, wedding_id, service gmail|resend, address, sender_name, reply_to, guest_daily_cap, secret_box, secret_saved_at/by, tested_at, is_active, failed_code, failed_at, version, audit)`, una riga per servizio: cambiando strada i dati dell'altra restano. Indice unico su `is_active`: **un solo servizio acceso per installazione**.
- Area `email_service` per `partner`. `authenticated` legge le colonne **tranne `secret_box`**, negata a ogni ruolo. Audit senza segreto, indirizzi e nomi; Novità non legge la tabella.
- Scritture (`authenticated`, `SECURITY DEFINER`): `email_service_save(p_service, p_expected_version, p_fields, p_secret | null, p_tested)`, dove `null` tiene il segreto e un indirizzo nuovo vuole la prova; `email_service_activate(p_service | null, p_expected_active | null)`, con prova di meno di 24 ore; `email_service_clear(p_service, p_expected_version)`. Errori: `changed_elsewhere` (due partner insieme), `test_needed`, `other_wedding`.
- Solo `service_role`, senza grant sulla tabella: `email_service_read(p_wedding_id | null, p_service | null)` (senza argomenti: quello acceso) e `email_service_report(p_id, p_version, p_code)`, che segna un guasto.

**Segreto** (`src/lib/email/secret-box.ts`, `node:crypto`)
- AES-256-GCM, IV casuale, dati associati = matrimonio + servizio. Chiave: HKDF-SHA256 da `RSVP_LINK_SECRET`, contesto `r2y-email-service:v1`. È in produzione da R-04 e non sta né nel database né su GitHub. Scartati `SUPABASE_SECRET_KEY`, che apre anche il database ed è su GitHub, e `CRON_SECRET`, che viaggia in rete.
- **Se si ruota:** il segreto salvato non si legge più, le email si fermano, pagina e Home chiedono di riscriverlo. Una copia del database in un altro ambiente non può mandare nulla.
- Entra da una server action e non torna mai: né nello stato del modulo, né negli errori, né in `use-form-draft`. `next dev` scrive gli argomenti delle action nel terminale: `logging.serverFunctions: false`.
- **Codice d'accesso** (`verifyCurrentCode`, con il suo limitatore) solo per una password o chiave nuova: con una sessione rubata si potrebbe mettere il proprio Resend e leggere il link di recupero dell'altro partner. Chi chiama le RPC senza l'app non sa cifrare: può solo spegnere, non dirottare il recupero.

**Lettura** (`src/lib/email/service.ts`)
- `loadEmailService(): Promise<{ state: "on"|"off"|"unknown", source: "env"|"app", service, problem, replyTo, guestDailyCap, jobDailyCap, sender }>` sostituisce `emailEnabled()` e `getEmailSender()`, che **spariscono**: una Promise dimenticata in un `if` è sempre vera, così invece non compila. Non lancia mai; limite 1,5 s; `cache()` di React nella richiesta, nessuna memoria fra richieste: un cambio vale subito.
- `service-store.ts`, **settimo ambito** della chiave segreta: solo le due RPC, con regola ESLint e test sul sorgente come `recovery.ts`.
- **Precedenza:** `EMAIL_TRANSPORT=smtp` (locale e CI) o `none` (tutto spento) vincono e la pagina è in sola lettura; altrimenti vale l'app.
- **Database lento o fermo (`unknown`).** *Accesso:* il modulo c'è sempre; il recupero resta visibile e l'azione rilegge: se fallisce dice "riprova", uguale per ogni indirizzo. *Recupero dopo la risposta:* non parte nulla, codice nei log. *Pagine:* mai "le email sono spente". *Job:* nessuna prenotazione, heartbeat scritto, esecuzione fallita: il controllo settimanale se ne accorge, anche con il segreto illeggibile.
- **Non restare chiusi fuori.** I dati nuovi si salvano solo **dopo** una prova accettata: con una password sbagliata resta in uso quella di prima. Un accesso rifiutato in un invio qualunque (`gmail_auth_failed`, Resend 401 e 403) segna il guasto e avvisa in Home. Restano codice temporaneo e pannello di Supabase.
- **Limiti.** I massimi degli inviti (400 e 1000) li controlla il database; il campo compare con l'uscita 4. Job: 50 al giorno, **20 con Resend**, così 80 + 20 sta nei 100 gratuiti; oggi ne servono al più 4.
- **Una coppia per installazione**, come oggi: un secondo matrimonio nasce solo cambiando `R2Y_BOOTSTRAP_EMAIL`; non può accendere un servizio suo (`other_wedding`) e le sue email partirebbero da quello acceso, come con le variabili.

### 1. Dati
Regole comuni: `wedding_id` in ogni tabella nuova, RLS attiva; `authenticated` ha solo `select` con `guests/read`; ogni scrittura passa da RPC `SECURITY DEFINER` con `guests/write`. Ogni funzione nuova: `revoke all` da tutti i ruoli, poi il solo grant che serve. Da M1 a M4 `anon` e `service_role` **non ricevono nulla di nuovo**: `rsvp_page` resta solo di `service_role`, la route delle email usa il client dell'utente.

**M1 `20261223100000_rsvp_splits.sql` (uscita 2)**
- `guest_groups.rsvp_mode` accetta anche `custom` ("Scegli tu").
- `rsvp_splits (id, wedding_id, group_id, origin_guest_id | null, removed_at, audit)`: un invito di un gruppo, con **identità stabile** (BR15). `rsvp_split_people (guest_id PK, split_id, wedding_id)`: una persona in un solo invito, per costruzione.
- `rsvp_links.split_id` e `gift_reservations.split_id`; i due `check` diventano "esattamente uno fra gruppo, persona, invito", con indici unici parziali.
- **Copertura in `custom`:** il link di un invito vale per le sue persone vive ancora nel gruppo; il link di persona vale per chi è "a sé". Gli altri modi non cambiano.
- **Chi raggiunge una persona sola non le spegne il link.** Se Leo entra nell'invito di Sofia, che era a sé, il nuovo invito nasce con `origin_guest_id = Sofia` e **usa ancora il link di Sofia**, regali compresi. Resta così anche se poi Sofia ne esce; se lascia il gruppo, il link segue lei.
- `rsvp_set_split(p_group_id, p_expected_version, p_mode, p_splits jsonb) → { version, splits }`, con `p_splits = [{ id | null, origin_guest_id | null, guest_ids }]`, sulla versione del gruppo (BR13). Errori: `group_changed`, `invalid_split`.
  - Un id che manca = invito tolto: `removed_at`, il link si spegne, la storia resta. Cambiare modo non cancella la divisione: ogni modo ritrova i propri link.
  - Una persona sola resta "a sé" con il suo link; se quel link serve già a un invito, il nuovo si salva anche con una persona.
- **Ordine dei nomi.** `rsvp_name_order (guest_id PK, wedding_id, position)`, solo per chi è stato spostato. `rsvp_set_name_order(p_expected uuid[], p_order uuid[])` rifiuta con `order_changed`. `private.rsvp_people_order(wedding)` è l'unica regola: posizione scelta, poi adulti, bambini, neonati, poi `created_at`, nome, id. `create_guest_family` dà alle righe un `created_at` crescente. Chi si aggiunge a un invito riordinato va in fondo.
- Riscritte con lo stesso contratto più `split_id`: `rsvp_status` (+ `splits`, `people_order`), `rsvp_create_links`, `rsvp_rotate_link`, `rsvp_link_target`, `gift_live_choices`, `rsvp_gifts_json`, `rsvp_gift_choose`, `gift_reservations_list`, `gift_reservation_restore`.
- I due numeri della conferma vengono da una funzione TypeScript pura, confrontata nei test con `rsvp_cover`.

**M2 `20261223200000_invite_settings.sql` (uscita 2)**
- **Il segno "mandato" (BR16) è una colonna: `rsvp_links.invite_at`**, vuota per tutti i link esistenti. Il segno è del link: "Nuovo link" e un invito nuovo partono senza.
- `rsvp_mark_shared` + `p_invite boolean default false`: con `true` scrive anche `invite_at`, se c'è il nome di uno sposo; il codice vecchio non lo passa e non segna nulla. `previous` lo riporta, quindi `rsvp_unmark_shared` rimette tutto com'era. `rsvp_open_invite(p_link_id)` scrive solo `invite_at`, dove "Condiviso" arriva dopo, con "L'ho mandato".
- `rsvp_status`: ogni link ha `invite_at`; con `shared_at` e senza `invite_at` è "Condiviso il {data}, senza invito" (AC19).
- `invite_settings` (nessuna riga = predefiniti): `wedding_style`, `wedding_palette`, `party_style`, `party_palette` (1-4), `ceremony_time`, `party_time`, `first_partner`, `version`. Audit completo: non sono dati personali.
- `invite_texts (wedding_id, event, field, value, version)`, `field` = `phrase | subject | email | chat`; vuoto = predefinito. Regole di BR5 in TypeScript e in un trigger, con casi condivisi. Audit senza `value`.
- `rsvp_page` + chiave `invitation`: **`null` se il link non ha il segno** o manca il nome di entrambi gli sposi. Altrimenti `{ first, people, wedding: Part | null, party: Part | null }`; `people` = id già presenti nella pagina, nell'ordine dei nomi; `Part = { style, palette, phrase | null, time | null }`. Chi è solo al party non riceve la parte del matrimonio, e viceversa.

**M3 `…_invites_sent.sql` (uscita 3)**
- `sent_invites (id, wedding_id, link_id | null, channel video|message, event, sent_at, sent_by, style, palette, couple, date, time, place, phrase, message, message_text)`: `message` ha i segnaposto; `message_text` c'è solo se ritoccato a mano, con un segno al posto del link.
- `sent_invite_people (id, wedding_id, sent_id cascata, position, part wedding|party, guest_id | null, first_name, address)`.
- Trigger prima del `DELETE` di una persona: svuota nome, indirizzo e `guest_id` nelle **sue** righe e `message_text` di quelle copie, elimina le copie rimaste senza persone (BR12).
- `invite_prepare(p_link_id, p_now) → { wedding, party }`: dati da disegnare e **impronta** (sha256 in SQL su nomi nell'ordine, sposi, data, ora, luogo, stile, colori, frase). Il browser disegna **solo** da qui.
- `invite_mark_sent(p_link_id, p_channel, p_drawn, p_message, p_message_text, p_now) → { sent_id, previous }`: in una transazione segno, "Condiviso" e copia dei dati disegnati. `invite_unmark_sent(p_sent_id, p_previous)`: solo sull'ultimo invio in chat di quel link; toglie la copia e rimette lo stato di prima. Nessun audit: chi e quando sono nella riga.

**M4 `…_invite_emails.sql` (uscita 4)**
- `sent_invites`: `channel` accetta `email`; colonne `service` (`gmail | resend | smtp`), `status` (`claimed | sent | failed | uncertain`, default `sent`), `reason` (codice chiuso), `claimed_at`, `subject`. Registro separato da `notification_log`, che dopo 15 minuti ritenta: qui sarebbe un doppione.
- `invite_email_claim(p_link_id, p_event, p_guest_id, p_hash, p_after, p_texts, p_service, p_cap, p_now) → { state, send_id, to, updated, … }`, con un blocco per matrimonio:
  1. ricontrolla link, data e impronta (`changed`);
  2. conta le email **di quel servizio** nelle ultime 24 ore, anche `claimed` (`limit` + ora di ripresa);
  3. confronta `p_after`, l'ultimo invio che il partner **ha visto** per quella persona ed evento: se ne esiste un altro risponde `busy` o `already`, quindi nessuno manda due volte;
  4. scrive copia e prenotazione per tutte le persone dell'invito con lo stesso indirizzo (maiuscole ignorate); `updated` = dati cambiati dall'ultimo invio, oggetto "Aggiornato: " (BR11).
- **La prenotazione è già il segno:** `invitation` compare anche se per il link c'è un'email `claimed` o `uncertain`. Se risulta "Non partita" il link torna da solo com'era; "Inviata" scrive segno e "Condiviso".
- `invite_email_settle(p_send_id, p_status, p_reason)`: solo da `claimed`, anche dopo i 2 minuti (l'esito vero vince). Una prenotazione ferma da più di 2 minuti si **legge** come "Non sappiamo se è partita"; nessun job la tocca.

**"Da rimandare" (AC12) e segno unico (AC16)** in una funzione pura (`src/domain/invites/sent.ts`): per ogni persona, l'ultimo video che la comprende o l'ultima email a lei, confrontati con nomi (senza ordine), data, ora e luogo attuali. Vale anche per l'indirizzo cambiato (BR11).

### 2. Pagina pubblica
- **Si estende `rsvp_page`**: una lettura, stesso controllo del link. Con `invitation: null` rende i componenti di oggi, nello stesso ordine, senza importare nulla di nuovo.
- **Ripiego automatico.** `invitation` malformata vale `null`, mai un errore; lo strato sta in un confine d'errore che, se cade, lascia le risposte. Prima c'è la carta ferma (AC7).
- Il server rende lo strato chiuso (busta e nomi) e sotto le risposte. `inert` solo dopo l'idratazione; un `<style>` in `<noscript>` lo trasforma in carta ferma sopra le risposte. "Salta" è un'ancora: funziona anche prima.
- Decide il server: strato solo se nessuno ha risposto, le risposte sono aperte e manca `?esito`. `?invito=party` conta solo se nel link c'è chi è solo al party.
- L'ordine degli sposi si applica alla lettura, solo con `invitation`. Intestazioni, metadati e **CSP invariati** (`next.config.ts:24-41`): l'anteprima è l'animazione viva, non un `<video>`; nessun worker.

### 3. Modulo dell'animazione
- **Cartelle:** `src/domain/invites` (puro) e, in `src/features/invites`, `scene`, `public`, `files`, `couple`.
- **Un solo dato di partenza,** `InviteContent`, per pagina, anteprima, video, GIF e archivio.
- **Colori.** I 24 insiemi di design §4 stanno in `styles.ts`, usati dalla carta ferma (HTML/CSS e SVG inline) e dalle scene; il test di contrasto gira lì. L'ultimo fotogramma del 3D lo giudica il designer.
- **Archivio:** un id di stile o di variante pubblicato non si toglie e non cambia significato.
- **Nomi.** `layoutNames(names, cardWidth, cardHeight, measure) → { size, lines, small }` applica design §2.5 ovunque. Gli altri testi scorrono sotto i nomi; anche l'etichetta della busta va su più righe.
- **Scene.** Porting tipato dalla versione `phone/` del prototipo (`blurred` al posto di `filter`); funzioni pure `update(t, time, camera)`.
- **Contratto:** `createStage(canvas, opts) → { load(content), draw(t, time), resize(), stats(), dispose() }`. Un solo stage vivo per pagina; `dispose` libera tutto, contesto compreso.
- **Caricamento.** `import()` dentro un effetto: motore e la sola scena scelta. Parte appena la busta è visibile; mai con "riduci movimento", senza WebGL o senza un invito mandato.
- **Qualità.** Media su 1 s: sotto 30 fps scende di un gradino (densità 2 → 1,5 → 1 → senza bagliore); sotto 20 all'ultimo gradino, o contesto WebGL perso → carta ferma.
- **Caratteri.** `next/font`, `preload: false`, caricati **con i testi veri** per i glifi estesi. Italiana non ha "Ł": quel testo passa intero a Cormorant.
- **Budget in CI dopo la build:** motore + una scena ≤ 230 KB gzip (misurati 201 KB con tutte e sei); MP4 e GIF in blocchi separati; caratteri dell'invito ≤ 130 KB latin (misurati 87). `check-font-budget` conterà per i temi solo i pesi dichiarati dal tema.

### 4. Mandare dal browser
- **Prima il segno, poi l'uscita (BR16).** Al tocco, nello stesso gestore e senza `await` (`navigator.share` consuma il tocco): copia sincrona del testo (`execCommand("copy")` dentro il foglio), **parte la richiesta che segna**, poi `share(…)`. Vale per Condividi, Copia link, WhatsApp, coda e video.
- **Esiti:** promessa risolta = resta "Condiviso"; `AbortError` o copia fallita = si aspetta la risposta del segno e si annulla con `previous`; pagina chiusa a metà = il segno resta, con "Annulla". Se il segno fallisce si ritenta alla chiusura della condivisione, poi il foglio lo dice. Un secondo tocco è ignorato.
- **Dove i file non si condividono:** "Scarica il video" copia il testo e chiama `rsvp_open_invite`; "Condiviso" e copia in archivio solo con "L'ho mandato".
- **Senza nomi degli sposi** (BR4): messaggio (`whatsappText`), link e pagina di oggi, nessun segno.
- **Video:** H.264 baseline `avc1.42e01f`, 720×900, 30 fps, 4 Mbit/s, ultimi 2 s fermi. Prima **prova l'encoder con 6 fotogrammi veri** e un limite di 1,5 s: `isConfigSupported` in Safari dice sì e poi non esce nulla. Oltre 8 MB si rifà una volta a 3 Mbit/s.
- **GIF:** 360×450, circa 8 s, 10 fps, tavolozza da 5 istanti disegnati prima, poi un fotogramma alla volta. Gira una volta e si ferma. Oltre 1,5 MB meno colori; oltre 3 MB errore esplicito.
- **Durante:** cede il passo al browser ogni pochi fotogrammi, `AbortSignal` per "Annulla", pausa con la pagina nascosta, Wake Lock se c'è. Se si perde, si rifà.

### 5. Email agli invitati
- **`POST /api/inviti/email`** (le server action si fermano a 1 MB). `multipart/form-data`: `linkId`, `event`, `guestId`, `hash`, `after`, `gif`. `maxDuration = 60`. **Una richiesta = un indirizzo:** al massimo un esito incerto per volta.
- **Controlli, in ordine:** `Origin` uguale all'host → sessione → `guests/write` → servizio acceso → `Content-Length` ≤ 3,3 MB → campi → GIF (≤ 3 MB, firma `GIF89a`, 360×450, terminatore) → link se manca (mai se revocato) → prenotazione → invio → esito. L'indirizzo viene dal database, mai dalla richiesta.
- **Servizio, limite, risposta (BR17)** da `loadEmailService()` (§0). **Mittente:** i nomi degli sposi nell'ordine scelto, con l'indirizzo del servizio acceso.
- **Uguale sui due servizi:** stesso HTML, testo e GIF `cid:invito`. `EmailMessage` + `attachments?: { filename, contentType, content, cid }[]`, `fromName?`, `replyTo?`. Gmail e SMTP: allegato `inline` di nodemailer. Resend: `attachments[].content` in base64 + `content_id` + `content_type`, `reply_to`; massimo 40 MB per email (documentazione Resend, 2026-12-22).

| Esito | Gmail | Resend |
|---|---|---|
| Inviata | accettata | 2xx |
| Limite: ferma tutto | `550 5.4.5` | 429 `daily_quota_exceeded`, `monthly_quota_exceeded` |
| Configurazione: ferma tutto | accesso rifiutato | 401, 403 |
| Non partita, solo quella persona | `5.1.x`, connessione mai aperta | altri 4xx |
| Dubbio | connessione caduta: **incerta** | rete, tempo scaduto (20 s), 5xx, 409 in corso: **un solo nuovo tentativo nella stessa richiesta, con la stessa `Idempotency-Key`** (`r2y-guest/{send_id}`) e lo stesso contenuto; poi incerta |

- 429 `rate_limit_exceeded` (10 richieste al secondo): si aspetta un secondo e si riprova con la stessa chiave. Dalle risposte si leggono solo i codici, mai il testo.
- Cambiando servizio il conteggio delle 24 ore riparte, il registro no: nessuno riceve due volte.
- **Modello** `guest-invite.ts`: design §5, senza logo dell'app né `List-Unsubscribe`. **Anteprima esatta:** stessa email composta dal server; nel riquadro isolato il `cid:` diventa un `data:`.
- **"Manda a tutti"** è un ciclo del browser: un errore passa al successivo, limite e configurazione fermano. "Riprendi" riparte dal registro.

### 6. ADR
| ADR | Decisione | Quando |
|---|---|---|
| **0010** Servizio email configurato nell'app | segreto cifrato con chiave derivata, settimo ambito, prova prima di accendere, un servizio per installazione | E2 |
| **0011** Destinatari di un link: gruppo, persona o invito | identità stabile, copertura calcolata, link di origine, ordine dei nomi, segno "mandato" sul link | T1 |
| **0012** Inviti disegnati nel browser | mai file sul server; una sola origine; id degli stili stabili; three e budget; ripiego automatico | T6 |
| **0013** Inviti mandati ed email agli invitati | copia dei dati e non dei file; prenotazione prima dell'invio, incerto mai ritentato | T17, completata in T26 |
| Note datate | 0009 (servizio dell'app), 0002 (nomi nelle copie, archivi di Resend), 0003 (terzo bersaglio, `invitation`), 0008 (prenotazioni per invito) | E7, T15, T24, T31 |

## Alternatives considered
| Option | Pros | Cons | Why not |
|---|---|---|---|
| Supabase Vault per la password delle email | cifratura e chiave gestite da Supabase | chi entra nel database con diritti pieni la vede in chiaro; un'estensione in più in locale e CI | con la chiave su Vercel servono due furti |
| Dividere creando gruppi più piccoli | nessun modello nuovo | cambia elenco, tavoli, filtri e regali | la divisione riguarda gli inviti, non le persone |
| Usare "Condiviso" come segno | nessuna colonna | i link di prima si aprirebbero animati | contro AC19 |

## Impacts
- **Compatibilità.** *Codice vecchio, schema nuovo:* un gruppo "Scegli tu" gli appare "ognuno per sé", ma i link funzionano; ciò che manda non ha il segno. *Codice nuovo, schema vecchio:* scheda, "Scegli tu", archivio ed email non compaiono; "Condiviso" va senza `p_invite`; senza M0 email spente e pagina che dice di riprovare fra poco.
- **Sicurezza.** Superficie nuova: password del servizio email, chiave `invitation`, route email. L'impronta non prova che l'immagine mostri i dati: un partner potrebbe mandarne una sua, solo ai propri invitati. Accettato.
- **Configurazione.** Nessuna variabile nuova; via `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `EMAIL_FROM_NAME`, `RESEND_API_KEY`; `EMAIL_FROM` solo in locale. **Prestazioni.** Una lettura in più per caricamento, in parallelo con quelle del layout.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Vercel non raggiunge Gmail sulla porta 465 (mai provato) | bassa | strada Gmail chiusa | si scopre con la prima prova dell'uscita 1; resta Resend |
| Google revoca la password, o cambia `RSVP_LINK_SECRET` | media | email ferme, recupero compreso | avviso in Home, job segnato come fallito, codice temporaneo |
| Dopo il rilascio un difetto raggiunge invitati veri, senza interruttore | bassa | invito brutto o fermo | prima un invitato finto; ripiego automatico; versione precedente |
| Su un telefono vero il video non nasce, o WhatsApp non lo riproduce | media | uscita 3 a metà | invitato finto prima; ripiego sul messaggio; piano B `mediabunny` (MPL-2.0, più grande) |
| `rsvp_cover` sbagliata spegne o allarga un link | bassa | dati altrui visibili, link morti | confronto con `main`, pgTAP, round di sicurezza, due link veri controllati dopo il merge |
| Spam, blocco o sospensione (Resend: rimbalzi sotto il 4 %) | media | inviti non visti | limiti, prima pochi, indirizzi controllati; resta la chat |

## Steps
| Step | Tasks | What the developer can see or check at the end |
|---|---|---|
| **Uscita 1** SA configurazione | E1-E4 | le email di oggi arrivano ancora nel raccoglitore locale |
| SB pagina e chiusura | E5-E7 | Opzioni → Servizio email → PR 1; in produzione: prova, accendi, recupero del codice |
| **Uscita 2** S1 divisione | T0, T1, T3, T4, T5 | un gruppo diviso in due inviti, nomi spostati su e giù |
| S2 invito | T2, T6-T10 | i 6 stili nella pagina di un invitato finto, versione ferma |
| S3 scheda e chiusura | T11, T11b, T12-T15 | scheda Inviti, invio dal foglio di oggi → PR 2, prova con un invitato finto |
| **Uscita 3** S4 video | T16-T19 | video creato e mandato dal foglio |
| S5 archivio e coda | T20-T24 | "Inviti mandati", "Da rimandare", coda → PR 3 |
| **Uscita 4** S6 motore email | T25-T28 | email finta nel raccoglitore locale, limite ed esito incerto |
| S7 invio a tutti | T29-T31 | "12 di 58", Interrompi, Riprendi → PR 4, prova in Gmail e Apple Mail |

## Tasks
`rsvp/`, `guests/`, `invites/` = cartelle sotto `src/features/`; dev = developer, qa = qa-engineer, writer = technical-writer. Ogni task comprende i propri test unitari; l'interfaccia rispetta design §6. `GuestsScreen.tsx`: un task alla volta (T5 → T11 → T21 → T29).

| # | Task | Owner | Files (owned) | Depends on | AC |
|---|---|---|---|---|---|
| **Uscita 1** | | | | | |
| E1 | M0; pgTAP | dev | `supabase/migrations/20261222200000_email_service.sql`, `supabase/tests/email_service.test.sql`, `database.types.ts` | — | AC20, AC21, BR19 |
| E2 | Bozza ADR-0010 | architect | `docs/adr/0010-…md` | — | — |
| E3 | Cifratura, lettura, precedenza, limiti, guasti, settimo ambito; via le variabili di Gmail e Resend | dev | `src/lib/email/**`, `src/lib/app-config.ts`, `src/lib/supabase/admin.ts`, `eslint.config.mjs`, `next.config.ts`, `.env.example`, `tests/unit/email-service-scope.test.ts` | E1 | AC21, BR17, BR19 |
| E4 | Tutti i chiamanti su `loadEmailService()`, `unknown`, avviso di guasto; via le funzioni vecchie | dev | `src/app/**` tranne i file di E5, `src/features/{auth,invitations,onboarding,email-texts,jobs}/**`, `src/components/EmailOffBanner.tsx`, `src/lib/email/index.ts`, test esistenti che le usano | E3 | AC20, BR19 |
| E5 | Pagina: stato, due servizi, prova, accendi, spegni, togli; `maxDuration = 60` | dev | `src/app/(app)/altro/servizio-email/**`, `src/features/email-service/**`, `src/app/(app)/altro/page.tsx`, `src/components/HelpLink.tsx` | E3 | AC20, AC21 |
| E6 | QA: segreto mai fuori, sicurezza, due partner, e2e con un quarto server senza `EMAIL_TRANSPORT` | qa | `supabase/tests/qa_email_service_security.test.sql`, `tests/{acceptance,integration}/email-service*.test.ts`, `e2e/email-app.spec.ts`, `playwright.config.ts` | E4, E5 | AC20, AC21, BR19 |
| E7 | Documentazione uscita 1 con le due guide, nota ADR-0009 | writer | Documentation plan | E5 | BR17 |
| **Uscita 2** | | | | | |
| T0 | Risultati di riferimento presi da `main` prima di M1 | qa | `tests/fixtures/rsvp-golden/**`, `tests/acceptance/rsvp.golden.test.ts` | — | AC17 |
| T1 | M1; pgTAP; ADR-0011 (bozza dell'architect) | dev | `supabase/migrations/20261223100000_rsvp_splits.sql`, `supabase/tests/rsvp_splits.test.sql`, pgTAP esistenti di rsvp e gift, `database.types.ts` | T0 | AC17, BR1, BR15 |
| T2 | M2: segno, scelte, testi, `invitation`; pgTAP | dev | `supabase/migrations/20261223200000_invite_settings.sql`, `supabase/tests/invite_settings.test.sql`, `database.types.ts`, `tests/fixtures/invite-text-cases.ts` | T1 | AC3, AC4, AC8, AC19 |
| T3 | Dominio puro: stili e 24 colori, frasi, "ti/vi", `layoutNames`, contenuto, dati di esempio; contrasto | dev | `src/domain/invites/**` tranne `sent.ts` | — | AC2-AC5, AC7, BR1-BR7 |
| T4 | Destinatari con inviti divisi: stato, link, conteggi, azioni `setSplit` e `setNameOrder` | dev | `rsvp/{view,data,actions,constants,summary,queue}.ts`, `guests/{rsvp-model,data}.ts` | T1 | AC17 |
| T5 | "Come rispondono" a tre scelte, "Dividi il gruppo", "Sposta su / giù", una riga per invito, nomi nei regali | dev | `rsvp/{GroupModeDialog,SplitGroupSheet,NameOrder,LinkSheet,CreateAllDialog}.tsx`, `guests/{GuestsScreen,GuestList,GuestRow,GroupHeader}.tsx`, `src/features/gifts/**` | T4 | AC17, BR1 |
| T6 | Motore; Ceralacca e Nero e oro; ADR-0012 (bozza dell'architect) | dev | `invites/scene/{stage,kit,text,quality,envelope,wax,noir}.ts`, `invites/fonts.ts`, `package.json` | T3 | AC2, AC6 |
| T7 | Scene Fioritura e Fedi | dev | `invites/scene/{roses,rings}.ts` | T6 | AC2 |
| T8 | Scene Champagne e Luci in giardino | dev | `invites/scene/{champagne,lights}.ts` | T6 | AC2 |
| T9 | Sei carte ferme, strato dell'invitato, confine d'errore; frase predefinita se manca un dato (P4); ganci di prova solo con `E2E_CLOCK` | dev | `invites/public/**` | T3, T6 | AC5-AC7 |
| T10 | Pagina pubblica: `invitation`, `?invito`, ordine sposi, "Rivedi l'invito", ora e luogo del party | dev | `rsvp/public-rpc.ts`, `rsvp/public/**`, `src/app/(public)/rsvp/[token]/page.tsx` | T2, T9 | AC5, AC6, AC8 |
| T11 | Scheda Inviti: numeri e ciò che manca, stile, colori, frase, orari, ordine sposi, messaggio, anteprima | dev | `invites/couple/{InvitesTab,StylePicker,InvitePreview,PhraseField}.tsx`, `invites/{data,actions}.ts`, `src/app/(app)/invitati/page.tsx`, `guests/GuestsScreen.tsx` | T2, T5, T9 | AC1-AC4 |
| T11b | Invio con le azioni di oggi: anteprima e messaggio in foglio e coda, segno prima dell'uscita e annullamento, "senza invito" in elenco | dev | `rsvp/{ShareActions,LinkSheet,QueueSheet}.tsx`, `rsvp/{data,actions,view}.ts` | T11 | AC19, BR16 |
| T12 | Controlli di peso, foglio dei 24 fotogrammi | dev | `scripts/{check-invite-budget,check-font-budget,invite-sheet}.ts`, `.github/workflows/ci.yml` | T7, T8, T9 | AC2, NFR |
| T13 | Sicurezza, privilegi come in produzione, compatibilità nei due sensi | qa | `tests/acceptance/{rsvp,old-client.contract,headers}.test.ts`, `tests/integration/{service-role-grants,rsvp.logs}.test.ts`, `supabase/tests/qa_invites_security.test.sql`, `e2e/inviti.old-schema.spec.ts`, `ci.yml` | T10, T12 | AC8, AC17 |
| T14 | e2e della pagina e della coppia; `manual-checks.md` nella cartella della feature | qa | `e2e/inviti.{public.mobile,couple.mobile,scene.desktop}.spec.ts`, `manual-checks.md` | T10, T11b | AC1, AC5-AC7, AC17, AC19 |
| T15 | Documentazione uscita 2, note ADR-0003 e 0008 | writer | Documentation plan | T11b | BR18 |
| **Uscita 3** | | | | | |
| T16 | M3; pgTAP | dev | `supabase/migrations/…_invites_sent.sql`, `supabase/tests/invites_sent.test.sql`, `database.types.ts` | uscita 2 | AC10, AC12, AC18 |
| T17 | Bozza ADR-0013 | architect | `docs/adr/0013-…md` | — | — |
| T18 | Video: prova dell'encoder, creazione, annulla, pausa; condivisione con segno e annullamento | dev | `invites/files/{encoder,video,runner,share}.ts`, `package.json` | uscita 2 | AC9, AC10, BR16 |
| T19 | Foglio "Manda l'invito", testo modificabile per "Manda solo il messaggio", avviso oltre 12 nomi | dev | `invites/couple/{SendInviteSheet,LongNamesNotice}.tsx`, `invites/send-actions.ts` | T16, T18 | AC9, AC10, BR1 |
| T20 | "Da rimandare", segno unico, indirizzo cambiato (puri), lettura degli invii | dev | `src/domain/invites/sent.ts`, `invites/sent-data.ts` | T16 | AC12, AC16, BR11 |
| T21 | Archivio, segni in elenco, "Da rimandare" nel Riepilogo | dev | `invites/couple/{SentInvites,InvitesTab}.tsx`, `guests/{GuestsScreen,GuestRow,GroupHeader}.tsx`, `src/app/(app)/invitati/page.tsx` | T19, T20 | AC12, AC18 |
| T22 | Coda "Con il video", avviso oltre 12 nomi, ripresa | dev | `rsvp/{QueueSheet.tsx,queue.ts}` | T19 | AC11, BR1 |
| T23 | QA: RLS, cancellazione completa di un invitato finto, e2e del foglio, video veri in Chrome e Safari su Mac | qa | `supabase/tests/qa_invites_sent.test.sql`, `e2e/inviti.chat.mobile.spec.ts`, `scripts/check-invite-files.ts` | T21, T22 | AC9-AC12, AC18, BR18 |
| T24 | Documentazione uscita 3, nota ADR-0002 | writer | Documentation plan | T21 | — |
| **Uscita 4** | | | | | |
| T25 | M4; pgTAP | dev | `supabase/migrations/…_invite_emails.sql`, `supabase/tests/invite_emails.test.sql`, `database.types.ts` | uscita 3 | AC14-AC16, BR8, BR11, BR16 |
| T26 | Livello email per i tre trasporti: allegato, mittente, codici, chiave di idempotenza; modello; limite degli inviti nella pagina Servizio email; ADR-0013 completata dall'architect | dev | `src/lib/email/**`, `src/features/email-service/**` | uscita 3 | AC14, AC16, BR8, BR17 |
| T27 | GIF: tavolozza, flusso, una sola volta, limiti | dev | `invites/files/gif.ts`, `package.json` | uscita 3 | AC14 |
| T28 | Route, controlli della GIF, anteprima, "Aggiornato: " | dev | `src/app/api/inviti/email/route.ts`, `invites/email/**` | T25, T26 | AC13-AC16, BR11 |
| T29 | Interfaccia: conferma, esclusi (puri), "Manda a tutti", Riprendi, esiti, avvisi, oggetto e testo in Messaggi | dev | `invites/couple/{EmailAllDialog,EmailRunner,EmailStatus,InvitesTab,SentInvites}.tsx`, `guests/{GuestsScreen,GuestSheet,GuestRow}.tsx` | T27, T28 | AC3, AC13, AC15, AC16, BR11, BR17 |
| T30 | QA: concorrenza, limiti, incerto, abusi, i due servizi, cancellazione, e2e, GIF, email spente | qa | `tests/acceptance/invite-emails*.test.ts`, `e2e/inviti.{email.mobile,gif.desktop}.spec.ts`, `e2e/email-off.spec.ts` | T29 | AC13-AC16, BR17, BR18 |
| T31 | Documentazione uscita 4, nota ADR-0002 | writer | Documentation plan | T29 | BR8 |

**In parallelo:** E1 con E2 · E4 con E5 · T0 con T3 · T1 con T6 · T2 con T4 · T7, T8 e T9 · T5 con T7-T9 · T10 con T11 · T16, T17 e T18 · T19 con T20 · T21 con T22 · T25, T26 e T27.

## Test plan
| Level | What | Cases (incl. edge cases) | AC covered | Owner |
|---|---|---|---|---|
| Unit | Servizio email | cifra e riapre; altra chiave, matrimonio o servizio, testo alterato = illeggibile, senza valori negli errori; precedenza; `unknown` in ogni chiamante; tetto 20 con Resend | AC20, AC21, BR19 | dev |
| pgTAP | Servizio email | `secret_box` negata a ogni ruolo; RPC per ruolo; `anon`, sola lettura e altro matrimonio negati; prova mancante o vecchia; versione vecchia; secondo matrimonio; audit pulito | AC20, AC21 | dev, qa |
| Integration | Servizio email | server finti: password sbagliata, dominio non verificato, esito dubbio = niente salvato e servizio di prima in uso; segreto ruotato; **un segreto-spia cercato in risposte, HTML, console, audit ed errori = zero**; codice d'accesso sbagliato e bloccato; due partner insieme, uno vince; recupero e job con il servizio dell'app | AC20, AC21, BR19 | qa |
| E2E | Servizio email | quarto server, in serie, invii deviati al raccoglitore (solo `E2E_CLOCK`, mai su Vercel): prova, accendi, recupero ricevuto, cambia e torna, spegni, togli; axe, 320 px | AC20, AC21 | qa |
| Unit | Testi, nomi, date | segnaposto, limiti, dato mancante, "ti/vi"; 1-20 nomi a 320, 360 e 720: 12 nomi ≥ 5,2 % W; "Marco e Marco", "Łukasz", "D'Amico", nome lungo; mezzanotte e scadenza "oggi" in `test:tz` | AC3-AC5, BR1-BR7 | dev |
| Unit | Contrasto e lampeggi | 24 varianti × 3 coppie ≥ 4,5:1; ≤ 3 lampi al secondo | AC7, NFR | dev |
| Unit | Strato e condivisione | timer 5 s e 60 s; ordine copia → segno → `share` nello stesso giro; annullata prima e dopo la risposta del segno, segno fallito, doppio tocco; `invitation` malformata | AC6, AC7, AC9, AC10, BR16 | dev |
| Unit | Segni ed esclusi | dato riportato com'era, solo ordine cambiato, persona spostata o eliminata, "senza invito", indirizzo cambiato; 5 motivi e "Manda N" = ciò che parte | AC12, AC13, AC16, AC19, BR11 | dev |
| Unit | File | encoder finto senza fotogrammi, annulla, peso; GIF alterate | AC9, AC14 | dev |
| pgTAP | Copertura | ogni modo × bersaglio, cestino, solo party e misto; Leo entra da Sofia, Sofia esce, Sofia lascia il gruppo; andata e ritorno fra modi; regali; risposta per chi è fuori dal link rifiutata | AC17, BR15 | dev |
| pgTAP | Divisione, ordine, segno | versione vecchia, persona ripetuta, invito vuoto o da uno; fasce d'età, famiglia nuova, `order_changed`; link di prima con "Condiviso" = `null`; segno, annulla, rimandato e annullato, "Nuovo link", senza nomi degli sposi | AC17, AC19, BR1, BR16 | dev |
| pgTAP | Privilegi da catalogo | M1-M4: `anon` e `service_role` nulla di nuovo, `execute` rifiutato senza `guests/write`; RLS fra due matrimoni, anche con `link_id` nullo | AC8, AC18 | qa |
| pgTAP | Chiavi | insieme esatto di `rsvp_page` (non mandato, mandato, persona, solo party, misto) | AC8 | dev, qa |
| Acceptance | Invitato finto | "Elimina definitivamente" di persona e gruppo: zero righe ovunque, nell'audit solo id, copie di altri intatte | BR12, BR18 | qa |
| Acceptance | Compatibilità | link non mandati: JSON di `main` (T0) identico, salvo le chiavi nuove; client vecchio su gruppo `custom`, link e regalo per invito; privilegi di produzione | NFR | qa |
| Acceptance | Email | due prenotazioni insieme = una; limite per servizio, `claimed` conta; 24 ore al secondo; cambio di servizio; esito dopo 2 minuti; "Non partita" riporta il link com'era; impronta vecchia, `Origin`, GIF falsa, permessi | AC14-AC16, BR8, BR16 | qa |
| Integration | Livello email | esiti di Solution §5 con server finti; stesso corpo e chiave nel nuovo tentativo; allegato e risposta nei tre trasporti; MIME vero in Mailpit; nessun dato personale o token in log e audit | AC14, AC16, BR17 | dev, qa |
| E2E mobile | Pagina | Apri, Salta (anche prima dell'idratazione), Esc, Indietro, focus; già risposto, chiuse, `?esito`, `?invito`; riduci movimento, WebGL assente e perso, JavaScript spento; non mandato = DOM di oggi, nessuna richiesta del motore; niente fuori origine | AC4-AC8 | qa |
| E2E mobile | Coppia | scegliere, dividere, spostare i nomi, anteprima e invio, aprire il link, annullare e riaprirlo; sola lettura; encoder assente; archivio; email, Interrompi, Riprendi; axe, 320 e 390 px | AC1-AC4, AC9-AC19 | qa |

- **Scene (AC2, AC6).** `*.desktop.spec.ts` in `e2e-full`, in serie: tre istanti fissi per stile da un gancio attivo solo con `E2E_CLOCK`. Nessun errore, immagine non uniforme, dopo `dispose` zero texture; **fallisce** se manca WebGL. Si aspetta `data-invite="ready"` e `data-hydrated`, mai un tempo fisso. Nessun confronto di pixel.
- **GIF (AC14).** In `e2e-full` una per evento, tutte e 6 nella notturna: ≤ 3 MB, 360×450, una sola volta, primo fotogramma con i nomi e diverso dall'ultimo.
- **Schema vecchio.** Un passo di `e2e-full` riporta il database locale a prima della migrazione dell'uscita (`db reset --version`) e apre pagina RSVP e `/invitati`.
- **Tempo di CI, tetto:** `e2e-mobile` +5 minuti, `e2e-full` +8, `db` +3; oltre, si sposta alla notturna. I 6 MP4 si creano in locale su Mac (T23): il Chromium dei test non ha H.264.
- **Prove a mano:** `manual-checks.md` con un invitato finto, **obbligatorie prima del primo invito a un invitato vero e prima di "Manda a tutti"**; quelle sulle email si rifanno cambiando servizio. Il designer verifica in locale prima di ogni merge.
- **Sicurezza (F3):** round in ogni uscita: 1, segreto, settimo ambito e recupero; 2, `rsvp_cover`, segno e chiavi pubbliche; 3, copie e cancellazione; 4, route, indirizzi e log.

## Documentation plan
| Type | Destination | What changes |
|---|---|---|
| Functional | `docs/functional/servizio-email.md` (nuova, uscita 1) | aperta da "Aiuto": **"Con Gmail"** (casella apposta, verifica in due passaggi, password per le app) e **"Con Resend e il vostro dominio"** (account, dominio, DNS, chiave di solo invio, risposta), al massimo 8 passi l'una; cambiare strada, errori, spegnere; più `opzioni.md`, `accesso-e-codici.md`, `promemoria-email.md` |
| Functional | `docs/functional/inviti.md` (nuova) | tutto il percorso; "condiviso" e "inviata" non vogliono dire letta; ciò che è partito non si ritira; **provare con un invitato finto**, meglio senza gruppo |
| Functional | `conferme-di-presenza.md`, `invitati.md`, `lista-nozze.md` | "Scegli tu", righe e regali per invito |
| Technical | `docs/technical/ambienti-e-rilascio.md` | "Attivare Gmail" e "Attivare Resend" rimandano alla Guida; variabili tolte; `none` come freno; rotazione di `RSVP_LINK_SECRET` (riscrivere la password) e fuga di dati (revocare da Google o Resend); checklist delle uscite |
| Technical | `modello-dati.md`, `architettura.md`, `sicurezza.md`, `email-e-job.md`, `sviluppo-locale-e-test.md` | tabelle, modulo e budget, route, allegati, esiti per servizio, script |
| ADR | Solution §6 | — |

## Release plan
- **Path:** per ogni uscita PR → CI verde + etichetta `e2e-full` → Gate C → merge = produzione. L'uscita 1 usa il branch attuale; le altre un branch nuovo da `main`. Merge deploys production: **yes**.
- **Servizio email per primo:** serve da solo (recupero e promemoria), non tocca il codice dell'uscita 2 tranne i tipi generati, e prova Gmail da Vercel ben prima degli inviti.
- **Migrazioni:** M0 con l'uscita 1, M1 e M2 con la 2, M3 con la 3, M4 con la 4; partono al merge insieme al deploy. Si segue `migrate` fino al verde.
- **Feature flag:** none.
- **Uscita 1, prima del merge:** il release manager controlla su Vercel Production i soli **nomi**: `RSVP_LINK_SECRET` ed `EMAIL_LINK_SECRET` (serve ai promemoria) presenti, `EMAIL_TRANSPORT` assente. **Dopo:** accesso regolare, email ancora spente; lo sviluppatore prova, accende, si manda il recupero; il giorno dopo l'heartbeat è regolare.
- **Subito dopo il merge dell'uscita 2:** aprire un link di gruppo e uno personale **già mandati**: pagina di oggi, persone e regali come prima.
- **Poi, prima di mandare a invitati veri:** un invitato finto con la propria email e il proprio telefono (brief, NFR), poi "Elimina definitivamente".
- **Rollback** (mai SQL in produzione)**:** Instant Rollback di Vercel, schema corretto in avanti. Prima dell'uscita 1: tutte le email spente, recupero compreso; i dati salvati restano e riprendono con il codice nuovo. Prima dell'uscita 2: tutti i link aprono la pagina di oggi; i gruppi "Scegli tu" non si gestiscono.

## Decisions (2026-12-22)
| # | Decision | By |
|---|---|---|
| P1 | `rsvp_page` estesa, CSP invariata, nessun permesso nuovo ad `anon`; a `service_role` solo le due RPC di §0 | architect |
| P2 | Chi resta da solo passando a "Scegli tu" conserva il link; se qualcuno lo raggiunge, il link vale per tutti | architect, product-owner |
| P3 | Oggetto e testo dell'email compaiono in Messaggi con l'uscita 4 | architect, product-owner |
| P4 | Se una frase usa un dato che ora manca, la pagina mostra quella predefinita; video ed email bloccati (BR5) | architect, product-owner |
| P5 | Il messaggio di un singolo invio resta modificabile, nel foglio e nella coda, per "Manda solo il messaggio" | product-owner |
| P7 | Nessun interruttore, nessuna pagina di prova: si vede quando si manda, si prova con un invitato finto in produzione | sviluppatore |
| P8 | Email a nome degli sposi, da Gmail o da Resend con dominio, scelta **nell'app e non su Vercel** | sviluppatore |
| P10 | Servizio email come prima uscita; chiave da `RSVP_LINK_SECRET`; codice d'accesso solo per una password o chiave nuova | architect, da approvare |

## Change log
| Date | Change | Why | Approved by |
|---|---|---|---|
| 2026-12-22 | Tolti interruttore e pagina di prova; segno "mandato" sul link; Gmail o Resend | risposte del Gate B | sviluppatore |
| 2026-12-22 | Servizio email scelto in Opzioni, password cifrata; nuova uscita 1 (E1-E7), le altre diventano 2, 3 e 4; ADR 0010-0013 | "non su Vercel ma con una config nell'app" | da approvare |
| 2026-12-23 | M3 come costruita (T16): `invite_unmark_sent(p_sent_id)` senza `previous`, che sta nella riga, e su qualunque invio; `p_opened` in `invite_mark_sent`; in più `invite_sent_list` e `invite_sent_latest`; tetto di 5000 copie per matrimonio. **Per T25:** l'annullamento deve rifiutare le email, `invite_sent_latest` comprenderle, il tetto precedere la prenotazione | annullare a pagina chiusa e con due partner; un solo annullamento dopo "L'ho mandato"; risposte non tagliate dall'API | architect (T17, ADR-0013) |
| 2026-12-23 | "Da rimandare": decide l'**ultimo invio** a ogni persona, di qualunque canale (`invite_sent_latest`); se è "Manda solo il messaggio" non c'è nulla da rimandare | AC12, rimandarlo toglie il segno: il link mostra sempre i dati attuali | coordinatore |
| 2026-12-23 | M4 come costruita (T25): email lette in `emails`, `email_latest`, `email_received`; `p_confirmed` per rimandare un'incerta o lo stesso invito; `p_after` per persona e non per evento; nel limite non contano le "Non partita" e il numero salvato vince su `p_cap`; eliminare l'ultima persona toglie l'email dal conto | l'archivio della chat regge un ritorno all'uscita 3; mai due email senza saperlo; la cancellazione vale più del conto | architect (ADR-0013) |
| 2026-12-23 | Esiti oltre la tabella di §5 (T26). *Ferma tutto, limite:* Gmail `x.7.28`, troppi accessi (4xx). *Configurazione:* Gmail 530, `550 5.7.0`, `5.1.7`, `5.1.8`; risposta mancante con Resend. *Non partita:* `5.2.1`, altri 4xx e 5xx SMTP, accesso senza risposta. *Incerta senza ritentare:* 409 `invalid_idempotent_request`. Dopo un dubbio, un rifiuto al secondo tentativo resta incerto | codici letti nelle documentazioni di Google e Resend | architect (ADR-0013) |
| 2026-12-23 | **Da correggere, §0 resta com'è:** anche il 403 di Resend segna il guasto. Oggi lo fa solo il 401 (dall'uscita 1). 403 `restricted_api_key` e `suspended_api_key` = chiave rifiutata, gli altri 403 = dominio | senza, il recupero del codice si ferma e Home non avvisa; il testo per il dominio esiste ma non compare mai | architect; sviluppo: autore di T26 |

## Outcome
- **In produzione il 2026-12-23**, in quattro uscite: PR #38 (5047fa1, servizio email nell'app), #39 (5a40008, pagina dell'invito), #40 (40a0731, video in chat e archivio), #41 (b60cce3, email agli invitati, deploy dpl_2fvhUKSkYpxzaS5nSiDrqkiigztt). Cinque migrazioni, solo aggiunte, dalla `20261222200000` alla `20261225100000`. Dopo ogni uscita: pagine, privilegi ed errori controllati.
- **Fuori piano:** divisione dei gruppi e ordine dei nomi con regole proprie (ADR-0011); chiave usa e getta e conteggio separato per le email (SEC4-1, SEC4-4); solo ciò che era sullo schermo parte (REV4-6); pulsanti che dicono quando aspettano (QA4-1, QA5-1, QA5-2, trovati dopo l'uscita 3).
- **Non verificato:** telefoni veri, browser di WhatsApp, programmi di posta, invio di un invito dal Gmail della coppia (`manual-checks.md`).
- **Seguito:** `mp4-muxer` è superato da Mediabunny e `gifenc` non è più mantenuto: versioni fissate, da cambiare solo se serve; senza i nomi degli sposi "Manda solo il messaggio" scrive "Condiviso" anche nel dubbio; l'anteprima della coda ha un titolo dello stesso livello del destinatario (h3).
