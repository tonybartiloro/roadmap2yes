# Seguito 9 — La pagina del matrimonio: piano

Immagini di riferimento: `.adf/state/pagina-matrimonio/*.png` nella cartella principale (non nel repo). Solo dati finti: Jolanda e Tito, Villa dei Cipressi, Fiesole.

## 1. Punti critici

| Tema | Scelta | Perché |
|---|---|---|
| **Ricerca dell'indirizzo** (servizio nuovo, gratis) | Nominatim di OpenStreetMap, dal nostro server, solo quando la coppia preme Cerca | Gratis e senza account. **Serve un sì informato dello sviluppatore**, vedi sotto |
| **Dati per disegnare la mappa** (servizio nuovo, gratis) | Tasselli vettoriali della OpenStreetMap Foundation (`vector.openstreetmap.org`), **non Overpass** | Il server principale di Overpass sconsiglia fortemente l'uso dai siti e chiede un'email del gestore visibile; quello alternativo ha risposto 504 alla prova |
| **Foto della coppia** | Nel database (`bytea`), rimpicciolite nel browser: al massimo due foto, 1,7 MB in tutto | 0,3% dei 500 MB. Supabase Storage (1 GB gratis) chiederebbe regole d'accesso a parte e non gira nello stack locale né in CI. Google Drive della coppia: no, può essere scollegato o pieno, e servirebbe un passaggio in più per ogni apertura |
| **Modello dati** | 3 tabelle nuove, 8 funzioni nuove, 6 funzioni riscritte con la stessa firma. Nessuna riga toccata | Additiva; si torna indietro ripubblicando l'app di prima |
| **Link attivo un anno** | Cambia una sola regola (`rsvp_expires_on`), e **tre cose restano ferme a 30 giorni**: risposte, scelta dei regali, caricamento foto | Oggi dipendono tutte da quella regola: senza intervenire si allungherebbero da sole a un anno |
| **Chi viene solo al party** | L'app non riceve mai l'ora della cerimonia né i momenti degli altri: filtra il database, non il browser | Come il programma di oggi |
| **Privacy** | A OpenStreetMap va solo l'indirizzo cercato e la zona della mappa. Mai nomi. Gli ospiti non contattano nessuno finché non toccano un pulsante di navigazione | La pagina resta tutta same-origin, la CSP non cambia |
| **Pagina già in mano agli ospiti** | Al rilascio cambia l'aspetto dei link già mandati; le parti nuove partono spente | Voluto; per questo serve la prova su un telefono vero prima del merge |
| **Costi, dipendenze, irreversibile** | Nessun costo, pacchetto o account nuovo. Nulla di irreversibile, salvo togliere una foto: l'app chiede conferma | Il lettore dei tasselli è circa 100 righe |

**Il sì che serve per Nominatim** (https://operations.osmfoundation.org/policies/nominatim/, letta il 2026-12-27). La regola dice che un assistente può proporre il servizio solo mostrando le condizioni, e che chi sviluppa deve sceglierlo consapevolmente e ne risponde. Condizioni: al massimo 1 richiesta al secondo per tutta l'app; niente suggerimenti mentre si scrive; niente richieste periodiche; risultati conservati; nome dell'app riconoscibile; citazione di OpenStreetMap; niente dati personali o riservati; possibilità di spegnerlo o cambiarlo senza aggiornare il codice; può essere tolto senza preavviso. Il piano le rispetta tutte. **Senza il sì**: si toglie solo la ricerca, resta "incollate le coordinate", che funziona comunque.

**Altri servizi, regole rispettate** (lette il 2026-12-27).
- Tasselli (https://operations.osmfoundation.org/policies/vector/): nome dell'app, cache di almeno 7 giorni, niente scaricamenti di massa, citazione. Qui: al massimo 4 tasselli per disegno, chiesti mentre la coppia guarda la mappa. L'email di contatto è solo raccomandata: non la mettiamo, per non pubblicare dati personali.
- Citazione (https://osmfoundation.org/wiki/Licence/Attribution_Guidelines): "© OpenStreetMap" leggibile in un angolo, con link a `openstreetmap.org/copyright`.

**Misure** (luogo pubblico: piazza di Fiesole, 6 richieste ai servizi OSMF e 1 a Overpass).

| Prova | Esito |
|---|---|
| Nominatim, 1 ricerca | 0,63 s, 1,5 KB |
| 4 tasselli zoom 14 (area 1600 × 980 m) | 0,12-0,22 s l'uno, 245 KB in tutto |
| Disegno compatto ricavato, centro abitato fitto | 36 KB, 13 KB compressi (23 KB sono edifici) |
| Overpass `private.coffee`, stessa area | errore 504 dopo 1,9 s |
| Primo caricamento JS di `/rsvp/[token]` oggi | 199 KB compressi |

## 2. Regole

1. **Un link, una pagina.** `/rsvp/{token}` non cambia indirizzo. Prima apertura: invito animato, poi la pagina con il modulo in alto. Dopo la risposta: riepilogo e "Modifica".
2. **Ordine sul telefono:** testata, scorciatoie, risposte, luogo, programma, storia, vestiti, lista nozze, foto, chiusura. **Sul computer:** a sinistra luogo, storia, vestiti; a destra risposte, programma, foto; sotto, a tutta larghezza, la lista nozze.
3. **Chi vede cosa:**

| | Nessuna risposta | Tutti no | Almeno un sì | Risposte chiuse |
|---|---|---|---|---|
| Testata, luogo, storia, vestiti, calendario | sì | sì | sì | sì |
| Programma, foto e video | no | no | sì | se c'è un sì |
| Lista nozze | regole di oggi | regole di oggi | regole di oggi | regole di oggi |
| Modulo | aperto | dentro "Modifica" | dentro "Modifica" | solo lettura |

4. **Una parte si vede solo se è accesa e ha contenuto.** Accendere una parte vuota è rifiutato; salvarla vuota la spegne. Una parte assente non lascia titolo, spazio né scorciatoia.
5. **Link di soli invitati al party:** "Ti aspettiamo al party" ("Vi" se sono più di uno), ora del party, calendario del party, solo i loro momenti. Sulla scheda della persona "Invito al party", senza "solo"; il piè di pagina dice "per organizzare la festa". `?invito=matrimonio` e `?per=matrimonio` si comportano come se non ci fossero.
6. **Link misto:** se almeno una persona è invitata a tutto, la testata è quella del matrimonio, con una riga in più "Per Paolo: il party, dalle 22.30" e il suo calendario. È la regola di oggi: chi apre un link misto legge anche il resto. Per evitarlo si dà a Paolo un link suo.
7. **I testi li scrive la coppia e sono uguali per tutti.** Accanto a storia, vestiti e nota del luogo l'app avvisa: "Lo legge anche chi viene solo al party". Non può controllarne il contenuto.
8. **Ora:** quella dell'invito già mandato (`rsvp_page.invitation`). Se il link non apre ancora un invito, resta solo la data. Nessun dato nuovo da proteggere.
9. **Pezzi mancanti:** senza foto, testata sobria; senza data "Data da confermare" e niente calendario; senza luogo "Luogo da confermare"; senza indirizzo niente "Come arrivare"; senza mappa restano indirizzo e pulsanti; senza punto i pulsanti usano l'indirizzo scritto.
10. **Se cambia il luogo scelto** in Scelte, l'indirizzo e la mappa vecchi spariscono dalla pagina degli ospiti finché la coppia non li conferma di nuovo: mai il nome nuovo con la mappa vecchia.
11. **"Come arrivare"** porta alla sezione del luogo. Solo Google, Apple e Waze escono dalla pagina, con `rel="noreferrer"`.
12. **Calendario:** file `.ics` con titolo, inizio, luogo, indirizzo e il link personale. Senza ora è un evento di tutto il giorno. Durata: 6 ore il matrimonio, 4 il party. Titolo del party: "Party di Jolanda e Tito".
13. **Scadenza del link:** data scelta + 1 anno, fine giornata di Roma. Restano a **data + 30 giorni**:
    - risposte: chiuse alla scadenza scelta oppure a data + 30, la prima delle due; oltre, sola lettura;
    - lista nozze: la sezione sparisce e nessuna scelta è accettata;
    - caricamento foto: `photo_window` invariata. La galleria segue la data scelta in "Chi le vede", e ora si raggiunge anche dal link.
14. **Per la coppia** creare, copiare e mandare link segue la vita del link (un anno). All'invitato non parte nulla da solo, come oggi.
15. **Permessi e conflitti:** area `guests`, lettura e scrittura come il programma. Ogni parte ha la sua versione: due persone possono lavorare su parti diverse. Un conflitto apre il dialogo, non sovrascrive.
16. **Programma, lista nozze, foto** nella pagina della coppia sono righe con lo stato ("Accesa", "Spenta") e **Apri**, senza un secondo interruttore. *Differenza dall'immagine, voluta: un interruttore solo per cosa.*
17. **Mappa:** la coppia cerca, sceglie tra al massimo 5 risultati, sposta il segno (dita, mouse o frecce), conferma. In alternativa incolla "43.80, 11.29" o un link lungo di Google Maps, letto senza chiamare Google; un link corto è rifiutato con la spiegazione. Il disegno si salva una volta. Se il servizio non risponde: "Non riesco a disegnare la mappa. Gli ospiti vedono indirizzo e pulsanti." con **Riprova**; nessun tentativo automatico.

## 3. Dati e contratti

### Migrazione `20270106100000_wedding_page.sql`

**`public.wedding_page_parts`** — una riga per parte; nessuna riga = spenta e vuota.

| Colonna | Tipo e limiti |
|---|---|
| `id`, `wedding_id`, `version`, `created_*`, `updated_*` | come `programme_moments` |
| `part` | `cover`, `place`, `story`, `dress`; unico con `wedding_id` |
| `visible` | boolean, parte da `false` |
| `body` | testo: indirizzo (1 riga, 200), storia (2000, a capo ammessi), vestiti (500, a capo ammessi); nullo per `cover` |
| `note` | solo `place`, 300, a capo ammessi |
| `lat`, `lon` | `numeric(9,6)`, solo `place`, tutte e due o nessuna |
| `map` | jsonb, solo `place`, solo con le coordinate, al massimo 60.000 byte come testo |
| `place_option_id` | uuid del luogo scelto al salvataggio, senza chiave esterna (regola 10) |
| `colours` | jsonb, solo `dress`: da 0 a 6 `{ "name": 1-24 caratteri, "hex": "#rrggbb" }` |

**`public.wedding_page_images`** — chiave `(wedding_id, slot)`, `slot` = `cover` o `story`; `large bytea` ≤ 600.000, `small bytea` ≤ 250.000, `width`, `height` (della grande, 1-2000), `stamp text` (8 cifre esadecimali nuove a ogni salvataggio), `version`, `created_*`, `updated_*`.

**`private.map_lookups`** — `(at, wedding_id, kind)`, per i limiti; righe oltre 2 giorni tolte a ogni uso.

Regole comuni: RLS, `select` alla coppia con `guests/read` (senza `large` e `small`), nessuna scrittura diretta, niente per `anon` e `service_role`. Trigger come il programma. `audit_row` **esclude** `body`, `note`, `lat`, `lon`, `map`, `colours`, `large`, `small`. Caratteri vietati: gli stessi del programma.

### Funzioni nuove

| Funzione | Chi | Cosa |
|---|---|---|
| `wedding_page_save(p_part text, p_expected_version int, p_fields jsonb)` → riga senza `map` | coppia | Chiavi ammesse: `body`, `note`, `lat`, `lon`, `map`, `colours`; chiave assente = invariata, `null` = vuota. Per `place` riscrive sempre `place_option_id`. Errori `changed_elsewhere`, `invalid_field` (detail = chiave), `42501` |
| `wedding_page_show(p_part text, p_visible boolean)` → `{part, visible}` | coppia | Valore esplicito, idempotente. Errore `nothing_to_show` |
| `wedding_page_image_save(p_slot text, p_expected_version int, p_large text, p_small text, p_width int, p_height int)` → `{slot, version, stamp}` | coppia | Base64; 0 = nessuna foto prima. Controlla l'inizio JPEG e i limiti |
| `wedding_page_image_remove(p_slot text, p_expected_version int)` | coppia | Togliere `cover` spegne la parte |
| `wedding_page_image_read(p_slot text, p_size text, p_stamp text)` → base64 o `null` | coppia, `guests/read` | `p_size` = `large`, `small` |
| `map_take(p_kind text)` → `{ok, wait_ms}` o `{ok:false, reason:"limit"}` | coppia, scrittura | Blocco consultivo. `search`: una ogni 1,1 s per tutta l'app, 30 al giorno per matrimonio, 100 in tutto. `draw`: 20 al giorno per matrimonio |
| `rsvp_info(p_token_hash bytea, p_now timestamptz)` → vedi sotto | solo server | Nessun conteggio: si chiama solo dopo `rsvp_page` |
| `rsvp_info_image(p_token_hash bytea, p_ip_key bytea, p_slot text, p_size text, p_stamp text, p_now timestamptz)` → `{ok, data}` | solo server | Un link sbagliato conta come in `rsvp_page`. Parte spenta o `stamp` diverso: `{ok:true, data:null}` |

```json
{ "ok": true, "info": {
  "cover": { "stamp": "a1b2c3d4", "w": 2000, "h": 1333 },
  "place": { "address": "…", "note": null, "lat": 43.8069, "lon": 11.2928, "map": { } },
  "story": { "text": "…", "photo": { "stamp": "…", "w": 1600, "h": 1200 } },
  "dress": { "text": "…", "colours": [{ "name": "Papavero", "hex": "#A62D02" }] } } }
```
Ogni chiave è `null` se la parte non si vede. Uguale per tutti gli invitati: per questo non può rivelare nulla.

### Funzioni riscritte, stessa firma e stessi permessi

Partire dall'ultima versione di ognuna, copiata per intero.

| Funzione (ultima versione in) | Cambia |
|---|---|
| `private.rsvp_expires_on` (`20261203100000`) | `(date_from + interval '1 year')::date` |
| `private.photo_window` (`20261231100000`) | da `date - 1` a `date + 30`, letti dalla data e non più dalla scadenza del link |
| `private.rsvp_deadline_closed` (`20261204100000`) | vera anche dopo `date + 30` |
| `public.rsvp_page` (`20261223200000`) | `deadline`: prima di `date + 30` senza scadenza resta `null`; altrimenti `on` = la prima tra scadenza e `date + 30`. `gifts` = `null` dopo `date + 30`. Stesse chiavi |
| `public.rsvp_submit` (`20261204100000`) | `deadline.on` mai nullo quando risponde `closed` |
| `public.rsvp_gift_choose` (`20261223100000`) | dopo `date + 30` risponde `list_off` |

Appoggio: `private.rsvp_answers_end(wedding)` = `date + 30`, `private.rsvp_deadline_json(wedding, now)`.
**Due versioni insieme.** App vecchia, database nuovo: stesse chiavi, più giorni; "chiuse" è già gestito. App nuova, database vecchio: `rsvp_info` manca = nessuna parte nuova, scadenza a 30 giorni come prima; la pagina della coppia non compare (`42P01`, `PGRST205`, `PGRST202`).

### `src/domain/page/contract.ts` (tipi comuni, senza import del server)

```ts
export type PagePart = "cover" | "place" | "story" | "dress";
export type ImageSlot = "cover" | "story";
export type ImageSize = "large" | "small";
export type PageImage = { stamp: string; w: number; h: number };
export type MapLabel = {
  text: string;
  /** Centro, in percento del riquadro; `r` in gradi. */
  x: number; y: number; r: number;
  kind: "street" | "place" | "green";
  /** Ci sta anche a 280 px; false = solo da 560 px in su. */
  phone: boolean;
};
export type MapDrawing = {
  v: 1; w: 720; h: 441; metres: 1600;
  center: { lat: number; lon: number };
  /** Attributi `d` già ritagliati e semplificati; solo `M l z 0-9 spazio . -`. */
  paths: Record<"green" | "water" | "river" | "buildings" | "minor" | "main", string>;
  labels: MapLabel[];
};
export type PagePlace = {
  address: string; note: string | null;
  lat: number | null; lon: number | null; map: MapDrawing | null;
};
export type DressColour = { name: string; hex: string };
export type WeddingPageInfo = {
  cover: PageImage | null;
  place: PagePlace | null;
  story: { text: string; photo: PageImage | null } | null;
  dress: { text: string; colours: DressColour[] } | null;
};
/** Come si costruiscono gli indirizzi: diverso per ospite e anteprima. */
export type PageLinks = {
  image(slot: ImageSlot, size: ImageSize, stamp: string): string;
  calendar(event: "wedding" | "party"): string | null;
};
export function pickInfo(raw: unknown): WeddingPageInfo; // chiave per chiave: il malformato è null
export function pickMap(raw: unknown): MapDrawing | null;
```

Firme tra i gruppi:
- `rsvpLoadInfo({ token, now }): Promise<WeddingPageInfo | null>` e `rsvpLoadImage(...)`, in `src/features/rsvp/public-rpc.ts` (nessun nuovo ambito per `admin.ts`). Attesa massima 3 s, poi `null`.
- `GuestPageView` riceve in più `info?: WeddingPageInfo | null` e `links?: PageLinks | null`, entrambi `null` se assenti (pagina di prova).
- `<MapView drawing pin placeName className />`, senza stato: usato da ospiti e coppia.
- `searchPlace(text): Promise<{ status: "ok"; places: { label; lat; lon }[] } | { status: "limit" | "off" | "down" }>`; `drawMap({ lat, lon }): Promise<MapDrawing | null>`.

### Indirizzi

| Indirizzo | Note |
|---|---|
| `/rsvp/{token}/immagine/{slot}-{size}-{stamp}.jpg` | Finisce in `.jpg`: è già fuori dal `proxy`, quindi può dire `private, max-age=31536000, immutable`. `X-Content-Type-Options` da `next.config.ts`. 404 senza corpo |
| `/rsvp/{token}/calendario?per=party` | `text/calendar`, passa da `rsvpLoadPage` (conta i tentativi); link morto = 404 neutro. UID = impronta del token, mai il token |
| `/invitati/pagina` | Pagina della coppia |
| `/api/pagina/immagine/{slot}-{size}-{stamp}` | Foto per la coppia, con la sua sessione |
| `/anteprima/pagina?come=tutto` o `come=party` | "Guardala come un ospite": richiede l'accesso, `GuestPageView` con la famiglia di esempio, niente salvato. Una fascia elenca le parti spente; `&spente=1` le mostra |

### Scelte tecniche

- **Mappa.** Colori con `color-mix` sulle variabili del tema (chiaro e scuro), definiti in un solo file CSS. Il disegno si vede sempre intero (rapporto fisso 720:441, niente ritagli). **I nomi sono HTML sopra l'SVG**, a 12 px fissi: dentro l'SVG sul telefono sarebbero sotto i 7 px. Le collisioni con segno, bordi e citazione si calcolano una volta, a 280 e a 560 px. Peso massimo 32 KB: oltre, si tolgono gli edifici più piccoli.
- **Rete.** Solo dal server verso due indirizzi in configurazione: `MAP_GEOCODER_URL`, `MAP_TILES_URL` (`off` = spento). `User-Agent: roadmap2yes/1.0 (+{indirizzo pubblico del sito})`. Attesa 5 s a richiesta e 8 s in tutto, `redirect: "error"`, risposta al massimo 1 MB. Cache dati di Next: 30 giorni la ricerca, 7 i tasselli.
- **Foto.** Nel browser: 2000 e 1200 px, JPEG, `stripJpeg`. Sul server: `cleanJpeg` rifiuta qualunque metadato (posizione compresa), si controllano dimensioni e peso. In tutto sotto il limite di 1 MB delle server action, che non si alza. Ritaglio centrato: l'anteprima lo mostra.
- **Traffico.** Peggior caso 335 KB per foto sul telefono (250 KB in base64). Supabase gratis include 5 GB al mese (https://supabase.com/docs/guides/platform/billing-on-supabase, 2026-12-27): circa 15.000 prime aperture; le successive usano la cache del telefono.
- **Due colonne.** Due contenitori che sul telefono diventano `display: contents` con `order`. Nel codice le risposte vengono prima. Nessuna sezione dipende dall'altra, quindi l'ordine di lettura resta sensato.
- **Peso.** Le sezioni nuove sono componenti server passati come slot a `RsvpForm`; solo le scorciatoie stanno nel client, perché il programma compare dopo la risposta. Limite nuovo in `check-invite-budget.ts`: primo caricamento ≤ 206 KB.

**Alternativa scartata:** una pagina nuova `/matrimonio/{token}` collegata da quella attuale. Lascerebbe intatta la pagina delle risposte, ma i link già mandati non porterebbero alle informazioni: è il contrario della richiesta.

## 4. Lavori

**A** = database e server pubblico, **B** = pagina degli ospiti, **C** = mappa e lato coppia. Ogni lavoro comprende i suoi test unitari.

### Passo 1 — Fondamenta (A, B e C insieme, dopo T0)

| Lavoro | Chi | File |
|---|---|---|
| **T0** Contratto, primo commit | A | `src/domain/page/contract.ts` e test |
| **T1** Migrazione, pgTAP, tipi | A | la migrazione; `supabase/tests/wedding_page.test.sql` (nuovo), `qa_catalog_matrix`, `qa_cross_wedding`, `rsvp_lifecycle`, `rsvp_public`, `rsvp_couple`, `gift_reservations`, `guest_photos*`; `src/lib/supabase/database.types.ts` |
| **T2** Pagina nuova con dati finti: testata, due colonne, scorciatoie, sezioni, regole 5 e 6 | B | `src/features/rsvp/public/*` tranne `gifts.ts`, `programme.ts`, `invitation.ts`; nuovi lì `PlaceSection`, `StorySection`, `DressSection`, `PageHero`, `JumpPills`, `page-layout.module.css`; `src/features/photos/link/PhotosSection.tsx`; `src/domain/page/navigation.ts`; `scripts/check-invite-budget.ts` e test |
| **T3** Motore della mappa: lettore dei tasselli, proiezione, semplificazione, nomi, coordinate incollate, servizi, `MapView` | C | `src/domain/page/map/*`, `src/features/page/map/*`, `src/lib/app-config.ts`, `.env.example`, `tests/fixtures/map/*` |

*Da provare:* la pagina con dati finti e una mappa vera di Fiesole.

### Passo 2 — Collegamenti (A, B e C insieme)

| Lavoro | Chi | Dopo | File |
|---|---|---|---|
| **T4** Lettura per gli ospiti, immagini, calendario, titolo della scheda "Il tuo invito" (fisso, senza nomi), un anno nei testi dell'app (la scadenza effettiva delle risposte diventa `weddingDate + 30`) | A | T1 | `src/features/rsvp/{public-rpc,view,data}.ts`, `LinkSheet.tsx`, `DeadlineSheet.tsx`, `PresenceCard.tsx` e test; `src/app/(public)/rsvp/[token]/**`; `src/domain/page/calendar.ts` |
| **T5** Rifiniture: mappa nella sezione, tema scuro, 320 px, senza JavaScript, link morto che toglie anche la testata | B | T2, T3 | file di T2 |
| **T6** Pagina della coppia: parti, interruttori, fogli, foto, ricerca e segno, conflitti | C | T1, T3 | `src/features/page/couple/*`, `src/app/(app)/invitati/pagina/*`, `src/app/api/pagina/**` |

*Da provare:* scrivere una parte, accenderla e vederla aprendo un link di prova.

### Passo 3 — Chiusura (A, B e C insieme)

| Lavoro | Chi | Dopo | File |
|---|---|---|---|
| **T7** "Guardala come un ospite" e riquadro in Inviti | C | T5, T6 | `src/app/anteprima/pagina/*`, `src/features/page/preview/*`, `src/features/page/PageEntry.tsx`, `InvitesTab.tsx` e test, `src/app/(app)/invitati/page.tsx`, `src/features/guests/GuestsScreen.tsx` |
| **T8** Prove nel browser e schema vecchio | B | T4, T5, T6 | `e2e/**`, `playwright.config.ts`, `.github/workflows/ci.yml`, `tests/support/map-stand-in/*`, `tests/{integration,acceptance}/**` |
| **T9** Documenti e ADR | A | T4 | `docs/**` |

Poi revisione del codice e della sicurezza, e giro finale sulle immagini a 320, 390, 768, 1280 e 1920 px.

## 5. Prove

| Rischio | Prova |
|---|---|
| **Il party rivela il resto** (alto) | Accettazione: nell'HTML, nei dati della pagina, nella risposta del modulo e nel `.ics` di un link solo party non compaiono ora della cerimonia, titoli degli altri momenti, "solo al party". Link misto: regola 6 |
| **Scadenze allungate per sbaglio** (alto) | pgTAP a `date + 30`, `+ 31`, `+ 1 anno`, `+ 1 anno + 1`, con cambio dell'ora e 29 febbraio: link, risposte (con e senza scadenza), regali, caricamenti, galleria |
| **Accessi** (alto) | pgTAP: matrice dei permessi, altro matrimonio, sola lettura, `anon`; foto spenta o tolta non più scaricabile; testi e punto assenti da `audit_log` |
| **Foto con posizione** (alto) | Unità e integrazione: EXIF e GPS tolti nel browser e rifiutati dal server; file non JPEG, troppo grande, dimensioni false |
| Mappa | Unità con un tassello vero e con dati rotti; limite di peso; nessun nome tagliato o sovrapposto a 280 e 560 px; coordinate scambiate, fuori Italia, link corto |
| Servizi | Servizio finto locale: lento, 429, 500, risposta enorme, `off`; due ricerche insieme, tetto giornaliero. **Nessuna prova automatica chiama i servizi veri** |
| Calendario, coppia | Unità: ora legale, tutto il giorno, caratteri speciali, righe lunghe, UID stabile. Integrazione: conflitto tra due persone, parti diverse insieme, parte vuota, luogo cambiato |
| Browser | `e2e/pagina.{mobile,desktop}.spec.ts` e `cross-browser`: prima apertura, sì, no, chiuse, senza JavaScript, axe chiaro e scuro, 320 px, nessuna richiesta fuori dall'origine; `e2e/pagina.time.spec.ts` per l'anno |
| Schema vecchio | `e2e/pagina.old-schema.spec.ts`, progetto `old-schema-4` su `20270105100000`, primo della serie in CI |
| Prove esistenti da adeguare | `rsvp.{public,time,lista,invitati,tools.time}`, `inviti.*`, `invitati.party`, `cross-browser`; unità `components`, `closed`, `gift-section`, `RsvpHeader`, `view`; accettazione `rsvp.test`, `rsvp.golden` (stesse chiavi) |

**Solo a mano, prima del merge:** WhatsApp su iPhone e Android (apertura, calendario, tre pulsanti di navigazione). In alcuni browser interni il file `.ics` può non aprirsi: in quel caso la data resta comunque leggibile in alto.

## 6. Documenti

- Nuovo `docs/functional/pagina-del-matrimonio.md`, con la voce nel `README.md` della cartella.
- `conferme-di-presenza.md`: scadenza (un anno il link, 30 giorni risposte e lista), testi del party. `programma-della-giornata.md`: togliere "niente calendario né mappa". `inviti.md`: riquadro nuovo. `lista-nozze.md`: quando sparisce. `foto-degli-ospiti.md`: i 30 giorni dei caricamenti restano, la galleria si apre anche dal link.
- `modello-dati.md`, `sicurezza.md`, `ambienti-e-rilascio.md` (due variabili, come spegnere i servizi).
- `docs/adr/0019-pagina-del-matrimonio-mappa-e-foto.md`: tasselli e non Overpass, disegno salvato, foto nel database. Nota in ADR-0003 (scadenza) e ADR-0002 (conservazione).

## 7. Rilascio

1. Un solo rilascio, con un sì a parte: tutto parte spento. Prima la migrazione, poi il merge, che pubblica in produzione. Le due versioni convivono nei due sensi.
2. Variabili facoltative: senza, valgono gli indirizzi predefiniti. `MAP_GEOCODER_URL=off` o `MAP_TILES_URL=off` spengono un servizio con un nuovo deploy, senza toccare il codice.
3. Dopo il deploy: aprire un link di prova prima e dopo la risposta, uno solo party, scaricare il calendario, disegnare una mappa di un luogo pubblico.
4. **Tornare indietro:** ripubblicare l'app di prima; le tabelle nuove restano, inutilizzate. Per riportare i link a 30 giorni serve una piccola migrazione che ripristina `rsvp_expires_on`.

## 8. Domande aperte

1. **Va bene usare Nominatim alle condizioni del punto 1?** Proposta: sì. Senza, la coppia incolla le coordinate.
2. **La scelta dei regali si ferma 30 giorni dopo il matrimonio, come oggi, o segue il link per un anno?** Proposta: come oggi.
